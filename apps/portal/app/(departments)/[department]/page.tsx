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

import { Divider } from '@repo/ui/Divider';
import { GlassCard } from '@repo/ui/GlassCard';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { ErrorBoundary } from '~/components/ErrorBoundary';
import { getAuditEquipmentSnapshot } from '~/features/departments/components/audit-equipment/actions';
import { getPlantProcessingWorkspaceData } from '~/features/departments/components/plant-processing/actions';
import { getCachedPresentationSnapshot } from '~/features/departments/components/presentation/presentation-data';
import { getDepartmentContext } from '~/lib/dept-context';
import { ControlRoomQuickNav } from '../control-room/components/ControlRoomQuickNav';
import { ControlRoomSubtabs } from '../control-room/components/ControlRoomSubtabs';

function WorkspaceSkeleton() {
  return (
    <div className="space-y-6">
      <div className="h-32 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
      <div className="h-96 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
    </div>
  );
}

function TargetBannerSkeleton() {
  return <div className="h-20 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />;
}

function ControlRoomSummaryGridSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
      <div className="h-28 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
      <div className="h-28 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
      <div className="h-28 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
      <div className="h-28 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
      <div className="h-28 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
    </div>
  );
}

function NonControlRoomSummaryGridSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      <div className="h-28 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
      <div className="h-28 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
      <div className="h-28 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
    </div>
  );
}

const OfficeWorkspaceClient = dynamic(
  () =>
    import('~/features/departments/components/office/OfficeWorkspaceClient').then(
      (mod) => mod.OfficeWorkspaceClient
    ),
  { loading: () => <WorkspaceSkeleton /> }
);

const PresentationWorkspaceClient = dynamic(
  () =>
    import('~/features/departments/components/presentation/PresentationWorkspaceClient').then(
      (mod) => mod.PresentationWorkspaceClient
    ),
  { loading: () => <WorkspaceSkeleton /> }
);

const AuditEquipmentWorkspaceClient = dynamic(
  () =>
    import('~/features/departments/components/audit-equipment/AuditEquipmentWorkspaceClient').then(
      (mod) => mod.AuditEquipmentWorkspaceClient
    ),
  { loading: () => <WorkspaceSkeleton /> }
);

const PlantInventoryWorkspaceClient = dynamic(
  () =>
    import('~/features/departments/components/plant-inventory/PlantInventoryWorkspaceClient').then(
      (mod) => mod.PlantInventoryWorkspaceClient
    ),
  { loading: () => <WorkspaceSkeleton /> }
);

const PlantHourlySheetClient = dynamic(
  () =>
    import('~/features/departments/components/plant-processing/PlantHourlySheetClient').then(
      (mod) => mod.PlantHourlySheetClient
    ),
  { loading: () => <WorkspaceSkeleton /> }
);

const ProductionDashboard = dynamic(
  () =>
    import('~/features/departments/components/production/ProductionDashboard').then(
      (mod) => mod.ProductionDashboard
    ),
  { loading: () => <WorkspaceSkeleton /> }
);

const MonthlyProductionTargetBanner = dynamic(
  () =>
    import('~/features/departments/components/production/ProductionDashboard').then(
      (mod) => mod.MonthlyProductionTargetBanner
    ),
  { loading: () => <TargetBannerSkeleton /> }
);

const ControlRoomSummaryGridClient = dynamic(
  () => import('./ControlRoomSummaryGridClient').then((mod) => mod.ControlRoomSummaryGridClient),
  { loading: () => <ControlRoomSummaryGridSkeleton /> }
);

const NonControlRoomSummaryGridClient = dynamic(
  () =>
    import('./NonControlRoomSummaryGridClient').then((mod) => mod.NonControlRoomSummaryGridClient),
  { loading: () => <NonControlRoomSummaryGridSkeleton /> }
);

const ReportsPage = dynamic(() => import('./reports/page'), {
  loading: () => <WorkspaceSkeleton />,
});

// AGENT-TRACE: ControlRoomWidgets consolidated dynamic island — co-locates all control-room
// specific widgets (ScadaPanel, AlertPanel, ActivityFeed, Checklist, ShiftCoverage) to prevent
// bundle fragmentation and reduce React reconciliation passes on non-control room pages.
const ControlRoomWidgets = dynamic(
  () => import('./ControlRoomWidgets').then((m) => m.ControlRoomWidgets),
  {
    loading: () => (
      <div className="space-y-6">
        <div className="h-64 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
        <div className="h-96 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="h-[400px] animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
          <div className="h-[400px] animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
        </div>
        <div className="h-[400px] animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
      </div>
    ),
  }
);

function PlantInventoryDashboard({ today }: { today: string }) {
  return (
    <ErrorBoundary context="Department Dashboard: plant-inventory">
      <PlantInventoryWorkspaceClient mode="dashboard" today={today} />
    </ErrorBoundary>
  );
}

export default async function DepartmentDashboard({
  params,
  searchParams,
}: {
  params: Promise<{ department: string }>;
  searchParams?: Promise<{ from?: string; to?: string; tab?: string; month?: string }>;
}) {
  await connection();
  const { department: deptSlug } = await params;

  if (deptSlug === 'availability-utilization') {
    return (
      <ReportsPage
        params={params}
        searchParams={searchParams ?? Promise.resolve({ tab: 'machine-30d' })}
      />
    );
  }

  const { dept, deptId, today } = await getDepartmentContext({
    department: deptSlug,
  });

  if (deptSlug === 'plant-processing') {
    const plantData = await getPlantProcessingWorkspaceData(today);
    return (
      <PlantHourlySheetClient
        initialDate={plantData.currentDate}
        initialSheets={plantData.initialSheets}
        initialDelays={plantData.initialDelays}
        dataSource={plantData.dataSource}
        mode="dashboard"
      />
    );
  }

  if (deptSlug === 'plant-inventory') {
    return <PlantInventoryDashboard today={today} />;
  }

  if (deptSlug === 'office') {
    return (
      <ErrorBoundary context="Department Dashboard: office">
        <OfficeWorkspaceClient mode="dashboard" today={today} />
      </ErrorBoundary>
    );
  }

  if (deptSlug === 'presentation') {
    const snapshot = await getCachedPresentationSnapshot();
    return (
      <ErrorBoundary context="Department Dashboard: presentation">
        <PresentationWorkspaceClient mode="deck" snapshot={snapshot} />
      </ErrorBoundary>
    );
  }

  if (deptSlug === 'audit-equipment') {
    const snapshot = await getAuditEquipmentSnapshot('scanner');
    return (
      <ErrorBoundary context="Department Dashboard: audit-equipment">
        <AuditEquipmentWorkspaceClient mode="scanner-audit" initialSnapshot={snapshot} />
      </ErrorBoundary>
    );
  }

  if (deptSlug === 'production') {
    const resolvedSearchParams = searchParams ? await searchParams : undefined;
    return (
      <Suspense
        fallback={
          <div className="fixed inset-0 flex items-center justify-center bg-transparent">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-500/20 border-t-[var(--accent-blue)]" />
          </div>
        }
      >
        <ProductionDashboard deptId={deptId} month={resolvedSearchParams?.month} />
      </Suspense>
    );
  }

  const isControlRoom = dept.type === 'control_room';

  return (
    // AGENT-TRACE: ErrorBoundary wraps entire dashboard for graceful degradation
    // Context helps identify which department/feature failed
    <ErrorBoundary context={`Department Dashboard: ${deptSlug}`}>
      <div className="space-y-6">
        {isControlRoom ? (
          <>
            <GlassCard hover accent="charcoal">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <h2 className="font-bold text-2xl text-[var(--text-heading)] tracking-tight">
                    Control Room Dashboard
                  </h2>
                  <p className="mt-1 text-[var(--text-secondary)] text-sm">
                    Live SCADA monitoring, production metrics, and shift dispatch.
                  </p>
                </div>
                <div className="flex items-center gap-3 self-start sm:self-auto">
                  <ControlRoomQuickNav />
                </div>
              </div>

              {/* Dashboard Sub-tabs: SCADA Dashboard & Shift Operations (Previous / Current Shift) */}
              <ControlRoomSubtabs departmentSlug={deptSlug} activeTab="scada" />
            </GlassCard>

            <Divider variant="fading" />

            {/* Control Room Summary Grid - Client-side with React Query */}
            <Suspense
              fallback={
                <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
                  <div className="h-28 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
                  <div className="h-28 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
                  <div className="h-28 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
                  <div className="h-28 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
                  <div className="h-28 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
                </div>
              }
            >
              <ControlRoomSummaryGridClient deptId={deptId} today={today} />
            </Suspense>

            {/* Cross-Department Monthly Coal & Waste Target Pulled from Production */}
            <Suspense
              fallback={<div className="h-20 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />}
            >
              <MonthlyProductionTargetBanner />
            </Suspense>

            {/* AGENT-TRACE: Quick Actions - UX improvements based on heuristics:
                 - Single primary action (machine operations) to reduce cognitive load
                 - Removed duplicate "Log Delay" button that went to same destination
                 - Clear visual hierarchy: primary (blue) vs secondary (outline) buttons
                 - Action labels are self-evident and match system capabilities
            */}
            <div className="flex flex-wrap gap-3">
              <Link
                href={`/${deptSlug}/machine-operations`}
                className="gold-steel-border gold-steel-border-slim rounded-lg border-[var(--accent-blue)]/20 border-b-2 bg-[var(--accent-blue)] px-4 py-2 font-medium text-sm text-white transition-all duration-200 hover:scale-[1.02] hover:bg-[var(--accent-blue)]/90 active:scale-[0.98]"
              >
                Delays
              </Link>
              <Link
                href={`/${deptSlug}/hourly-loads`}
                className="gold-steel-border gold-steel-border-slim rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-4 py-2 font-medium text-[var(--text-secondary)] text-sm transition-all duration-200 hover:scale-[1.02] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-heading)] active:scale-[0.98]"
              >
                Update Loads
              </Link>
            </div>

            {/* Consolidated Dynamic Control Room Widgets */}
            <ControlRoomWidgets deptId={deptId} deptSlug={deptSlug} today={today} />
          </>
        ) : (
          <>
            <GlassCard hover accent="charcoal">
              <h2 className="font-bold text-2xl text-[var(--text-heading)]">Dashboard</h2>
            </GlassCard>

            <Divider variant="fading" />

            {/* Non-Control Room Summary Grid - Client-side with React Query */}
            <Suspense
              fallback={
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div className="h-28 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
                  <div className="h-28 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
                  <div className="h-28 animate-pulse rounded-2xl bg-[var(--bg-tertiary)]" />
                </div>
              }
            >
              <NonControlRoomSummaryGridClient deptId={deptId} today={today} />
            </Suspense>
          </>
        )}
      </div>
    </ErrorBoundary>
  );
}
