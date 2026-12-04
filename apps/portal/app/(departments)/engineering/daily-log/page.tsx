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

import { connection } from 'next/server';
import { getDepartmentContext } from '~/lib/dept-context';
import { EngineeringDailyLogClient } from './EngineeringDailyLogClient';
import {
  buildEngineeringDailyLogReport,
  type RawDailyBreakdownRow,
  type RawDailyMachineRow,
} from './engineering-daily-log-helpers';

const MS_PER_DAY = 86_400_000;
const BREAKDOWN_SELECT_FIELDS =
  'id, fleet_id, machine_id, machine_name, machine_type, site_code, shift_type, date_in, time_in, date_out, time_out, duration_hours, duration_minutes, delay_hours, reason, repair_notes, status, created_at, updated_at';

export default async function EngineeringDailyLogPage() {
  await connection();
  const { deptId, supabase, today } = await getDepartmentContext({
    department: 'engineering',
  });

  const nowMs = Date.now();
  const cutoff24hIso = new Date(nowMs - MS_PER_DAY).toISOString();

  const breakdownScopeFilter = `department_id.eq.${deptId},shared_with_departments.cs.["engineering"]`;

  const [recentTimestampRes, todayDatedRes, activeMachinesRes] = await Promise.all([
    supabase
      .from('breakdowns')
      .select(BREAKDOWN_SELECT_FIELDS)
      .or(breakdownScopeFilter)
      .is('deleted_at', null)
      .gte('created_at', cutoff24hIso)
      .order('created_at', { ascending: false }),
    supabase
      .from('breakdowns')
      .select(BREAKDOWN_SELECT_FIELDS)
      .or(breakdownScopeFilter)
      .is('deleted_at', null)
      .eq('date_in', today)
      .order('created_at', { ascending: false }),
    supabase
      .from('machines')
      .select('id, name, machine_type, serial_number, active, site:sites(name, site_code)')
      .eq('active', true)
      .is('deleted_at', null)
      .order('name'),
  ]);

  const combinedBreakdowns = [
    ...((recentTimestampRes.data ?? []) as RawDailyBreakdownRow[]),
    ...((todayDatedRes.data ?? []) as RawDailyBreakdownRow[]),
  ];

  const report = buildEngineeringDailyLogReport({
    breakdowns: combinedBreakdowns,
    machines: (activeMachinesRes.data ?? []) as RawDailyMachineRow[],
    today,
    nowMs,
  });

  return <EngineeringDailyLogClient report={report} />;
}
