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

import {
  bookOutCarryOverBreakdownSchema,
  createEngineeringNoteSchema,
  saveMachineOverviewRowSchema,
  updateEngineeringNoteStatusSchema,
} from '@repo/contract';
import {
  AuthError,
  DatabaseError,
  ForbiddenError,
  RateLimitError,
  ValidationError,
} from '@repo/errors';
import { FixedWindowStrategy, MemoryStore, RateLimiter, RedisStore } from '@repo/rate-limiter';
import { getRedisClient } from '@repo/redis';
import { type EmployeeSummary, getAuthenticatedEmployee } from '@repo/supabase';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { revalidatePath } from 'next/cache';
import { logAuditEvent } from '@/lib/audit';
import { updateTags } from '@/lib/server-cache';
import {
  computeMachineOverviewMetrics,
  computeNextShiftSlot,
  MAX_SHIFT_HOURS,
  OVERVIEW_DELAY_COLUMNS,
  type OverviewDelayHours,
  validateOverviewRowDelaysAndComment,
  validateSmrOdometerEntry,
} from '@/lib/shift-sheet-buckets';

const ENGINEERING_NOTES_RATE_LIMIT = 30;
const ENGINEERING_NOTES_WINDOW_MS = 60_000;
const ENGINEERING_NOTES_RATE_PREFIX = 'ratelimit:engineering_notes:';

const fallbackEngineeringNotesLimiter = new RateLimiter({
  store: new MemoryStore(),
  strategy: new FixedWindowStrategy(),
  limit: ENGINEERING_NOTES_RATE_LIMIT,
  windowMs: ENGINEERING_NOTES_WINDOW_MS,
  keyPrefix: ENGINEERING_NOTES_RATE_PREFIX,
});

async function checkEngineeringNotesRateLimit(userId: string): Promise<{ allowed: boolean }> {
  try {
    if (typeof getRedisClient === 'function') {
      const redis = await getRedisClient();
      if (redis?.isOpen) {
        const redisLimiter = new RateLimiter({
          store: new RedisStore(redis),
          strategy: new FixedWindowStrategy(),
          limit: ENGINEERING_NOTES_RATE_LIMIT,
          windowMs: ENGINEERING_NOTES_WINDOW_MS,
          keyPrefix: ENGINEERING_NOTES_RATE_PREFIX,
        });
        return await redisLimiter.check(userId);
      }
    }
  } catch {
    // Gracefully fall back to in-memory limiter if Redis is unavailable
  }
  return fallbackEngineeringNotesLimiter.check(userId);
}

function assertNonViewerEmployee(
  employee: EmployeeSummary | null,
  action: string
): asserts employee is EmployeeSummary {
  if (!employee || employee.role === 'viewer') {
    throw new ForbiddenError('Insufficient permissions for engineering notes operations', {
      context: { action, role: employee?.role ?? 'none' },
    });
  }
}

function assertDepartmentWriteAccess(
  employee: EmployeeSummary,
  targetDepartmentId: string,
  action: string
): void {
  if (employee.role === 'admin') {
    return;
  }
  const hasDept =
    employee.department_id === targetDepartmentId ||
    (Array.isArray(employee.accessible_departments) &&
      employee.accessible_departments.includes(targetDepartmentId)) ||
    (Array.isArray(employee.writable_departments) &&
      employee.writable_departments.includes(targetDepartmentId));

  if (!hasDept) {
    throw new ForbiddenError('You do not have write access to the requested department', {
      context: { action, role: employee.role, targetDepartmentId },
    });
  }
}

type ServerSupabase = Awaited<ReturnType<typeof createServerSupabaseClient>>;
type AuthenticatedPrincipal = NonNullable<Awaited<ReturnType<typeof getAuthenticatedEmployee>>>;
type VerifiedPrincipal = Omit<AuthenticatedPrincipal, 'employee'> & {
  employee: EmployeeSummary;
};
type CreateNoteInput = ReturnType<typeof createEngineeringNoteSchema.parse>;
type UpdateNoteStatusInput = ReturnType<typeof updateEngineeringNoteStatusSchema.parse>;
type SaveOverviewRowInput = ReturnType<typeof saveMachineOverviewRowSchema.parse>;

function verifyEngineeringPrincipal(
  principal: Awaited<ReturnType<typeof getAuthenticatedEmployee>>,
  action: string
): VerifiedPrincipal {
  if (!principal) {
    throw new AuthError('Unauthorized', { context: { action } });
  }
  assertNonViewerEmployee(principal.employee, action);
  return { ...principal, employee: principal.employee };
}

async function enforceEngineeringRateLimit(userId: string, action: string): Promise<void> {
  const { allowed } = await checkEngineeringNotesRateLimit(userId);
  if (!allowed) {
    throw new RateLimitError('Rate limit exceeded for engineering notes operations', {
      context: { action, userId },
    });
  }
}

async function revalidateEngineeringNoteViews(): Promise<void> {
  await updateTags(['table:engineering_notes']);
  revalidatePath('/engineering/engineering-notes');
  revalidatePath('/control-room/engineering-notes');
  revalidatePath('/engineering');
}

async function insertAndAuditNewEngineeringNote(
  supabase: ServerSupabase,
  employeeId: string,
  note: CreateNoteInput
): Promise<string | null> {
  const { data: inserted, error } = await supabase
    .from('engineering_notes')
    .insert({
      department_id: note.department_id,
      note_date: note.note_date,
      shift_type: note.shift_type,
      issue_type: note.issue_type,
      severity: note.severity,
      machine_id: note.machine_id,
      description: note.description.trim(),
      action_taken: (note.action_taken ?? '').trim(),
      requires_follow_up: note.requires_follow_up,
      status: note.status,
      created_by: employeeId,
    })
    .select('id')
    .single();

  if (error) {
    throw new DatabaseError('Failed to create engineering note', {
      operation: 'insert',
      table: 'engineering_notes',
      context: { error: error.message },
    });
  }

  await logAuditEvent({
    action: 'insert',
    tableName: 'engineering_notes',
    recordId: inserted?.id,
    newData: {
      department_id: note.department_id,
      note_date: note.note_date,
      shift_type: note.shift_type,
      issue_type: note.issue_type,
      severity: note.severity,
      machine_id: note.machine_id,
      status: note.status,
      requires_follow_up: note.requires_follow_up,
    },
    departmentId: note.department_id,
  });
  return inserted?.id ?? null;
}

export async function createEngineeringNote(payload: unknown) {
  const supabase = await createServerSupabaseClient();
  const rawPrincipal = await getAuthenticatedEmployee(supabase);
  const principal = verifyEngineeringPrincipal(rawPrincipal, 'createEngineeringNote');

  const parsed = createEngineeringNoteSchema.safeParse(payload);
  if (!parsed.success) {
    throw new ValidationError('Invalid engineering note payload', {
      context: {
        action: 'createEngineeringNote',
        issues: parsed.error.issues.map((issue) => issue.path.join('.')).join(', '),
      },
    });
  }

  const note = parsed.data;
  assertDepartmentWriteAccess(principal.employee, note.department_id, 'createEngineeringNote');
  await enforceEngineeringRateLimit(principal.user.id, 'createEngineeringNote');

  const noteId = await insertAndAuditNewEngineeringNote(supabase, principal.employee.id, note);
  await revalidateEngineeringNoteViews();
  return { success: true as const, id: noteId };
}

function buildStatusUpdatePayload(input: UpdateNoteStatusInput, existingFollowUp: boolean) {
  const isTerminal = input.status === 'resolved' || input.status === 'closed';
  const requiresFollowUp =
    input.requiresFollowUp !== undefined ? input.requiresFollowUp : !isTerminal && existingFollowUp;
  const updatePayload: {
    status: 'open' | 'in_progress' | 'resolved' | 'closed';
    resolved_at: string | null;
    requires_follow_up: boolean;
    action_taken?: string;
  } = {
    status: input.status,
    resolved_at: isTerminal ? new Date().toISOString() : null,
    requires_follow_up: requiresFollowUp,
  };
  if (input.actionTaken !== undefined) {
    updatePayload.action_taken = input.actionTaken.trim();
  }
  return updatePayload;
}

async function fetchAuthorizedNoteForUpdate(
  supabase: ServerSupabase,
  employee: EmployeeSummary,
  noteId: string
) {
  const { data: existing, error: fetchError } = await supabase
    .from('engineering_notes')
    .select('id, department_id, status, action_taken, requires_follow_up')
    .eq('id', noteId)
    .single();

  if (fetchError || !existing) {
    throw new DatabaseError('Engineering note not found or inaccessible', {
      operation: 'select',
      table: 'engineering_notes',
      context: { error: fetchError?.message ?? 'Not found', noteId },
    });
  }
  assertDepartmentWriteAccess(employee, existing.department_id, 'updateEngineeringNoteStatus');
  return existing;
}

export async function updateEngineeringNoteStatus(payload: unknown) {
  const supabase = await createServerSupabaseClient();
  const rawPrincipal = await getAuthenticatedEmployee(supabase);
  const principal = verifyEngineeringPrincipal(rawPrincipal, 'updateEngineeringNoteStatus');

  const parsed = updateEngineeringNoteStatusSchema.safeParse(payload);
  if (!parsed.success) {
    throw new ValidationError('Invalid engineering note status payload', {
      context: {
        action: 'updateEngineeringNoteStatus',
        issues: parsed.error.issues.map((issue) => issue.path.join('.')).join(', '),
      },
    });
  }

  const input = parsed.data;
  await enforceEngineeringRateLimit(principal.user.id, 'updateEngineeringNoteStatus');
  const existing = await fetchAuthorizedNoteForUpdate(supabase, principal.employee, input.noteId);

  const updatePayload = buildStatusUpdatePayload(input, existing.requires_follow_up);
  const { error: updateError } = await supabase
    .from('engineering_notes')
    .update(updatePayload)
    .eq('id', input.noteId);

  if (updateError) {
    throw new DatabaseError('Failed to update engineering note status', {
      operation: 'update',
      table: 'engineering_notes',
      context: { error: updateError.message, noteId: input.noteId },
    });
  }

  await logAuditEvent({
    action: 'update',
    tableName: 'engineering_notes',
    recordId: input.noteId,
    oldData: {
      status: existing.status,
      action_taken: existing.action_taken,
      requires_follow_up: existing.requires_follow_up,
    },
    newData: updatePayload,
    departmentId: existing.department_id,
  });

  await revalidateEngineeringNoteViews();
  return { success: true as const, id: input.noteId, status: input.status };
}

function validateOverviewBusinessRules(row: SaveOverviewRowInput) {
  if (row.stopSmr < row.startSmr) {
    throw new ValidationError('Stop SMR cannot be less than Start SMR', {
      context: { machineId: row.machineId, startSmr: row.startSmr, stopSmr: row.stopSmr },
    });
  }
  const rawWorkedHours = Number((row.stopSmr - row.startSmr).toFixed(2));
  const metrics = computeMachineOverviewMetrics(
    row.startSmr,
    row.stopSmr,
    row.delays as OverviewDelayHours,
    MAX_SHIFT_HOURS
  );
  if (rawWorkedHours > MAX_SHIFT_HOURS + 0.001) {
    throw new ValidationError(
      `Total SMR worked (${rawWorkedHours.toFixed(1)}h) cannot exceed ${MAX_SHIFT_HOURS} hours per shift`,
      {
        context: {
          machineId: row.machineId,
          workedHours: rawWorkedHours,
          maxShiftHours: MAX_SHIFT_HOURS,
        },
      }
    );
  }
  if (rawWorkedHours + metrics.totalDelayHours > MAX_SHIFT_HOURS + 0.01) {
    throw new ValidationError(
      `Combined SMR worked (${rawWorkedHours.toFixed(1)}h) and delays (${metrics.totalDelayHours.toFixed(1)}h) cannot exceed ${MAX_SHIFT_HOURS} hours per shift`,
      {
        context: {
          machineId: row.machineId,
          workedHours: rawWorkedHours,
          totalDelayHours: metrics.totalDelayHours,
          maxShiftHours: MAX_SHIFT_HOURS,
        },
      }
    );
  }
  const commentCheck = validateOverviewRowDelaysAndComment(
    row.delays as OverviewDelayHours,
    row.comment
  );
  if (!commentCheck.valid) {
    throw new ValidationError(
      commentCheck.error ?? 'A matching comment is required when any delay is recorded',
      { context: { machineId: row.machineId, activeDelays: commentCheck.activeDelayLabels } }
    );
  }
  return commentCheck;
}

async function verifyPreviousClosingSmrAndOdometer(
  supabase: ServerSupabase,
  row: SaveOverviewRowInput
): Promise<void> {
  const { data: prevOpRow } = await supabase
    .from('machine_operations')
    .select('end_smu')
    .eq('machine_id', row.machineId)
    .lt('shift_date', row.shiftDate)
    .not('end_smu', 'is', null)
    .order('shift_date', { ascending: false })
    .order('end_smu', { ascending: false })
    .limit(1)
    .maybeSingle();

  const previousClosingSmr =
    prevOpRow?.end_smu !== null && prevOpRow?.end_smu !== undefined
      ? Number(prevOpRow.end_smu)
      : null;

  if (previousClosingSmr !== null && Math.abs(row.startSmr - previousClosingSmr) > 0.01) {
    throw new ValidationError('Start SMR is immutable and must match previous shift closing SMR.', {
      context: { machineId: row.machineId, startSmr: row.startSmr, previousClosingSmr },
    });
  }

  const smrCheck = validateSmrOdometerEntry({
    startSmr: row.startSmr,
    stopSmr: row.stopSmr,
    minAllowedStartSmr: previousClosingSmr,
    maxAllowedShiftHours: MAX_SHIFT_HOURS,
  });
  if (!smrCheck.valid) {
    throw new ValidationError(smrCheck.error ?? 'Invalid SMR odometer hours for machine shift', {
      context: {
        machineId: row.machineId,
        startSmr: row.startSmr,
        stopSmr: row.stopSmr,
        previousClosingSmr,
      },
    });
  }
}

async function upsertOverviewMachineOperation(
  supabase: ServerSupabase,
  row: SaveOverviewRowInput
): Promise<{ machineOperationId: string; isExisting: boolean }> {
  const { data: existingOps, error: findOpErr } = await supabase
    .from('machine_operations')
    .select('id')
    .eq('department_id', row.departmentId)
    .eq('machine_id', row.machineId)
    .eq('shift_date', row.shiftDate)
    .eq('shift_type', row.shiftType)
    .order('created_at', { ascending: false })
    .limit(1);

  if (findOpErr) {
    throw new DatabaseError('Failed to query machine operation', {
      operation: 'select',
      table: 'machine_operations',
      context: { error: findOpErr.message },
    });
  }

  const operationalStatus = row.endsOnBreakdown ? 'BREAKDOWN' : 'ACTIVE';
  const existingId = existingOps?.[0]?.id ?? null;

  if (existingId) {
    const { error: updateOpErr } = await supabase
      .from('machine_operations')
      .update({
        start_smu: row.startSmr,
        end_smu: row.stopSmr,
        operator_id: row.operatorId ?? null,
        operational_status: operationalStatus,
      })
      .eq('id', existingId);
    if (updateOpErr) {
      throw new DatabaseError('Failed to update machine operation SMR', {
        operation: 'update',
        table: 'machine_operations',
        context: { error: updateOpErr.message },
      });
    }
    return { machineOperationId: existingId, isExisting: true };
  }

  const defaultStartTime = row.shiftType === 'day' ? '06:00' : '18:00';
  const { data: insertedOp, error: insertOpErr } = await supabase
    .from('machine_operations')
    .insert({
      department_id: row.departmentId,
      machine_id: row.machineId,
      operator_id: row.operatorId ?? null,
      site_id: row.siteId ?? null,
      shift_date: row.shiftDate,
      shift_type: row.shiftType,
      start_time: defaultStartTime,
      start_smu: row.startSmr,
      end_smu: row.stopSmr,
      operational_status: operationalStatus,
    })
    .select('id')
    .single();

  if (insertOpErr || !insertedOp) {
    throw new DatabaseError('Failed to create machine operation record', {
      operation: 'insert',
      table: 'machine_operations',
      context: { error: insertOpErr?.message ?? 'Unknown error' },
    });
  }
  return { machineOperationId: insertedOp.id, isExisting: false };
}

async function loadDelayCategoryIdMap(supabase: ServerSupabase): Promise<Map<string, string>> {
  const categoryNames = OVERVIEW_DELAY_COLUMNS.map((c) => c.categoryName);
  const { data: existingCategories } = await supabase
    .from('delay_categories')
    .select('id, name')
    .in('name', categoryNames);

  const map = new Map<string, string>();
  for (const cat of existingCategories ?? []) {
    map.set(cat.name, cat.id);
  }
  return map;
}

async function supersedeAndInsertOverviewDelays(params: {
  supabase: ServerSupabase;
  row: SaveOverviewRowInput;
  machineOperationId: string;
  categoryIdByName: ReadonlyMap<string, string>;
  actorEmployeeId: string;
  canCommitDelays: boolean;
  nowIso: string;
}): Promise<number> {
  const { supabase, row, machineOperationId, actorEmployeeId, canCommitDelays, nowIso } = params;
  let softDeleteQuery = supabase
    .from('delay_entries')
    .update({
      deleted_at: nowIso,
      deleted_by: actorEmployeeId,
      deleted_reason: 'Superseded by machine overview shift update',
    })
    .eq('machine_operation_id', machineOperationId)
    .is('deleted_at', null);

  if (!canCommitDelays) {
    softDeleteQuery = softDeleteQuery.eq('status', 'draft');
  }
  const { error: softDeleteErr } = await softDeleteQuery;
  if (softDeleteErr) {
    throw new DatabaseError('Failed to supersede previous delay entries', {
      operation: 'update',
      table: 'delay_entries',
      context: { error: softDeleteErr.message },
    });
  }

  const entriesToInsert = buildOverviewDelayEntryRows(
    row,
    machineOperationId,
    params.categoryIdByName,
    actorEmployeeId
  );
  if (entriesToInsert.length > 0) {
    await insertAndCommitDelayRows(
      supabase,
      entriesToInsert,
      actorEmployeeId,
      canCommitDelays,
      nowIso
    );
  }
  return entriesToInsert.length;
}

function buildOverviewDelayEntryRows(
  row: SaveOverviewRowInput,
  machineOperationId: string,
  categoryIdByName: ReadonlyMap<string, string>,
  actorEmployeeId: string
) {
  const shiftStartHour = row.shiftType === 'day' ? '06:00:00' : '18:00:00';
  // PostgreSQL validate_delay_entry_time() evaluates `mo.shift_date::date + mo.start_time` in UTC
  const baseStartIso = `${row.shiftDate}T${shiftStartHour}Z`;
  const trimmedComment = row.comment.trim();
  const startMs = new Date(baseStartIso).getTime();

  return OVERVIEW_DELAY_COLUMNS.map((col) => {
    const duration = Number(row.delays[col.key] ?? 0);
    const catId = categoryIdByName.get(col.categoryName);
    if (!catId || duration <= 0) return null;
    const endIso = new Date(startMs + Math.round(duration * 3_600_000)).toISOString();
    return {
      machine_operation_id: machineOperationId,
      delay_category_id: catId,
      delay_start_time: new Date(startMs).toISOString(),
      delay_end_time: endIso,
      is_manual_override: true,
      manual_duration_hours: duration,
      description: trimmedComment,
      status: 'draft' as const,
      created_by: actorEmployeeId,
    };
  }).filter((item): item is NonNullable<typeof item> => item !== null);
}

async function insertAndCommitDelayRows(
  supabase: ServerSupabase,
  entriesToInsert: ReturnType<typeof buildOverviewDelayEntryRows>,
  actorEmployeeId: string,
  canCommitDelays: boolean,
  nowIso: string
): Promise<void> {
  const { data: insertedDelays, error: delayInsertErr } = await supabase
    .from('delay_entries')
    .insert(entriesToInsert)
    .select('id');

  if (delayInsertErr) {
    throw new DatabaseError('Failed to save machine delay entries', {
      operation: 'insert',
      table: 'delay_entries',
      context: { error: delayInsertErr.message },
    });
  }

  if (canCommitDelays && insertedDelays && insertedDelays.length > 0) {
    const insertedIds = insertedDelays.map((entry) => entry.id);
    const { error: commitErr } = await supabase
      .from('delay_entries')
      .update({ status: 'committed', committed_at: nowIso, committed_by: actorEmployeeId })
      .in('id', insertedIds);

    if (commitErr) {
      throw new DatabaseError('Failed to commit machine delay entries', {
        operation: 'update',
        table: 'delay_entries',
        context: { error: commitErr.message },
      });
    }
  }
}

async function upsertActiveBreakdownRecord(
  supabase: ServerSupabase,
  authUserId: string,
  row: SaveOverviewRowInput,
  trimmedComment: string
): Promise<void> {
  const fleetKeys = [row.serialNumber, row.machineName, row.machineId].filter((v): v is string =>
    Boolean(v?.trim())
  );
  const { data: activeBds } = await supabase
    .from('breakdowns')
    .select('id, reason')
    .in('fleet_id', fleetKeys)
    .eq('status', 'active')
    .is('deleted_at', null)
    .limit(1);

  const carryOverHours = row.delays.breakdown > 0 ? row.delays.breakdown : MAX_SHIFT_HOURS;
  const breakdownReason = `${trimmedComment || 'Machine on breakdown'} [Shift Delay: ${carryOverHours.toFixed(1)}h]`;

  if (activeBds && activeBds.length > 0) {
    await supabase
      .from('breakdowns')
      .update({ reason: breakdownReason })
      .eq('id', activeBds[0]!.id);
    return;
  }

  await supabase.from('breakdowns').insert({
    department_id: row.departmentId,
    machine_id: row.machineId,
    fleet_id: row.serialNumber || row.machineName,
    machine_name: row.machineName,
    machine_type: row.machineType,
    reason: breakdownReason,
    date_in: row.shiftDate,
    time_in: new Date().toTimeString().slice(0, 8),
    status: 'active',
    shared_with_departments: ['control-room', 'engineering'],
    created_by: authUserId,
  });
}

async function upsertNextShiftBreakdownOp(
  supabase: ServerSupabase,
  row: SaveOverviewRowInput,
  nextShift: { shiftDate: string; shiftType: 'day' | 'night'; startTime: string }
): Promise<string | null> {
  const { data: existingNextOps } = await supabase
    .from('machine_operations')
    .select('id')
    .eq('department_id', row.departmentId)
    .eq('machine_id', row.machineId)
    .eq('shift_date', nextShift.shiftDate)
    .eq('shift_type', nextShift.shiftType)
    .order('created_at', { ascending: false })
    .limit(1);

  const existingId = existingNextOps?.[0]?.id ?? null;
  if (existingId) {
    await supabase
      .from('machine_operations')
      .update({
        start_smu: row.stopSmr,
        end_smu: row.stopSmr,
        operational_status: 'BREAKDOWN',
      })
      .eq('id', existingId);
    return existingId;
  }

  const { data: insertedNextOp } = await supabase
    .from('machine_operations')
    .insert({
      department_id: row.departmentId,
      machine_id: row.machineId,
      operator_id: row.operatorId ?? null,
      site_id: row.siteId ?? null,
      shift_date: nextShift.shiftDate,
      shift_type: nextShift.shiftType,
      start_time: nextShift.startTime,
      start_smu: row.stopSmr,
      end_smu: row.stopSmr,
      operational_status: 'BREAKDOWN',
    })
    .select('id')
    .single();
  return insertedNextOp?.id ?? null;
}

async function carryOverBreakdownToNextShift(params: {
  supabase: ServerSupabase;
  row: SaveOverviewRowInput;
  categoryIdByName: ReadonlyMap<string, string>;
  actorEmployeeId: string;
  canCommitDelays: boolean;
  nowIso: string;
  trimmedComment: string;
}): Promise<void> {
  const { supabase, row, actorEmployeeId, canCommitDelays, nowIso, trimmedComment } = params;
  const nextShift = computeNextShiftSlot(row.shiftDate, row.shiftType);
  const nextOpId = await upsertNextShiftBreakdownOp(supabase, row, nextShift);
  const breakdownCatId = params.categoryIdByName.get('Breakdown');
  if (!nextOpId || !breakdownCatId) return;

  const { data: existingNextDelays } = await supabase
    .from('delay_entries')
    .select('id')
    .eq('machine_operation_id', nextOpId)
    .is('deleted_at', null)
    .limit(1);
  if (existingNextDelays && existingNextDelays.length > 0) return;

  const nextBaseStartIso = `${nextShift.shiftDate}T${nextShift.startTime}:00Z`;
  const nextStartMs = new Date(nextBaseStartIso).getTime();
  const nextEndIso = new Date(nextStartMs + Math.round(MAX_SHIFT_HOURS * 3_600_000)).toISOString();
  const { data: nextDelayInserted } = await supabase
    .from('delay_entries')
    .insert({
      machine_operation_id: nextOpId,
      delay_category_id: breakdownCatId,
      delay_start_time: new Date(nextStartMs).toISOString(),
      delay_end_time: nextEndIso,
      is_manual_override: true,
      manual_duration_hours: MAX_SHIFT_HOURS,
      description: `[Carry-Over Breakdown] ${trimmedComment || 'Machine carried over on breakdown from previous shift'}`,
      status: 'draft' as const,
      created_by: actorEmployeeId,
    })
    .select('id')
    .single();

  if (canCommitDelays && nextDelayInserted?.id) {
    await supabase
      .from('delay_entries')
      .update({ status: 'committed', committed_at: nowIso, committed_by: actorEmployeeId })
      .eq('id', nextDelayInserted.id);
  }
}

async function syncOverviewBreakdownAndNotes(params: {
  supabase: ServerSupabase;
  principal: VerifiedPrincipal;
  row: SaveOverviewRowInput;
  categoryIdByName: ReadonlyMap<string, string>;
  commentCheck: ReturnType<typeof validateOverviewBusinessRules>;
  canCommitDelays: boolean;
  nowIso: string;
}): Promise<void> {
  const { supabase, principal, row, commentCheck } = params;
  const trimmedComment = row.comment.trim();
  const actorEmployeeId = principal.employee.id;

  if (row.endsOnBreakdown || row.delays.breakdown > 0) {
    await upsertActiveBreakdownRecord(supabase, principal.user.id, row, trimmedComment);
    if (row.endsOnBreakdown) {
      await carryOverBreakdownToNextShift({
        supabase,
        row,
        categoryIdByName: params.categoryIdByName,
        actorEmployeeId,
        canCommitDelays: params.canCommitDelays,
        nowIso: params.nowIso,
        trimmedComment,
      });
    }
  }

  if (trimmedComment.length > 0 && commentCheck.hasNonStandardDelay) {
    await supabase.from('engineering_notes').insert({
      department_id: row.departmentId,
      note_date: row.shiftDate,
      shift_type: row.shiftType,
      issue_type: row.delays.breakdown > 0 ? 'mechanical' : 'other',
      severity: row.endsOnBreakdown || row.delays.breakdown > 0 ? 'high' : 'low',
      machine_id: row.machineId,
      description: `[Overview Ledger · ${row.machineName}] ${trimmedComment}`,
      action_taken: `Delays: ${commentCheck.activeDelayLabels.join(', ')}`,
      requires_follow_up: row.endsOnBreakdown,
      status: 'open',
      created_by: actorEmployeeId,
    });
  }
}

async function auditAndRevalidateMachineOverview(params: {
  row: SaveOverviewRowInput;
  machineOperationId: string;
  isExisting: boolean;
  delayCount: number;
}): Promise<void> {
  const { row } = params;
  await logAuditEvent({
    action: params.isExisting ? 'update' : 'insert',
    tableName: 'machine_operations',
    recordId: params.machineOperationId ?? undefined,
    newData: {
      departmentId: row.departmentId,
      machineId: row.machineId,
      shiftDate: row.shiftDate,
      shiftType: row.shiftType,
      startSmr: row.startSmr,
      stopSmr: row.stopSmr,
      endsOnBreakdown: row.endsOnBreakdown,
      delayCount: params.delayCount,
    },
    departmentId: row.departmentId,
  });

  await updateTags([
    'table:machine_operations',
    'table:delay_entries',
    'table:breakdowns',
    'table:engineering_notes',
  ]);
  revalidatePath('/control-room/engineering-notes');
  revalidatePath('/control-room/machine-operations');
  revalidatePath('/control-room');
  revalidatePath('/engineering/engineering-notes');
  revalidatePath('/engineering/breakdowns');
}

export async function saveMachineOverviewRow(payload: unknown) {
  const supabase = await createServerSupabaseClient();
  const rawPrincipal = await getAuthenticatedEmployee(supabase);
  const principal = verifyEngineeringPrincipal(rawPrincipal, 'saveMachineOverviewRow');

  const parsed = saveMachineOverviewRowSchema.safeParse(payload);
  if (!parsed.success) {
    throw new ValidationError('Invalid machine overview payload', {
      context: {
        action: 'saveMachineOverviewRow',
        issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      },
    });
  }

  const row = parsed.data;
  assertDepartmentWriteAccess(principal.employee, row.departmentId, 'saveMachineOverviewRow');
  const commentCheck = validateOverviewBusinessRules(row);
  await enforceEngineeringRateLimit(principal.user.id, 'saveMachineOverviewRow');
  await verifyPreviousClosingSmrAndOdometer(supabase, row);

  const { machineOperationId, isExisting } = await upsertOverviewMachineOperation(supabase, row);
  const categoryIdByName = await loadDelayCategoryIdMap(supabase);
  const nowIso = new Date().toISOString();
  const canCommitDelays =
    principal.employee.role === 'admin' || principal.employee.role === 'supervisor';

  const delayCount = await supersedeAndInsertOverviewDelays({
    supabase,
    row,
    machineOperationId,
    categoryIdByName,
    actorEmployeeId: principal.employee.id,
    canCommitDelays,
    nowIso,
  });

  await syncOverviewBreakdownAndNotes({
    supabase,
    principal,
    row,
    categoryIdByName,
    commentCheck,
    canCommitDelays,
    nowIso,
  });

  await auditAndRevalidateMachineOverview({
    row,
    machineOperationId,
    isExisting,
    delayCount,
  });

  return { success: true as const, machineOperationId };
}

async function auditAndRevalidateBreakdownBookOut(params: {
  departmentId: string;
  machineId: string;
  fleetKeys: string[];
  shiftDate: string;
  nowTime: string;
  resolvedRepairNotes: string;
}): Promise<void> {
  await logAuditEvent({
    action: 'update',
    tableName: 'breakdowns',
    newData: {
      departmentId: params.departmentId,
      machineId: params.machineId,
      fleetKeys: params.fleetKeys,
      status: 'completed',
      date_out: params.shiftDate,
      time_out: params.nowTime,
      repair_notes: params.resolvedRepairNotes,
    },
    departmentId: params.departmentId,
  });

  await updateTags(['table:breakdowns', 'table:engineering_notes']);
  revalidatePath('/control-room/engineering-notes');
  revalidatePath('/control-room/machine-operations');
  revalidatePath('/control-room');
  revalidatePath('/engineering/breakdowns');
}

export async function bookOutMachineCarryOverBreakdown(payload: unknown) {
  const supabase = await createServerSupabaseClient();
  const rawPrincipal = await getAuthenticatedEmployee(supabase);
  const principal = verifyEngineeringPrincipal(rawPrincipal, 'bookOutMachineCarryOverBreakdown');

  const parsed = bookOutCarryOverBreakdownSchema.safeParse(payload);
  if (!parsed.success) {
    throw new ValidationError('Invalid breakdown book-out payload', {
      context: { issues: parsed.error.issues },
    });
  }

  const { departmentId, machineId, machineName, serialNumber, shiftDate, repairNotes } =
    parsed.data;
  assertDepartmentWriteAccess(principal.employee, departmentId, 'bookOutMachineCarryOverBreakdown');
  await enforceEngineeringRateLimit(principal.user.id, 'bookOutMachineCarryOverBreakdown');

  const fleetKeys = [serialNumber, machineName, machineId].filter((v): v is string =>
    Boolean(v?.trim())
  );
  const nowTime = new Date().toTimeString().slice(0, 8);
  const resolvedRepairNotes =
    repairNotes?.trim() || 'Booked out from Control Room Engineering Overview';

  const { error } = await supabase
    .from('breakdowns')
    .update({
      status: 'completed',
      date_out: shiftDate,
      time_out: nowTime,
      repair_notes: resolvedRepairNotes,
      completed_by: principal.employee.id,
    })
    .in('fleet_id', fleetKeys)
    .eq('status', 'active')
    .is('deleted_at', null);

  if (error) {
    throw new DatabaseError('Failed to book out breakdown', {
      operation: 'update',
      table: 'breakdowns',
      context: { error: error.message },
    });
  }

  await auditAndRevalidateBreakdownBookOut({
    departmentId,
    machineId,
    fleetKeys,
    shiftDate,
    nowTime,
    resolvedRepairNotes,
  });
  return { success: true as const };
}
