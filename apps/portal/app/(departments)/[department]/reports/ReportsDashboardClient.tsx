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

import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { ExportButton } from '@/features/analytics/components/ExportButton';
import { saveMonthlyMachineSnapshotAction } from './actions';
import type { BreakdownHoursAllocation } from './breakdown-allocation';
import { CopyReportButton } from './CopyReportButton';
import {
  buildArchivedMonthSnapshot,
  computeFleetMonthlySummaryRows,
  deriveFallbackFleetMachinesFromLogs,
  loadStoredMachineMonthArchives,
  saveStoredMachineMonthArchives,
} from './machine-activity-helpers';
import { ReportsSubtabsToolbar } from './ReportsAnalyticsTabs';
import { ReportsKpiSummarySection } from './ReportsKpiSummarySection';
import { ReportsShiftViewTab } from './ReportsShiftViewTab';
import {
  buildPdfShiftReportPayload,
  computeArchivedReportData,
  computeDailyAggregatedRows,
  computeReportsKpiStats,
  computeShiftComparison,
  computeSiteBreakdown,
  extractUniqueSites,
  filterEngineeringLogItems,
  filterMachineOperationLogs,
  filterShiftReportRows,
} from './reports-analytics-helpers';
import type {
  ArchivedMachineMonthSnapshot,
  FleetMachineItem,
  FleetOperatorItem,
  MachineDailyOverviewRecord,
  MachineOperationLogItem,
  ReportSubtab,
  ReportsDashboardClientProps,
  ShiftReportRow,
} from './reports-types';
import { ShiftActivityDashboard } from './ShiftActivityDashboard';
import { buildPdfSiteGroups } from './ShiftPdfReportTab';

function ReportsTabSkeleton() {
  return (
    <div className="animate-pulse space-y-4 py-4" aria-hidden="true">
      <div className="h-10 w-48 rounded-lg bg-black/[0.05]" />
      <div className="h-64 rounded-xl bg-black/[0.04]" />
      <div className="h-48 rounded-xl bg-black/[0.03]" />
    </div>
  );
}

const MachineMonthlySheetTab = dynamic(
  () => import('./MachineMonthlySheetTab').then((m) => ({ default: m.MachineMonthlySheetTab })),
  { loading: () => <ReportsTabSkeleton /> }
);

const MachineMonthlySummaryTab = dynamic(
  () => import('./MachineMonthlySummaryTab').then((m) => ({ default: m.MachineMonthlySummaryTab })),
  { loading: () => <ReportsTabSkeleton /> }
);

const ReportsDayViewTab = dynamic(
  () => import('./ReportsAnalyticsTabs').then((m) => ({ default: m.ReportsDayViewTab })),
  { loading: () => <ReportsTabSkeleton /> }
);

const ReportsArchivedViewTab = dynamic(
  () => import('./ReportsAnalyticsTabs').then((m) => ({ default: m.ReportsArchivedViewTab })),
  { loading: () => <ReportsTabSkeleton /> }
);

const ShiftPdfReportTab = dynamic(
  () => import('./ShiftPdfReportTab').then((m) => ({ default: m.ShiftPdfReportTab })),
  { loading: () => <ReportsTabSkeleton /> }
);

export type { MachineOperationLogItem, ReportSubtab, ReportsDashboardClientProps, ShiftReportRow };

const EMPTY_QUERY_WARNINGS: string[] = [];
const EMPTY_FLEET_MACHINES: FleetMachineItem[] = [];
const EMPTY_FLEET_OPERATORS: FleetOperatorItem[] = [];
const EMPTY_MACHINE_DAILY_RECORDS: MachineDailyOverviewRecord[] = [];
const EMPTY_BREAKDOWN_ALLOCATIONS: BreakdownHoursAllocation[] = [];

export function ReportsDashboardClient({
  departmentId,
  departmentSlug,
  departmentName,
  initialTab = 'shift',
  todayStr,
  currentShift,
  fromDateStr,
  toDateStr,
  totalFleetCount,
  coveredFleetCount,
  missingCoverage,
  shiftRows,
  machineOperationLogs,
  engineeringLogs,
  csvContent,
  exportRows,
  pdfReportData,
  queryWarnings = EMPTY_QUERY_WARNINGS,
  fleetMachines = EMPTY_FLEET_MACHINES,
  fleetOperators = EMPTY_FLEET_OPERATORS,
  machineDailyRecords = EMPTY_MACHINE_DAILY_RECORDS,
  breakdownAllocations = EMPTY_BREAKDOWN_ALLOCATIONS,
}: ReportsDashboardClientProps) {
  const [activeTab, setActiveTab] = useState<ReportSubtab>(initialTab);
  const [shiftView, setShiftView] = useState<'overview' | 'activity'>('overview');
  const [, startTabTransition] = useTransition();
  const [shiftFilter, setShiftFilter] = useState<'all' | 'day' | 'night'>('all');
  const [siteFilter, setSiteFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [showMissingMachines, setShowMissingMachines] = useState<boolean>(false);

  const currentMonthPrefix = todayStr.slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthPrefix);
  const [machineShiftType, setMachineShiftType] = useState<'day' | 'night'>(currentShift);

  const fallbackFleet = useMemo(
    () =>
      deriveFallbackFleetMachinesFromLogs({
        fleetMachines,
        machineOperationLogs,
      }),
    [fleetMachines, machineOperationLogs]
  );

  const effectiveMachines = fallbackFleet.machines;
  const [selectedMachineId, setSelectedMachineId] = useState<string>(
    () => effectiveMachines[0]?.id ?? ''
  );

  const [liveMachineRecords, setLiveMachineRecords] = useState<MachineDailyOverviewRecord[]>(() =>
    machineDailyRecords.length > 0 ? [...machineDailyRecords] : [...fallbackFleet.records]
  );

  const isMonthRelatedTab =
    activeTab === 'monthly-summary' || activeTab === 'machine-30d' || activeTab === 'archived';

  const initialArchivedSnapshots = useMemo(() => {
    if (!isMonthRelatedTab) {
      return [];
    }
    const distinctMonths = new Set<string>();
    const fromMonth = fromDateStr.slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(fromMonth)) {
      distinctMonths.add(fromMonth);
    }
    distinctMonths.add(currentMonthPrefix);
    for (const rec of liveMachineRecords) {
      distinctMonths.add(rec.date.slice(0, 7));
    }

    return Array.from(distinctMonths)
      .sort((a, b) => b.localeCompare(a))
      .map((monthStr) =>
        buildArchivedMonthSnapshot({
          monthPrefix: monthStr,
          fleetMachines: effectiveMachines,
          shiftType: machineShiftType,
          records: liveMachineRecords,
          isSealed: monthStr < currentMonthPrefix,
          breakdownAllocations,
        })
      );
  }, [
    isMonthRelatedTab,
    fromDateStr,
    currentMonthPrefix,
    effectiveMachines,
    machineShiftType,
    liveMachineRecords,
    breakdownAllocations,
  ]);

  const [archivedSnapshots, setArchivedSnapshots] =
    useState<ArchivedMachineMonthSnapshot[]>(initialArchivedSnapshots);
  const hasHydratedArchivesRef = useRef(false);

  useEffect(() => {
    if (!isMonthRelatedTab || hasHydratedArchivesRef.current) return;
    if (initialArchivedSnapshots.length > 0) {
      hasHydratedArchivesRef.current = true;
      setArchivedSnapshots(loadStoredMachineMonthArchives(initialArchivedSnapshots));
    }
  }, [isMonthRelatedTab, initialArchivedSnapshots]);

  const searchParams = useSearchParams?.() ?? null;
  const urlTabParam = searchParams?.get('tab');
  const lastSyncedUrlTabRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (lastSyncedUrlTabRef.current === urlTabParam) return;
    lastSyncedUrlTabRef.current = urlTabParam;
    if (
      urlTabParam === 'pdf-report' ||
      urlTabParam === 'day' ||
      urlTabParam === 'machine-30d' ||
      urlTabParam === 'monthly-summary' ||
      urlTabParam === 'archived' ||
      urlTabParam === 'shift'
    ) {
      setActiveTab(urlTabParam);
    } else if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [urlTabParam, initialTab]);

  const handleUpsertMachineRecord = (updatedRecord: MachineDailyOverviewRecord) => {
    setLiveMachineRecords((prev) => {
      const matchIdx = prev.findIndex(
        (rec) =>
          rec.machineId === updatedRecord.machineId &&
          rec.date === updatedRecord.date &&
          rec.shiftType === updatedRecord.shiftType
      );
      if (matchIdx === -1) {
        return [...prev, updatedRecord];
      }
      return prev.map((rec, idx) => (idx === matchIdx ? updatedRecord : rec));
    });
  };

  const isSelectedMonthSealed = useMemo(() => {
    const matchSnap = archivedSnapshots.find((snap) => snap.month === selectedMonth);
    return Boolean(matchSnap?.isSealed);
  }, [archivedSnapshots, selectedMonth]);

  const handleArchiveAndSealMonth = async () => {
    const sealedSnapshot = buildArchivedMonthSnapshot({
      monthPrefix: selectedMonth,
      fleetMachines: effectiveMachines,
      shiftType: machineShiftType,
      records: liveMachineRecords,
      isSealed: true,
      breakdownAllocations,
    });
    const nextSnapshots = [
      sealedSnapshot,
      ...archivedSnapshots.filter((snap) => snap.month !== selectedMonth),
    ].sort((a, b) => b.month.localeCompare(a.month));
    setArchivedSnapshots(nextSnapshots);
    saveStoredMachineMonthArchives(nextSnapshots);

    // Synchronize to Supabase PostgreSQL cloud storage asynchronously
    try {
      await saveMonthlyMachineSnapshotAction({
        departmentId,
        month: selectedMonth,
        shiftType: machineShiftType,
        machineCount: sealedSnapshot.machineCount,
        totalSmrWorked: sealedSnapshot.totalSmrWorked,
        fleetAvailabilityPercent: sealedSnapshot.fleetAvailabilityPercent,
        fleetUtilizationPercent: sealedSnapshot.fleetUtilizationPercent,
        totalBreakdownHours: Number(
          sealedSnapshot.summaries.reduce((acc, r) => acc + (r.delays.breakdown ?? 0), 0).toFixed(1)
        ),
        isSealed: true,
        records: sealedSnapshot.records as unknown as Record<string, unknown>[],
        summaries: sealedSnapshot.summaries as unknown as Record<string, unknown>[],
      });
      toast.success(
        `Archived & sealed ${selectedMonth} (${sealedSnapshot.machineCount} machine 30-day tables) into Cloud Machine Activity Database.`
      );
    } catch {
      toast.success(
        `Archived & sealed ${selectedMonth} (${sealedSnapshot.machineCount} machine 30-day tables) into Local Machine Activity Database.`
      );
    }
  };

  const monthlySummaryRows = useMemo(() => {
    if (!isMonthRelatedTab) {
      return [];
    }
    return computeFleetMonthlySummaryRows({
      fleetMachines: effectiveMachines,
      monthPrefix: selectedMonth,
      shiftType: machineShiftType,
      records: liveMachineRecords,
      breakdownAllocations,
    });
  }, [
    isMonthRelatedTab,
    effectiveMachines,
    selectedMonth,
    machineShiftType,
    liveMachineRecords,
    breakdownAllocations,
  ]);

  const handleSelectTab = (nextTab: ReportSubtab) => {
    startTabTransition(() => {
      setActiveTab(nextTab);
    });
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', nextTab);
      window.history.replaceState(null, '', `${url.pathname}${url.search}`);
    }
  };

  const allSites = useMemo(
    () => extractUniqueSites(shiftRows, machineOperationLogs),
    [shiftRows, machineOperationLogs]
  );

  const kpiStats = useMemo(
    () =>
      computeReportsKpiStats(
        shiftRows,
        todayStr,
        engineeringLogs,
        totalFleetCount,
        coveredFleetCount
      ),
    [shiftRows, todayStr, engineeringLogs, totalFleetCount, coveredFleetCount]
  );

  const filteredShiftRows = useMemo(
    () => filterShiftReportRows(shiftRows, shiftFilter, siteFilter, deferredSearchQuery),
    [shiftRows, shiftFilter, siteFilter, deferredSearchQuery]
  );

  const filteredMachineOps = useMemo(
    () =>
      filterMachineOperationLogs(
        machineOperationLogs,
        shiftFilter,
        siteFilter,
        deferredSearchQuery
      ),
    [machineOperationLogs, shiftFilter, siteFilter, deferredSearchQuery]
  );

  const filteredEngineeringLogs = useMemo(
    () => filterEngineeringLogItems(engineeringLogs, shiftFilter, deferredSearchQuery),
    [engineeringLogs, shiftFilter, deferredSearchQuery]
  );

  const shiftComparison = useMemo(
    () => computeShiftComparison(filteredShiftRows),
    [filteredShiftRows]
  );

  const siteBreakdown = useMemo(() => computeSiteBreakdown(filteredShiftRows), [filteredShiftRows]);

  const dailyAggregatedRows = useMemo(
    () => computeDailyAggregatedRows(shiftRows, siteFilter),
    [shiftRows, siteFilter]
  );

  const archivedData = useMemo(
    () =>
      computeArchivedReportData(shiftRows, shiftFilter, siteFilter, deferredSearchQuery, todayStr),
    [shiftRows, shiftFilter, siteFilter, deferredSearchQuery, todayStr]
  );

  const pdfSiteGroups = useMemo(() => buildPdfSiteGroups(filteredMachineOps), [filteredMachineOps]);

  const pdfShiftReportData = useMemo(
    () =>
      buildPdfShiftReportPayload({
        pdfSiteGroups,
        pdfReportData,
        departmentName,
        todayStr,
        fromDateStr,
        toDateStr,
        shiftFilter,
      }),
    [pdfSiteGroups, pdfReportData, departmentName, todayStr, fromDateStr, toDateStr, shiftFilter]
  );

  return (
    <div className="space-y-6">
      <ReportsKpiSummarySection
        departmentName={departmentName}
        currentShift={currentShift}
        todayStr={todayStr}
        queryWarnings={queryWarnings}
        kpiStats={kpiStats}
        coveredFleetCount={coveredFleetCount}
        totalFleetCount={totalFleetCount}
        missingCoverage={missingCoverage}
        showMissingMachines={showMissingMachines}
        onToggleMissingMachines={() => setShowMissingMachines((v) => !v)}
        onCloseMissingMachines={() => setShowMissingMachines(false)}
      />

      <ReportsSubtabsToolbar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        filteredShiftRowsCount={filteredShiftRows.length}
        dailyAggregatedRowsCount={dailyAggregatedRows.length}
        monthlyRollupsCount={archivedData.monthlyRollups.length}
        historicalRowsCount={archivedData.historicalRows.length}
        pdfSiteGroupsCount={pdfSiteGroups.length}
        fleetMachinesCount={effectiveMachines.length}
        shiftFilter={shiftFilter}
        onShiftFilterChange={setShiftFilter}
        allSites={allSites}
        siteFilter={siteFilter}
        onSiteFilterChange={setSiteFilter}
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
      />

      {activeTab === 'shift' && (
        <div className="space-y-4">
          <div
            role="tablist"
            aria-label="Shift report views"
            className="no-print flex flex-wrap gap-2 border-[var(--border-default)] border-b pb-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={shiftView === 'overview'}
              onClick={() => setShiftView('overview')}
              className="rounded-lg border border-[var(--border-default)] px-3 py-1.5 font-semibold text-[var(--text-secondary)] text-xs"
            >
              Overview
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={shiftView === 'activity'}
              onClick={() => setShiftView('activity')}
              className="rounded-lg border border-[var(--border-default)] px-3 py-1.5 font-semibold text-[var(--text-secondary)] text-xs"
            >
              Activity
            </button>
          </div>
          {shiftView === 'overview' ? (
            <ReportsShiftViewTab
              departmentId={departmentId}
              departmentName={departmentName}
              todayStr={todayStr}
              currentShift={currentShift}
              fromDateStr={fromDateStr}
              toDateStr={toDateStr}
              shiftFilter={shiftFilter}
              shiftComparison={shiftComparison}
              siteBreakdown={siteBreakdown}
              filteredShiftRows={filteredShiftRows}
              filteredMachineOps={filteredMachineOps}
              filteredEngineeringLogs={filteredEngineeringLogs}
            />
          ) : (
            <ShiftActivityDashboard departmentId={departmentId} logs={machineOperationLogs} />
          )}
        </div>
      )}

      {activeTab === 'day' && (
        <ReportsDayViewTab dailyAggregatedRows={dailyAggregatedRows} todayStr={todayStr} />
      )}

      {activeTab === 'machine-30d' && (
        <MachineMonthlySheetTab
          departmentId={departmentId}
          fleetMachines={effectiveMachines}
          fleetOperators={fleetOperators}
          selectedMachineId={selectedMachineId}
          onSelectMachineId={setSelectedMachineId}
          selectedMonth={selectedMonth}
          onSelectMonth={setSelectedMonth}
          shiftType={machineShiftType}
          onShiftTypeChange={setMachineShiftType}
          records={liveMachineRecords}
          onUpsertRecord={handleUpsertMachineRecord}
          isMonthSealed={isSelectedMonthSealed}
          onArchiveAndSealMonth={handleArchiveAndSealMonth}
          onOpenMonthlySummary={() => handleSelectTab('monthly-summary')}
          engineeringLogs={engineeringLogs}
          breakdownAllocations={breakdownAllocations}
        />
      )}

      {activeTab === 'monthly-summary' && (
        <MachineMonthlySummaryTab
          selectedMonth={selectedMonth}
          onSelectMonth={setSelectedMonth}
          shiftType={machineShiftType}
          onShiftTypeChange={setMachineShiftType}
          summaryRows={monthlySummaryRows}
          archivedSnapshots={archivedSnapshots}
          isMonthSealed={isSelectedMonthSealed}
          onArchiveAndSealMonth={handleArchiveAndSealMonth}
          onInspectMachine30Day={(machineId) => {
            setSelectedMachineId(machineId);
            handleSelectTab('machine-30d');
          }}
          engineeringLogs={engineeringLogs}
        />
      )}

      {activeTab === 'archived' && (
        <ReportsArchivedViewTab
          archivedData={archivedData}
          fromDateStr={fromDateStr}
          toDateStr={toDateStr}
          currentMonthPrefix={currentMonthPrefix}
          archivedMachineSnapshots={archivedSnapshots}
          onOpenArchivedMonth30Day={(monthStr) => {
            setSelectedMonth(monthStr);
            handleSelectTab('machine-30d');
          }}
          onOpenArchivedMonthSummary={(monthStr) => {
            setSelectedMonth(monthStr);
            handleSelectTab('monthly-summary');
          }}
        />
      )}

      {activeTab === 'pdf-report' && (
        <ShiftPdfReportTab
          departmentId={departmentId}
          departmentName={departmentName}
          todayStr={todayStr}
          currentShift={currentShift}
          fromDateStr={fromDateStr}
          toDateStr={toDateStr}
          shiftFilter={shiftFilter}
          pdfSiteGroups={pdfSiteGroups}
          pdfShiftReportData={pdfShiftReportData}
        />
      )}

      <div
        data-testid="reports-dashboard-action-bar"
        className="no-print flex flex-wrap items-center justify-end gap-2 pt-4"
      >
        <CopyReportButton csvContent={csvContent} />
        <ExportButton
          filename={`${departmentSlug}-report-${fromDateStr}-to-${toDateStr}`}
          rows={exportRows}
        />
      </div>
    </div>
  );
}
