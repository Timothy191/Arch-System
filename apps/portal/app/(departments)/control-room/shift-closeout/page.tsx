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

import { ControlRoomChecklistWidget } from '@repo/departments/ui';
import { getAuthenticatedEmployee } from '@repo/supabase';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { GlassCard } from '@repo/ui/components/GlassCard';
import { Divider } from '@repo/ui/Divider';
import { getCurrentShift, getOperationalToday } from '@repo/utils';
import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { connection } from 'next/server';
import { ControlRoomShiftDateBar } from '~/components/control-room/ControlRoomShiftDateBar';
import { ErrorBoundary } from '~/components/ErrorBoundary';
import { getFleetOpeningSmrSnapshot } from '~/lib/control-room-fleet-smr';
import { getShiftReport, persistChecklistReport } from '~/lib/control-room-shift-report';
import { getDepartmentContext, resolveOperationalShiftType } from '~/lib/dept-context';
import { ControlRoomQuickNav } from '../components/ControlRoomQuickNav';
import { ControlRoomSubtabs } from '../components/ControlRoomSubtabs';
import { ShiftCloseoutForm } from '../components/ShiftCloseoutForm';
import { ShiftReportSummary, SupervisorApprovalPanel } from '../components/SupervisorApprovalPanel';

export const metadata: Metadata = {
  title: 'Shift Closeout | Control Room | Arch OS',
  description: 'Atomic shift closeout and equipment SMR reconciliation.',
};

async function loadShiftCloseoutViewModel(queryDate?: string, queryShift?: string) {
  const operationalToday = getOperationalToday();
  const { deptId, today } = await getDepartmentContext({
    department: 'control-room',
    date: queryDate,
  });
  const currentShift = resolveOperationalShiftType(queryShift, getCurrentShift());
  const supabase = await createServerSupabaseClient();
  const [principal, { closeoutFleet: fleetData }, { data: recentReportsData }, existingReport] =
    await Promise.all([
      getAuthenticatedEmployee(supabase),
      getFleetOpeningSmrSnapshot(supabase),
      supabase
        .from('control_room_shift_reports')
        .select(
          'id, report_date, shift_type, operator_name, status, submitter_id, created_by, approver_id, approval_note, approved_at, created_at'
        )
        .eq('department_id', deptId)
        .order('created_at', { ascending: false })
        .limit(10),
      getShiftReport(deptId, today, currentShift),
    ]);

  const recentReports: ShiftReportSummary[] = (recentReportsData ?? []).map((r) => ({
    id: r.id,
    reportDate: r.report_date,
    shiftType: r.shift_type,
    operatorName: r.operator_name,
    status: (r.status ?? 'submitted') as ShiftReportSummary['status'],
    submitterId: r.submitter_id ?? r.created_by ?? null,
    approverId: r.approver_id,
    approvalNote: r.approval_note,
    approvedAt: r.approved_at,
    createdAt: r.created_at,
  }));

  const isSupervisorOrAdmin = Boolean(
    principal?.employee?.role && ['supervisor', 'admin'].includes(principal.employee.role)
  );

  return {
    operationalToday,
    deptId,
    today,
    currentShift,
    principal,
    fleetData,
    recentReports,
    existingReport,
    isSupervisorOrAdmin,
  };
}

export default async function ShiftCloseoutPage({
  searchParams,
}: {
  searchParams?: Promise<{ date?: string; shift?: string }>;
}) {
  await connection();
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const {
    operationalToday,
    deptId,
    today,
    currentShift,
    principal,
    fleetData,
    recentReports,
    existingReport,
    isSupervisorOrAdmin,
  } = await loadShiftCloseoutViewModel(resolvedSearchParams.date, resolvedSearchParams.shift);

  return (
    <ErrorBoundary context="Control Room Shift Closeout">
      <div className="space-y-6">
        <GlassCard hover accent="charcoal">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <div className="mb-2 flex items-center gap-2">
                <Link
                  href="/control-room"
                  className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)] text-xs transition-colors hover:text-[var(--text-heading)]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to Control Room
                </Link>
              </div>
              <h1 className="font-bold text-2xl text-[var(--text-heading)] tracking-tight">
                Shift Closeout Procedures
              </h1>
              <p className="mt-1 text-[var(--text-secondary)] text-sm">
                Dynamic opening SMR resolution, machine hours allocation, and atomic shift handover.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
              <ControlRoomShiftDateBar
                shiftDate={today}
                shiftType={currentShift}
                operationalToday={operationalToday}
                showShiftSelector
              />
              <ControlRoomQuickNav />
            </div>
          </div>

          <ControlRoomSubtabs activeTab="shift-closeout" />
        </GlassCard>

        <Divider variant="dotted" label="END OF SHIFT PROCEDURES" />

        <div className="space-y-8">
          {isSupervisorOrAdmin && (
            <SupervisorApprovalPanel
              reports={recentReports}
              currentEmployeeId={principal?.employee?.id}
              currentRole={principal?.employee?.role}
            />
          )}
          <ShiftCloseoutForm
            key={`${today}:${currentShift}`}
            deptId={deptId}
            shiftDate={today}
            initialShiftType={currentShift}
            initialFleet={fleetData}
          />
          <ControlRoomChecklistWidget
            key={`chk:${today}:${currentShift}`}
            departmentId={deptId}
            departmentSlug="control-room"
            date={today}
            shift={currentShift}
            initialReport={existingReport}
            onSubmitReport={persistChecklistReport}
            initialOperatorName={
              (principal?.user?.user_metadata?.full_name as string | undefined) ||
              principal?.user?.email ||
              undefined
            }
          />
        </div>
      </div>
    </ErrorBoundary>
  );
}
