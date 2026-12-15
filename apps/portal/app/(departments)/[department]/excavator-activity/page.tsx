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

import { getAuthenticatedEmployee } from '@repo/supabase';
import { createServiceRoleClient } from '@repo/supabase/service-role';
import { getCurrentShift, getOperationalToday } from '@repo/utils';
import { connection } from 'next/server';
import { ControlRoomShiftDateBar } from '~/components/control-room/ControlRoomShiftDateBar';
import { getMineralRegistry } from '~/features/admin/actions/minerals';
import { getOperationalTargets } from '~/features/admin/actions/targets';
import {
  getDepartmentContext,
  requireDepartment,
  resolveOperationalShiftType,
} from '~/lib/dept-context';
import { loadSiteAccessContext } from '~/lib/site-access';
import { HAUL_TRUCK_MACHINE_TYPES, parseExcavatorMaterial } from '../hourly-loads/loads-utils';
import { ExcavatorActivityForm } from './ExcavatorActivityForm';
import { ExcavatorActivityList } from './ExcavatorActivityList';
import { ExcavatorActivityTelemetryOverview } from './ExcavatorActivityTelemetryOverview';
import {
  buildInitialDumperShiftTelemetryMap,
  buildInitialShiftTelemetryMap,
  buildShiftDelayHoursMap,
  type RawMachineOperationSmrRow,
  type RawShiftDelayRow,
} from './excavator-shift-helpers';
import {
  buildExcavatorShiftTemplatesMap,
  collectRelevantAssignmentActivityIds,
  type HistoricalDumperAssignmentRow,
  type HistoricalExcavatorActivityRow,
} from './excavator-shift-hydration';

const RECENT_SMR_OPS_LIMIT = 200;
const RECENT_ACTIVITY_LIMIT = 250;

export default async function ExcavatorActivityPage({
  params,
  searchParams,
}: {
  params: Promise<{ department: string }>;
  searchParams?: Promise<{ date?: string; shift?: string }>;
}) {
  await connection();
  const { department: deptSlug } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : {};
  requireDepartment(deptSlug, 'control-room');

  const operationalToday = getOperationalToday();
  const { deptId, supabase, today } = await getDepartmentContext({
    department: deptSlug,
    date: resolvedSearchParams.date,
  });
  const initialShift = resolveOperationalShiftType(resolvedSearchParams.shift, getCurrentShift());

  const serviceSupabase = (() => {
    try {
      return createServiceRoleClient();
    } catch {
      return supabase;
    }
  })();

  const principal = await getAuthenticatedEmployee(supabase);
  const siteAccess = await loadSiteAccessContext(serviceSupabase, principal?.employee ?? null);

  // Parallel fetch of independent reference data, today's activity, mineral registry, and targets
  const [
    { data: excavators },
    { data: dumpers },
    { data: rawOperators },
    { data: activePersonnel },
    { data: sites },
    { data: mineBlocks },
    { data: recentActivityRows },
    mineralRegistry,
    operationalTargets,
  ] = await Promise.all([
    supabase
      .from('machines')
      .select('id, name, machine_type, serial_number, active, site_id, starting_smr')
      .eq('machine_type', 'Excavator')
      .eq('active', true)
      .order('name'),
    supabase
      .from('machines')
      .select(
        'id, name, machine_type, serial_number, active, bin_factor, bin_factor_waste, bin_factor_coal, site_id'
      )
      .in('machine_type', [...HAUL_TRUCK_MACHINE_TYPES])
      .eq('active', true)
      .order('name'),
    supabase
      .from('operators')
      .select('id, full_name, employee_code, role')
      .eq('active', true)
      .order('full_name'),
    serviceSupabase.from('personnel').select('emp_code, job_title').eq('status', 'Active'),
    supabase.from('sites').select('id, name, site_code, active').eq('active', true).order('name'),
    supabase
      .from('mine_blocks')
      .select('id, name, code, site_id, active')
      .eq('active', true)
      .order('name'),
    supabase
      .from('excavator_activity')
      .select(
        '*, machine:machines(name), operator:operators(full_name), site:sites(name), block_mined:mine_blocks(name, code)'
      )
      .eq('department_id', deptId)
      .lte('activity_date', today)
      .order('activity_date', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(RECENT_ACTIVITY_LIMIT),
    getMineralRegistry(),
    getOperationalTargets(),
  ]);

  const jobTitleByCode = new Map<string, string>();
  for (const person of activePersonnel ?? []) {
    if (person.emp_code && person.job_title) {
      jobTitleByCode.set(person.emp_code.trim().toUpperCase(), person.job_title);
    }
  }
  const operators = (rawOperators ?? []).map((op) => ({
    ...op,
    job_title: jobTitleByCode.get(op.employee_code.trim().toUpperCase()) ?? null,
  }));

  const recentActivities = (recentActivityRows ?? []) as (NonNullable<
    typeof recentActivityRows
  >[number] &
    HistoricalExcavatorActivityRow)[];
  const todayActivity = recentActivities.filter((a) => a.activity_date === today);
  const todayActivityIdSet = new Set(todayActivity.map((a) => a.id));
  const excavatorIds = (excavators ?? []).map((e) => e.id);
  const dumperIds = (dumpers ?? []).map((d) => d.id);
  const relevantActivityIds = collectRelevantAssignmentActivityIds({
    excavatorIds,
    recentActivities,
    today,
  });

  const [
    { data: assignments },
    { data: todayLoads },
    machineOpsResult,
    dumperOpsResult,
    delayResult,
  ] = await Promise.all([
    relevantActivityIds.length > 0
      ? supabase
          .from('excavator_dumper_assignments')
          .select(
            '*, dumper:machines!dumper_machine_id(name, bin_factor, bin_factor_waste, bin_factor_coal, machine_type)'
          )
          .in('excavator_activity_id', relevantActivityIds)
      : Promise.resolve({ data: [] }),
    supabase
      .from('hourly_loads')
      .select(
        'id, machine_id, excavator_id, material_type, shift_type, start_hour, end_hour, is_locked, total_loads'
      )
      .eq('department_id', deptId)
      .eq('load_date', today),
    excavatorIds.length > 0
      ? supabase
          .from('machine_operations')
          .select(
            'id, machine_id, shift_date, shift_type, start_smu, end_smu, hours_worked, operator_id, operator_name'
          )
          .eq('department_id', deptId)
          .in('machine_id', excavatorIds)
          .lte('shift_date', today)
          .order('shift_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(RECENT_SMR_OPS_LIMIT)
      : Promise.resolve({ data: [] as RawMachineOperationSmrRow[] }),
    dumperIds.length > 0
      ? supabase
          .from('machine_operations')
          .select(
            'id, machine_id, shift_date, shift_type, start_smu, end_smu, hours_worked, operator_id, operator_name'
          )
          .eq('department_id', deptId)
          .in('machine_id', dumperIds)
          .lte('shift_date', today)
          .order('shift_date', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(300)
      : Promise.resolve({ data: [] as RawMachineOperationSmrRow[] }),
    excavatorIds.length > 0
      ? supabase
          .from('machine_operations_with_delays')
          .select('machine_id, shift_date, shift_type, total_delay_hours')
          .in('machine_id', excavatorIds)
          .eq('shift_date', today)
      : Promise.resolve({ data: [] as RawShiftDelayRow[] }),
  ]);

  const allAssignments = assignments || [];
  const todayAssignments = allAssignments.filter((a) =>
    todayActivityIdSet.has(a.excavator_activity_id)
  );
  const machineOperations = (machineOpsResult.data ?? []) as RawMachineOperationSmrRow[];
  const dumperOperations = (dumperOpsResult.data ?? []) as RawMachineOperationSmrRow[];
  const initialShiftTelemetry = buildInitialShiftTelemetryMap({
    excavators: excavators || [],
    machineOperations,
    todayActivities: todayActivity || [],
    today,
  });
  const initialDumperShiftTelemetry = buildInitialDumperShiftTelemetryMap({
    dumpers: dumpers || [],
    machineOperations: dumperOperations,
    today,
  });
  const shiftTemplates = buildExcavatorShiftTemplatesMap({
    excavators: excavators || [],
    recentActivities,
    recentAssignments: allAssignments as HistoricalDumperAssignmentRow[],
    machineOperations,
    today,
    mineralRegistry,
  });
  const shiftDelayHours = buildShiftDelayHoursMap(
    (delayResult.data ?? []) as RawShiftDelayRow[],
    today
  );

  // Compute KPIs and Global Combined Tally
  const totalLoads = todayAssignments?.reduce((sum, a) => sum + (a.total_loads || 0), 0) || 0;
  const totalBcm = todayAssignments?.reduce((sum, a) => sum + (a.total_bcm || 0), 0) || 0;
  const activeExcavators = new Set(todayActivity?.map((a) => a.machine_id)).size;
  const fleetExcavatorsCount = excavators?.length || 0;

  let wasteLoads = 0;
  let coalLoads = 0;
  for (const a of todayAssignments) {
    const loadsNum = a.total_loads || 0;
    if ((a.material_type || '').toLowerCase().includes('coal')) {
      coalLoads += loadsNum;
    } else {
      wasteLoads += loadsNum;
    }
  }

  let plantUnitsCount = 0;
  let otherUnitsCount = 0;
  const seenMachineForMode = new Set<string>();
  for (const act of todayActivity || []) {
    if (seenMachineForMode.has(act.machine_id)) continue;
    seenMachineForMode.add(act.machine_id);
    const cat = parseExcavatorMaterial(act.material_type, mineralRegistry).category;
    if (cat === 'Plant') plantUnitsCount += 1;
    if (cat === 'Other') otherUnitsCount += 1;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-end">
        <ControlRoomShiftDateBar
          shiftDate={today}
          shiftType={initialShift}
          operationalToday={operationalToday}
        />
      </div>

      <ExcavatorActivityTelemetryOverview
        totalBcm={totalBcm}
        totalLoads={totalLoads}
        activeExcavators={activeExcavators}
        fleetExcavatorsCount={fleetExcavatorsCount}
        wasteLoads={wasteLoads}
        coalLoads={coalLoads}
        plantUnitsCount={plantUnitsCount}
        otherUnitsCount={otherUnitsCount}
        targetBcm={operationalTargets.shift.volumeBcmTarget}
        targetLoads={operationalTargets.shift.loadsTarget}
      />

      <ExcavatorActivityForm
        key={`${today}:${initialShift}`}
        departmentId={deptId}
        excavators={excavators || []}
        dumpers={dumpers || []}
        operators={operators || []}
        sites={sites || []}
        mineBlocks={mineBlocks || []}
        todayDumperLoads={todayLoads || []}
        todayActivities={todayActivity || []}
        todayAssignments={todayAssignments || []}
        initialShiftTelemetry={initialShiftTelemetry}
        initialDumperShiftTelemetry={initialDumperShiftTelemetry}
        shiftTemplates={shiftTemplates}
        shiftDelayHours={shiftDelayHours}
        mineralRegistry={mineralRegistry}
        today={today}
        initialShift={initialShift}
        canWriteAllSites={siteAccess.canWriteAllSites || !siteAccess.grantsConfigured}
        writableSiteIds={Array.from(siteAccess.writableSiteIds)}
      />

      {todayActivity && todayActivity.length > 0 && (
        <ExcavatorActivityList
          todayActivity={todayActivity}
          todayAssignments={todayAssignments || []}
        />
      )}
    </div>
  );
}
