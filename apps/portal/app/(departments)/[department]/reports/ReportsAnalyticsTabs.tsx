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

import { GlassCard } from '@repo/ui/GlassCard';
import { Input } from '@repo/ui/Input';
import {
  Archive,
  Calendar,
  Clock,
  Database,
  FileText,
  Lock,
  Search,
  Table2,
  Wrench,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import type {
  ArchivedMachineMonthSnapshot,
  ArchivedReportData,
  DailyAggregatedRow,
  ReportSubtab,
} from './reports-types';

const MachineMultiMonthTrendChart = dynamic(
  () => import('./MachineMultiMonthTrendChart').then((mod) => mod.MachineMultiMonthTrendChart),
  { ssr: false }
);

interface ReportsSubtabsToolbarProps {
  activeTab: ReportSubtab;
  onSelectTab: (tab: ReportSubtab) => void;
  filteredShiftRowsCount: number;
  dailyAggregatedRowsCount: number;
  monthlyRollupsCount: number;
  historicalRowsCount: number;
  pdfSiteGroupsCount: number;
  fleetMachinesCount?: number;
  shiftFilter: 'all' | 'day' | 'night';
  onShiftFilterChange: (shift: 'all' | 'day' | 'night') => void;
  allSites: string[];
  siteFilter: string;
  onSiteFilterChange: (site: string) => void;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
}

export function ReportsSubtabsToolbar({
  activeTab,
  onSelectTab,
  filteredShiftRowsCount,
  dailyAggregatedRowsCount,
  monthlyRollupsCount,
  historicalRowsCount,
  pdfSiteGroupsCount,
  fleetMachinesCount = 0,
  shiftFilter,
  onShiftFilterChange,
  allSites,
  siteFilter,
  onSiteFilterChange,
  searchQuery,
  onSearchQueryChange,
}: ReportsSubtabsToolbarProps) {
  const activeViewBadge =
    activeTab === 'shift'
      ? `${filteredShiftRowsCount} rows`
      : activeTab === 'day'
        ? `${dailyAggregatedRowsCount} days`
        : activeTab === 'machine-30d'
          ? '30d sheet'
          : activeTab === 'monthly-summary'
            ? `${fleetMachinesCount} units`
            : activeTab === 'archived'
              ? `${monthlyRollupsCount}m / ${historicalRowsCount}`
              : `${pdfSiteGroupsCount} site${pdfSiteGroupsCount === 1 ? '' : 's'}`;

  return (
    <div className="no-print flex flex-col justify-between gap-4 border-[var(--border-default)] border-b pb-3 md:flex-row md:items-center">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="gold-steel-border gold-steel-border-slim inline-flex items-center gap-2 rounded-xl border border-[var(--border-default)] bg-white px-3 py-1.5 shadow-2xs">
          <FileText className="h-4 w-4 shrink-0 text-[var(--accent-blue)]" aria-hidden="true" />
          <label
            htmlFor="report-views-select"
            className="font-bold text-slate-600 text-xs uppercase tracking-wider"
          >
            View:
          </label>
          <select
            id="report-views-select"
            aria-label="Select Report View"
            data-testid="report-view-dropdown"
            value={activeTab}
            onChange={(e) => onSelectTab(e.target.value as ReportSubtab)}
            className="cursor-pointer bg-transparent pr-2 font-bold text-slate-900 text-sm focus:outline-none"
          >
            <option value="shift">Shift ({filteredShiftRowsCount})</option>
            <option value="day">Day ({dailyAggregatedRowsCount})</option>
            <option value="machine-30d">30-Day Machine Sheet (30d)</option>
            <option value="monthly-summary">Monthly Summary ({fleetMachinesCount})</option>
            <option value="archived">
              Archived ({monthlyRollupsCount}m / {historicalRowsCount})
            </option>
            <option value="pdf-report">
              PDF Report ({pdfSiteGroupsCount} site{pdfSiteGroupsCount === 1 ? '' : 's'})
            </option>
          </select>
          <span className="rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 font-bold font-mono text-[11px] text-blue-900">
            {activeViewBadge}
          </span>
        </div>

        {/* Accessible tablist for keyboard/AT & unit-test navigation */}
        <div role="tablist" aria-label="Report Views" className="sr-only">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'shift'}
            onClick={() => onSelectTab('shift')}
          >
            <Clock className="h-4 w-4" />
            Shift <span>{filteredShiftRowsCount}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'day'}
            onClick={() => onSelectTab('day')}
          >
            <Calendar className="h-4 w-4" />
            Day <span>{dailyAggregatedRowsCount}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'machine-30d'}
            onClick={() => onSelectTab('machine-30d')}
          >
            <Wrench className="h-4 w-4" />
            30-Day Machine Sheet <span>30d</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'monthly-summary'}
            onClick={() => onSelectTab('monthly-summary')}
          >
            <Table2 className="h-4 w-4" />
            Monthly Summary <span>{fleetMachinesCount}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'archived'}
            onClick={() => onSelectTab('archived')}
          >
            <Archive className="h-4 w-4" />
            Archived{' '}
            <span>
              {monthlyRollupsCount}m / {historicalRowsCount}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'pdf-report'}
            onClick={() => onSelectTab('pdf-report')}
          >
            <FileText className="h-4 w-4" />
            PDF Report{' '}
            <span>
              {pdfSiteGroupsCount} site{pdfSiteGroupsCount === 1 ? '' : 's'}
            </span>
          </button>
        </div>
      </div>

      {/* Interactive Quick Filters (Shift Dropdown, Site Dropdown, Search) */}
      <div className="flex flex-wrap items-center gap-2.5">
        {activeTab !== 'day' && (
          <div className="gold-steel-border gold-steel-border-slim inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-white px-2.5 py-1.5 shadow-2xs">
            <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--accent-blue)]" aria-hidden="true" />
            <select
              aria-label="Filter by shift"
              data-testid="shift-filter-dropdown"
              value={shiftFilter}
              onChange={(e) => onShiftFilterChange(e.target.value as 'all' | 'day' | 'night')}
              className="cursor-pointer bg-transparent font-semibold text-slate-900 text-xs focus:outline-none"
            >
              <option value="all">All Shifts</option>
              <option value="day">Day Shift</option>
              <option value="night">Night Shift</option>
            </select>
          </div>
        )}

        {allSites.length > 0 && (
          <select
            aria-label="Filter by site"
            value={siteFilter}
            onChange={(e) => onSiteFilterChange(e.target.value)}
            className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-secondary)] px-3 py-1.5 text-[var(--text-heading)] text-xs focus:border-[var(--accent-blue)] focus:outline-none"
          >
            <option value="all">All Sites ({allSites.length})</option>
            {allSites.map((site) => (
              <option key={site} value={site}>
                {site}
              </option>
            ))}
          </select>
        )}

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 z-10 h-3.5 w-3.5 -translate-y-1/2 text-[var(--accent-blue)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder="Search machine, site, date..."
            className="gold-steel-border gold-steel-border-slim w-48 rounded-full border border-accent-gold/60 bg-white/95 py-1.5 pr-3.5 pl-8 font-medium text-[var(--text-heading)] text-xs ring-1 ring-accent-gold/30 focus:outline-none sm:w-56"
          />
        </div>
      </div>
    </div>
  );
}

interface ReportsDayViewTabProps {
  dailyAggregatedRows: DailyAggregatedRow[];
  todayStr: string;
}

export function ReportsDayViewTab({ dailyAggregatedRows, todayStr }: ReportsDayViewTabProps) {
  return (
    <div className="space-y-6">
      {/* Visual Daily Volume Trend Bars */}
      <GlassCard className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-[var(--text-heading)] text-base">
              Daily Consolidated Production Trend (Day + Night Combined)
            </h3>
            <p className="text-[var(--text-muted)] text-xs">
              Visual daily volume comparison (Haul BCM + Dozer Roll-over BCM) for CEO &amp;
              Operational review
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="flex items-center gap-1.5 text-[var(--accent-blue)]">
              <span className="h-2.5 w-2.5 rounded-sm bg-[var(--accent-blue)]" />
              Haul / Excavator BCM
            </span>
            <span className="flex items-center gap-1.5 text-accent-green">
              <span className="h-2.5 w-2.5 rounded-sm bg-accent-green" />
              Dozer Roll-over BCM (Hours &times; 250)
            </span>
          </div>
        </div>

        <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
          {dailyAggregatedRows.slice(0, 14).map((d) => {
            const haulRatio = d.totalBcm > 0 ? (d.haulBcm / d.totalBcm) * d.bcmPct : 0;
            const dozerRatio = d.totalBcm > 0 ? (d.dozerRolloverBcm / d.totalBcm) * d.bcmPct : 0;
            return (
              <div key={d.date} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium font-mono text-[var(--text-heading)]">
                    {d.date}
                    {d.date === todayStr && (
                      <span className="ml-2 rounded bg-accent-green/10 px-1.5 py-0.5 text-[10px] text-accent-green">
                        TODAY
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-[var(--text-secondary)]">
                    <strong className="text-[var(--text-heading)]">
                      {Number(d.totalBcm.toFixed(1)).toLocaleString('en-US')} BCM
                    </strong>{' '}
                    ({d.loads.toLocaleString('en-US')} loads · {d.hours.toFixed(1)}h ·{' '}
                    {d.bcmPerHour.toFixed(1)} BCM/h)
                  </span>
                </div>
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-tertiary)]">
                  <div
                    className="h-full bg-[var(--accent-blue)] transition-all"
                    style={{ width: `${Math.max(haulRatio, d.haulBcm > 0 ? 2 : 0)}%` }}
                  />
                  <div
                    className="h-full bg-accent-green transition-all"
                    style={{
                      width: `${Math.max(dozerRatio, d.dozerRolloverBcm > 0 ? 2 : 0)}%`,
                    }}
                  />
                </div>
              </div>
            );
          })}
          {dailyAggregatedRows.length === 0 && (
            <p className="py-8 text-center text-[var(--text-muted)] text-xs">
              No daily production records found.
            </p>
          )}
        </div>
      </GlassCard>

      {/* Daily Consolidated Log Table */}
      <GlassCard className="overflow-hidden p-0">
        <div className="flex items-center justify-between border-[var(--border-default)] border-b px-6 py-4">
          <div>
            <h3 className="font-semibold text-[var(--text-heading)] text-base">
              Daily Consolidated Operational Log
            </h3>
            <p className="text-[var(--text-muted)] text-xs">
              Full-day (24h) aggregated metrics combining Day &amp; Night shifts per calendar date
            </p>
          </div>
          <span className="font-mono text-[var(--text-muted)] text-xs">
            {dailyAggregatedRows.length} day{dailyAggregatedRows.length === 1 ? '' : 's'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-[var(--border-default)] border-b bg-[var(--bg-secondary)]/60">
                <th className="px-5 py-3 font-semibold text-[var(--text-muted)] text-xs uppercase">
                  Date
                </th>
                <th className="px-5 py-3 font-semibold text-[var(--text-muted)] text-xs uppercase">
                  Active Sites
                </th>
                <th className="px-5 py-3 text-right font-semibold text-[var(--text-muted)] text-xs uppercase">
                  Total Hours
                </th>
                <th className="px-5 py-3 text-right font-semibold text-[var(--text-muted)] text-xs uppercase">
                  Total Loads
                </th>
                <th className="px-5 py-3 text-right font-semibold text-[var(--text-muted)] text-xs uppercase">
                  Haul BCM
                </th>
                <th className="px-5 py-3 text-right font-semibold text-[var(--text-muted)] text-xs uppercase">
                  Dozer Roll-over BCM
                </th>
                <th className="px-5 py-3 text-right font-semibold text-[var(--text-muted)] text-xs uppercase">
                  Total Daily BCM
                </th>
                <th className="px-5 py-3 text-right font-semibold text-[var(--text-muted)] text-xs uppercase">
                  BCM / Hour
                </th>
                <th className="px-5 py-3 text-right font-semibold text-[var(--text-muted)] text-xs uppercase">
                  Delays (min)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-default)]">
              {dailyAggregatedRows.map((d) => (
                <tr key={d.date} className="transition-colors hover:bg-[var(--bg-tertiary)]/60">
                  <td className="px-5 py-3.5 font-medium font-mono text-[var(--text-heading)] text-sm">
                    {d.date}
                  </td>
                  <td className="px-5 py-3.5 text-[var(--text-secondary)] text-xs">
                    {d.siteList.length > 0 ? d.siteList.join(', ') : 'All Sites'} ({d.shiftCount}{' '}
                    shift{d.shiftCount === 1 ? '' : 's'})
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono text-[var(--text-heading)] text-sm">
                    {d.hours.toFixed(1)}h
                  </td>
                  <td className="px-5 py-3.5 text-right font-medium font-mono text-[var(--accent-blue)] text-sm">
                    {d.loads.toLocaleString('en-US')}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono text-[var(--text-secondary)] text-sm">
                    {Number(d.haulBcm.toFixed(1)).toLocaleString('en-US')}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono text-[var(--accent-blue)] text-sm">
                    {Number(d.dozerRolloverBcm.toFixed(1)).toLocaleString('en-US')}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono font-semibold text-accent-green text-sm">
                    {Number(d.totalBcm.toFixed(1)).toLocaleString('en-US')}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono text-[var(--accent-blue)] text-sm">
                    {d.bcmPerHour.toFixed(1)}
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono text-[var(--text-secondary)] text-sm">
                    {d.delayMin}
                  </td>
                </tr>
              ))}
              {dailyAggregatedRows.length === 0 && (
                <tr>
                  <td
                    colSpan={9}
                    className="px-6 py-10 text-center text-[var(--text-muted)] text-sm"
                  >
                    No daily consolidated data available.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
}

const EMPTY_ARCHIVED_SNAPSHOTS: readonly ArchivedMachineMonthSnapshot[] = [];

interface ReportsArchivedViewTabProps {
  archivedData: ArchivedReportData;
  fromDateStr: string;
  toDateStr: string;
  currentMonthPrefix: string;
  archivedMachineSnapshots?: readonly ArchivedMachineMonthSnapshot[];
  onOpenArchivedMonthSummary?: (monthPrefix: string) => void;
  onOpenArchivedMonth30Day?: (monthPrefix: string) => void;
}

export function ReportsArchivedViewTab({
  archivedData,
  fromDateStr,
  toDateStr,
  currentMonthPrefix,
  archivedMachineSnapshots = EMPTY_ARCHIVED_SNAPSHOTS,
  onOpenArchivedMonthSummary,
  onOpenArchivedMonth30Day,
}: ReportsArchivedViewTabProps) {
  return (
    <div className="space-y-6">
      {/* Multi-Month Comparative Fleet Trend Graph in Archive View */}
      {archivedMachineSnapshots.length > 0 && onOpenArchivedMonthSummary && (
        <MachineMultiMonthTrendChart
          archivedSnapshots={archivedMachineSnapshots}
          currentMonth={currentMonthPrefix}
          onSelectMonth={onOpenArchivedMonthSummary}
        />
      )}

      {/* Safe Monthly Machine Activity Database (30-Day Sheets & Monthly Rollups) */}
      {archivedMachineSnapshots.length > 0 && (
        <GlassCard className="space-y-3 p-5" data-testid="archived-tab-machine-db-vault">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-[var(--accent-blue)]" />
              <h3 className="font-bold text-[var(--text-heading)] text-sm uppercase tracking-wider">
                Historical Monthly Machine Activity Database ({archivedMachineSnapshots.length}{' '}
                Months)
              </h3>
            </div>
            <span className="text-[var(--text-secondary)] text-xs">
              Open any historical month&apos;s fleet summary or 30-day per-machine SMR &amp; delay
              tables
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {archivedMachineSnapshots.map((snap) => (
              <div
                key={`arch-db-${snap.month}`}
                className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-secondary)] p-3.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold font-mono text-[var(--text-heading)] text-sm">
                    {snap.month}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-accent-green/15 px-2 py-0.5 font-semibold text-[10px] text-accent-green">
                    <Lock className="h-2.5 w-2.5" />
                    {snap.isSealed ? 'Sealed Archive' : 'Active Month'}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 font-mono text-xs">
                  <div>
                    <div className="text-[10px] text-[var(--text-muted)]">Machines</div>
                    <div className="font-bold text-[var(--text-heading)]">{snap.machineCount}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--text-muted)]">SMR Worked</div>
                    <div className="font-bold text-[var(--accent-blue)]">
                      {snap.totalSmrWorked.toFixed(1)}h
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[var(--text-muted)]">Avail / Util</div>
                    <div className="font-bold text-accent-green">
                      {snap.fleetAvailabilityPercent.toFixed(1)}% /{' '}
                      {snap.fleetUtilizationPercent.toFixed(1)}%
                    </div>
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap justify-end gap-1.5">
                  {onOpenArchivedMonth30Day && (
                    <button
                      type="button"
                      onClick={() => onOpenArchivedMonth30Day(snap.month)}
                      data-testid={`archived-open-30d-${snap.month}`}
                      className="cursor-pointer rounded-md border border-[var(--border-default)] bg-white px-2 py-1 font-semibold text-[11px] text-[var(--text-heading)] hover:bg-[var(--bg-tertiary)]"
                    >
                      30-Day Sheets
                    </button>
                  )}
                  {onOpenArchivedMonthSummary && (
                    <button
                      type="button"
                      onClick={() => onOpenArchivedMonthSummary(snap.month)}
                      data-testid={`archived-open-summary-${snap.month}`}
                      className="cursor-pointer rounded-md border border-[var(--accent-blue)]/35 bg-[var(--accent-blue)]/10 px-2 py-1 font-semibold text-[11px] text-[var(--accent-blue)] hover:bg-[var(--accent-blue)]/20"
                    >
                      Monthly Summary
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </GlassCard>
      )}

      {/* Date Range Filter Card */}
      <GlassCard className="p-5">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <h3 className="font-semibold text-[var(--text-heading)] text-base">
              Archived &amp; Historical Period Query
            </h3>
            <p className="text-[var(--text-muted)] text-xs">
              Select a historical date range to inspect archived shift logs and monthly production
              rollups
            </p>
          </div>
          <form method="GET" className="flex flex-wrap items-end gap-3">
            <div>
              <label className="mb-1 block text-[var(--text-muted)] text-xs">From Date</label>
              <Input type="date" name="from" defaultValue={fromDateStr} className="px-3 py-1.5" />
            </div>
            <div>
              <label className="mb-1 block text-[var(--text-muted)] text-xs">To Date</label>
              <Input type="date" name="to" defaultValue={toDateStr} className="px-3 py-1.5" />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-[var(--accent-blue)] px-4 py-2 font-semibold text-[var(--bg-secondary)] text-xs transition-colors hover:bg-[var(--accent-blue)]/90"
            >
              Load Archive Range
            </button>
          </form>
        </div>
      </GlassCard>

      {/* Monthly Archive Rollup Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {archivedData.monthlyRollups.map((m) => (
          <GlassCard key={m.month} className="space-y-3 p-4">
            <div className="flex items-center justify-between">
              <span className="font-bold font-mono text-[var(--text-heading)] text-sm">
                Period: {m.month}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 font-medium text-[11px] ${
                  m.month === currentMonthPrefix
                    ? 'bg-[var(--accent-blue)]/10 text-[var(--accent-blue)]'
                    : 'bg-accent-green/10 text-accent-green'
                }`}
              >
                {m.month === currentMonthPrefix ? 'Current Period' : 'Archived Period'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-[var(--bg-secondary)] p-2.5">
                <p className="text-[var(--text-muted)]">Total Volume</p>
                <p className="mt-0.5 font-bold font-mono text-accent-green text-base">
                  {Number(m.totalBcm.toFixed(1)).toLocaleString('en-US')} BCM
                </p>
              </div>
              <div className="rounded-lg bg-[var(--bg-secondary)] p-2.5">
                <p className="text-[var(--text-muted)]">Haul Loads</p>
                <p className="mt-0.5 font-bold font-mono text-[var(--accent-blue)] text-base">
                  {m.loads.toLocaleString('en-US')}
                </p>
              </div>
              <div className="rounded-lg bg-[var(--bg-secondary)] p-2.5">
                <p className="text-[var(--text-muted)]">Dozer Roll-over</p>
                <p className="mt-0.5 font-mono font-semibold text-[var(--text-heading)] text-sm">
                  {Number(m.dozerRolloverBcm.toFixed(1)).toLocaleString('en-US')} BCM
                </p>
              </div>
              <div className="rounded-lg bg-[var(--bg-secondary)] p-2.5">
                <p className="text-[var(--text-muted)]">Operating Hours</p>
                <p className="mt-0.5 font-mono font-semibold text-[var(--text-heading)] text-sm">
                  {m.hours.toFixed(1)}h ({m.shiftCount} shifts)
                </p>
              </div>
            </div>
          </GlassCard>
        ))}
      </div>

      {/* Full Historical / Archived Shift Register */}
      <GlassCard className="overflow-hidden p-0">
        <div className="flex items-center justify-between border-[var(--border-default)] border-b px-6 py-4">
          <div>
            <h3 className="font-semibold text-[var(--text-heading)] text-base">
              Archived Shift &amp; Production Register ({fromDateStr} — {toDateStr})
            </h3>
            <p className="text-[var(--text-muted)] text-xs">
              Complete immutable historical log for executive auditing and compliance export
            </p>
          </div>
          <span className="font-mono text-[var(--text-muted)] text-xs">
            {archivedData.historicalRows.length} archived record
            {archivedData.historicalRows.length === 1 ? '' : 's'}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-[var(--border-default)] border-b bg-[var(--bg-secondary)]/60">
                <th className="px-5 py-3 font-semibold text-[var(--text-muted)] text-xs uppercase">
                  Date
                </th>
                <th className="px-5 py-3 font-semibold text-[var(--text-muted)] text-xs uppercase">
                  Shift
                </th>
                <th className="px-5 py-3 font-semibold text-[var(--text-muted)] text-xs uppercase">
                  Site
                </th>
                <th className="px-5 py-3 text-right font-semibold text-[var(--text-muted)] text-xs uppercase">
                  Hours
                </th>
                <th className="px-5 py-3 text-right font-semibold text-[var(--text-muted)] text-xs uppercase">
                  Loads
                </th>
                <th className="px-5 py-3 text-right font-semibold text-[var(--text-muted)] text-xs uppercase">
                  Haul BCM
                </th>
                <th className="px-5 py-3 text-right font-semibold text-[var(--text-muted)] text-xs uppercase">
                  Dozer Roll-over BCM
                </th>
                <th className="px-5 py-3 text-right font-semibold text-[var(--text-muted)] text-xs uppercase">
                  Total BCM
                </th>
                <th className="px-5 py-3 text-right font-semibold text-[var(--text-muted)] text-xs uppercase">
                  Delay (min)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-default)]">
              {archivedData.historicalRows.map((row) => (
                <tr
                  key={`arch-${row.id}`}
                  className="transition-colors hover:bg-[var(--bg-tertiary)]/60"
                >
                  <td className="px-5 py-3 font-mono text-[var(--text-heading)] text-sm">
                    {row.date}
                  </td>
                  <td className="px-5 py-3">
                    <span className="inline-flex rounded-full bg-[var(--bg-tertiary)] px-2 py-0.5 font-medium text-[var(--text-secondary)] text-xs uppercase">
                      {row.shift}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-[var(--text-secondary)] text-sm">
                    {row.site || 'All Sites'}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-[var(--text-heading)] text-sm">
                    {row.hours.toFixed(1)}h
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-[var(--accent-blue)] text-sm">
                    {row.loads.toLocaleString('en-US')}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-[var(--text-secondary)] text-sm">
                    {Number(row.haulBcm.toFixed(1)).toLocaleString('en-US')}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-[var(--accent-blue)] text-sm">
                    {Number(row.dozerRolloverBcm.toFixed(1)).toLocaleString('en-US')}
                  </td>
                  <td className="px-5 py-3 text-right font-mono font-semibold text-accent-green text-sm">
                    {Number(row.totalBcm.toFixed(1)).toLocaleString('en-US')}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-[var(--text-secondary)] text-sm">
                    {row.delayMin}
                  </td>
                </tr>
              ))}
              {archivedData.historicalRows.length === 0 && (
                <tr>
                  <td
                    colSpan={9}
                    className="px-6 py-10 text-center text-[var(--text-muted)] text-sm"
                  >
                    No archived records found for this date range.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
}
