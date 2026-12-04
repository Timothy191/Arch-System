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
import { connection } from 'next/server';
import {
  DrillingDailyLogClient,
  loadDrillingDailyLogData,
} from '~/features/departments/components/drilling';
import { PlantInventoryWorkspaceClient } from '~/features/departments/components/plant-inventory/PlantInventoryWorkspaceClient';
import { getProductionPlatformTargets } from '~/features/departments/components/production/actions';
import { ProductionTargetsPanel } from '~/features/departments/components/production/ProductionTargetsPanel';
import { getDepartmentContext } from '~/lib/dept-context';
import { DailyLogForm } from './DailyLogForm';

export default async function DailyLogPage({
  params,
}: {
  params: Promise<{ department: string }>;
}) {
  await connection();
  const { department } = await params;
  const { deptId, supabase, today } = await getDepartmentContext({
    department,
  });

  if (department === 'plant-inventory') {
    return <PlantInventoryWorkspaceClient mode="inventory-list" today={today} />;
  }

  if (department === 'production') {
    const initialTargets = await getProductionPlatformTargets();
    return <ProductionTargetsPanel initialTargets={initialTargets} deptId={deptId} />;
  }

  if (department === 'drilling') {
    const drillingData = await loadDrillingDailyLogData({ deptId, logDate: today });
    return (
      <DrillingDailyLogClient departmentId={deptId} today={today} initialData={drillingData} />
    );
  }
  const [{ data: machines }, { data: todayLogs }] = await Promise.all([
    supabase.from('machines').select('id, name, machine_type').eq('active', true).order('name'),
    supabase
      .from('daily_logs')
      .select('id, shift, notes')
      .eq('department_id', deptId)
      .eq('log_date', today),
  ]);

  const existingShifts = (todayLogs || []).map((l) => l.shift as 'day' | 'night');
  const allShiftsLogged = existingShifts.length >= 2;

  return (
    <div className="space-y-6">
      <h2 className="font-medium text-2xl text-[var(--text-heading)]">Daily Log</h2>

      {allShiftsLogged ? (
        <GlassCard className="border-accent-green/20">
          <p className="font-medium text-accent-green text-sm">
            &#10003; All shifts logged for today
          </p>
          <p className="mt-1 text-[var(--text-secondary)] text-sm">
            <a
              href={`/${department}/history`}
              className="text-[var(--accent-cyan)] hover:underline"
            >
              View History
            </a>
          </p>
        </GlassCard>
      ) : (
        <>
          {existingShifts.length > 0 && (
            <GlassCard className="border-accent-blue/20">
              <p className="font-medium text-accent-blue text-sm">
                {existingShifts.length} shift
                {existingShifts.length > 1 ? 's' : ''} already logged: {existingShifts.join(', ')}
              </p>
            </GlassCard>
          )}
          <DailyLogForm
            departmentId={deptId}
            departmentSlug={department}
            machines={machines || []}
          />
        </>
      )}
    </div>
  );
}
