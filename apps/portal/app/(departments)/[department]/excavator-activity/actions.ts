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

import { logger } from '@repo/logger/server';
import { FixedWindowStrategy, MemoryStore, RateLimiter } from '@repo/rate-limiter';
import { cacheInvalidateTags } from '@repo/redis/cache';
import { getAuthenticatedEmployee } from '@repo/supabase';
import { createServiceRoleClient } from '@repo/supabase/service-role';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  AuthError,
  ForbiddenError,
  RateLimitError,
  ValidationError,
} from '@/lib/errors/error-classes';
import { assertSitesWritable, assertSiteWritable } from '@/lib/site-access';
import { parseExcavatorMaterial } from '../hourly-loads/loads-utils';
import { SHIFT_LENGTH_HOURS, validateStopSmrCap } from './excavator-shift-helpers';

const SHIFT_START_TIME_BY_TYPE: Readonly<Record<'day' | 'night', string>> = {
  day: '06:00',
  night: '18:00',
};

const MAX_SMR_HOURS = 1_000_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const RATE_LIMIT_WINDOW_MS = 60_000;

const excavatorTelemetryLimiter = new RateLimiter({
  store: new MemoryStore(),
  strategy: new FixedWindowStrategy(),
  limit: RATE_LIMIT_MAX_REQUESTS,
  windowMs: RATE_LIMIT_WINDOW_MS,
  keyPrefix: 'ratelimit:excavator_telemetry:',
});

const dumperAssignmentPatchSchema = z.object({
  dumperMachineId: z.string().uuid('Invalid dumper machine ID'),
  materialType: z.enum(['Waste', 'Coal', 'Plant', 'Other']),
  totalLoads: z.number().int().min(0).max(500),
  totalBcm: z.number().min(0).nullable(),
  stopSmr: z.number().min(0).max(MAX_SMR_HOURS).nullable().optional(),
  operatorId: z.string().uuid('Invalid operator ID').nullable().optional(),
  operatorName: z.string().trim().max(120).nullable().optional(),
});

const saveExcavatorShiftTelemetrySchema = z
  .object({
    departmentId: z.string().uuid('Invalid department ID'),
    excavatorId: z.string().uuid('Invalid excavator ID'),
    loadDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid shift date format'),
    shiftType: z.enum(['day', 'night']),
    mode: z.enum(['draft', 'finalize']).optional().default('draft'),
    startSmr: z.number().min(0, 'Start SMR cannot be negative').max(MAX_SMR_HOURS).nullable(),
    stopSmr: z.number().min(0, 'Stop SMR cannot be negative').max(MAX_SMR_HOURS).nullable(),
    operatorId: z.string().uuid('Invalid operator ID').nullable(),
    operatorName: z.string().trim().max(120, 'Operator name too long').nullable(),
    comment: z.string().trim().max(500, 'Comment must be 500 characters or fewer').nullable(),
    siteId: z.string().uuid('Invalid site ID').nullable().optional(),
    blockMinedId: z.string().uuid('Invalid block ID').nullable().optional(),
    materialType: z.string().trim().max(120).nullable().optional(),
    dumperAssignments: z.array(dumperAssignmentPatchSchema).optional(),
  })
  .refine(
    (payload) =>
      payload.mode !== 'finalize' ||
      (payload.stopSmr !== null && payload.operatorId !== null && Boolean(payload.siteId)),
    {
      message: 'Finalize requires Stop SMR, Operator, and Site / Location.',
      path: ['stopSmr'],
    }
  )
  .refine(
    (payload) =>
      payload.startSmr === null || payload.stopSmr === null || payload.stopSmr >= payload.startSmr,
    {
      message: 'Stop SMR must be greater than or equal to Start SMR',
      path: ['stopSmr'],
    }
  )
  .refine(
    (payload) =>
      validateStopSmrCap({
        startSmr: payload.startSmr,
        stopSmr: payload.stopSmr,
        delayHours: 0,
      }) === null,
    {
      message: `Stop SMR cannot exceed Start SMR + ${SHIFT_LENGTH_HOURS} hours`,
      path: ['stopSmr'],
    }
  );

export type ExcavatorShiftTelemetryInput = z.input<typeof saveExcavatorShiftTelemetrySchema>;

export interface ExcavatorShiftTelemetryResult {
  readonly success: true;
  readonly mode: 'draft' | 'finalize';
  readonly startSmr: number | null;
  readonly stopSmr: number | null;
  readonly hoursWorked: number | null;
  readonly operatorId: string | null;
  readonly operatorName: string | null;
  readonly comment: string | null;
}

const ALLOWED_EXCAVATOR_ROLES = new Set([
  'admin',
  'operator',
  'supervisor',
  'manager',
  'control_room_operator',
]);

type AuthenticatedPrincipal = NonNullable<Awaited<ReturnType<typeof getAuthenticatedEmployee>>>;
type AuthenticatedEmployee = NonNullable<AuthenticatedPrincipal['employee']>;

function assertExcavatorTelemetryAccess(
  principal: Awaited<ReturnType<typeof getAuthenticatedEmployee>>,
  departmentId: string
): { readonly actorKey: string; readonly employee: AuthenticatedEmployee } {
  if (!principal?.employee) {
    throw new AuthError('Unauthorized');
  }
  const role = (principal.employee.role ?? '').toLowerCase();
  const accessible = principal.employee.accessible_departments ?? [];
  const deptSet = new Set([principal.employee.department_id, ...accessible]);
  const hasDeptAccess =
    role === 'admin' || deptSet.has(departmentId) || deptSet.has('control-room');
  if (!ALLOWED_EXCAVATOR_ROLES.has(role) || !hasDeptAccess) {
    throw new ForbiddenError('Not authorized to record Control Room excavator telemetry');
  }
  return {
    actorKey: principal.user?.id ?? principal.employee.id,
    employee: principal.employee,
  };
}

async function fetchExistingShiftRows(
  serviceClient: ReturnType<typeof createServiceRoleClient>,
  data: z.infer<typeof saveExcavatorShiftTelemetrySchema>
) {
  const [{ data: existingActivities }, { data: existingOperations }, { data: machine }] =
    await Promise.all([
      serviceClient
        .from('excavator_activity')
        .select('id, site_id')
        .eq('department_id', data.departmentId)
        .eq('machine_id', data.excavatorId)
        .eq('activity_date', data.loadDate)
        .eq('shift_type', data.shiftType)
        .order('created_at', { ascending: false }),
      serviceClient
        .from('machine_operations')
        .select('id')
        .eq('department_id', data.departmentId)
        .eq('machine_id', data.excavatorId)
        .eq('shift_date', data.loadDate)
        .eq('shift_type', data.shiftType)
        .order('created_at', { ascending: false }),
      serviceClient
        .from('machines')
        .select('site_id')
        .eq('id', data.excavatorId)
        .eq('department_id', data.departmentId)
        .maybeSingle(),
    ]);
  return {
    existingActivityId: existingActivities?.[0]?.id ?? null,
    existingActivitySiteId: existingActivities?.[0]?.site_id ?? null,
    existingOperationId: existingOperations?.[0]?.id ?? null,
    machineSiteId: machine?.site_id ?? null,
  };
}

async function assertDelayAwareSmrCap(
  serviceClient: ReturnType<typeof createServiceRoleClient>,
  existingOperationId: string | null,
  startSmr: number | null,
  stopSmr: number | null
): Promise<void> {
  if (!existingOperationId || startSmr === null || stopSmr === null) return;
  const { data: delayRows } = await serviceClient
    .from('machine_operations_with_delays')
    .select('total_delay_hours')
    .eq('id', existingOperationId);
  const capError = validateStopSmrCap({
    startSmr,
    stopSmr,
    delayHours: delayRows?.[0]?.total_delay_hours ?? 0,
  });
  if (capError) {
    throw new ValidationError(capError);
  }
}

type DumperAssignmentPatch = z.infer<typeof dumperAssignmentPatchSchema>;

function dedupeDumperAssignments(
  assignments: readonly DumperAssignmentPatch[]
): DumperAssignmentPatch[] {
  const byKey = new Map<string, DumperAssignmentPatch>();
  for (const row of assignments) {
    byKey.set(`${row.dumperMachineId}|${row.materialType}`, row);
  }
  return Array.from(byKey.values());
}

function buildActivityUpdatePatch(
  data: z.infer<typeof saveExcavatorShiftTelemetrySchema>,
  normalizedComment: string | null
): Record<string, unknown> {
  const patch: Record<string, unknown> = {
    operator_id: data.operatorId,
    notes: normalizedComment,
    updated_at: new Date().toISOString(),
  };
  if (data.siteId !== undefined) patch.site_id = data.siteId;
  if (data.blockMinedId !== undefined) patch.block_mined_id = data.blockMinedId;
  if (data.materialType) patch.material_type = data.materialType;
  if (data.dumperAssignments) {
    const deduped = dedupeDumperAssignments(data.dumperAssignments);
    patch.loads = deduped.reduce((sum, a) => sum + a.totalLoads, 0);
  }
  return patch;
}

function buildActivityMutation(
  serviceClient: ReturnType<typeof createServiceRoleClient>,
  existingActivityId: string | null,
  data: z.infer<typeof saveExcavatorShiftTelemetrySchema>,
  normalizedComment: string | null
) {
  if (existingActivityId) {
    return serviceClient
      .from('excavator_activity')
      .update(buildActivityUpdatePatch(data, normalizedComment))
      .eq('id', existingActivityId)
      .eq('department_id', data.departmentId);
  }
  const totalLoads = data.dumperAssignments
    ? dedupeDumperAssignments(data.dumperAssignments).reduce((sum, a) => sum + a.totalLoads, 0)
    : 0;
  return serviceClient
    .from('excavator_activity')
    .insert({
      department_id: data.departmentId,
      machine_id: data.excavatorId,
      activity_date: data.loadDate,
      shift_type: data.shiftType,
      site_id: data.siteId ?? null,
      block_mined_id: data.blockMinedId ?? null,
      material_type: data.materialType ?? 'Waste',
      operator_id: data.operatorId,
      notes: normalizedComment,
      passes: 0,
      loads: totalLoads,
    })
    .select('id')
    .single();
}

function buildOperationMutation(
  serviceClient: ReturnType<typeof createServiceRoleClient>,
  existingOperationId: string | null,
  data: z.infer<typeof saveExcavatorShiftTelemetrySchema>
) {
  if (existingOperationId) {
    return serviceClient
      .from('machine_operations')
      .update({
        start_smu: data.startSmr,
        end_smu: data.stopSmr,
        operator_id: data.operatorId,
        operator_name: data.operatorName,
        site_id: data.siteId ?? undefined,
        updated_at: new Date().toISOString(),
      })
      .eq('id', existingOperationId)
      .eq('department_id', data.departmentId);
  }
  return serviceClient.from('machine_operations').insert({
    department_id: data.departmentId,
    machine_id: data.excavatorId,
    shift_date: data.loadDate,
    shift_type: data.shiftType,
    start_time: SHIFT_START_TIME_BY_TYPE[data.shiftType],
    start_smu: data.startSmr,
    end_smu: data.stopSmr,
    operator_id: data.operatorId,
    operator_name: data.operatorName,
    site_id: data.siteId ?? null,
    operational_status: 'ACTIVE',
  });
}

async function invalidateExcavatorTelemetryCaches(departmentId: string): Promise<void> {
  try {
    await cacheInvalidateTags([
      'table:excavator_activity',
      'table:machine_operations',
      'table:machines',
      `dept:${departmentId}`,
    ]);
  } catch {
    // Non-fatal cache invalidation
  }
  revalidatePath('/control-room/excavator-activity');
  revalidatePath('/control-room/machine-operations');
  revalidatePath('/control-room');
  revalidatePath('/production');
}

function computeHoursWorked(startSmr: number | null, stopSmr: number | null): number | null {
  if (startSmr === null || stopSmr === null) return null;
  return Number((stopSmr - startSmr).toFixed(2));
}

async function deleteStaleDumperAssignments(
  serviceClient: ReturnType<typeof createServiceRoleClient>,
  activityId: string,
  desiredRows: readonly DumperAssignmentPatch[]
): Promise<void> {
  const { data: existingRows, error: selectErr } = await serviceClient
    .from('excavator_dumper_assignments')
    .select('id, dumper_machine_id, material_type')
    .eq('excavator_activity_id', activityId);
  if (selectErr) throw selectErr;

  const desiredKeys = new Set(
    desiredRows.map((row) => `${row.dumperMachineId}|${row.materialType}`)
  );
  const staleIds = (existingRows ?? [])
    .filter((row) => !desiredKeys.has(`${row.dumper_machine_id}|${row.material_type}`))
    .map((row) => row.id);
  if (staleIds.length === 0) return;

  const { error: deleteErr } = await serviceClient
    .from('excavator_dumper_assignments')
    .delete()
    .in('id', staleIds);
  if (deleteErr) throw deleteErr;
}

async function syncDumperAssignments(
  serviceClient: ReturnType<typeof createServiceRoleClient>,
  activityId: string | null,
  dumperAssignments: z.infer<typeof saveExcavatorShiftTelemetrySchema>['dumperAssignments']
): Promise<void> {
  if (!dumperAssignments || !activityId) return;

  const deduped = dedupeDumperAssignments(dumperAssignments);
  if (deduped.length === 0) {
    const { error: deleteErr } = await serviceClient
      .from('excavator_dumper_assignments')
      .delete()
      .eq('excavator_activity_id', activityId);
    if (deleteErr) throw deleteErr;
    return;
  }

  const { error: upsertErr } = await serviceClient.from('excavator_dumper_assignments').upsert(
    deduped.map((row) => ({
      excavator_activity_id: activityId,
      dumper_machine_id: row.dumperMachineId,
      material_type: row.materialType,
      total_loads: row.totalLoads,
      total_bcm: row.totalBcm,
    })),
    { onConflict: 'excavator_activity_id,dumper_machine_id,material_type' }
  );
  if (upsertErr) throw upsertErr;

  await deleteStaleDumperAssignments(serviceClient, activityId, deduped);
}

function collectDumperTelemetryRows(
  assignments: readonly DumperAssignmentPatch[] | undefined
): DumperAssignmentPatch[] {
  if (!assignments || assignments.length === 0) return [];
  const byDumper = new Map<string, DumperAssignmentPatch>();
  for (const row of assignments) {
    if (row.stopSmr != null || row.operatorId != null) {
      byDumper.set(row.dumperMachineId, row);
    }
  }
  return Array.from(byDumper.values());
}

function buildDumperOperationMutation(
  serviceClient: ReturnType<typeof createServiceRoleClient>,
  existingId: string | undefined,
  row: DumperAssignmentPatch,
  data: z.infer<typeof saveExcavatorShiftTelemetrySchema>
) {
  if (existingId) {
    return serviceClient
      .from('machine_operations')
      .update({
        end_smu: row.stopSmr ?? null,
        operator_id: row.operatorId ?? null,
        operator_name: row.operatorName ?? null,
        site_id: data.siteId ?? undefined,
        updated_at: new Date().toISOString(),
      })
      .eq('id', existingId)
      .eq('department_id', data.departmentId);
  }
  return serviceClient.from('machine_operations').insert({
    department_id: data.departmentId,
    machine_id: row.dumperMachineId,
    shift_date: data.loadDate,
    shift_type: data.shiftType,
    start_time: SHIFT_START_TIME_BY_TYPE[data.shiftType],
    end_smu: row.stopSmr ?? null,
    operator_id: row.operatorId ?? null,
    operator_name: row.operatorName ?? null,
    site_id: data.siteId ?? null,
    operational_status: 'ACTIVE',
  });
}

async function syncDumperOperations(
  serviceClient: ReturnType<typeof createServiceRoleClient>,
  data: z.infer<typeof saveExcavatorShiftTelemetrySchema>
): Promise<void> {
  const rows = collectDumperTelemetryRows(data.dumperAssignments);
  if (rows.length === 0) return;

  const { data: existingOps, error: selectErr } = await serviceClient
    .from('machine_operations')
    .select('id, machine_id')
    .eq('department_id', data.departmentId)
    .in(
      'machine_id',
      rows.map((r) => r.dumperMachineId)
    )
    .eq('shift_date', data.loadDate)
    .eq('shift_type', data.shiftType);
  if (selectErr) throw selectErr;

  const existingByMachine = new Map((existingOps ?? []).map((op) => [op.machine_id, op.id]));
  const results = await Promise.all(
    rows.map((row) =>
      buildDumperOperationMutation(
        serviceClient,
        existingByMachine.get(row.dumperMachineId),
        row,
        data
      )
    )
  );
  const firstError = results.find((res) => res.error)?.error;
  if (firstError) throw firstError;
}

async function syncDumperShiftData(
  serviceClient: ReturnType<typeof createServiceRoleClient>,
  activityId: string | null,
  data: z.infer<typeof saveExcavatorShiftTelemetrySchema>
): Promise<void> {
  await Promise.all([
    syncDumperAssignments(serviceClient, activityId, data.dumperAssignments),
    syncDumperOperations(serviceClient, data),
  ]);
}

function resolveActivityId(existingActivityId: string | null, actData: unknown): string | null {
  if (existingActivityId) return existingActivityId;
  if (actData && typeof actData === 'object' && 'id' in actData) {
    return String((actData as { id: string }).id);
  }
  return null;
}

/**
 * Persists excavator Start/Stop SMR (into `machine_operations`), assigned Operator,
 * and shift Comment (into `excavator_activity`) for the active shift.
 */
export async function saveExcavatorShiftTelemetry(
  rawInput: ExcavatorShiftTelemetryInput
): Promise<ExcavatorShiftTelemetryResult> {
  const principal = await getAuthenticatedEmployee();
  const { actorKey, employee } = assertExcavatorTelemetryAccess(principal, rawInput.departmentId);

  const parsed = saveExcavatorShiftTelemetrySchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? 'Invalid excavator telemetry input'
    );
  }

  const { allowed } = await excavatorTelemetryLimiter.check(actorKey);
  if (!allowed) {
    throw new RateLimitError('Too many excavator telemetry updates. Please wait a moment.');
  }

  const data = parsed.data;
  const normalizedComment = data.comment ? data.comment : null;
  const hoursWorked = computeHoursWorked(data.startSmr, data.stopSmr);

  const serviceClient = createServiceRoleClient();
  const { existingActivityId, existingActivitySiteId, existingOperationId, machineSiteId } =
    await fetchExistingShiftRows(serviceClient, data);
  const resolvedSiteId = data.siteId ?? existingActivitySiteId ?? machineSiteId;
  await assertSiteWritable(serviceClient, employee, resolvedSiteId);
  await assertDelayAwareSmrCap(serviceClient, existingOperationId, data.startSmr, data.stopSmr);

  const [actRes, opRes] = await Promise.all([
    buildActivityMutation(serviceClient, existingActivityId, data, normalizedComment),
    buildOperationMutation(serviceClient, existingOperationId, data),
  ]);
  if (actRes.error) throw actRes.error;
  if (opRes.error) throw opRes.error;

  const resolvedActivityId = resolveActivityId(existingActivityId, actRes.data);
  await syncDumperShiftData(serviceClient, resolvedActivityId, data);

  logger.info({
    event: 'excavator_shift_telemetry_saved',
    actorId: actorKey,
    excavatorId: data.excavatorId,
    loadDate: data.loadDate,
    shiftType: data.shiftType,
    mode: data.mode,
    startSmr: data.startSmr,
    stopSmr: data.stopSmr,
  });

  await invalidateExcavatorTelemetryCaches(data.departmentId);

  return {
    success: true,
    mode: data.mode,
    startSmr: data.startSmr,
    stopSmr: data.stopSmr,
    hoursWorked,
    operatorId: data.operatorId,
    operatorName: data.operatorName,
    comment: normalizedComment,
  };
}

const batchHydrateDraftItemSchema = z.object({
  excavatorId: z.string().uuid('Invalid excavator ID'),
  siteId: z.string().uuid('Invalid site ID').nullable(),
  blockMinedId: z.string().uuid('Invalid block ID').nullable(),
  materialType: z.string().trim().max(120).nullable(),
  operatorId: z.string().uuid('Invalid operator ID').nullable(),
  operatorName: z.string().trim().max(120).nullable(),
  startSmr: z.number().min(0).max(MAX_SMR_HOURS).nullable(),
  assignedTruckIds: z.array(z.string().uuid()).default([]),
});

const batchHydrateExcavatorShiftDraftsSchema = z.object({
  departmentId: z.string().uuid('Invalid department ID'),
  loadDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid shift date format'),
  shiftType: z.enum(['day', 'night']),
  drafts: z.array(batchHydrateDraftItemSchema).min(1).max(50),
});

export type BatchHydrateExcavatorShiftDraftsInput = z.input<
  typeof batchHydrateExcavatorShiftDraftsSchema
>;

async function insertHydratedTruckAssignments(
  serviceClient: ReturnType<typeof createServiceRoleClient>,
  activityId: string | undefined,
  materialType: string | null,
  assignedTruckIds: readonly string[]
): Promise<void> {
  const uniqueTruckIds = Array.from(new Set(assignedTruckIds));
  if (!activityId || uniqueTruckIds.length === 0) return;
  const baseCategory = parseExcavatorMaterial(materialType).category;
  const { error } = await serviceClient.from('excavator_dumper_assignments').upsert(
    uniqueTruckIds.map((dumperMachineId) => ({
      excavator_activity_id: activityId,
      dumper_machine_id: dumperMachineId,
      material_type: baseCategory,
      total_loads: 0,
      total_bcm: null,
    })),
    {
      onConflict: 'excavator_activity_id,dumper_machine_id,material_type',
      ignoreDuplicates: true,
    }
  );
  if (error) throw error;
}

async function upsertHydratedMachineOperation(
  serviceClient: ReturnType<typeof createServiceRoleClient>,
  data: z.infer<typeof batchHydrateExcavatorShiftDraftsSchema>,
  item: z.infer<typeof batchHydrateDraftItemSchema>
): Promise<void> {
  if (item.startSmr === null && item.operatorId === null) return;
  const { error } = await serviceClient.from('machine_operations').upsert(
    {
      department_id: data.departmentId,
      machine_id: item.excavatorId,
      shift_date: data.loadDate,
      shift_type: data.shiftType,
      start_time: SHIFT_START_TIME_BY_TYPE[data.shiftType],
      start_smu: item.startSmr,
      end_smu: null,
      operator_id: item.operatorId,
      operator_name: item.operatorName,
      site_id: item.siteId,
      operational_status: 'ACTIVE',
    },
    {
      onConflict: 'machine_id,shift_date,shift_type,start_time',
      ignoreDuplicates: true,
    }
  );
  if (error && error.code !== '23505') throw error;
}

async function hydrateSingleShiftDraft(
  serviceClient: ReturnType<typeof createServiceRoleClient>,
  data: z.infer<typeof batchHydrateExcavatorShiftDraftsSchema>,
  item: z.infer<typeof batchHydrateDraftItemSchema>
): Promise<boolean> {
  const { data: upsertedAct, error: actErr } = await serviceClient
    .from('excavator_activity')
    .upsert(
      {
        department_id: data.departmentId,
        machine_id: item.excavatorId,
        activity_date: data.loadDate,
        shift_type: data.shiftType,
        site_id: item.siteId,
        block_mined_id: item.blockMinedId,
        material_type: item.materialType ?? 'Waste',
        operator_id: item.operatorId,
        passes: 0,
        loads: 0,
      },
      {
        onConflict: 'machine_id,activity_date,shift_type',
        ignoreDuplicates: true,
      }
    )
    .select('id')
    .maybeSingle();

  if (actErr) throw actErr;
  if (!upsertedAct?.id) return false;

  await upsertHydratedMachineOperation(serviceClient, data, item);

  await insertHydratedTruckAssignments(
    serviceClient,
    upsertedAct.id,
    item.materialType,
    item.assignedTruckIds
  );
  return true;
}

async function resolveHydrationSiteIds(
  serviceClient: ReturnType<typeof createServiceRoleClient>,
  drafts: readonly z.infer<typeof batchHydrateDraftItemSchema>[]
): Promise<(string | null)[]> {
  const machineIds = Array.from(new Set(drafts.map((item) => item.excavatorId)));
  const { data, error } = await serviceClient
    .from('machines')
    .select('id, site_id')
    .in('id', machineIds);
  if (error) throw error;
  const siteByMachineId = new Map<string, string | null>(
    (data ?? []).map((row) => [row.id, row.site_id])
  );
  return drafts.map((item) => item.siteId ?? siteByMachineId.get(item.excavatorId) ?? null);
}

function dedupeHydrationDrafts(
  drafts: readonly z.infer<typeof batchHydrateDraftItemSchema>[]
): z.infer<typeof batchHydrateDraftItemSchema>[] {
  const seenExcavators = new Set<string>();
  return drafts.filter((item) => {
    if (seenExcavators.has(item.excavatorId)) return false;
    seenExcavators.add(item.excavatorId);
    return true;
  });
}

export async function batchHydrateExcavatorShiftDrafts(
  rawInput: BatchHydrateExcavatorShiftDraftsInput
): Promise<{ readonly success: true; readonly hydratedCount: number }> {
  const principal = await getAuthenticatedEmployee();
  const { actorKey, employee } = assertExcavatorTelemetryAccess(principal, rawInput.departmentId);

  const parsed = batchHydrateExcavatorShiftDraftsSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? 'Invalid batch hydration payload');
  }

  const { allowed } = await excavatorTelemetryLimiter.check(actorKey);
  if (!allowed) {
    throw new RateLimitError('Too many excavator telemetry updates. Please wait a moment.');
  }

  const data = parsed.data;
  const serviceClient = createServiceRoleClient();
  const uniqueDrafts = dedupeHydrationDrafts(data.drafts);
  const draftSiteIds = await resolveHydrationSiteIds(serviceClient, uniqueDrafts);
  // All-or-nothing: a batch touching any unauthorized site is rejected before writes begin.
  await assertSitesWritable(serviceClient, employee, draftSiteIds);

  let hydratedCount = 0;
  for (const item of uniqueDrafts) {
    const hydrated = await hydrateSingleShiftDraft(serviceClient, data, item);
    if (hydrated) hydratedCount += 1;
  }

  logger.info({
    event: 'excavator_shift_batch_hydrated',
    actorId: actorKey,
    departmentId: data.departmentId,
    loadDate: data.loadDate,
    shiftType: data.shiftType,
    hydratedCount,
  });

  await invalidateExcavatorTelemetryCaches(data.departmentId);

  return {
    success: true,
    hydratedCount,
  };
}

const relocateEquipmentToPlantSchema = z.object({
  departmentId: z.string().uuid(),
  machineIds: z.array(z.string().uuid()).min(1, 'Select at least one machine to relocate'),
  loadDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid load date'),
  shiftType: z.enum(['day', 'night']),
  equipmentCondition: z.enum(['non_functional_pit', 'degraded', 'critical_failure']),
  issueType: z.enum(['mechanical', 'electrical', 'hydraulic', 'structural', 'other']),
  severity: z.enum(['low', 'medium', 'high', 'critical']),
  failureDetails: z.string().trim().min(5, 'Failure details must be at least 5 characters'),
  diagnosticNotes: z.string().trim().max(1000).optional(),
  requiredRepairActions: z
    .string()
    .trim()
    .min(5, 'Required repair actions must be at least 5 characters'),
  transportLogistics: z.string().trim().min(3, 'Transport logistics are required'),
  safetyHandlingConfirmed: z
    .boolean()
    .refine((v) => v === true, 'Confirm safe handling and relocation procedures'),
});

export type RelocateEquipmentToPlantInput = z.infer<typeof relocateEquipmentToPlantSchema>;

export interface RelocateEquipmentToPlantResult {
  success: boolean;
  relocatedMachineIds: string[];
  plantDepartmentId: string;
  breakdownIds: string[];
  noteIds: string[];
}

async function resolvePlantDepartmentId(
  serviceClient: ReturnType<typeof createServiceRoleClient>
): Promise<string> {
  const { data, error } = await serviceClient
    .from('departments')
    .select('id')
    .eq('name', 'plant-processing')
    .maybeSingle();
  if (error) throw error;
  if (!data?.id) {
    throw new ValidationError('Plant Department (plant-processing) not found');
  }
  return data.id;
}

function buildRelocationNoteDescription(
  machineName: string,
  data: RelocateEquipmentToPlantInput
): string {
  const lines = [
    `[Plant Relocation & Maintenance Report] Machine: ${machineName}`,
    `Condition: ${data.equipmentCondition}`,
    `Operational Failure: ${data.failureDetails}`,
    `Transport Logistics: ${data.transportLogistics}`,
  ];
  if (data.diagnosticNotes) {
    lines.push(`Diagnostics: ${data.diagnosticNotes}`);
  }
  lines.push('Safe Handling Confirmed: Yes');
  return lines.join('\n');
}

async function relocateSingleMachineToPlant(params: {
  serviceClient: ReturnType<typeof createServiceRoleClient>;
  machine: { id: string; name: string; machine_type: string };
  plantDepartmentId: string;
  data: RelocateEquipmentToPlantInput;
  timeIn: string;
  employeeId: string;
}): Promise<{ breakdownId?: string; noteId?: string }> {
  const { serviceClient, machine, plantDepartmentId, data, timeIn, employeeId } = params;
  const { error: updateErr } = await serviceClient
    .from('machines')
    .update({ department_id: plantDepartmentId })
    .eq('id', machine.id);
  if (updateErr) throw updateErr;

  const { data: bd, error: bdErr } = await serviceClient
    .from('breakdowns')
    .insert({
      department_id: plantDepartmentId,
      machine_id: machine.id,
      fleet_id: machine.name,
      machine_name: machine.name,
      machine_type: machine.machine_type,
      date_in: data.loadDate,
      time_in: timeIn,
      reason: `${data.equipmentCondition}: ${data.failureDetails} (Logistics: ${data.transportLogistics})`,
      status: 'active',
      missing_book_in: false,
      shared_with_departments: ['control-room', 'engineering', 'plant-processing'],
      created_by: employeeId,
    })
    .select('id')
    .single();
  if (bdErr) throw bdErr;

  const { data: note, error: noteErr } = await serviceClient
    .from('engineering_notes')
    .insert({
      department_id: data.departmentId,
      note_date: data.loadDate,
      shift_type: data.shiftType,
      issue_type: data.issueType,
      severity: data.severity,
      machine_id: machine.id,
      description: buildRelocationNoteDescription(machine.name, data),
      action_taken: data.requiredRepairActions,
      requires_follow_up: true,
      status: 'open',
      created_by: employeeId,
    })
    .select('id')
    .single();
  if (noteErr) throw noteErr;

  return { breakdownId: bd?.id, noteId: note?.id };
}

async function fetchAndAuthorizeRelocationMachines(
  serviceClient: ReturnType<typeof createServiceRoleClient>,
  employee: Parameters<typeof assertSiteWritable>[1],
  machineIds: string[]
) {
  const { data: machines, error } = await serviceClient
    .from('machines')
    .select('id, name, machine_type, site_id, department_id')
    .in('id', machineIds);
  if (error) throw error;
  if (!machines || machines.length === 0) {
    throw new ValidationError('No matching machines found for relocation');
  }
  for (const machine of machines) {
    await assertSiteWritable(serviceClient, employee, machine.site_id);
  }
  return machines;
}

/**
 * Relocates non-pit equipment to the Plant Department, creates an active breakdown record,
 * and files a formal engineering maintenance report.
 */
export async function relocateEquipmentToPlantAndReport(
  rawInput: RelocateEquipmentToPlantInput
): Promise<RelocateEquipmentToPlantResult> {
  const principal = await getAuthenticatedEmployee();
  const { actorKey, employee } = assertExcavatorTelemetryAccess(principal, rawInput.departmentId);

  const parsed = relocateEquipmentToPlantSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? 'Invalid plant relocation report payload'
    );
  }

  const { allowed } = await excavatorTelemetryLimiter.check(actorKey);
  if (!allowed) throw new RateLimitError('Too many requests. Please wait a moment.');

  const data = parsed.data;
  const serviceClient = createServiceRoleClient();
  const plantDepartmentId = await resolvePlantDepartmentId(serviceClient);
  const machines = await fetchAndAuthorizeRelocationMachines(
    serviceClient,
    employee,
    data.machineIds
  );

  const now = new Date();
  const timeIn = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const relocatedMachineIds: string[] = [];
  const breakdownIds: string[] = [];
  const noteIds: string[] = [];

  for (const machine of machines) {
    const res = await relocateSingleMachineToPlant({
      serviceClient,
      machine,
      plantDepartmentId,
      data,
      timeIn,
      employeeId: employee.id,
    });
    relocatedMachineIds.push(machine.id);
    if (res.breakdownId) breakdownIds.push(res.breakdownId);
    if (res.noteId) noteIds.push(res.noteId);
  }

  logger.info({
    event: 'equipment_relocated_to_plant_with_report',
    actorId: actorKey,
    departmentId: data.departmentId,
    plantDepartmentId,
    relocatedMachineIds,
    breakdownIds,
    noteIds,
  });

  await invalidateExcavatorTelemetryCaches(data.departmentId);

  return { success: true, relocatedMachineIds, plantDepartmentId, breakdownIds, noteIds };
}
