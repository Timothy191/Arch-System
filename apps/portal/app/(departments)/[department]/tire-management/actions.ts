'use server';
// Copyright (c) 2025 Timothy Angelo O'Neil. All rights reserved.
// This software is the original work of Timothy Angelo O'Neil. Timothy Angelo O'Neil is
// the original creator and sole owner of this design and system.
//
// All patent rights associated with this work belong exclusively to Timothy Angelo
// O'Neil, independent of any corporate entity affiliation.
//
// THIS SOFTWARE AND ALL ASSOCIATED DOCUMENTATION ARE THE SOLE PROPERTY OF TIMOTHY
// ANGELO O'NEIL. UNAUTHORIZED USE, REPRODUCTION, MODIFICATION, DISTRIBUTION, OR PUBLIC
// DISPLAY IS STRICTLY PROHIBITED AND MAY RESULT IN LEGAL ACTION.

/* cspell:ignore Tyre tyre */

import {
  AuthError,
  DatabaseError,
  ForbiddenError,
  RateLimitError,
  ValidationError,
} from '@repo/errors';
import { FixedWindowStrategy, MemoryStore, RateLimiter } from '@repo/rate-limiter';
import { cacheInvalidateTags } from '@repo/redis';
import type { AuditLogInput } from '@repo/shared/data-access';
import { getAuthenticatedEmployee } from '@repo/supabase';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { revalidatePath } from 'next/cache';
import { logAuditEvent } from '@/lib/audit';
import { getDeptId, STATIC_DEPT_UUIDS } from '@/lib/dept-registry';
import { updateTags } from '@/lib/server-cache';
import {
  buildTireActivityNote,
  CRITICAL_TREAD_DEPTH_MM,
  hasTireManagementAccess,
  type LogTireActivityInput,
  type LogTireActivityResult,
  type ParsedTireActivityInput,
  type ParsedTireRepairInput,
  TIRE_ACTIVITY_RATE_LIMIT,
  TIRE_ACTIVITY_WINDOW_MS,
  TIRE_PROOF_BUCKET,
  TIRE_PROOF_MODULE,
  TIRE_PROOF_SIGNED_URL_TTL_SECONDS,
  type TireProofDocument,
  tireActivitySchema,
  tireRepairUpdateSchema,
  type UpdateTireRepairStatusInput,
  type UpdateTireRepairStatusResult,
  WARNING_TREAD_DEPTH_MM,
} from './tire-constants';

type ServerSupabaseClient = Awaited<ReturnType<typeof createServerSupabaseClient>>;

const tireActivityLimiter = new RateLimiter({
  store: new MemoryStore(),
  strategy: new FixedWindowStrategy(),
  limit: TIRE_ACTIVITY_RATE_LIMIT,
  windowMs: TIRE_ACTIVITY_WINDOW_MS,
  keyPrefix: 'ratelimit:tire_activity:',
});

async function resolveEngineeringDeptId(): Promise<string | null> {
  try {
    return (await getDeptId('engineering')) ?? STATIC_DEPT_UUIDS.engineering ?? null;
  } catch {
    return STATIC_DEPT_UUIDS.engineering ?? null;
  }
}

async function resolveMachineName(options: {
  readonly supabase: ServerSupabaseClient;
  readonly machineId: string;
}): Promise<string> {
  if (!options.machineId) {
    return 'Unassigned';
  }
  const { data: machineRow } = await options.supabase
    .from('machines')
    .select('id, name')
    .eq('id', options.machineId)
    .single();
  return machineRow?.name || 'Selected Machine';
}

async function performTireRemoval(options: {
  readonly supabase: ServerSupabaseClient;
  readonly input: ParsedTireActivityInput;
  readonly machineName: string;
}): Promise<string> {
  const { supabase, input, machineName } = options;
  const tireId = input.removedTireId!;
  const resolvedSerial = input.tireSerial?.trim() || input.replacementSerial?.trim();
  const resolvedBrand = input.tireBrand?.trim() || input.replacementBrand?.trim();

  const { error: updateError } = await supabase
    .from('tires')
    .update({
      status: input.removedOutcome,
      removed_at: input.actionDate,
      removed_hours: input.machineHours,
      scrapped_reason: input.removedReason.trim(),
      machine_id: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', tireId);

  if (updateError) {
    throw new DatabaseError('Failed to update removed tire record', {
      operation: 'update',
      table: 'tires',
      context: { error: updateError.message, tireId },
    });
  }

  const removalNotes = buildTireActivityNote({
    prefix: '[REMOVAL]',
    machineName,
    position: input.position,
    machineHours: input.machineHours,
    serialNumber: resolvedSerial,
    brand: resolvedBrand,
    outcome: input.removedOutcome,
    reason: input.removedReason,
    treadDepthMm: input.treadDepthMm,
    pressurePsi: input.pressurePsi,
    notes: input.notes,
    swap: input.tyreSwap,
  });

  const { error: inspectionError } = await supabase.from('tire_inspections').insert({
    tire_id: tireId,
    inspection_date: input.actionDate,
    tread_depth_mm: input.treadDepthMm ?? 0,
    pressure_psi: input.pressurePsi ?? 0,
    condition_status: input.conditionStatus,
    current_smu: input.machineHours,
    notes: removalNotes,
  });

  if (inspectionError) {
    throw new DatabaseError('Failed to record tire removal activity log', {
      operation: 'insert',
      table: 'tire_inspections',
      context: { error: inspectionError.message, tireId },
    });
  }

  return tireId;
}

async function upsertInstalledTire(options: {
  readonly supabase: ServerSupabaseClient;
  readonly input: ParsedTireActivityInput;
}): Promise<string> {
  const { supabase, input } = options;

  if (input.existingSpareTireId) {
    const { error: spareError } = await supabase
      .from('tires')
      .update({
        machine_id: input.machineId,
        position: input.position,
        status: 'installed',
        installed_at: input.actionDate,
        installed_hours: input.machineHours,
        removed_at: null,
        removed_hours: null,
        scrapped_reason: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', input.existingSpareTireId);

    if (spareError) {
      throw new DatabaseError('Failed to install inventory spare tire onto machine', {
        operation: 'update',
        table: 'tires',
        context: { error: spareError.message, tireId: input.existingSpareTireId },
      });
    }
    return input.existingSpareTireId;
  }

  const serialNumber = (input.replacementSerial || input.tireSerial)!.trim();
  const brand = (input.replacementBrand || input.tireBrand)!.trim();

  const { data: insertedTire, error: insertError } = await supabase
    .from('tires')
    .insert({
      serial_number: serialNumber,
      brand,
      size: input.replacementSize!.trim(),
      machine_id: input.machineId,
      position: input.position,
      status: 'installed',
      installed_at: input.actionDate,
      installed_hours: input.machineHours,
      removed_at: null,
      removed_hours: null,
    })
    .select('id')
    .single();

  if (insertError || !insertedTire?.id) {
    throw new DatabaseError('Failed to register replacement tire on machine', {
      operation: 'insert',
      table: 'tires',
      context: { error: insertError?.message ?? 'Missing inserted tire ID' },
    });
  }

  return insertedTire.id;
}

async function performTireInstallation(options: {
  readonly supabase: ServerSupabaseClient;
  readonly input: ParsedTireActivityInput;
  readonly machineName: string;
}): Promise<string> {
  const { supabase, input, machineName } = options;
  const installedTireId = await upsertInstalledTire({ supabase, input });
  const prefix = input.mode === 'replace' ? '[REPLACEMENT]' : '[INSTALLATION]';
  const resolvedSerial = input.replacementSerial?.trim() || input.tireSerial?.trim();
  const resolvedBrand = input.replacementBrand?.trim() || input.tireBrand?.trim();

  const onTreadDepth =
    input.mode === 'replace' ? input.tyreSwap?.on?.treadDepth : input.treadDepthMm;
  const onConditionStatus =
    onTreadDepth !== undefined
      ? onTreadDepth < CRITICAL_TREAD_DEPTH_MM
        ? 'critical'
        : onTreadDepth < WARNING_TREAD_DEPTH_MM
          ? 'warning'
          : 'good'
      : input.mode === 'replace'
        ? 'good'
        : input.conditionStatus;

  const activityNotes = buildTireActivityNote({
    prefix,
    machineName,
    position: input.position,
    machineHours: input.machineHours,
    serialNumber: resolvedSerial,
    brand: resolvedBrand,
    reason: input.removedReason,
    treadDepthMm: onTreadDepth,
    pressurePsi: input.mode === 'replace' ? undefined : input.pressurePsi,
    notes: input.notes,
    swap: input.tyreSwap,
  });

  const { error: inspectionError } = await supabase.from('tire_inspections').insert({
    tire_id: installedTireId,
    inspection_date: input.actionDate,
    tread_depth_mm: onTreadDepth ?? 0,
    pressure_psi: input.mode === 'replace' ? 0 : (input.pressurePsi ?? 0),
    condition_status: onConditionStatus,
    current_smu: input.machineHours,
    notes: activityNotes,
  });

  if (inspectionError) {
    throw new DatabaseError('Failed to log tire installation activity', {
      operation: 'insert',
      table: 'tire_inspections',
      context: { error: inspectionError.message, tireId: installedTireId },
    });
  }

  return installedTireId;
}

async function performTireInspection(options: {
  readonly supabase: ServerSupabaseClient;
  readonly input: ParsedTireActivityInput;
  readonly machineName: string;
}): Promise<string> {
  const { supabase, input, machineName } = options;
  const targetTireId = (input.tireId || input.removedTireId || input.existingSpareTireId)!;
  const resolvedSerial = input.tireSerial?.trim() || input.replacementSerial?.trim();
  const resolvedBrand = input.tireBrand?.trim() || input.replacementBrand?.trim();

  const inspectNotes = buildTireActivityNote({
    prefix: '[INSPECTION]',
    machineName,
    position: input.position,
    machineHours: input.machineHours,
    serialNumber: resolvedSerial,
    brand: resolvedBrand,
    reason: input.removedReason,
    treadDepthMm: input.treadDepthMm,
    pressurePsi: input.pressurePsi,
    notes: input.notes,
    swap: input.tyreSwap,
  });

  const { error: inspectionError } = await supabase.from('tire_inspections').insert({
    tire_id: targetTireId,
    inspection_date: input.actionDate,
    tread_depth_mm: input.treadDepthMm ?? 0,
    pressure_psi: input.pressurePsi ?? 0,
    condition_status: input.conditionStatus,
    current_smu: input.machineHours,
    notes: inspectNotes,
  });

  if (inspectionError) {
    throw new DatabaseError('Failed to log tire inspection', {
      operation: 'insert',
      table: 'tire_inspections',
      context: { error: inspectionError.message, tireId: targetTireId },
    });
  }

  return targetTireId;
}

type AuthenticatedPrincipal = Awaited<ReturnType<typeof getAuthenticatedEmployee>>;

async function requireTireOperator(principal: AuthenticatedPrincipal, action: string) {
  if (!principal) {
    throw new AuthError('Unauthorized', {
      context: { action },
    });
  }
  const employee = principal.employee;
  const engineeringDeptId = await resolveEngineeringDeptId();
  if (!employee || !hasTireManagementAccess(employee, engineeringDeptId)) {
    throw new ForbiddenError('Insufficient permissions for engineering tire management', {
      context: { action, role: employee?.role ?? 'none' },
    });
  }
  return { principal, employee };
}

interface TireActivityTargets {
  readonly removedTireId: string | null;
  readonly installedTireId: string | null;
  readonly inspectedTireId: string | null;
}

async function executeTireActivity(options: {
  readonly supabase: ServerSupabaseClient;
  readonly input: ParsedTireActivityInput;
  readonly machineName: string;
}): Promise<TireActivityTargets> {
  const { supabase, input, machineName } = options;
  const removedTireId = input.removedTireId
    ? await performTireRemoval({ supabase, input, machineName })
    : null;
  const installs = input.mode === 'replace' || input.mode === 'install';
  const installedTireId = installs
    ? await performTireInstallation({ supabase, input, machineName })
    : null;
  const inspectedTireId =
    input.mode === 'inspect' ? await performTireInspection({ supabase, input, machineName }) : null;
  return { removedTireId, installedTireId, inspectedTireId };
}

function resolveAuditValue(value?: string): string | null {
  return value?.trim() || null;
}

function buildTireAuditPayload(
  input: ParsedTireActivityInput,
  machineName: string,
  targets: TireActivityTargets
): AuditLogInput {
  return {
    action: input.mode === 'install' ? 'insert' : 'update',
    tableName: 'tires',
    recordId:
      targets.installedTireId ?? targets.removedTireId ?? targets.inspectedTireId ?? undefined,
    newData: {
      mode: input.mode,
      machineId: input.machineId,
      machineName,
      position: input.position,
      actionDate: input.actionDate,
      machineHours: input.machineHours,
      serialNumber:
        resolveAuditValue(input.replacementSerial) ?? resolveAuditValue(input.tireSerial),
      brand: resolveAuditValue(input.replacementBrand) ?? resolveAuditValue(input.tireBrand),
      reason: input.removedReason,
      removedTireId: targets.removedTireId,
      installedTireId: targets.installedTireId,
      inspectedTireId: targets.inspectedTireId,
      jobCardNumber: resolveAuditValue(input.tyreSwap?.jobCardNumber),
      tyreSwap: input.tyreSwap ?? null,
    },
  };
}

async function applyRepairStatusUpdate(
  supabase: ServerSupabaseClient,
  input: ParsedTireRepairInput,
  mappedStatus: 'scrapped' | 'inventory'
): Promise<void> {
  const { error: updateError } = await supabase
    .from('tires')
    .update({
      status: mappedStatus,
      removed_at: input.dateOut,
      scrapped_reason: input.reason,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.tireId);

  if (updateError) {
    throw new DatabaseError('Failed to update tire repair status', {
      operation: 'update',
      table: 'tires',
      context: { error: updateError.message, tireId: input.tireId },
    });
  }
}

function buildRepairNotes(input: ParsedTireRepairInput): string[] {
  return [
    `[REPAIR] Machine: ${input.machineId || 'Unassigned'}`,
    `Serial: ${input.serialNumber}`,
    `DateOut: ${input.dateOut}`,
    ...(input.dateIn ? [`DateIn: ${input.dateIn}`] : []),
    `Reason: ${input.reason}`,
    ...(input.comment ? [`Comment: ${input.comment}`] : []),
    `RepairStatus: ${input.status}`,
    ...(input.serviceProvider ? [`ServiceProvider: ${input.serviceProvider}`] : []),
  ];
}

async function insertRepairLedgerEntry(
  supabase: ServerSupabaseClient,
  input: ParsedTireRepairInput
): Promise<void> {
  const { error: inspectionError } = await supabase.from('tire_inspections').insert({
    tire_id: input.tireId,
    inspection_date: input.dateIn || input.dateOut,
    tread_depth_mm: 0,
    pressure_psi: 0,
    condition_status: input.status === 'scrap' ? 'critical' : 'good',
    notes: buildRepairNotes(input).join(' | '),
  });

  if (inspectionError) {
    throw new DatabaseError('Failed to log tire repair update', {
      operation: 'insert',
      table: 'tire_inspections',
      context: { error: inspectionError.message, tireId: input.tireId },
    });
  }
}

function buildRepairAudit(
  input: ParsedTireRepairInput,
  mappedStatus: 'scrapped' | 'inventory'
): AuditLogInput {
  return {
    action: 'update',
    tableName: 'tires',
    recordId: input.tireId,
    newData: {
      machineId: input.machineId,
      serialNumber: input.serialNumber,
      dateOut: input.dateOut,
      dateIn: input.dateIn || null,
      reason: input.reason,
      comment: input.comment || null,
      repairStatus: input.status,
      serviceProvider: input.serviceProvider || null,
      mappedStatus,
    },
  };
}

export async function logTireActivity(
  rawInput: LogTireActivityInput
): Promise<LogTireActivityResult> {
  const supabase = await createServerSupabaseClient();
  const { principal, employee } = await requireTireOperator(
    await getAuthenticatedEmployee(supabase),
    'logTireActivity'
  );

  const parsed = tireActivitySchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? 'Invalid tire activity payload', {
      context: { action: 'logTireActivity' },
    });
  }

  const { allowed } = await tireActivityLimiter.check(principal.user.id);
  if (!allowed) {
    throw new RateLimitError('Rate limit exceeded for tire activity logging', {
      context: { action: 'logTireActivity', userId: principal.user.id },
    });
  }

  const input = parsed.data;
  const machineName = await resolveMachineName({ supabase, machineId: input.machineId });

  // A replacement against a wheel with no mounted record has nothing to remove,
  // so the removal step only runs when an installed tire was selected.
  const targets = await executeTireActivity({ supabase, input, machineName });

  await logAuditEvent({
    ...buildTireAuditPayload(input, machineName, targets),
    departmentId: employee.department_id,
  });

  await Promise.all([
    cacheInvalidateTags(['table:tires', 'table:tire_inspections']),
    updateTags(['table:tires', 'table:tire_inspections']),
  ]);
  revalidatePath('/engineering/tire-management');
  revalidatePath('/engineering/reports');

  return {
    success: true,
    mode: input.mode,
    removedTireId: targets.removedTireId,
    installedTireId: targets.installedTireId,
    inspectedTireId: targets.inspectedTireId,
    machineName,
  };
}

export async function updateTireRepairStatus(
  rawInput: UpdateTireRepairStatusInput
): Promise<UpdateTireRepairStatusResult> {
  const supabase = await createServerSupabaseClient();
  const { principal, employee } = await requireTireOperator(
    await getAuthenticatedEmployee(supabase),
    'updateTireRepairStatus'
  );

  const parsed = tireRepairUpdateSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? 'Invalid tire repair payload', {
      context: { action: 'updateTireRepairStatus' },
    });
  }

  const { allowed } = await tireActivityLimiter.check(principal.user.id);
  if (!allowed) {
    throw new RateLimitError('Rate limit exceeded for tire repair updates', {
      context: { action: 'updateTireRepairStatus', userId: principal.user.id },
    });
  }

  const input = parsed.data;
  const mappedStatus = input.status === 'scrap' ? 'scrapped' : 'inventory';
  await applyRepairStatusUpdate(supabase, input, mappedStatus);
  await insertRepairLedgerEntry(supabase, input);

  await logAuditEvent({
    ...buildRepairAudit(input, mappedStatus),
    departmentId: employee.department_id,
  });

  await Promise.all([
    cacheInvalidateTags(['table:tires', 'table:tire_inspections']),
    updateTags(['table:tires', 'table:tire_inspections']),
  ]);
  revalidatePath('/engineering/tire-management');
  revalidatePath('/engineering/reports');

  return {
    success: true,
    tireId: input.tireId,
    status: input.status,
  };
}

export async function listTireProofDocuments(input: {
  machineId: string;
  jobCardNumber?: string;
}): Promise<TireProofDocument[]> {
  // Step 1: Authenticate
  const supabase = await createServerSupabaseClient();
  const principal = await getAuthenticatedEmployee(supabase);
  if (!principal) {
    throw new AuthError('Unauthorized', {
      context: { action: 'listTireProofDocuments' },
    });
  }

  // Step 2: Authorize
  const engineeringDeptId = await resolveEngineeringDeptId();
  if (!principal.employee || !hasTireManagementAccess(principal.employee, engineeringDeptId)) {
    throw new ForbiddenError('Insufficient permissions for engineering tire management', {
      context: { action: 'listTireProofDocuments', role: principal.employee?.role ?? 'none' },
    });
  }

  const machineId = input.machineId?.trim();
  if (!machineId) return [];
  const jobCardNumber = input.jobCardNumber?.trim() ?? '';

  // Step 3: Execute — RLS restricts rows to accessible departments.
  const { data, error } = await supabase
    .from('documents')
    .select('id, title, content, file_path, file_name, file_size, mime_type, created_at')
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    throw new DatabaseError('Failed to load tire proof documents', {
      operation: 'select',
      table: 'documents',
      context: { error: error.message, machineId },
    });
  }

  const proofRows = (data ?? [])
    .filter((row) => {
      const meta = (row.content ?? {}) as Record<string, unknown>;
      if (meta.module !== TIRE_PROOF_MODULE) return false;
      if (meta.machine_id !== machineId) return false;
      if (jobCardNumber && meta.job_card_number !== jobCardNumber) return false;
      return true;
    })
    .slice(0, 25);

  const paths = proofRows
    .map((row) => row.file_path)
    .filter((path): path is string => typeof path === 'string' && path.length > 0);

  const signedUrlByPath = new Map<string, string>();
  if (paths.length > 0) {
    const { data: signed } = await supabase.storage
      .from(TIRE_PROOF_BUCKET)
      .createSignedUrls(paths, TIRE_PROOF_SIGNED_URL_TTL_SECONDS);
    for (const item of signed ?? []) {
      if (item?.path && item?.signedUrl) {
        signedUrlByPath.set(item.path, item.signedUrl);
      }
    }
  }

  // Step 4: Return typed result
  return proofRows.map((row) => {
    const meta = (row.content ?? {}) as Record<string, unknown>;
    const filePath = typeof row.file_path === 'string' ? row.file_path : '';
    return {
      id: row.id,
      title: row.title,
      fileName: row.file_name ?? 'Tyre proof.pdf',
      fileSize: Number(row.file_size ?? 0),
      jobCardNumber: typeof meta.job_card_number === 'string' ? meta.job_card_number : null,
      machineId: typeof meta.machine_id === 'string' ? meta.machine_id : null,
      machineName: typeof meta.machine_name === 'string' ? meta.machine_name : null,
      position: typeof meta.position === 'string' ? meta.position : null,
      actionDate: typeof meta.action_date === 'string' ? meta.action_date : null,
      uploadedAt: row.created_at,
      signedUrl: signedUrlByPath.get(filePath) ?? null,
    };
  });
}
