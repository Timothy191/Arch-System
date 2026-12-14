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

import { CacheCategory } from '@repo/redis';
import { createReadReplicaClient } from '@repo/supabase/read-replica';
import { GlassCard } from '@repo/ui/GlassCard';
import { Input } from '@repo/ui/Input';
import Form from 'next/form';
import Link from 'next/link';
import { connection } from 'next/server';
import { withCache } from '@/lib/cache-utils';
import { cacheLife, cacheTag, tagDepartment } from '@/lib/server-cache';
import { PlantInventoryWorkspaceClient } from '~/features/departments/components/plant-inventory/PlantInventoryWorkspaceClient';
import { getPlantProcessingWorkspaceData } from '~/features/departments/components/plant-processing/actions';
import { PlantHistoryDatabaseClient } from '~/features/departments/components/plant-processing/PlantHistoryDatabaseClient';
import { getProductionPerformanceData } from '~/features/departments/components/production/actions';
import { ProductionPerformanceClient } from '~/features/departments/components/production/ProductionPerformanceClient';
import { getDepartmentContext } from '~/lib/dept-context';
import { classifyTireActivityType } from '../tire-management/tire-constants';
import {
  type EngineeringHistoryBreakdownRow,
  EngineeringHistoryClient,
  type EngineeringHistoryTireRow,
} from './EngineeringHistoryClient';

const DEFAULT_HISTORY_WINDOW_DAYS = 30;
const MS_PER_DAY = 86_400_000;
const MINUTES_PER_HOUR = 60;
const CONTROL_ROOM_DEPT_TYPE = 'control_room';
const EMPTY_TABLE_COL_SPAN_CONTROL_ROOM = 7;
const EMPTY_TABLE_COL_SPAN_STANDARD = 4;

interface CloserProfile {
  readonly full_name: string | null;
}

interface ControlRoomShiftStatusRow {
  readonly shift_date: string;
  readonly shift_type: string;
  readonly status: string;
  readonly closed_at: string | null;
  readonly closer: CloserProfile | CloserProfile[] | null;
}

interface ControlRoomOperationRow {
  readonly shift_date: string;
  readonly shift_type: string;
  readonly hours_worked: number | null;
  readonly delay_entries?: ReadonlyArray<{
    readonly duration_hours: number | null;
    readonly deleted_at: string | null;
  }> | null;
}

interface DailyLogHistoryRow {
  readonly id: string;
  readonly log_date: string;
  readonly shift: string;
  readonly notes: string | null;
  readonly created_at: string;
}

type CachedDepartmentHistoryPayload =
  | {
      readonly kind: 'control_room';
      readonly shiftStatuses: ControlRoomShiftStatusRow[];
      readonly hoursByShift: Record<string, number>;
      readonly delayMinutesByShift: Record<string, number>;
      readonly loadsByShift: Record<string, number>;
    }
  | {
      readonly kind: 'standard';
      readonly logs: DailyLogHistoryRow[];
    };

interface LoadDepartmentHistoryOptions {
  readonly deptId: string;
  readonly isControlRoom: boolean;
  readonly from: string;
  readonly to: string;
}

interface GetCachedDepartmentHistoryOptions extends LoadDepartmentHistoryOptions {
  readonly deptSlug: string;
}

function buildShiftKey(shiftDate: string, shiftType: string): string {
  return `${shiftDate}|${shiftType}`;
}

async function loadDepartmentHistory({
  deptId,
  isControlRoom,
  from,
  to,
}: LoadDepartmentHistoryOptions): Promise<CachedDepartmentHistoryPayload> {
  const db = await createReadReplicaClient([]);

  if (isControlRoom) {
    const [{ data: shiftStatuses }, { data: operations }, { data: loads }] = await Promise.all([
      db
        .from('shift_status')
        .select(
          'shift_date, shift_type, status, closed_at, closer:employees!closed_by(full_name), approver:employees!approved_by(full_name)'
        )
        .eq('department_id', deptId)
        .gte('shift_date', from)
        .lte('shift_date', to)
        .order('shift_date', { ascending: false }),
      db
        .from('machine_operations')
        .select(
          'shift_date, shift_type, hours_worked, delay_entries:delay_entries(duration_hours, deleted_at)'
        )
        .gte('shift_date', from)
        .lte('shift_date', to),
      db
        .from('hourly_loads')
        .select('load_date, shift_type, total_loads')
        .eq('department_id', deptId)
        .gte('load_date', from)
        .lte('load_date', to),
    ]);

    const hoursByShift: Record<string, number> = {};
    const delayMinutesByShift: Record<string, number> = {};
    for (const operation of (operations ?? []) as unknown as ControlRoomOperationRow[]) {
      const shiftKey = buildShiftKey(operation.shift_date, operation.shift_type);
      hoursByShift[shiftKey] = (hoursByShift[shiftKey] ?? 0) + (operation.hours_worked || 0);
      const delayEntries = operation.delay_entries ?? [];
      const delayMinutes = delayEntries
        .filter((entry) => !entry.deleted_at)
        .reduce((sum, entry) => sum + (Number(entry.duration_hours) || 0) * MINUTES_PER_HOUR, 0);
      delayMinutesByShift[shiftKey] = (delayMinutesByShift[shiftKey] ?? 0) + delayMinutes;
    }

    const loadsByShift: Record<string, number> = {};
    for (const loadRow of loads ?? []) {
      const shiftKey = buildShiftKey(loadRow.load_date, loadRow.shift_type);
      loadsByShift[shiftKey] = (loadsByShift[shiftKey] ?? 0) + (loadRow.total_loads || 0);
    }

    return {
      kind: 'control_room',
      shiftStatuses: (shiftStatuses ?? []) as ControlRoomShiftStatusRow[],
      hoursByShift,
      delayMinutesByShift,
      loadsByShift,
    };
  }

  const { data: logs } = await db
    .from('daily_logs')
    .select('id, log_date, shift, notes, created_at')
    .eq('department_id', deptId)
    .gte('log_date', from)
    .lte('log_date', to)
    .order('log_date', { ascending: false })
    .returns<DailyLogHistoryRow[]>();

  return {
    kind: 'standard',
    logs: logs ?? [],
  };
}

/**
 * Dual-tier cached department history query.
 * Route params, searchParams, and date-range defaults stay outside `'use cache'`.
 */
async function getCachedDepartmentHistory({
  deptId,
  deptSlug,
  isControlRoom,
  from,
  to,
}: GetCachedDepartmentHistoryOptions): Promise<CachedDepartmentHistoryPayload> {
  'use cache';

  const historyTag = tagDepartment(deptSlug, 'history');
  const cacheTags = [
    historyTag,
    'table:daily_logs',
    'table:machine_operations',
    ...(isControlRoom ? ['table:hourly_loads', 'table:delay_entries', 'table:shift_status'] : []),
  ];

  cacheLife('reports');

  cacheTag(historyTag);
  cacheTag('table:daily_logs');
  cacheTag('table:machine_operations');
  if (isControlRoom) {
    cacheTag('table:hourly_loads');
    cacheTag('table:delay_entries');
    cacheTag('table:shift_status');
  }

  return withCache(() => loadDepartmentHistory({ deptId, isControlRoom, from, to }), {
    category: CacheCategory.METRICS,
    keyParts: ['dept-history-v1', deptId, isControlRoom ? 'cr' : 'std', from, to],
    tags: cacheTags,
  });
}

function mapEngineeringBreakdownRow(row: {
  id: string;
  fleet_id: string | null;
  machine_name: string | null;
  machine_type: string | null;
  site_code: string | null;
  shift_type: string | null;
  date_in: string | null;
  time_in: string | null;
  date_out: string | null;
  duration_hours: number | null;
  reason: string | null;
  repair_notes: string | null;
  status: string | null;
}): EngineeringHistoryBreakdownRow {
  return {
    id: row.id,
    fleetId: row.fleet_id ?? '—',
    machineName: row.machine_name ?? row.fleet_id ?? 'Unknown Machine',
    machineType: row.machine_type ?? '—',
    siteCode: row.site_code ?? '—',
    shiftType: row.shift_type ?? 'day',
    dateIn: row.date_in ?? '',
    timeIn: row.time_in ?? '',
    dateOut: row.date_out ?? '—',
    durationHours: Number(row.duration_hours ?? 0),
    reason: row.reason ?? '—',
    repairNotes: row.repair_notes ?? '',
    status: row.status ?? 'active',
  };
}

function unwrapSingle<T>(val: T | T[] | null | undefined): T | null {
  if (!val) return null;
  return Array.isArray(val) ? (val[0] ?? null) : val;
}

function mapEngineeringTireRow(row: {
  id: string;
  inspection_date: string | null;
  tread_depth_mm: number | null;
  pressure_psi: number | null;
  condition_status: string | null;
  current_smu: number | null;
  notes: string | null;
  tires?: unknown;
}): EngineeringHistoryTireRow {
  const tireObj = unwrapSingle(
    row.tires as
      | {
          serial_number?: string | null;
          brand?: string | null;
          size?: string | null;
          position?: string | null;
          machines?: { name?: string | null } | Array<{ name?: string | null }> | null;
        }
      | Array<{
          serial_number?: string | null;
          brand?: string | null;
          size?: string | null;
          position?: string | null;
          machines?: { name?: string | null } | Array<{ name?: string | null }> | null;
        }>
      | null
  );
  const machineObj = unwrapSingle(tireObj?.machines);
  return {
    id: row.id,
    inspectionDate: row.inspection_date ?? '',
    activityType: classifyTireActivityType(row.notes),
    serialNumber: tireObj?.serial_number ?? 'Unknown Serial',
    brand: tireObj?.brand ?? '—',
    size: tireObj?.size ?? '—',
    machineName: machineObj?.name ?? 'Unassigned',
    position: tireObj?.position ?? '—',
    currentSmu: row.current_smu != null ? Number(row.current_smu) : null,
    treadDepthMm: Number(row.tread_depth_mm ?? 0),
    pressurePsi: Number(row.pressure_psi ?? 0),
    conditionStatus: row.condition_status ?? 'good',
    notes: row.notes ?? '',
  };
}

async function renderEngineeringHistoryView(deptId: string, from: string, to: string) {
  const db = await createReadReplicaClient([]);
  const breakdownScopeFilter = `department_id.eq.${deptId},shared_with_departments.cs.["engineering"]`;
  const [{ data: breakdownRows }, { data: tireInspectionRows }] = await Promise.all([
    db
      .from('breakdowns')
      .select(
        'id, fleet_id, machine_name, machine_type, site_code, shift_type, date_in, time_in, date_out, duration_hours, reason, repair_notes, status'
      )
      .or(breakdownScopeFilter)
      .is('deleted_at', null)
      .gte('date_in', from)
      .lte('date_in', to)
      .order('date_in', { ascending: false })
      .limit(500),
    db
      .from('tire_inspections')
      .select(
        'id, inspection_date, tread_depth_mm, pressure_psi, condition_status, current_smu, notes, tires(serial_number, brand, size, position, machines(name))'
      )
      .gte('inspection_date', from)
      .lte('inspection_date', to)
      .order('inspection_date', { ascending: false })
      .limit(500),
  ]);

  return (
    <EngineeringHistoryClient
      initialFrom={from}
      initialTo={to}
      breakdowns={(breakdownRows ?? []).map(mapEngineeringBreakdownRow)}
      tireActivities={(tireInspectionRows ?? []).map(mapEngineeringTireRow)}
    />
  );
}

function renderDateFilterForm(from: string, to: string) {
  return (
    <GlassCard>
      <Form action="" className="flex items-end gap-4">
        <div>
          <label className="mb-1 block text-[var(--text-muted)] text-sm">From</label>
          <Input type="date" name="from" defaultValue={from} className="px-4 py-2" />
        </div>
        <div>
          <label className="mb-1 block text-[var(--text-muted)] text-sm">To</label>
          <Input type="date" name="to" defaultValue={to} className="px-4 py-2" />
        </div>
        <button
          type="submit"
          className="rounded-lg bg-[var(--bg-tertiary)] px-4 py-2 font-medium text-[var(--text-heading)] text-sm transition-colors hover:bg-[var(--bg-tertiary)]"
        >
          Filter
        </button>
      </Form>
    </GlassCard>
  );
}

const CONTROL_ROOM_HEADERS = [
  { label: 'Date', align: '' },
  { label: 'Shift', align: '' },
  { label: 'Status', align: '' },
  { label: 'Hours', align: 'text-right' },
  { label: 'Loads', align: 'text-right' },
  { label: 'Delay (min)', align: 'text-right' },
  { label: 'Closed By', align: '' },
] as const;

function renderControlRoomShiftRow(
  ss: ControlRoomShiftStatusRow,
  hoursByShift: Record<string, number>,
  loadsByShift: Record<string, number>,
  delayMinutesByShift: Record<string, number>
) {
  const shiftKey = buildShiftKey(ss.shift_date, ss.shift_type);
  const closer = unwrapSingle(ss.closer);
  const shiftBadgeClass =
    ss.shift_type === 'day'
      ? 'bg-accent-blue/10 text-accent-blue'
      : 'bg-indigo-500/10 text-indigo-400';
  const isClosed = ss.status === 'closed';
  const statusBadgeClass = isClosed
    ? 'border-emerald-200/50 bg-emerald-50/70 text-emerald-700'
    : 'border-amber-200/50 bg-amber-50/70 text-amber-700';

  return (
    <tr key={shiftKey} className="transition-colors hover:bg-[var(--bg-tertiary)]">
      <td className="px-6 py-4 text-[var(--text-heading)] text-sm">{ss.shift_date}</td>
      <td className="px-6 py-4">
        <span
          className={`inline-flex rounded-full px-2 py-0.5 font-medium text-xs ${shiftBadgeClass}`}
        >
          {ss.shift_type}
        </span>
      </td>
      <td className="px-6 py-4">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-semibold text-xs ${statusBadgeClass}`}
        >
          {isClosed ? <span className="badge-pulse-dot bg-emerald-500" /> : null}
          {ss.status}
        </span>
      </td>
      <td className="px-6 py-4 text-right text-[var(--text-muted)] text-sm">
        {(hoursByShift[shiftKey] ?? 0).toFixed(1)}
      </td>
      <td className="px-6 py-4 text-right text-[var(--accent-blue)] text-sm">
        {(loadsByShift[shiftKey] ?? 0).toLocaleString('en-US')}
      </td>
      <td className="px-6 py-4 text-right text-accent-blue text-sm">
        {delayMinutesByShift[shiftKey] ?? 0}
      </td>
      <td className="px-6 py-4 text-[var(--text-muted)] text-xs">
        {closer?.full_name ?? '—'}
        {ss.closed_at ? (
          <span className="block text-[10px] opacity-60">
            {new Date(ss.closed_at).toLocaleString('en-ZA')}
          </span>
        ) : null}
      </td>
    </tr>
  );
}

function renderControlRoomHistoryView(params: {
  deptSlug: string;
  from: string;
  to: string;
  dateFilter: React.ReactNode;
  shiftStatuses: ReadonlyArray<ControlRoomShiftStatusRow>;
  hoursByShift: Record<string, number>;
  delayMinutesByShift: Record<string, number>;
  loadsByShift: Record<string, number>;
}) {
  const {
    deptSlug,
    from,
    to,
    dateFilter,
    shiftStatuses,
    hoursByShift,
    delayMinutesByShift,
    loadsByShift,
  } = params;
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-2xl text-[var(--text-heading)]">Shift History</h2>
        <Link
          href={`/${deptSlug}/reports?from=${from}&to=${to}`}
          className="rounded-lg bg-[var(--bg-tertiary)] px-4 py-2 font-medium text-[var(--accent-blue)] text-sm transition-colors hover:bg-[var(--bg-tertiary)]"
        >
          Export CSV
        </Link>
      </div>
      {dateFilter}
      <GlassCard className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-[var(--border-default)] border-b">
                {CONTROL_ROOM_HEADERS.map(({ label, align }) => (
                  <th
                    key={label}
                    scope="col"
                    className={`px-6 py-3 font-medium text-[var(--text-muted)] text-xs uppercase tracking-wider ${align}`}
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-default)]">
              {shiftStatuses.map((ss) =>
                renderControlRoomShiftRow(ss, hoursByShift, loadsByShift, delayMinutesByShift)
              )}
              {shiftStatuses.length === 0 ? (
                <tr>
                  <td
                    colSpan={EMPTY_TABLE_COL_SPAN_CONTROL_ROOM}
                    className="px-6 py-12 text-center text-[var(--text-muted)] text-sm"
                  >
                    No shift records found for the selected date range.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
}

function renderStandardHistoryView(params: {
  deptSlug: string;
  from: string;
  to: string;
  dateFilter: React.ReactNode;
  logs: ReadonlyArray<{
    id: string;
    log_date: string;
    shift: string;
    notes: string | null;
    created_at: string;
  }>;
}) {
  const { deptSlug, from, to, dateFilter, logs } = params;
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="font-bold text-2xl text-[var(--text-heading)]">History</h2>
        <Link
          href={`/${deptSlug}/reports?from=${from}&to=${to}`}
          className="rounded-lg bg-[var(--bg-tertiary)] px-4 py-2 font-medium text-[var(--accent-blue)] text-sm transition-colors hover:bg-[var(--bg-tertiary)]"
        >
          Export CSV
        </Link>
      </div>
      {dateFilter}
      <GlassCard className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-[var(--border-default)] border-b">
                {['Date', 'Shift', 'Notes', 'Created'].map((col) => (
                  <th
                    key={col}
                    scope="col"
                    className="px-6 py-3 font-medium text-[var(--text-muted)] text-xs uppercase tracking-wider"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-default)]">
              {logs.map((log) => (
                <tr key={log.id} className="transition-colors hover:bg-[var(--bg-tertiary)]">
                  <td className="px-6 py-4 text-[var(--text-heading)] text-sm">{log.log_date}</td>
                  <td className="px-6 py-4">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 font-medium text-xs ${
                        log.shift === 'day'
                          ? 'bg-accent-blue/10 text-accent-blue'
                          : 'bg-indigo-500/10 text-indigo-400'
                      }`}
                    >
                      {log.shift}
                    </span>
                  </td>
                  <td className="max-w-xs truncate px-6 py-4 text-[var(--text-muted)] text-sm">
                    {log.notes ?? '—'}
                  </td>
                  <td className="px-6 py-4 text-[var(--text-muted)] text-sm">
                    {new Date(log.created_at).toLocaleDateString('en-ZA')}
                  </td>
                </tr>
              ))}
              {logs.length === 0 ? (
                <tr>
                  <td
                    colSpan={EMPTY_TABLE_COL_SPAN_STANDARD}
                    className="px-6 py-12 text-center text-[var(--text-muted)] text-sm"
                  >
                    No logs found for the selected date range.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
}

async function renderSpecializedHistoryWorkspace(deptSlug: string, deptId: string, today: string) {
  if (deptSlug === 'plant-inventory') {
    return <PlantInventoryWorkspaceClient mode="stock-required" today={today} />;
  }
  if (deptSlug === 'plant-processing') {
    const plantData = await getPlantProcessingWorkspaceData(today);
    return (
      <PlantHistoryDatabaseClient
        initialDate={plantData.currentDate}
        initialSheets={plantData.initialSheets}
        initialDelays={plantData.initialDelays}
        dataSource={plantData.dataSource}
      />
    );
  }
  if (deptSlug === 'production') {
    const performanceData = await getProductionPerformanceData(undefined, deptId);
    return <ProductionPerformanceClient initialData={performanceData} deptId={deptId} />;
  }
  return null;
}

export default async function HistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ department: string }>;
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  await connection();
  const { department: deptSlug } = await params;
  const { from: fromParam, to: toParam } = await searchParams;
  const { dept, deptId, today } = await getDepartmentContext({
    department: deptSlug,
  });

  const specializedView = await renderSpecializedHistoryWorkspace(deptSlug, deptId, today);
  if (specializedView) return specializedView;

  const defaultFrom =
    new Date(new Date(`${today}T00:00:00Z`).getTime() - DEFAULT_HISTORY_WINDOW_DAYS * MS_PER_DAY)
      .toISOString()
      .split('T')[0] ?? today;
  const to = toParam ?? today;
  const from = fromParam ?? defaultFrom;

  if (deptSlug === 'engineering') {
    return renderEngineeringHistoryView(deptId, from, to);
  }

  const isControlRoom = dept.type === CONTROL_ROOM_DEPT_TYPE;
  const historyResult = await getCachedDepartmentHistory({
    deptId,
    deptSlug,
    isControlRoom,
    from,
    to,
  });
  const dateFilter = renderDateFilterForm(from, to);

  if (historyResult.kind === 'control_room') {
    return renderControlRoomHistoryView({
      deptSlug,
      from,
      to,
      dateFilter,
      shiftStatuses: historyResult.shiftStatuses,
      hoursByShift: historyResult.hoursByShift,
      delayMinutesByShift: historyResult.delayMinutesByShift,
      loadsByShift: historyResult.loadsByShift,
    });
  }

  return renderStandardHistoryView({
    deptSlug,
    from,
    to,
    dateFilter,
    logs: historyResult.logs,
  });
}
