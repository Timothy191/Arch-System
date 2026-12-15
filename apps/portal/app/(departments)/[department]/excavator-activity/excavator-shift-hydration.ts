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
  EXCAVATOR_ACTIVITY_MATERIALS,
  type ExcavatorActivityMaterial,
  type HourlyLoadSegmentSummary,
  type HourlyShift,
  parseExcavatorMaterial,
} from '../hourly-loads/loads-utils';
import {
  buildExcavatorShiftTelemetryKey,
  computeMaxStopSmr,
  type ExcavatorDumperRef,
  type ExcavatorLoadTable,
  type ExcavatorLoadTableRow,
  type ExcavatorSavedAssignmentLike,
  type ExcavatorSmrSeedInput,
  normalizeDelayHours,
  parseFiniteSmrValue,
  type RawMachineOperationSmrRow,
  resolveDumperBinFactor,
  SHIFT_LENGTH_HOURS,
  type StartSmrSource,
  validateStopSmrCap,
} from './excavator-shift-helpers';

export interface HistoricalExcavatorActivityRow {
  readonly id?: string;
  readonly machine_id: string;
  readonly activity_date?: string;
  readonly shift_type: string;
  readonly site_id?: string | null;
  readonly block_mined_id?: string | null;
  readonly material_type?: string | null;
  readonly operator_id?: string | null;
  readonly notes?: string | null;
}

export interface HistoricalDumperAssignmentRow {
  readonly excavator_activity_id: string;
  readonly dumper_machine_id: string;
  readonly material_type?: string | null;
  readonly total_loads?: number | null;
  readonly total_bcm?: number | null;
}

export interface ExcavatorShiftTemplate {
  readonly excavatorId: string;
  readonly shiftType: HourlyShift;
  readonly hasPreviousTemplate: boolean;
  readonly siteId: string | null;
  readonly blockId: string | null;
  readonly category: ExcavatorActivityMaterial;
  readonly subCategory: string;
  readonly assignedTruckIds: readonly string[];
  readonly startSmr: number | null;
  readonly startSmrSource: StartSmrSource;
  readonly previousShiftHandoverNote: string | null;
  readonly suggestedOperatorId: string | null;
  readonly recentOperatorIds: readonly string[];
}

export interface CategorySubLedgerEntry {
  readonly machineId: string;
  readonly loads: number;
}

export type ExcavatorCategorySubLedger = Record<
  ExcavatorActivityMaterial,
  readonly CategorySubLedgerEntry[]
>;

export interface LiveSmrTelemetry {
  readonly startVal: number | null;
  readonly stopVal: number | null;
  readonly engineDeltaHours: number | null;
  readonly unaccountedHours: number | null;
  readonly maxStopSmr: number | null;
  readonly isValid: boolean;
  readonly error: string | null;
}

export const SHIFT_COMMENT_QUICK_TAGS: readonly string[] = [
  'Waiting on Trucks',
  'Hard Digging',
  'Wet Floor / Sump',
  'Dozer Cleanup',
  'Breakdown / Delay',
] as const;

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

function shiftRank(shiftType: string): number {
  return shiftType === 'night' ? 1 : 0;
}

function compareShiftDesc(
  a: { readonly date: string; readonly shiftType: string },
  b: { readonly date: string; readonly shiftType: string }
): number {
  const dateCmp = b.date.localeCompare(a.date);
  if (dateCmp !== 0) return dateCmp;
  return shiftRank(b.shiftType) - shiftRank(a.shiftType);
}

function isStrictlyPriorShift(
  candidateDate: string,
  candidateShift: string,
  today: string,
  targetShift: HourlyShift
): boolean {
  if (candidateDate < today) return true;
  if (candidateDate > today) return false;
  return targetShift === 'night' && candidateShift === 'day';
}

function findImmediatePrecedingActivity(
  activities: readonly HistoricalExcavatorActivityRow[],
  machineId: string,
  today: string,
  targetShift: HourlyShift
): HistoricalExcavatorActivityRow | undefined {
  return activities
    .filter(
      (a) =>
        a.machine_id === machineId &&
        a.activity_date &&
        isStrictlyPriorShift(a.activity_date, a.shift_type, today, targetShift)
    )
    .sort((a, b) =>
      compareShiftDesc(
        { date: a.activity_date ?? '', shiftType: a.shift_type },
        { date: b.activity_date ?? '', shiftType: b.shift_type }
      )
    )[0];
}

function getPriorOperationsDesc(
  ops: readonly RawMachineOperationSmrRow[],
  machineId: string,
  today: string,
  targetShift: HourlyShift
): RawMachineOperationSmrRow[] {
  return ops
    .filter(
      (op) =>
        op.machine_id === machineId &&
        isStrictlyPriorShift(op.shift_date, op.shift_type, today, targetShift)
    )
    .sort((a, b) =>
      compareShiftDesc(
        { date: a.shift_date, shiftType: a.shift_type },
        { date: b.shift_date, shiftType: b.shift_type }
      )
    );
}

function findLatestPriorOperationSmr(
  priorOpsDesc: readonly RawMachineOperationSmrRow[]
): number | null {
  for (const op of priorOpsDesc) {
    const candidate = parseFiniteSmrValue(op.end_smu) ?? parseFiniteSmrValue(op.start_smu);
    if (candidate !== null) return candidate;
  }
  return null;
}

function resolveRecentOperatorIds(options: {
  readonly activities: readonly HistoricalExcavatorActivityRow[];
  readonly machineOperations: readonly RawMachineOperationSmrRow[];
  readonly machineId: string;
  readonly today: string;
  readonly targetShift: HourlyShift;
}): {
  readonly suggestedOperatorId: string | null;
  readonly recentOperatorIds: readonly string[];
} {
  const sameShiftRecords: Array<{ date: string; operatorId: string }> = [];
  const anyShiftRecords: Array<{ date: string; shiftType: string; operatorId: string }> = [];

  for (const act of options.activities) {
    if (act.machine_id !== options.machineId || !act.operator_id || !act.activity_date) continue;
    if (act.activity_date < options.today && act.shift_type === options.targetShift) {
      sameShiftRecords.push({ date: act.activity_date, operatorId: act.operator_id });
    }
    if (
      isStrictlyPriorShift(act.activity_date, act.shift_type, options.today, options.targetShift)
    ) {
      anyShiftRecords.push({
        date: act.activity_date,
        shiftType: act.shift_type,
        operatorId: act.operator_id,
      });
    }
  }

  for (const op of options.machineOperations) {
    if (op.machine_id !== options.machineId || !op.operator_id) continue;
    if (op.shift_date < options.today && op.shift_type === options.targetShift) {
      sameShiftRecords.push({ date: op.shift_date, operatorId: op.operator_id });
    }
    if (isStrictlyPriorShift(op.shift_date, op.shift_type, options.today, options.targetShift)) {
      anyShiftRecords.push({
        date: op.shift_date,
        shiftType: op.shift_type,
        operatorId: op.operator_id,
      });
    }
  }

  sameShiftRecords.sort((a, b) => b.date.localeCompare(a.date));
  anyShiftRecords.sort((a, b) =>
    compareShiftDesc(
      { date: a.date, shiftType: a.shiftType },
      { date: b.date, shiftType: b.shiftType }
    )
  );

  const ordered: string[] = [];
  const seen = new Set<string>();
  for (const rec of sameShiftRecords) {
    if (!seen.has(rec.operatorId)) {
      seen.add(rec.operatorId);
      ordered.push(rec.operatorId);
    }
  }
  for (const rec of anyShiftRecords) {
    if (!seen.has(rec.operatorId)) {
      seen.add(rec.operatorId);
      ordered.push(rec.operatorId);
    }
  }

  const recentOperatorIds = ordered.slice(0, 3);
  return {
    suggestedOperatorId: sameShiftRecords[0]?.operatorId ?? recentOperatorIds[0] ?? null,
    recentOperatorIds,
  };
}

function buildSingleExcavatorShiftTemplate(options: {
  readonly excavator: ExcavatorSmrSeedInput & { readonly site_id?: string | null };
  readonly shiftType: HourlyShift;
  readonly recentActivities: readonly HistoricalExcavatorActivityRow[];
  readonly machineOperations: readonly RawMachineOperationSmrRow[];
  readonly assignmentsByActivity: Map<string, string[]>;
  readonly today: string;
  readonly mineralRegistry?: { readonly waste: string[]; readonly coal: string[] };
}): ExcavatorShiftTemplate {
  const dbStartSmr = parseFiniteSmrValue(options.excavator.starting_smr);
  const prevAct = findImmediatePrecedingActivity(
    options.recentActivities,
    options.excavator.id,
    options.today,
    options.shiftType
  );
  const priorOpsDesc = getPriorOperationsDesc(
    options.machineOperations,
    options.excavator.id,
    options.today,
    options.shiftType
  );
  const prevOp = priorOpsDesc[0];

  const parsedMat = parseExcavatorMaterial(prevAct?.material_type, options.mineralRegistry);
  const prevSmr = findLatestPriorOperationSmr(priorOpsDesc);
  const startSmr = prevSmr ?? dbStartSmr;
  const startSmrSource: StartSmrSource =
    prevSmr !== null ? 'previous_shift' : dbStartSmr !== null ? 'machine_db' : 'none';

  const assignedTruckIds = prevAct?.id ? (options.assignmentsByActivity.get(prevAct.id) ?? []) : [];
  const { suggestedOperatorId, recentOperatorIds } = resolveRecentOperatorIds({
    activities: options.recentActivities,
    machineOperations: options.machineOperations,
    machineId: options.excavator.id,
    today: options.today,
    targetShift: options.shiftType,
  });

  return {
    excavatorId: options.excavator.id,
    shiftType: options.shiftType,
    hasPreviousTemplate: Boolean(prevAct || prevOp),
    siteId: prevAct?.site_id ?? options.excavator.site_id ?? null,
    blockId: prevAct?.block_mined_id ?? null,
    category: parsedMat.category,
    subCategory: parsedMat.subCategory,
    assignedTruckIds,
    startSmr,
    startSmrSource,
    previousShiftHandoverNote: prevAct?.notes?.trim() || null,
    suggestedOperatorId,
    recentOperatorIds,
  };
}

/**
 * Builds deterministic `t-1` (preceding shift) & `t-2` (24h crew rotation) templates
 * for each excavator and shift type.
 */
export function buildExcavatorShiftTemplatesMap(options: {
  readonly excavators: readonly (ExcavatorSmrSeedInput & { readonly site_id?: string | null })[];
  readonly recentActivities: readonly HistoricalExcavatorActivityRow[];
  readonly recentAssignments: readonly HistoricalDumperAssignmentRow[];
  readonly machineOperations: readonly RawMachineOperationSmrRow[];
  readonly today: string;
  readonly mineralRegistry?: { readonly waste: string[]; readonly coal: string[] };
}): Record<string, ExcavatorShiftTemplate> {
  const result: Record<string, ExcavatorShiftTemplate> = {};
  const assignmentsByActivity = new Map<string, string[]>();
  for (const row of options.recentAssignments) {
    const list = assignmentsByActivity.get(row.excavator_activity_id) ?? [];
    if (!list.includes(row.dumper_machine_id)) {
      list.push(row.dumper_machine_id);
      assignmentsByActivity.set(row.excavator_activity_id, list);
    }
  }

  const shifts: readonly HourlyShift[] = ['day', 'night'];
  for (const excavator of options.excavators) {
    for (const shiftType of shifts) {
      const key = buildExcavatorShiftTelemetryKey(excavator.id, shiftType);
      result[key] = buildSingleExcavatorShiftTemplate({
        excavator,
        shiftType,
        recentActivities: options.recentActivities,
        machineOperations: options.machineOperations,
        assignmentsByActivity,
        today: options.today,
        mineralRegistry: options.mineralRegistry,
      });
    }
  }

  return result;
}

const DEFAULT_MAX_ASSIGNMENT_ACTIVITY_IDS = 100;

/**
 * Collects a bounded, deduplicated set of `excavator_activity` IDs needed for
 * `excavator_dumper_assignments`: today's shift activities plus each excavator's
 * immediate preceding (`t-1`) activity for Day and Night templates.
 */
export function collectRelevantAssignmentActivityIds(options: {
  readonly excavatorIds: readonly string[];
  readonly recentActivities: readonly HistoricalExcavatorActivityRow[];
  readonly today: string;
  readonly maxIds?: number;
}): string[] {
  const maxIds = options.maxIds ?? DEFAULT_MAX_ASSIGNMENT_ACTIVITY_IDS;
  const ids = new Set<string>();

  for (const act of options.recentActivities) {
    if (act.id && act.activity_date === options.today) {
      ids.add(act.id);
    }
  }

  const shifts: readonly HourlyShift[] = ['day', 'night'];
  for (const excavatorId of options.excavatorIds) {
    for (const shiftType of shifts) {
      const prevAct = findImmediatePrecedingActivity(
        options.recentActivities,
        excavatorId,
        options.today,
        shiftType
      );
      if (prevAct?.id) {
        ids.add(prevAct.id);
      }
    }
  }

  return Array.from(ids).slice(0, maxIds);
}

/**
 * Builds an empty multi-category sub-ledger for one excavator shift.
 */
export function createEmptyCategorySubLedger(): ExcavatorCategorySubLedger {
  return {
    Waste: [],
    Coal: [],
    Plant: [],
    Other: [],
  };
}

/**
 * Seeds per-category sub-ledgers from today's `hourly_loads` and `excavator_dumper_assignments`,
 * preserving loads independently across `Waste | Coal | Plant | Other`.
 */
export function buildInitialCategorySubLedger(options: {
  readonly excavatorId: string;
  readonly shift: HourlyShift;
  readonly activityId?: string | null;
  readonly loads: readonly HourlyLoadSegmentSummary[];
  readonly assignments: readonly (ExcavatorSavedAssignmentLike & {
    readonly material_type?: string | null;
  })[];
  readonly mineralRegistry?: { readonly waste: string[]; readonly coal: string[] };
  readonly previousShiftTemplate?: ExcavatorShiftTemplate | null;
  readonly hasCurrentShiftActivity?: boolean;
}): ExcavatorCategorySubLedger {
  const buckets: Record<ExcavatorActivityMaterial, Map<string, number>> = {
    Waste: new Map(),
    Coal: new Map(),
    Plant: new Map(),
    Other: new Map(),
  };

  for (const seg of options.loads) {
    if (seg.excavator_id !== options.excavatorId || seg.shift_type !== options.shift) continue;
    const cat = parseExcavatorMaterial(seg.material_type, options.mineralRegistry).category;
    const loads = typeof seg.total_loads === 'number' && seg.total_loads > 0 ? seg.total_loads : 0;
    buckets[cat].set(seg.machine_id, (buckets[cat].get(seg.machine_id) ?? 0) + loads);
  }

  if (options.activityId) {
    for (const a of options.assignments) {
      if (a.excavator_activity_id !== options.activityId) continue;
      const cat = parseExcavatorMaterial(a.material_type, options.mineralRegistry).category;
      const savedLoads = typeof a.total_loads === 'number' && a.total_loads > 0 ? a.total_loads : 0;
      const existingHourlyLoads = buckets[cat].get(a.dumper_machine_id);
      if (savedLoads > 0) {
        buckets[cat].set(a.dumper_machine_id, savedLoads);
      } else if (existingHourlyLoads === undefined) {
        buckets[cat].set(a.dumper_machine_id, 0);
      }
    }
  }

  const hasAnyCurrentEntries = EXCAVATOR_ACTIVITY_MATERIALS.some((cat) => buckets[cat].size > 0);
  if (
    !options.hasCurrentShiftActivity &&
    !hasAnyCurrentEntries &&
    options.previousShiftTemplate &&
    options.previousShiftTemplate.assignedTruckIds.length > 0
  ) {
    const targetBucket = buckets[options.previousShiftTemplate.category];
    for (const truckId of options.previousShiftTemplate.assignedTruckIds) {
      if (!targetBucket.has(truckId)) {
        targetBucket.set(truckId, 0);
      }
    }
  }

  return {
    Waste: Array.from(buckets.Waste.entries()).map(([machineId, loads]) => ({ machineId, loads })),
    Coal: Array.from(buckets.Coal.entries()).map(([machineId, loads]) => ({ machineId, loads })),
    Plant: Array.from(buckets.Plant.entries()).map(([machineId, loads]) => ({ machineId, loads })),
    Other: Array.from(buckets.Other.entries()).map(([machineId, loads]) => ({ machineId, loads })),
  };
}

/**
 * Builds an `ExcavatorLoadTable` from a single category's sub-ledger entries.
 */
export function buildCategoryLoadTable(
  entries: readonly CategorySubLedgerEntry[],
  dumpers: readonly ExcavatorDumperRef[],
  materialType?: string | null
): ExcavatorLoadTable {
  const dumperById = new Map(dumpers.map((d) => [d.id, d]));
  const rows: ExcavatorLoadTableRow[] = entries.map((entry) => {
    const dumper = dumperById.get(entry.machineId);
    const binFactor = resolveDumperBinFactor(dumper, materialType);
    const loads = Math.max(0, Math.round(entry.loads));
    return {
      machineId: entry.machineId,
      machineName: dumper?.name ?? entry.machineId,
      loads,
      binFactor,
      totalMaterial: binFactor !== null ? roundTwo(loads * binFactor) : null,
    };
  });

  rows.sort((a, b) => a.machineName.localeCompare(b.machineName, undefined, { numeric: true }));
  return {
    rows,
    totalLoads: rows.reduce((sum, r) => sum + r.loads, 0),
    totalMaterial: roundTwo(rows.reduce((sum, r) => sum + (r.totalMaterial ?? 0), 0)),
  };
}

/**
 * Computes total loads per category for rendering active-dot indicators on category tabs.
 */
export function computeCategoryLoadCounts(
  subLedger: ExcavatorCategorySubLedger
): Record<ExcavatorActivityMaterial, number> {
  const counts = {} as Record<ExcavatorActivityMaterial, number>;
  for (const cat of EXCAVATOR_ACTIVITY_MATERIALS) {
    counts[cat] = subLedger[cat].reduce((sum, entry) => sum + entry.loads, 0);
  }
  return counts;
}

/**
 * Appends a structured quick-tag token to a shift comment without overwriting typed notes
 * or duplicating an already-present tag.
 */
export function appendShiftCommentTag(existing: string, tag: string, maxLength = 500): string {
  const cleanTag = tag.trim();
  if (!cleanTag) return existing;
  const trimmed = existing.trim();
  if (trimmed.toLowerCase().includes(cleanTag.toLowerCase())) {
    return existing;
  }
  const next = trimmed ? `${trimmed}; ${cleanTag}` : cleanTag;
  return next.length <= maxLength ? next : existing;
}

function parseRawSmr(input: string): number | null | 'invalid' {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  return Number.isFinite(num) && num >= 0 ? num : 'invalid';
}

/**
 * Computes live SMR delta, unaccounted shift hours, and validation state.
 */
export function computeLiveSmrTelemetry(
  startSmrInput: string,
  stopSmrInput: string,
  delayHours = 0
): LiveSmrTelemetry {
  const parsedStart = parseRawSmr(startSmrInput);
  const parsedStop = parseRawSmr(stopSmrInput);
  const startVal = parsedStart === 'invalid' ? null : parsedStart;
  const stopVal = parsedStop === 'invalid' ? null : parsedStop;
  const maxStopSmr = computeMaxStopSmr(startVal, delayHours);

  if (parsedStart === 'invalid' || parsedStop === 'invalid') {
    return {
      startVal: null,
      stopVal: null,
      engineDeltaHours: null,
      unaccountedHours: null,
      maxStopSmr,
      isValid: false,
      error: 'Enter valid non-negative SMR values.',
    };
  }
  if (startVal === null || stopVal === null) {
    return {
      startVal,
      stopVal,
      engineDeltaHours: null,
      unaccountedHours: null,
      maxStopSmr,
      isValid: true,
      error: null,
    };
  }
  if (stopVal < startVal) {
    return {
      startVal,
      stopVal,
      engineDeltaHours: roundTwo(stopVal - startVal),
      unaccountedHours: null,
      maxStopSmr,
      isValid: false,
      error: 'Stop SMR cannot be lower than Start SMR.',
    };
  }

  const capError = validateStopSmrCap({ startSmr: startVal, stopSmr: stopVal, delayHours });
  const engineDeltaHours = roundTwo(stopVal - startVal);
  const availableShiftHours = roundTwo(SHIFT_LENGTH_HOURS - normalizeDelayHours(delayHours));
  return {
    startVal,
    stopVal,
    engineDeltaHours,
    unaccountedHours: roundTwo(Math.max(0, availableShiftHours - engineDeltaHours)),
    maxStopSmr,
    isValid: capError === null,
    error: capError,
  };
}
