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

import { controlRoomShiftReportSchema } from '@repo/contract/schemas/control-room.schema';
import type { ControlRoomShiftReportInput } from '@repo/contract/types/control-room.types';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { createServiceRoleClient } from '@repo/supabase/service-role';
import { AuthError, DatabaseError } from '@/lib/errors/error-classes';
import { logError } from '@/lib/errors/error-logger';
import { logAuditEvent } from './audit';

// AGENT-TRACE: Lookup key for a shift report — (department, date, shift) is the
// natural key enforced by the UNIQUE constraint on control_room_shift_reports.
const shiftReportLookupSchema = controlRoomShiftReportSchema.pick({
  departmentId: true,
  date: true,
  shift: true,
});

function buildShiftReportDraftKey(
  departmentId: string,
  date: string,
  shift: 'day' | 'night',
  userId: string
): string {
  return `arch:autosave:shift:${departmentId}:${date}:${shift}:${userId}`;
}

async function runRedisWithTimeout<T>(operation: () => Promise<T>, timeoutMs = 150): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation(),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Redis timeout')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

interface ShiftReportRecord {
  id: string;
  departmentId: string;
  date: string;
  shift: 'day' | 'night';
  operatorName: string;
  alarmResponseAvgSeconds: number;
  incidentAckAvgSeconds: number;
  systemUptimePercent: number;
  missedIncidentsCount: number;
  summaryNotes: string | null;
  checklistItems: ControlRoomShiftReportInput['checklistItems'];
  completedChecklistCount: number;
  totalChecklistCount: number;
  supervisorSignature: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Persist a control room shift closeout report. One report per
 * (department, date, shift) — an existing report is updated in place so the
 * operator can revise a closeout before the shift is locked.
 */
export async function submitShiftReport(
  input: ControlRoomShiftReportInput
): Promise<{ success: true; reportId: string }> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    throw new AuthError('Unauthorized: valid session required', {
      context: { operation: 'submitShiftReport' },
    });
  }

  const { data: employee } = await supabase
    .from('employees')
    .select('id, role, department_id, accessible_departments')
    .eq('auth_id', user.id)
    .maybeSingle();
  if (!employee) {
    throw new AuthError('Unauthorized: employee record not found', {
      context: { operation: 'submitShiftReport' },
    });
  }

  // AGENT-TRACE: Validate the full report payload at the boundary after authenticating caller
  const validated = controlRoomShiftReportSchema.parse(input);

  // AGENT-TRACE: Authorization parity with POST /api/control-room/shift-closeout —
  // the service-role write below bypasses RLS, so role and department access must
  // be enforced here or any employee could file a report into any department.
  if (!['admin', 'operator', 'supervisor', 'control_room_operator'].includes(employee.role)) {
    throw new AuthError('Forbidden: role cannot submit shift reports', {
      context: { operation: 'submitShiftReport', role: employee.role },
    });
  }
  if (
    employee.role !== 'admin' &&
    employee.department_id !== validated.departmentId &&
    !employee.accessible_departments?.includes(validated.departmentId)
  ) {
    throw new AuthError('Forbidden: department access denied', {
      context: { operation: 'submitShiftReport', departmentId: validated.departmentId },
    });
  }

  const serviceClient = createServiceRoleClient();

  // AGENT-TRACE: Select-then-insert-or-update (not .upsert()) so created_by is
  // preserved on revision — .upsert() would overwrite the original author.
  const { data: existing } = await serviceClient
    .from('control_room_shift_reports')
    .select('id')
    .eq('department_id', validated.departmentId)
    .eq('report_date', validated.date)
    .eq('shift_type', validated.shift)
    .maybeSingle();

  const payload = {
    department_id: validated.departmentId,
    report_date: validated.date,
    shift_type: validated.shift,
    operator_name: validated.operatorName,
    alarm_response_avg_seconds: validated.alarmResponseAvgSeconds,
    incident_ack_avg_seconds: validated.incidentAckAvgSeconds,
    system_uptime_percent: validated.systemUptimePercent,
    missed_incidents_count: validated.missedIncidentsCount,
    summary_notes: validated.summaryNotes,
    checklist_items: validated.checklistItems ?? [],
    completed_checklist_count: validated.completedChecklistCount,
    total_checklist_count: validated.totalChecklistCount,
    supervisor_signature: validated.supervisorSignature ?? null,
  };

  let reportId: string;
  if (existing) {
    const { data, error } = await serviceClient
      .from('control_room_shift_reports')
      .update(payload)
      .eq('id', existing.id)
      .select('id')
      .single();
    if (error) {
      await logError(new Error(error.message), { action: 'submitShiftReport:update' });
      throw new DatabaseError('Failed to update shift report', { cause: error });
    }
    reportId = data.id;
  } else {
    const { data, error } = await serviceClient
      .from('control_room_shift_reports')
      .insert({ ...payload, created_by: employee.id })
      .select('id')
      .single();
    if (error) {
      await logError(new Error(error.message), { action: 'submitShiftReport:insert' });
      throw new DatabaseError('Failed to save shift report', { cause: error });
    }
    reportId = data.id;
  }

  await logAuditEvent({
    action: existing ? 'update' : 'insert',
    tableName: 'control_room_shift_reports',
    recordId: reportId,
    departmentId: validated.departmentId,
  });

  try {
    const draftKey = buildShiftReportDraftKey(
      validated.departmentId,
      validated.date,
      validated.shift,
      user.id
    );
    await runRedisWithTimeout(async () => {
      const { getRedisClient } = await import('@repo/redis');
      const redis = await getRedisClient();
      await redis.del(draftKey);
    });
  } catch (err) {
    await logError(err instanceof Error ? err : new Error(String(err)), {
      action: 'submitShiftReport:deleteDraft',
    }).catch(() => undefined);
  }

  return { success: true, reportId };
}

/**
 * Load an existing shift report for (department, date, shift), or null if the
 * operator has not yet submitted one. Used to restore checklist state on mount.
 */
export async function getShiftReport(
  departmentId: string,
  date: string,
  shift: 'day' | 'night'
): Promise<ShiftReportRecord | null> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    throw new AuthError('Unauthorized: valid session required', {
      context: { operation: 'getShiftReport' },
    });
  }

  const validated = shiftReportLookupSchema.parse({ departmentId, date, shift });

  const { data: report, error } = await supabase
    .from('control_room_shift_reports')
    .select('*')
    .eq('department_id', validated.departmentId)
    .eq('report_date', validated.date)
    .eq('shift_type', validated.shift)
    .maybeSingle();

  if (error) {
    await logError(new Error(error.message), { action: 'getShiftReport:select' });
    throw new DatabaseError('Failed to load shift report', { cause: error });
  }
  if (!report) return null;

  return {
    id: report.id,
    departmentId: report.department_id,
    date: report.report_date,
    shift: report.shift_type,
    operatorName: report.operator_name,
    alarmResponseAvgSeconds: Number(report.alarm_response_avg_seconds),
    incidentAckAvgSeconds: Number(report.incident_ack_avg_seconds),
    systemUptimePercent: Number(report.system_uptime_percent),
    missedIncidentsCount: report.missed_incidents_count,
    summaryNotes: report.summary_notes,
    checklistItems: report.checklist_items,
    completedChecklistCount: report.completed_checklist_count,
    totalChecklistCount: report.total_checklist_count,
    supervisorSignature: report.supervisor_signature,
    createdAt: report.created_at,
    updatedAt: report.updated_at,
  };
}

/**
 * Auto-save a draft of the shift report to Redis (Debounced by client).
 */
export async function autoSaveShiftReportDraft(
  departmentId: string,
  date: string,
  shift: 'day' | 'night',
  draftContent: Partial<ControlRoomShiftReportInput>
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, error: 'Unauthorized' };
    }

    const key = buildShiftReportDraftKey(departmentId, date, shift, user.id);

    // Fire and forget (Promise.race for 150ms timeout)
    await runRedisWithTimeout(async () => {
      const { getRedisClient } = await import('@repo/redis');
      const redis = await getRedisClient();
      await redis.set(
        key,
        JSON.stringify({
          ...draftContent,
          _updatedAt: new Date().toISOString(),
        }),
        { EX: 60 * 60 * 24 }
      ); // 24 hour expiry
    });

    return { success: true };
  } catch (err) {
    // Silently catch so we don't interrupt the user's typing
    await logError(err instanceof Error ? err : new Error(String(err)), {
      action: 'autoSaveShiftReportDraft',
    });
    return { success: false, error: 'Failed to auto-save draft' };
  }
}

/**
 * Persist control room shift closeout checklist confirmation via Server Action.
 */
export async function persistChecklistReport(report: ControlRoomShiftReportInput): Promise<void> {
  await submitShiftReport(report);
}
