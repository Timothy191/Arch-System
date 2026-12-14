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

import {
  computeMachineOverviewMetrics,
  createStandardOverviewDelays,
  createZeroOverviewDelays,
  MAX_SHIFT_HOURS,
  OVERVIEW_DELAY_BY_CATEGORY,
  OVERVIEW_DELAY_KEYS,
  type OverviewDelayHours,
  type OverviewDelayKey,
} from '@/lib/shift-sheet-buckets';
import { type BreakdownHoursAllocation, createBreakdownHoursLookup } from './breakdown-allocation';
import type { RawMachineOperationRow } from './reports-server-queries';
import type {
  ArchivedMachineMonthSnapshot,
  FleetMachineItem,
  MachineDailyOverviewRecord,
  MachineMonthlySummaryRow,
} from './reports-types';

const DEFAULT_MONTH_DAYS = 30;
const MIN_MONTH_DAYS = 28;
const MAX_MONTH_DAYS = 31;
const _PERCENT_MULTIPLIER = 100;
const DECIMAL_PLACES_TWO = 2;
const DECIMAL_PLACES_ONE = 1;
const MINUTES_PER_HOUR = 60;
const DEFAULT_BASELINE_SMR = 1200;

export const DEFAULT_MONTHLY_ALLOWANCE_COMMENT =
  'Standard shift allowances (Refueling 0.2h, Safety Talks 0.5h, Lunches 0.5h, GES/Maint 0.5h, Tyres/Trams 0.2h, Greasing/Startup 0.5h)';

export const MACHINE_ACTIVITY_ARCHIVE_STORAGE_KEY = 'arch_machine_monthly_activity_archive_v1';

export interface SmrAnomalyCheckResult {
  hasInversion: boolean;
  hasGapJump: boolean;
  expectedStartSmr: number;
  deltaFromPrevious: number;
  message: string | null;
}

export function checkSmrSequenceAnomaly(params: {
  currentRecord: MachineDailyOverviewRecord;
  previousRecord: MachineDailyOverviewRecord | null;
}): SmrAnomalyCheckResult {
  const { currentRecord, previousRecord } = params;
  if (!previousRecord) {
    return {
      hasInversion: false,
      hasGapJump: false,
      expectedStartSmr: currentRecord.startSmr,
      deltaFromPrevious: 0,
      message: null,
    };
  }

  const expectedStart = previousRecord.stopSmr;
  const delta = Number((currentRecord.startSmr - expectedStart).toFixed(DECIMAL_PLACES_TWO));

  // Inversion: start SMR is strictly less than previous stop SMR (e.g. meter went backward)
  if (delta < -0.01) {
    return {
      hasInversion: true,
      hasGapJump: false,
      expectedStartSmr: expectedStart,
      deltaFromPrevious: delta,
      message: `Odometer Inversion: Start SMR is ${Math.abs(delta).toFixed(DECIMAL_PLACES_ONE)}h below Day ${previousRecord.dayOfMonth} Stop SMR (${expectedStart.toFixed(DECIMAL_PLACES_ONE)})`,
    };
  }

  // Gap Jump: start SMR unexpectedly jumped forward without activity between shifts
  const MAX_EXPECTED_DRIFT_HOURS = 24;
  if (delta > MAX_EXPECTED_DRIFT_HOURS) {
    return {
      hasInversion: false,
      hasGapJump: true,
      expectedStartSmr: expectedStart,
      deltaFromPrevious: delta,
      message: `Unexplained SMR Jump: +${delta.toFixed(DECIMAL_PLACES_ONE)}h gap from Day ${previousRecord.dayOfMonth} Stop SMR`,
    };
  }

  return {
    hasInversion: false,
    hasGapJump: false,
    expectedStartSmr: expectedStart,
    deltaFromPrevious: delta,
    message: null,
  };
}

export interface MonthCalendarDay {
  date: string;
  dayOfMonth: number;
}

export function getDaysInMonthCount(monthPrefix: string): number {
  const parts = monthPrefix.split('-');
  const yearNum = Number.parseInt(parts[0] ?? '', 10);
  const monthNum = Number.parseInt(parts[1] ?? '', 10);
  if (Number.isNaN(yearNum) || Number.isNaN(monthNum) || monthNum < 1 || monthNum > 12) {
    return DEFAULT_MONTH_DAYS;
  }
  const computedDays = new Date(Date.UTC(yearNum, monthNum, 0)).getUTCDate();
  return Math.min(MAX_MONTH_DAYS, Math.max(MIN_MONTH_DAYS, computedDays));
}

export function buildMonthCalendarDays(monthPrefix: string): MonthCalendarDay[] {
  const daysCount = getDaysInMonthCount(monthPrefix);
  const normalizedPrefix = /^\d{4}-\d{2}$/.test(monthPrefix) ? monthPrefix : '2026-10';
  return Array.from({ length: daysCount }, (_, index) => {
    const dayNumber = index + 1;
    const paddedDay = String(dayNumber).padStart(DECIMAL_PLACES_TWO, '0');
    return {
      date: `${normalizedPrefix}-${paddedDay}`,
      dayOfMonth: dayNumber,
    };
  });
}

type DelayEntry = NonNullable<RawMachineOperationRow['delay_entries']>[number];

function firstRelated<T>(value: T | T[] | null | undefined): T | undefined {
  return Array.isArray(value) ? value[0] : (value ?? undefined);
}

function pickText(fallback: string, ...values: Array<string | null | undefined>): string {
  for (const value of values) {
    if (value) return value;
  }
  return fallback;
}

function resolveDelayEntryBucket(entry: DelayEntry): OverviewDelayKey | undefined {
  const categoryName = firstRelated(entry.delay_category)?.name ?? '';
  return OVERVIEW_DELAY_BY_CATEGORY[categoryName.trim().toLowerCase()];
}

function resolveDelayEntryHours(entry: DelayEntry): number {
  if (entry.is_manual_override && entry.manual_duration_hours != null) {
    return Number(entry.manual_duration_hours);
  }
  return Number(entry.duration_hours ?? 0);
}

function applyDelayEntry(delays: OverviewDelayHours, entry: DelayEntry): void {
  const bucket = resolveDelayEntryBucket(entry);
  const hours = resolveDelayEntryHours(entry);
  if (!bucket || !Number.isFinite(hours) || hours <= 0) return;
  delays[bucket] = Number((delays[bucket] + hours).toFixed(DECIMAL_PLACES_TWO));
}

function parseOperationDelaysAndComment(opRow: RawMachineOperationRow): {
  delays: OverviewDelayHours;
  comment: string;
} {
  const delays = createZeroOverviewDelays();
  let comment = '';
  for (const entry of opRow.delay_entries ?? []) {
    if (entry.deleted_at) continue;
    applyDelayEntry(delays, entry);
    const description = entry.description?.trim() ?? '';
    if (!comment && description.length > 0) {
      comment = description;
    }
  }
  return { delays, comment };
}

function resolveStartSmr(
  opRow: RawMachineOperationRow,
  fleetMach: FleetMachineItem | undefined
): number {
  return Number(opRow.start_smu ?? fleetMach?.baselineSmr ?? DEFAULT_BASELINE_SMR);
}

function resolveStopSmr(opRow: RawMachineOperationRow, startSmr: number): number {
  const endSmr = opRow.end_smu;
  return endSmr != null && Number(endSmr) >= startSmr ? Number(endSmr) : startSmr;
}

function applyBreakdownTicketFallback(params: {
  delays: OverviewDelayHours;
  machineId: string;
  shiftDate: string;
  shiftType: 'day' | 'night';
  lookup: (machineId: string, date: string, shift: 'day' | 'night') => number;
}): void {
  if (params.delays.breakdown !== 0) return;
  const ticketHours = params.lookup(params.machineId, params.shiftDate, params.shiftType);
  if (ticketHours > 0) {
    params.delays.breakdown = Number(ticketHours.toFixed(DECIMAL_PLACES_TWO));
  }
}

function buildDailyOverviewRecord(params: {
  opRow: RawMachineOperationRow;
  shiftType: 'day' | 'night';
  fleetMach: FleetMachineItem | undefined;
  breakdownHoursLookup: (machineId: string, date: string, shift: 'day' | 'night') => number;
}): MachineDailyOverviewRecord {
  const { opRow, shiftType, fleetMach, breakdownHoursLookup } = params;
  const machRel = firstRelated(opRow.machine);
  const opRel = firstRelated(opRow.operator);
  const siteRel = firstRelated(opRow.site);
  const { delays, comment } = parseOperationDelaysAndComment(opRow);
  applyBreakdownTicketFallback({
    delays,
    machineId: opRow.machine_id,
    shiftDate: opRow.shift_date,
    shiftType,
    lookup: breakdownHoursLookup,
  });
  const startSmr = resolveStartSmr(opRow, fleetMach);
  const stopSmr = resolveStopSmr(opRow, startSmr);
  const dayNum = Number.parseInt(opRow.shift_date.slice(-DECIMAL_PLACES_TWO), 10) || 1;

  return {
    machineId: opRow.machine_id,
    machineName: pickText('Machine', fleetMach?.name, machRel?.name),
    machineType: pickText('Equipment', fleetMach?.machineType, machRel?.machine_type),
    serialNumber: fleetMach?.serialNumber ?? machRel?.serial_number ?? null,
    siteId: fleetMach?.siteId ?? null,
    siteName: pickText('Brakfontein Pit', siteRel?.name, fleetMach?.siteName),
    date: opRow.shift_date,
    dayOfMonth: dayNum,
    shiftType,
    startSmr,
    stopSmr,
    operatorId: null,
    operatorName: opRel?.full_name ?? opRow.operator_name ?? null,
    delays,
    comment: comment || DEFAULT_MONTHLY_ALLOWANCE_COMMENT,
    endsOnBreakdown: delays.breakdown > 0,
    hasExistingOperation: true,
  };
}

export function mapOperationsToMachineDailyRecords(params: {
  operations: RawMachineOperationRow[];
  fleetMachines: FleetMachineItem[];
  breakdownAllocations?: readonly BreakdownHoursAllocation[];
}): MachineDailyOverviewRecord[] {
  const breakdownHoursLookup = createBreakdownHoursLookup(params.breakdownAllocations);
  const machineById = new Map<string, FleetMachineItem>();
  for (const mach of params.fleetMachines) {
    machineById.set(mach.id, mach);
  }

  const recordsByKey = new Map<string, MachineDailyOverviewRecord>();
  for (const opRow of params.operations) {
    if (!opRow.machine_id || !opRow.shift_date) continue;
    const shiftType: 'day' | 'night' = opRow.shift_type === 'night' ? 'night' : 'day';
    const recordKey = `${opRow.machine_id}|${opRow.shift_date}|${shiftType}`;
    if (recordsByKey.has(recordKey)) continue;
    recordsByKey.set(
      recordKey,
      buildDailyOverviewRecord({
        opRow,
        shiftType,
        fleetMach: machineById.get(opRow.machine_id),
        breakdownHoursLookup,
      })
    );
  }

  return Array.from(recordsByKey.values());
}

export function buildMachineMonth30DayRows(params: {
  machine: FleetMachineItem;
  monthPrefix: string;
  shiftType: 'day' | 'night';
  records: readonly MachineDailyOverviewRecord[];
  breakdownAllocations?: readonly BreakdownHoursAllocation[];
}): MachineDailyOverviewRecord[] {
  const { machine, monthPrefix, shiftType, records } = params;
  const breakdownHoursLookup = createBreakdownHoursLookup(params.breakdownAllocations);
  const calendarDays = buildMonthCalendarDays(monthPrefix);
  const existingByDate = new Map<string, MachineDailyOverviewRecord>();

  for (const rec of records) {
    if (
      rec.machineId === machine.id &&
      rec.shiftType === shiftType &&
      rec.date.startsWith(monthPrefix)
    ) {
      existingByDate.set(rec.date, rec);
    }
  }

  const chronologicalExisting = calendarDays
    .map((dayEntry) => existingByDate.get(dayEntry.date))
    .filter((rec): rec is MachineDailyOverviewRecord => rec !== undefined);

  const firstMonthRecord = chronologicalExisting[0];
  let runningSmr =
    firstMonthRecord && firstMonthRecord.startSmr > 0
      ? firstMonthRecord.startSmr
      : machine.baselineSmr > 0
        ? machine.baselineSmr
        : DEFAULT_BASELINE_SMR;

  return calendarDays.map((dayEntry) => {
    const existing = existingByDate.get(dayEntry.date);
    if (existing) {
      runningSmr = Math.max(existing.stopSmr, existing.startSmr);
      return {
        ...existing,
        delays: { ...existing.delays },
      };
    }

    const ticketHours = breakdownHoursLookup(machine.id, dayEntry.date, shiftType);
    const delays = ticketHours > 0 ? createZeroOverviewDelays() : createStandardOverviewDelays();
    if (ticketHours > 0) {
      delays.breakdown = ticketHours;
    }

    return {
      machineId: machine.id,
      machineName: machine.name,
      machineType: machine.machineType,
      serialNumber: machine.serialNumber,
      siteId: machine.siteId,
      siteName: machine.siteName,
      date: dayEntry.date,
      dayOfMonth: dayEntry.dayOfMonth,
      shiftType,
      startSmr: runningSmr,
      stopSmr: runningSmr,
      operatorId: null,
      operatorName: null,
      delays,
      comment:
        ticketHours > 0
          ? `Breakdown ticket logged (${ticketHours.toFixed(DECIMAL_PLACES_ONE)}h)`
          : DEFAULT_MONTHLY_ALLOWANCE_COMMENT,
      endsOnBreakdown: ticketHours > 0,
      hasExistingOperation: false,
    };
  });
}

function addDelayHours(
  targetDelays: OverviewDelayHours,
  sourceDelays: OverviewDelayHours
): OverviewDelayHours {
  const nextDelays: OverviewDelayHours = { ...targetDelays };
  for (const key of OVERVIEW_DELAY_KEYS) {
    nextDelays[key] = Number(
      ((nextDelays[key] ?? 0) + (sourceDelays[key] ?? 0)).toFixed(DECIMAL_PLACES_TWO)
    );
  }
  return nextDelays;
}

function workedHoursOf(row: MachineDailyOverviewRecord): number {
  return Math.min(
    MAX_SHIFT_HOURS,
    Math.max(0, Number((row.stopSmr - row.startSmr).toFixed(DECIMAL_PLACES_TWO)))
  );
}

function countBreakdownDays(dayRows: readonly MachineDailyOverviewRecord[]): number {
  let count = 0;
  for (const row of dayRows) {
    if (row.delays.breakdown > 0 || row.endsOnBreakdown) count += 1;
  }
  return count;
}

function computeHoursSinceLastBreakdown(
  dayRows: readonly MachineDailyOverviewRecord[],
  totalSmrWorked: number
): number {
  let hours = 0;
  for (let index = dayRows.length - 1; index >= 0; index -= 1) {
    const row = dayRows[index];
    if (!row) continue;
    if (row.delays.breakdown > 0 || row.endsOnBreakdown) {
      return Number(hours.toFixed(DECIMAL_PLACES_TWO));
    }
    hours += workedHoursOf(row);
  }
  return totalSmrWorked;
}

export function computeSingleMachineMonthlySummary(params: {
  machine: FleetMachineItem;
  monthPrefix: string;
  dayRows: readonly MachineDailyOverviewRecord[];
}): MachineMonthlySummaryRow {
  const { machine, monthPrefix, dayRows } = params;
  const daysInMonth = dayRows.length || getDaysInMonthCount(monthPrefix);
  let cumulativeDelays = createZeroOverviewDelays();
  let totalSmrWorked = 0;
  let activeDaysLogged = 0;

  const firstRow = dayRows[0];
  const lastRow = dayRows[dayRows.length - 1];
  const openingSmr = firstRow ? firstRow.startSmr : machine.baselineSmr;
  let closingSmr = lastRow ? lastRow.stopSmr : openingSmr;

  for (const row of dayRows) {
    const worked = workedHoursOf(row);
    totalSmrWorked = Number((totalSmrWorked + worked).toFixed(DECIMAL_PLACES_TWO));
    if (row.stopSmr > closingSmr) {
      closingSmr = row.stopSmr;
    }
    if (row.hasExistingOperation || worked > 0) {
      activeDaysLogged += 1;
    }
    cumulativeDelays = addDelayHours(cumulativeDelays, row.delays);
  }

  const scheduledHours = daysInMonth * MAX_SHIFT_HOURS;
  const aggMetrics = computeMachineOverviewMetrics(
    0,
    totalSmrWorked,
    cumulativeDelays,
    scheduledHours
  );

  return {
    machineId: machine.id,
    machineName: machine.name,
    machineType: machine.machineType,
    serialNumber: machine.serialNumber,
    siteName: machine.siteName,
    month: monthPrefix,
    daysInMonth,
    activeDaysLogged,
    openingSmr,
    closingSmr,
    totalSmrWorked,
    delays: cumulativeDelays,
    productionDelayHours: aggMetrics.productionDelayHours,
    nonProductionDelayHours: aggMetrics.nonProductionDelayHours,
    engineeringDelayHours: aggMetrics.engineeringDelayHours,
    totalDelayHours: aggMetrics.totalDelayHours,
    scheduledHours,
    availableHours: aggMetrics.availableHours,
    availabilityPercent: aggMetrics.availabilityPercent,
    utilizationPercent: aggMetrics.utilizationPercent,
    breakdownDays: countBreakdownDays(dayRows),
    hoursSinceLastBreakdown: computeHoursSinceLastBreakdown(dayRows, totalSmrWorked),
  };
}

export function computeFleetMonthlySummaryRows(params: {
  fleetMachines: readonly FleetMachineItem[];
  monthPrefix: string;
  shiftType: 'day' | 'night';
  records: readonly MachineDailyOverviewRecord[];
  breakdownAllocations?: readonly BreakdownHoursAllocation[];
}): MachineMonthlySummaryRow[] {
  const { fleetMachines, monthPrefix, shiftType, records } = params;

  // Pre-index records by machineId for O(1) retrieval during fleet reduction
  const recordsByMachineId = new Map<string, MachineDailyOverviewRecord[]>();
  for (const rec of records) {
    if (rec.shiftType === shiftType && rec.date.startsWith(monthPrefix)) {
      const existing = recordsByMachineId.get(rec.machineId);
      if (existing) {
        existing.push(rec);
      } else {
        recordsByMachineId.set(rec.machineId, [rec]);
      }
    }
  }

  return fleetMachines.map((machine) => {
    const machineRecords = recordsByMachineId.get(machine.id) ?? [];
    const dayRows = buildMachineMonth30DayRows({
      machine,
      monthPrefix,
      shiftType,
      records: machineRecords,
      breakdownAllocations: params.breakdownAllocations,
    });
    return computeSingleMachineMonthlySummary({
      machine,
      monthPrefix,
      dayRows,
    });
  });
}

export function buildArchivedMonthSnapshot(params: {
  monthPrefix: string;
  fleetMachines: readonly FleetMachineItem[];
  shiftType: 'day' | 'night';
  records: readonly MachineDailyOverviewRecord[];
  isSealed: boolean;
  breakdownAllocations?: readonly BreakdownHoursAllocation[];
}): ArchivedMachineMonthSnapshot {
  const { monthPrefix, fleetMachines, shiftType, records, isSealed } = params;
  const summaries = computeFleetMonthlySummaryRows({
    fleetMachines,
    monthPrefix,
    shiftType,
    records,
    breakdownAllocations: params.breakdownAllocations,
  });

  const monthRecords = records.filter((rec) => rec.date.startsWith(monthPrefix));
  const totalSmrWorked = Number(
    summaries.reduce((sum, row) => sum + row.totalSmrWorked, 0).toFixed(DECIMAL_PLACES_ONE)
  );
  const count = summaries.length || 1;
  const fleetAvailabilityPercent = Number(
    (summaries.reduce((sum, row) => sum + row.availabilityPercent, 0) / count).toFixed(
      DECIMAL_PLACES_ONE
    )
  );
  const fleetUtilizationPercent = Number(
    (summaries.reduce((sum, row) => sum + row.utilizationPercent, 0) / count).toFixed(
      DECIMAL_PLACES_ONE
    )
  );

  return {
    month: monthPrefix,
    archivedAt: new Date().toISOString(),
    isSealed,
    machineCount: summaries.length,
    totalSmrWorked,
    fleetAvailabilityPercent,
    fleetUtilizationPercent,
    records: monthRecords,
    summaries,
  };
}

function parseStoredSnapshots(rawJson: string | null): ArchivedMachineMonthSnapshot[] | null {
  if (!rawJson) return null;
  try {
    const parsed = JSON.parse(rawJson);
    return Array.isArray(parsed) ? (parsed as ArchivedMachineMonthSnapshot[]) : null;
  } catch {
    return null;
  }
}

function mergeSnapshotsByMonth(
  initialSnapshots: readonly ArchivedMachineMonthSnapshot[],
  storedSnapshots: readonly ArchivedMachineMonthSnapshot[]
): ArchivedMachineMonthSnapshot[] {
  const mergedByMonth = new Map<string, ArchivedMachineMonthSnapshot>();
  for (const snap of initialSnapshots) {
    mergedByMonth.set(snap.month, snap);
  }
  for (const storedSnap of storedSnapshots) {
    if (storedSnap && typeof storedSnap.month === 'string') {
      mergedByMonth.set(storedSnap.month, storedSnap);
    }
  }
  return Array.from(mergedByMonth.values()).sort((a, b) => b.month.localeCompare(a.month));
}

export function loadStoredMachineMonthArchives(
  initialSnapshots: readonly ArchivedMachineMonthSnapshot[]
): ArchivedMachineMonthSnapshot[] {
  if (typeof window === 'undefined') {
    return [...initialSnapshots];
  }
  const storedSnapshots = parseStoredSnapshots(
    window.localStorage.getItem(MACHINE_ACTIVITY_ARCHIVE_STORAGE_KEY)
  );
  return storedSnapshots
    ? mergeSnapshotsByMonth(initialSnapshots, storedSnapshots)
    : [...initialSnapshots];
}

export function saveStoredMachineMonthArchives(
  snapshots: readonly ArchivedMachineMonthSnapshot[]
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MACHINE_ACTIVITY_ARCHIVE_STORAGE_KEY, JSON.stringify(snapshots));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

export type FallbackOperationLog = {
  machineName: string;
  machineType: string;
  siteName: string;
  startSmu: number | null;
  endSmu: number | null;
  date: string;
  shift: 'day' | 'night';
  operatorName: string;
  delayMinutes: number;
};

function fallbackMachineSlugId(machineName: string): string {
  return `mach-${machineName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

function ensureFallbackMachine(
  byName: Map<string, FleetMachineItem>,
  logEntry: FallbackOperationLog
): string {
  const slugId = fallbackMachineSlugId(logEntry.machineName);
  if (!byName.has(slugId)) {
    byName.set(slugId, {
      id: slugId,
      name: logEntry.machineName,
      machineType: logEntry.machineType || 'Equipment',
      serialNumber: null,
      siteId: null,
      siteName: logEntry.siteName || 'Brakfontein Pit',
      baselineSmr: logEntry.startSmu ?? DEFAULT_BASELINE_SMR,
    });
  }
  return slugId;
}

function buildFallbackRecord(
  logEntry: FallbackOperationLog,
  machineId: string
): MachineDailyOverviewRecord {
  const delays = createStandardOverviewDelays();
  if (logEntry.delayMinutes > 0) {
    delays.other = Number((logEntry.delayMinutes / MINUTES_PER_HOUR).toFixed(DECIMAL_PLACES_TWO));
  }
  const startSmr = logEntry.startSmu ?? DEFAULT_BASELINE_SMR;
  const stopSmr = logEntry.endSmu ?? startSmr;
  const dayNum = Number.parseInt(logEntry.date.slice(-DECIMAL_PLACES_TWO), 10) || 1;
  return {
    machineId,
    machineName: logEntry.machineName,
    machineType: logEntry.machineType || 'Equipment',
    serialNumber: null,
    siteId: null,
    siteName: logEntry.siteName || 'Brakfontein Pit',
    date: logEntry.date,
    dayOfMonth: dayNum,
    shiftType: logEntry.shift,
    startSmr,
    stopSmr,
    operatorId: null,
    operatorName: logEntry.operatorName || null,
    delays,
    comment: DEFAULT_MONTHLY_ALLOWANCE_COMMENT,
    endsOnBreakdown: false,
    hasExistingOperation: true,
  };
}

export function deriveFallbackFleetMachinesFromLogs(params: {
  fleetMachines: readonly FleetMachineItem[];
  machineOperationLogs: ReadonlyArray<FallbackOperationLog>;
}): {
  machines: FleetMachineItem[];
  records: MachineDailyOverviewRecord[];
} {
  if (params.fleetMachines.length > 0) {
    return {
      machines: [...params.fleetMachines],
      records: [],
    };
  }
  const byName = new Map<string, FleetMachineItem>();
  const synthesizedRecords: MachineDailyOverviewRecord[] = [];

  for (const logEntry of params.machineOperationLogs) {
    const machineId = ensureFallbackMachine(byName, logEntry);
    synthesizedRecords.push(buildFallbackRecord(logEntry, machineId));
  }

  return {
    machines: Array.from(byName.values()),
    records: synthesizedRecords,
  };
}
