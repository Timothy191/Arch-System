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

export async function createEngineeringNote(payload: unknown) {
  // Step 1: Authenticate
  const supabase = await createServerSupabaseClient();
  const principal = await getAuthenticatedEmployee(supabase);
  if (!principal) {
    throw new AuthError('Unauthorized', {
      context: { action: 'createEngineeringNote' },
    });
  }

  // Step 2: Authorize (role check before validation, department UUID check immediately after)
  assertNonViewerEmployee(principal.employee, 'createEngineeringNote');

  // Step 3: Validate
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

  // Step 4: Rate-limit
  const { allowed } = await checkEngineeringNotesRateLimit(principal.user.id);
  if (!allowed) {
    throw new RateLimitError('Rate limit exceeded for engineering notes', {
      context: { action: 'createEngineeringNote', userId: principal.user.id },
    });
  }

  // Step 5: Execute (coerce null/undefined action_taken to '' for prod backward compatibility)
  const safeActionTaken = (note.action_taken ?? '').trim();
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
      action_taken: safeActionTaken,
      requires_follow_up: note.requires_follow_up,
      status: note.status,
      created_by: principal.employee.id,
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

  // Step 6: Audit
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

  // Step 7: Invalidate
  await updateTags(['table:engineering_notes']);
  revalidatePath('/engineering/engineering-notes');
  revalidatePath('/control-room/engineering-notes');
  revalidatePath('/engineering');

  // Step 8: Return
  return { success: true as const, id: inserted?.id ?? null };
}

export async function updateEngineeringNoteStatus(payload: unknown) {
  // Step 1: Authenticate
  const supabase = await createServerSupabaseClient();
  const principal = await getAuthenticatedEmployee(supabase);
  if (!principal) {
    throw new AuthError('Unauthorized', {
      context: { action: 'updateEngineeringNoteStatus' },
    });
  }

  // Step 2: Authorize
  assertNonViewerEmployee(principal.employee, 'updateEngineeringNoteStatus');

  // Step 3: Validate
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

  // Step 4: Rate-limit
  const { allowed } = await checkEngineeringNotesRateLimit(principal.user.id);
  if (!allowed) {
    throw new RateLimitError('Rate limit exceeded for engineering note status updates', {
      context: { action: 'updateEngineeringNoteStatus', userId: principal.user.id },
    });
  }

  // Step 5: Execute (verify department ownership under caller RLS)
  const { data: existing, error: fetchError } = await supabase
    .from('engineering_notes')
    .select('id, department_id, status, action_taken, requires_follow_up')
    .eq('id', input.noteId)
    .single();

  if (fetchError || !existing) {
    throw new DatabaseError('Engineering note not found or inaccessible', {
      operation: 'select',
      table: 'engineering_notes',
      context: { error: fetchError?.message ?? 'Not found', noteId: input.noteId },
    });
  }

  assertDepartmentWriteAccess(
    principal.employee,
    existing.department_id,
    'updateEngineeringNoteStatus'
  );

  const isTerminal = input.status === 'resolved' || input.status === 'closed';
  const updatePayload: {
    status: 'open' | 'in_progress' | 'resolved' | 'closed';
    resolved_at: string | null;
    requires_follow_up: boolean;
    action_taken?: string;
  } = {
    status: input.status,
    resolved_at: isTerminal ? new Date().toISOString() : null,
    requires_follow_up:
      input.requiresFollowUp !== undefined
        ? input.requiresFollowUp
        : isTerminal
          ? false
          : existing.requires_follow_up,
  };

  if (input.actionTaken !== undefined) {
    updatePayload.action_taken = input.actionTaken.trim();
  }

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

  // Step 6: Audit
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

  // Step 7: Invalidate
  await updateTags(['table:engineering_notes']);
  revalidatePath('/engineering/engineering-notes');
  revalidatePath('/control-room/engineering-notes');
  revalidatePath('/engineering');

  // Step 8: Return
  return { success: true as const, id: input.noteId, status: input.status };
}

export async function saveMachineOverviewRow(payload: unknown) {
  // Step 1: Authenticate
  const supabase = await createServerSupabaseClient();
  const principal = await getAuthenticatedEmployee(supabase);
  if (!principal) {
    throw new AuthError('Unauthorized', {
      context: { action: 'saveMachineOverviewRow' },
    });
  }

  // Step 2: Authorize
  assertNonViewerEmployee(principal.employee, 'saveMachineOverviewRow');

  // Step 3: Validate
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
      {
        context: {
          machineId: row.machineId,
          activeDelays: commentCheck.activeDelayLabels,
        },
      }
    );
  }

  // Step 4: Rate-limit
  const { allowed } = await checkEngineeringNotesRateLimit(principal.user.id);
  if (!allowed) {
    throw new RateLimitError('Rate limit exceeded for machine overview saves', {
      context: { action: 'saveMachineOverviewRow', userId: principal.user.id },
    });
  }

  // Step 5: Execute strictly under caller RLS (zero service-role bypass, zero hard DELETE)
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
      context: {
        machineId: row.machineId,
        startSmr: row.startSmr,
        previousClosingSmr,
      },
    });
  }

  const smrOdometerCheck = validateSmrOdometerEntry({
    startSmr: row.startSmr,
    stopSmr: row.stopSmr,
    minAllowedStartSmr: previousClosingSmr,
    maxAllowedShiftHours: MAX_SHIFT_HOURS,
  });

  if (!smrOdometerCheck.valid) {
    throw new ValidationError(
      smrOdometerCheck.error ?? 'Invalid SMR odometer hours for machine shift',
      {
        context: {
          machineId: row.machineId,
          startSmr: row.startSmr,
          stopSmr: row.stopSmr,
          previousClosingSmr,
        },
      }
    );
  }

  // 1. Find or create machine_operations record for this machine + shift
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

  let machineOperationId = existingOps?.[0]?.id ?? null;
  const operationalStatus = row.endsOnBreakdown ? 'BREAKDOWN' : 'ACTIVE';

  if (machineOperationId) {
    const { error: updateOpErr } = await supabase
      .from('machine_operations')
      .update({
        start_smu: row.startSmr,
        end_smu: row.stopSmr,
        operator_id: row.operatorId ?? null,
        operational_status: operationalStatus,
      })
      .eq('id', machineOperationId);

    if (updateOpErr) {
      throw new DatabaseError('Failed to update machine operation SMR', {
        operation: 'update',
        table: 'machine_operations',
        context: { error: updateOpErr.message },
      });
    }
  } else {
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
    machineOperationId = insertedOp.id;
  }

  // 2. Resolve existing delay_categories by name (RLS read-only; no privileged upsert)
  const categoryNames = OVERVIEW_DELAY_COLUMNS.map((c) => c.categoryName);
  const { data: existingCategories } = await supabase
    .from('delay_categories')
    .select('id, name')
    .in('name', categoryNames);

  const categoryIdByName = new Map<string, string>();
  for (const cat of existingCategories ?? []) {
    categoryIdByName.set(cat.name, cat.id);
  }

  // 3. Soft-delete prior delay_entries for this machineOperationId (never hard DELETE)
  //    Committed entries remain immutable for non-supervisors.
  const nowIso = new Date().toISOString();
  const canCommitDelays =
    principal.employee.role === 'admin' || principal.employee.role === 'supervisor';

  let softDeleteQuery = supabase
    .from('delay_entries')
    .update({
      deleted_at: nowIso,
      deleted_by: principal.employee.id,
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

  const shiftStartHour = row.shiftType === 'day' ? '06:00:00' : '18:00:00';
  const baseStartIso = `${row.shiftDate}T${shiftStartHour}+02:00`;
  const trimmedComment = row.comment.trim();
  const actorEmployeeId = principal.employee.id;

  const entriesToInsert = OVERVIEW_DELAY_COLUMNS.map((col) => {
    const duration = Number(row.delays[col.key] ?? 0);
    const catId = categoryIdByName.get(col.categoryName);
    if (!catId || duration <= 0) return null;
    const startMs = new Date(baseStartIso).getTime();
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

  if (entriesToInsert.length > 0) {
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
        .update({
          status: 'committed',
          committed_at: nowIso,
          committed_by: actorEmployeeId,
        })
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

  // 4. Breakdown Carry-Over Persistence under caller RLS
  const fleetKeys = [row.serialNumber, row.machineName, row.machineId].filter((v): v is string =>
    Boolean(v?.trim())
  );

  if (row.endsOnBreakdown || row.delays.breakdown > 0) {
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
        .update({
          reason: breakdownReason,
        })
        .eq('id', activeBds[0]!.id);
    } else {
      const fleetIdentifier = row.serialNumber || row.machineName;
      await supabase.from('breakdowns').insert({
        department_id: row.departmentId,
        machine_id: row.machineId,
        fleet_id: fleetIdentifier,
        machine_name: row.machineName,
        machine_type: row.machineType,
        reason: breakdownReason,
        date_in: row.shiftDate,
        time_in: new Date().toTimeString().slice(0, 8),
        status: 'active',
        shared_with_departments: ['control-room', 'engineering'],
        created_by: actorEmployeeId,
      });
    }

    // Auto-carry over into the next shift (machine_operations + 12.0h Breakdown delay_entries)
    if (row.endsOnBreakdown) {
      const nextShift = computeNextShiftSlot(row.shiftDate, row.shiftType);
      const { data: existingNextOps } = await supabase
        .from('machine_operations')
        .select('id')
        .eq('department_id', row.departmentId)
        .eq('machine_id', row.machineId)
        .eq('shift_date', nextShift.shiftDate)
        .eq('shift_type', nextShift.shiftType)
        .order('created_at', { ascending: false })
        .limit(1);

      let nextOpId = existingNextOps?.[0]?.id ?? null;
      if (nextOpId) {
        await supabase
          .from('machine_operations')
          .update({
            start_smu: row.stopSmr,
            end_smu: row.stopSmr,
            operational_status: 'BREAKDOWN',
          })
          .eq('id', nextOpId);
      } else {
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
        nextOpId = insertedNextOp?.id ?? null;
      }

      const breakdownCatId = categoryIdByName.get('Breakdown');
      if (nextOpId && breakdownCatId) {
        const { data: existingNextDelays } = await supabase
          .from('delay_entries')
          .select('id')
          .eq('machine_operation_id', nextOpId)
          .is('deleted_at', null)
          .limit(1);

        if (!existingNextDelays || existingNextDelays.length === 0) {
          const nextBaseStartIso = `${nextShift.shiftDate}T${nextShift.startTime}:00+02:00`;
          const nextStartMs = new Date(nextBaseStartIso).getTime();
          const nextEndIso = new Date(
            nextStartMs + Math.round(MAX_SHIFT_HOURS * 3_600_000)
          ).toISOString();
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
              .update({
                status: 'committed',
                committed_at: nowIso,
                committed_by: actorEmployeeId,
              })
              .eq('id', nextDelayInserted.id);
          }
        }
      }
    }
  }

  // 5. Synchronize comment to engineering_notes when a non-standard delay or breakdown is logged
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

  // Step 6: Audit
  await logAuditEvent({
    action: existingOps && existingOps.length > 0 ? 'update' : 'insert',
    tableName: 'machine_operations',
    recordId: machineOperationId ?? undefined,
    newData: {
      departmentId: row.departmentId,
      machineId: row.machineId,
      shiftDate: row.shiftDate,
      shiftType: row.shiftType,
      startSmr: row.startSmr,
      stopSmr: row.stopSmr,
      endsOnBreakdown: row.endsOnBreakdown,
      delayCount: entriesToInsert.length,
    },
    departmentId: row.departmentId,
  });

  // Step 7: Invalidate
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

  // Step 8: Return
  return {
    success: true as const,
    machineOperationId,
  };
}

export async function bookOutMachineCarryOverBreakdown(payload: unknown) {
  // Step 1: Authenticate
  const supabase = await createServerSupabaseClient();
  const principal = await getAuthenticatedEmployee(supabase);
  if (!principal) {
    throw new AuthError('Unauthorized', {
      context: { action: 'bookOutMachineCarryOverBreakdown' },
    });
  }

  // Step 2: Authorize
  assertNonViewerEmployee(principal.employee, 'bookOutMachineCarryOverBreakdown');

  // Step 3: Validate
  const parsed = bookOutCarryOverBreakdownSchema.safeParse(payload);
  if (!parsed.success) {
    throw new ValidationError('Invalid breakdown book-out payload', {
      context: { issues: parsed.error.issues },
    });
  }

  const { departmentId, machineId, machineName, serialNumber, shiftDate, repairNotes } =
    parsed.data;
  assertDepartmentWriteAccess(principal.employee, departmentId, 'bookOutMachineCarryOverBreakdown');

  // Step 4: Rate-limit
  const { allowed } = await checkEngineeringNotesRateLimit(principal.user.id);
  if (!allowed) {
    throw new RateLimitError('Rate limit exceeded for breakdown book-out', {
      context: { action: 'bookOutMachineCarryOverBreakdown', userId: principal.user.id },
    });
  }

  // Step 5: Execute strictly under caller RLS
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

  // Step 6: Audit
  await logAuditEvent({
    action: 'update',
    tableName: 'breakdowns',
    newData: {
      departmentId,
      machineId,
      fleetKeys,
      status: 'completed',
      date_out: shiftDate,
      time_out: nowTime,
      repair_notes: resolvedRepairNotes,
    },
    departmentId,
  });

  // Step 7: Invalidate
  await updateTags(['table:breakdowns', 'table:engineering_notes']);
  revalidatePath('/control-room/engineering-notes');
  revalidatePath('/control-room/machine-operations');
  revalidatePath('/control-room');
  revalidatePath('/engineering/breakdowns');

  // Step 8: Return
  return { success: true as const };
}
