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

import { GlassCard } from '@repo/ui/GlassCard';
import { Logo } from '@repo/ui/Logo';
import { PageHeader } from '@repo/ui/PageHeader';
import { getCurrentShift, getOperationalToday } from '@repo/utils';
import { connection } from 'next/server';
import { withAsyncSpan } from '@/lib/observability/tracing';
import { ControlRoomShiftDateBar } from '~/components/control-room/ControlRoomShiftDateBar';
import { getMineralRegistry } from '~/features/admin/actions/minerals';
import {
  getDepartmentContext,
  requireDepartment,
  resolveOperationalShiftType,
} from '~/lib/dept-context';
import { HourlyLoadsGrid } from './HourlyLoadsGrid';
import { HAUL_TRUCK_MACHINE_TYPES } from './loads-utils';

export default async function HourlyLoadsPage({
  params,
  searchParams,
}: {
  params: Promise<{ department: string }>;
  searchParams?: Promise<{ date?: string; shift?: string }>;
}) {
  await connection();
  const { department } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : {};
  requireDepartment(department, 'control-room');

  const operationalToday = getOperationalToday();
  const { deptId, supabase, today } = await getDepartmentContext({
    department,
    date: resolvedSearchParams.date,
  });
  const initialShift = resolveOperationalShiftType(resolvedSearchParams.shift, getCurrentShift());

  // Parallel fetch of fleet dump trucks, excavators, today's loads, sites, mine blocks, excavator activities, active breakdowns, and mineral registry
  const [
    { data: machines },
    { data: excavators },
    { data: hourlyLoads },
    { data: sites },
    { data: mineBlocks },
    { data: excavatorActivities },
    { data: activeBreakdowns },
    { data: operators },
    { data: todayOperations },
    { data: previousSMRs },
    mineralRegistry,
  ] = await withAsyncSpan(
    'hourly_loads_load',
    {
      department_id: deptId,
      date: today,
    },
    async (span) => {
      const results = await Promise.all([
        supabase
          .from('machines')
          .select('id, name, machine_type, serial_number, bin_factor, site_id')
          .in('machine_type', [...HAUL_TRUCK_MACHINE_TYPES])
          .eq('active', true)
          .order('name'),
        supabase
          .from('machines')
          .select('id, name, machine_type, site_id, sites(name)')
          .eq('machine_type', 'Excavator')
          .eq('active', true)
          .order('name'),
        supabase
          .from('hourly_loads')
          .select('*')
          .eq('department_id', deptId)
          .eq('load_date', today),
        supabase.from('sites').select('id, name, site_code').eq('active', true).order('name'),
        supabase
          .from('mine_blocks')
          .select('id, name, code, site_id')
          .eq('active', true)
          .order('name'),
        supabase
          .from('excavator_activity')
          .select('id, machine_id, site_id, block_mined_id, material_type, shift_type')
          .eq('department_id', deptId)
          .eq('activity_date', today)
          .order('created_at', { ascending: false }),
        supabase
          .from('breakdowns')
          .select('id, fleet_id, machine_id, machine_name, reason, status, date_in, time_in')
          .eq('status', 'active')
          .is('deleted_at', null),
        supabase
          .from('operators')
          .select('id, full_name, employee_code')
          .eq('active', true)
          .order('full_name'),
        supabase
          .from('machine_operations')
          .select('id, machine_id, operator_id, start_smu, end_smu, shift_type')
          .eq('department_id', deptId)
          .eq('shift_date', today)
          .order('created_at', { ascending: false }),
        supabase
          .from('machine_operations')
          .select('machine_id, end_smu')
          .lte('shift_date', today)
          .not('end_smu', 'is', null)
          .order('shift_date', { ascending: false })
          .order('end_smu', { ascending: false })
          .limit(500),
        getMineralRegistry(),
      ]);
      span?.setAttributes?.({
        department_id: deptId,
        date: today,
        machine_count: results[0].data?.length ?? 0,
        excavator_count: results[1].data?.length ?? 0,
        hourly_load_count: results[2].data?.length ?? 0,
        active_breakdown_count: results[6].data?.length ?? 0,
      });
      return results;
    }
  );

  const latestSmrByMachine: Record<string, number> = {};
  for (const row of (previousSMRs as Array<{
    machine_id: string;
    end_smu: number | null;
  }> | null) || []) {
    if (row.machine_id && row.end_smu != null) {
      const candidate = Number(row.end_smu);
      if (candidate > (latestSmrByMachine[row.machine_id] ?? 0)) {
        latestSmrByMachine[row.machine_id] = candidate;
      }
    }
  }

  return (
    <div className="space-y-6">
      <GlassCard className="group gold-steel-border gold-steel-border-slim relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 animate-shimmer bg-[length:200%_100%] bg-gradient-to-r from-amber-500/10 via-amber-300/20 to-amber-500/10"
        />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
          <PageHeader title="Hourly Loads Sheet" showDate={false} />
          <div className="flex flex-wrap items-center gap-2.5">
            <ControlRoomShiftDateBar
              shiftDate={today}
              shiftType={initialShift}
              operationalToday={operationalToday}
              showShiftSelector={true}
            />
            <div className="gold-steel-border gold-steel-border-slim inline-flex items-center gap-2 rounded-full border border-accent-gold/50 bg-white/90 px-3 py-1 font-mono font-semibold text-[var(--accent-blue)] text-xs shadow-2xs">
              <Logo variant="gold" className="h-3.5 w-3.5 shrink-0" />
              <span>
                {(machines || []).length} Haulers · {(excavators || []).length} Excavators
              </span>
            </div>
          </div>
        </div>
      </GlassCard>

      <HourlyLoadsGrid
        key={`${today}:${initialShift}`}
        departmentId={deptId}
        machines={machines || []}
        excavators={excavators || []}
        hourlyLoads={hourlyLoads || []}
        sites={sites || []}
        mineBlocks={mineBlocks || []}
        excavatorActivities={excavatorActivities || []}
        activeBreakdowns={activeBreakdowns || []}
        operators={operators || []}
        todayOperations={todayOperations || []}
        latestSmrByMachine={latestSmrByMachine}
        mineralRegistry={mineralRegistry}
        today={today}
        initialShift={initialShift}
      />

      <div className="flex items-center gap-6 text-[var(--text-muted)] text-xs">
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 rounded border border-[var(--accent-blue)] bg-[var(--accent-blue)]/20"></span>
          <span>Active hour with loads</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="h-3 w-3 rounded border border-[var(--border-default)] bg-[var(--bg-secondary)]"></span>
          <span>No loads recorded</span>
        </div>
        <p className="ml-auto">Tip: Click any cell to edit load count. Auto-saves on change.</p>
      </div>
    </div>
  );
}
