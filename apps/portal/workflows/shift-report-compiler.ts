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

import { createServiceRoleClient } from '@repo/supabase/service-role';
import { getCurrentShift, getOperationalToday } from '@repo/utils';
import { logError } from '@/lib/errors/error-logger';

interface TelemetrySummaryStepResult {
  status: string;
  points: number;
}

function parseShiftIdentifier(shiftId: string): {
  departmentName: string;
  reportDate: string;
  shiftType: 'day' | 'night';
} {
  const match = /^shift_(.+)_(\d{4}-\d{2}-\d{2})_(day|night)$/.exec(shiftId);
  if (match) {
    return {
      departmentName: match[1] || 'control-room',
      reportDate: match[2] || getOperationalToday('Africa/Johannesburg'),
      shiftType: (match[3] as 'day' | 'night') || getCurrentShift(),
    };
  }
  return {
    departmentName: 'control-room',
    reportDate: getOperationalToday('Africa/Johannesburg'),
    shiftType: getCurrentShift(),
  };
}

async function gatherScadaTelemetry(shiftId: string): Promise<TelemetrySummaryStepResult> {
  'use step';

  const supabase = createServiceRoleClient();

  // Aggregate end-of-shift telemetry markers from canonical public.machine_telemetry
  const { data: records, error } = await supabase
    .from('machine_telemetry')
    .select('id, machine_id, recorded_at, engine_rpm, operating_hours')
    .order('recorded_at', { ascending: false })
    .limit(10000);

  if (error) {
    if (error.code !== '42P01') {
      logError(error, { context: 'gather_scada_telemetry_step', shiftId });
    }
    return { points: 0, status: 'no_data' };
  }

  return {
    status: 'aggregated',
    points: records?.length || 0,
  };
}

async function compileReportArtifact(
  shiftId: string,
  telemetryData: TelemetrySummaryStepResult
): Promise<{ reportId: string }> {
  'use step';

  const supabase = createServiceRoleClient();
  const { departmentName, reportDate, shiftType } = parseShiftIdentifier(shiftId);

  const { data: deptRow } = await supabase
    .from('departments')
    .select('id')
    .eq('name', departmentName)
    .maybeSingle();

  const departmentId = (deptRow as { id?: string } | null)?.id;
  if (!departmentId) {
    logError(new Error(`Department not found for shift report compilation: ${departmentName}`), {
      context: 'compile_report_artifact',
      shiftId,
    });
    return { reportId: shiftId };
  }

  // Upsert the compiled report metadata into canonical public.control_room_shift_reports
  const { data, error } = await supabase
    .from('control_room_shift_reports')
    .upsert(
      {
        department_id: departmentId,
        report_date: reportDate,
        shift_type: shiftType,
        operator_name: 'Automated Shift Compiler',
        summary_notes: `Compiled shift ${shiftId} with ${telemetryData.points} telemetry points (${telemetryData.status}).`,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'department_id,report_date,shift_type' }
    )
    .select('id')
    .maybeSingle();

  if (error && error.code !== '42P01') {
    logError(error, { context: 'compile_report_artifact', shiftId });
  }

  return { reportId: (data as { id?: string } | null)?.id || shiftId };
}

async function dispatchManagementNotification(shiftId: string, reportId: string) {
  'use step';

  const supabase = createServiceRoleClient();

  // Record compiled shift report event into canonical public.audit_logs
  const { error } = await supabase.from('audit_logs').insert({
    action: 'SHIFT_REPORT_COMPILED',
    table_name: 'control_room_shift_reports',
    new_data: {
      shift_id: shiftId,
      report_id: reportId,
      title: 'Shift Report Compiled',
      message: `The end-of-shift report for ${shiftId} has been compiled and is ready for review.`,
      department: 'management',
    },
  });

  if (error && error.code !== '42P01') {
    logError(error, { context: 'dispatch_management_notification', shiftId });
  }

  return { dispatched: true };
}

export async function handleShiftReport(shiftId: string) {
  'use workflow';

  const telemetry = await gatherScadaTelemetry(shiftId);
  const artifact = await compileReportArtifact(shiftId, telemetry);
  await dispatchManagementNotification(shiftId, artifact.reportId);

  return { status: 'success', shiftId };
}
