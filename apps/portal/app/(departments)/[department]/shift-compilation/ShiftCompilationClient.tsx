'use client';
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

import type { MachineTimeAllocationInput } from '@repo/contract';
import type { MultiSiteShiftReport } from '@repo/contract/types/multi-site-production.types';
import type { UnifiedShiftReport } from '@repo/contract/types/shift-compilation.types';
import {
  BreakdownsShiftWidget,
  ControlRoomChecklistWidget,
  type ExistingShiftReport,
  FleetKpiTable,
  MultiSiteShiftReportClient,
  ProductionSummaryCard,
  ShiftCompilationHeader,
  UnifiedShiftCloseoutModal,
} from '@repo/departments/ui';
import { GlassCard } from '@repo/ui/GlassCard';
import { KPICard, KPIGrid } from '@repo/ui/KPI';
import { cn } from '@repo/ui/lib/utils';
import { CheckSquare, ClipboardCheck, Users } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { submitShiftReport } from '~/lib/control-room-shift-report';
import { ControlRoomSubtabs } from '../../control-room/components/ControlRoomSubtabs';
import { SectionHeader } from '../../control-room/components/SectionHeader';
import { ShiftCloseoutForm } from '../../control-room/components/ShiftCloseoutForm';
import {
  type ShiftReportSummary,
  SupervisorApprovalPanel,
} from '../../control-room/components/SupervisorApprovalPanel';
import { ShiftCoverageClient } from '../shift-coverage/ShiftCoverageClient';
import { lockAndSignUnifiedShift } from './actions';
import { exportSignedShiftReportPdf } from './pdf-actions';

interface ShiftCompilationClientProps {
  initialReport: UnifiedShiftReport;
  multiSiteReport?: MultiSiteShiftReport | null;
  departmentId: string;
  departmentSlug: string;
  shiftDate: string;
  shiftType: 'day' | 'night';
  initialSection?: 'handover' | 'coverage' | 'closeout';
  closeoutFleet?: MachineTimeAllocationInput[];
  recentCloseoutReports?: ShiftReportSummary[];
  currentEmployeeId?: string;
  currentRole?: string;
  initialOperatorName?: string;
  initialChecklistReport?: ExistingShiftReport | null;
}

export function ShiftCompilationClient({
  initialReport,
  multiSiteReport,
  departmentId,
  departmentSlug,
  shiftDate,
  shiftType,
  initialSection = 'handover',
  closeoutFleet = [],
  recentCloseoutReports = [],
  currentEmployeeId,
  currentRole,
  initialOperatorName,
  initialChecklistReport = null,
}: ShiftCompilationClientProps) {
  const router = useRouter();
  const [modalOpen, setModalOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<'handover' | 'coverage' | 'closeout'>(
    initialSection
  );
  const [activeTab, setActiveTab] = useState<'department' | 'multisite'>('department');

  const handleSectionChange = (section: 'handover' | 'coverage' | 'closeout') => {
    setActiveSection(section);
    if (typeof window !== 'undefined') {
      const nextUrl = new URL(window.location.href);
      if (section === 'handover') {
        nextUrl.searchParams.delete('tab');
      } else {
        nextUrl.searchParams.set('tab', section);
      }
      window.history.replaceState(null, '', nextUrl.toString());
    }
  };

  const report = initialReport;
  const activeMachines = report.fleet_performance.length;
  const totalLoads = report.production.total_loads;
  const activeBreakdowns = report.breakdowns.filter((b) => b.status === 'active').length;
  const avgAvailability =
    activeMachines > 0
      ? (
          report.fleet_performance.reduce(
            (acc, curr) => acc + curr.mechanical_availability_pct,
            0
          ) / activeMachines
        ).toFixed(1)
      : '100.0';

  const isSupervisorOrAdmin = Boolean(currentRole && ['supervisor', 'admin'].includes(currentRole));

  return (
    <div className="space-y-6">
      {/* SCADA Dashboard / Shift Operations Sub-tab Navigation */}
      <GlassCard padding={false} className="flex flex-wrap items-center gap-2 p-3">
        <ControlRoomSubtabs
          departmentSlug={departmentSlug}
          activeTab="shift-operations"
          borderTop={false}
        />
      </GlassCard>

      {/* Unified Shift Operations Section Switcher */}
      <GlassCard className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <SectionHeader
          title="Shift Operations"
          subtitle="Unified shift handover compilation, roster & machine coverage, and atomic shift closeout."
        />
        <div
          role="tablist"
          aria-label="Shift Operations Views"
          className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/80 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'handover'}
            onClick={() => handleSectionChange('handover')}
            className={cn(
              'inline-flex cursor-pointer items-center gap-2 rounded-lg px-3.5 py-1.5 font-semibold text-xs transition-all',
              activeSection === 'handover'
                ? 'bg-white text-[var(--text-heading)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-heading)]'
            )}
          >
            <ClipboardCheck className="h-3.5 w-3.5" />
            Shift Handover
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'coverage'}
            onClick={() => handleSectionChange('coverage')}
            className={cn(
              'inline-flex cursor-pointer items-center gap-2 rounded-lg px-3.5 py-1.5 font-semibold text-xs transition-all',
              activeSection === 'coverage'
                ? 'bg-white text-[var(--text-heading)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-heading)]'
            )}
          >
            <Users className="h-3.5 w-3.5" />
            Roster &amp; Coverage
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'closeout'}
            onClick={() => handleSectionChange('closeout')}
            className={cn(
              'inline-flex cursor-pointer items-center gap-2 rounded-lg px-3.5 py-1.5 font-semibold text-xs transition-all',
              activeSection === 'closeout'
                ? 'bg-white text-[var(--text-heading)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-heading)]'
            )}
          >
            <CheckSquare className="h-3.5 w-3.5" />
            Shift Closeout
          </button>
        </div>
      </GlassCard>

      {activeSection === 'coverage' ? (
        <ShiftCoverageClient
          departmentId={departmentId}
          departmentSlug={departmentSlug}
          initialDate={shiftDate}
          initialShift={shiftType}
        />
      ) : activeSection === 'closeout' ? (
        <div className="space-y-8">
          {isSupervisorOrAdmin && (
            <SupervisorApprovalPanel
              reports={recentCloseoutReports}
              currentEmployeeId={currentEmployeeId}
              currentRole={currentRole}
            />
          )}
          <ShiftCloseoutForm
            deptId={departmentId}
            shiftDate={shiftDate}
            initialFleet={closeoutFleet}
            operatorName={initialOperatorName}
          />
          <ControlRoomChecklistWidget
            departmentId={departmentId}
            departmentSlug={departmentSlug}
            date={shiftDate}
            shift={shiftType}
            initialOperatorName={initialOperatorName}
            initialReport={initialChecklistReport}
            onSubmitReport={async (report) => {
              await submitShiftReport(report);
            }}
          />
        </div>
      ) : (
        <>
          <ShiftCompilationHeader
            departmentId={departmentId}
            departmentSlug={departmentSlug}
            shiftDate={shiftDate}
            shiftType={shiftType}
            status={report.shift_status.status}
            closedAt={report.shift_status.closed_at}
            onOpenCloseoutModal={() => setModalOpen(true)}
            onExportPdf={exportSignedShiftReportPdf}
          />

          {/* View Switcher: Department Shift vs Multi-Site Operations */}
          <GlassCard padding={false} className="flex items-center justify-between p-3">
            <div className="flex items-center gap-2 rounded-lg border border-arch-border-subtle bg-arch-surface-secondary/70 p-1">
              <button
                type="button"
                onClick={() => setActiveTab('department')}
                className={cn(
                  'rounded-md px-3 py-1.5 font-semibold text-xs transition-all',
                  activeTab === 'department'
                    ? 'bg-white text-arch-text-primary shadow-card'
                    : 'text-arch-text-tertiary hover:text-arch-text-secondary'
                )}
              >
                Department Breakdown
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('multisite')}
                className={cn(
                  'rounded-md px-3 py-1.5 font-semibold text-xs transition-all',
                  activeTab === 'multisite'
                    ? 'bg-white text-arch-text-primary shadow-card'
                    : 'text-arch-text-tertiary hover:text-arch-text-secondary'
                )}
              >
                Multi-Site Operational Report (BKF / EXT / PLANT)
              </button>
            </div>
          </GlassCard>

          {activeTab === 'multisite' && multiSiteReport ? (
            <MultiSiteShiftReportClient initialReport={multiSiteReport} />
          ) : (
            <>
              {/* KPI Overview Summary */}
              <KPIGrid cols={4}>
                <KPICard
                  label="Shift Production"
                  value={`${totalLoads.toLocaleString('en-US')} Loads`}
                  color="green"
                />
                <KPICard label="Active Fleet" value={`${activeMachines} Units`} color="blue" />
                <KPICard
                  label="Avg Mechanical Availability"
                  value={`${avgAvailability}%`}
                  color={Number(avgAvailability) >= 85 ? 'green' : 'default'}
                />
                <KPICard
                  label="Active Breakdowns"
                  value={`${activeBreakdowns} Units`}
                  color={activeBreakdowns > 0 ? 'red' : 'green'}
                />
              </KPIGrid>

              {/* Production & Hauling Breakdown */}
              <ProductionSummaryCard production={report.production} shiftType={shiftType} />

              {/* Machine Performance & Delays */}
              <FleetKpiTable fleet={report.fleet_performance} />

              {/* Engineering Breakdowns & Stoppages */}
              <BreakdownsShiftWidget breakdowns={report.breakdowns} />
            </>
          )}

          {/* Supervisor Closeout Modal */}
          <UnifiedShiftCloseoutModal
            open={modalOpen}
            onClose={() => setModalOpen(false)}
            departmentId={departmentId}
            departmentSlug={departmentSlug}
            shiftDate={shiftDate}
            shiftType={shiftType}
            onSignShift={lockAndSignUnifiedShift}
            onSuccess={() => {
              router.refresh();
            }}
          />
        </>
      )}
    </div>
  );
}
