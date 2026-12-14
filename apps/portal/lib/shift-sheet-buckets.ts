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

/**
 * Client-safe definitions for the machine-operations shift sheet and
 * the Engineering Notes -> Overview full-fleet ledger.
 *
 * This module is intentionally dependency-free. The shift sheet is rendered by a
 * client component, and importing these values from `lib/shift-completeness.ts`
 * would pull `@repo/redis` (and the Node Redis driver) into the browser bundle —
 * Next's client-boundary build fails on that. `lib/shift-completeness.ts`
 * imports from here; never the other way round.
 *
 * Buckets are backed by `delay_categories` names (seeded in migrations
 * 195_machine_operations_delay_categories.sql and
 * 208_engineering_notes_overview_delay_categories.sql) and aggregated from
 * `delay_entries`, not from per-bucket numeric columns.
 */
export const DELAY_BUCKET_KEYS = [
  'blasting',
  'natural',
  'noOperator',
  'otherProduction',
  'greasingStartup',
  'maintenanceGet',
  'breakdown',
] as const;

export type DelayBucketKey = (typeof DELAY_BUCKET_KEYS)[number];

export type DelayBucketMinutes = Record<DelayBucketKey, number>;

/**
 * Category-name → sheet bucket. Lowercased keys; aliases keep the historic
 * generic categories (seeded before the sheet buckets existed) landing in the
 * column a supervisor would expect. Unmapped categories (e.g. `External`) are
 * intentionally excluded so they never inflate a production bucket.
 */
export const DELAY_BUCKET_BY_CATEGORY: Record<string, DelayBucketKey> = {
  blasting: 'blasting',
  natural: 'natural',
  weather: 'natural',
  'no operator': 'noOperator',
  'operator unavailable': 'noOperator',
  'other production delay': 'otherProduction',
  production: 'otherProduction',
  other: 'otherProduction',
  lunches: 'otherProduction',
  'safety talks': 'otherProduction',
  refueling: 'otherProduction',
  standby: 'otherProduction',
  'greasing & startup': 'greasingStartup',
  'greasing and startup': 'greasingStartup',
  'greasing / startups': 'greasingStartup',
  'maintenance & get': 'maintenanceGet',
  'ges / maintenance': 'maintenanceGet',
  'tyres & tracks': 'maintenanceGet',
  'tyres / trams': 'maintenanceGet',
  maintenance: 'maintenanceGet',
  engineering: 'maintenanceGet',
  breakdown: 'breakdown',
  'equipment breakdown': 'breakdown',
};

export function emptyDelayBuckets(): DelayBucketMinutes {
  return {
    blasting: 0,
    natural: 0,
    noOperator: 0,
    otherProduction: 0,
    greasingStartup: 0,
    maintenanceGet: 0,
    breakdown: 0,
  };
}

/**
 * 12-column delay sequence for Control Room -> Engineering Notes -> "Overview"
 * in the exact column order specified by Pit Operations:
 * Natural Delays | Blasting delays | Lunches | Safety talks | Refueling |
 * No Operator | Standby | Other | GES / Maintance | Tyres / Trams |
 * Greasing / Startups | Breakdown
 */
export const OVERVIEW_DELAY_KEYS = [
  'natural',
  'blasting',
  'lunches',
  'safetyTalks',
  'refueling',
  'noOperator',
  'standby',
  'other',
  'gesMaintenance',
  'tyresTracks',
  'greasingStartups',
  'breakdown',
] as const;

export type OverviewDelayKey = (typeof OVERVIEW_DELAY_KEYS)[number];

export type OverviewDelayHours = Record<OverviewDelayKey, number>;

export const MAX_SHIFT_HOURS = 12;

export type OverviewDelayGroup = 'production' | 'nonProduction' | 'engineering';

export interface OverviewDelayColumnMeta {
  key: OverviewDelayKey;
  label: string;
  categoryName: string;
  standardDefault: number;
  isStandardAllowance: boolean;
  isDowntime: boolean;
  delayGroup: OverviewDelayGroup;
}

export const OVERVIEW_DELAY_COLUMNS: ReadonlyArray<OverviewDelayColumnMeta> = [
  {
    key: 'natural',
    label: 'Natural Delays',
    categoryName: 'Natural',
    standardDefault: 0,
    isStandardAllowance: false,
    isDowntime: false,
    delayGroup: 'nonProduction',
  },
  {
    key: 'blasting',
    label: 'Blasting Delays',
    categoryName: 'Blasting',
    standardDefault: 0,
    isStandardAllowance: false,
    isDowntime: false,
    delayGroup: 'production',
  },
  {
    key: 'lunches',
    label: 'Lunches',
    categoryName: 'Lunches',
    standardDefault: 0.5,
    isStandardAllowance: true,
    isDowntime: false,
    delayGroup: 'production',
  },
  {
    key: 'safetyTalks',
    label: 'Safety Talks',
    categoryName: 'Safety Talks',
    standardDefault: 0.5,
    isStandardAllowance: true,
    isDowntime: false,
    delayGroup: 'production',
  },
  {
    key: 'refueling',
    label: 'Refueling',
    categoryName: 'Refueling',
    standardDefault: 0.2,
    isStandardAllowance: true,
    isDowntime: false,
    delayGroup: 'production',
  },
  {
    key: 'noOperator',
    label: 'No Operator',
    categoryName: 'No Operator',
    standardDefault: 0,
    isStandardAllowance: false,
    isDowntime: false,
    delayGroup: 'production',
  },
  {
    key: 'standby',
    label: 'Standby',
    categoryName: 'Standby',
    standardDefault: 0,
    isStandardAllowance: false,
    isDowntime: false,
    delayGroup: 'production',
  },
  {
    key: 'other',
    label: 'Other',
    categoryName: 'Other Production Delay',
    standardDefault: 0,
    isStandardAllowance: false,
    isDowntime: false,
    delayGroup: 'nonProduction',
  },
  {
    key: 'gesMaintenance',
    label: 'GES / Maintenance',
    categoryName: 'Maintenance & GET',
    standardDefault: 0.5,
    isStandardAllowance: true,
    isDowntime: true,
    delayGroup: 'engineering',
  },
  {
    key: 'tyresTracks',
    label: 'Tyres / Trams',
    categoryName: 'Tyres & Tracks',
    standardDefault: 0.2,
    isStandardAllowance: true,
    isDowntime: true,
    delayGroup: 'engineering',
  },
  {
    key: 'greasingStartups',
    label: 'Greasing / Startups',
    categoryName: 'Greasing & Startup',
    standardDefault: 0.5,
    isStandardAllowance: true,
    isDowntime: true,
    delayGroup: 'engineering',
  },
  {
    key: 'breakdown',
    label: 'Breakdown',
    categoryName: 'Breakdown',
    standardDefault: 0,
    isStandardAllowance: false,
    isDowntime: true,
    delayGroup: 'engineering',
  },
] as const;

export const STANDARD_OVERVIEW_DELAY_DEFAULTS: OverviewDelayHours = {
  natural: 0,
  blasting: 0,
  lunches: 0.5,
  safetyTalks: 0.5,
  refueling: 0.2,
  noOperator: 0,
  standby: 0,
  other: 0,
  gesMaintenance: 0.5,
  tyresTracks: 0.2,
  greasingStartups: 0.5,
  breakdown: 0,
};

export function createStandardOverviewDelays(): OverviewDelayHours {
  return { ...STANDARD_OVERVIEW_DELAY_DEFAULTS };
}

export function createZeroOverviewDelays(): OverviewDelayHours {
  return {
    natural: 0,
    blasting: 0,
    lunches: 0,
    safetyTalks: 0,
    refueling: 0,
    noOperator: 0,
    standby: 0,
    other: 0,
    gesMaintenance: 0,
    tyresTracks: 0,
    greasingStartups: 0,
    breakdown: 0,
  };
}

export const OVERVIEW_DELAY_BY_CATEGORY: Record<string, OverviewDelayKey> = {
  natural: 'natural',
  weather: 'natural',
  blasting: 'blasting',
  lunches: 'lunches',
  lunch: 'lunches',
  'safety talks': 'safetyTalks',
  'safety talk': 'safetyTalks',
  refueling: 'refueling',
  refuel: 'refueling',
  'no operator': 'noOperator',
  'operator unavailable': 'noOperator',
  standby: 'standby',
  'other production delay': 'other',
  production: 'other',
  other: 'other',
  'maintenance & get': 'gesMaintenance',
  'ges / maintenance': 'gesMaintenance',
  'ges / maintance': 'gesMaintenance',
  maintenance: 'gesMaintenance',
  engineering: 'gesMaintenance',
  'tyres & tracks': 'tyresTracks',
  'tyres and tracks': 'tyresTracks',
  'tyres / trams': 'tyresTracks',
  'greasing & startup': 'greasingStartups',
  'greasing and startup': 'greasingStartups',
  'greasing / startups': 'greasingStartups',
  breakdown: 'breakdown',
  'equipment breakdown': 'breakdown',
};

/**
 * Canonical semantic group shared by the A&U ledger and the shift report.
 * The A&U overview mapping is the source of truth; the shift report derives its
 * bucket from this function so a category cannot classify differently in the
 * two paths. Returns null for categories outside the overview map so callers
 * can fall back to description heuristics.
 */
export type ShiftDelayBucket = 'production' | 'engineering' | 'natural' | 'nonSite';

const OVERVIEW_GROUP_BY_KEY = new Map<OverviewDelayKey, OverviewDelayGroup>(
  OVERVIEW_DELAY_COLUMNS.map((col) => [col.key, col.delayGroup])
);

export function classifyShiftDelayBucket(
  categoryName: string | null | undefined
): ShiftDelayBucket | null {
  const mappedKey = OVERVIEW_DELAY_BY_CATEGORY[(categoryName ?? '').trim().toLowerCase()];
  if (!mappedKey) return null;
  const group = OVERVIEW_GROUP_BY_KEY.get(mappedKey);
  if (group === 'engineering') return 'engineering';
  if (group === 'production') return 'production';
  return mappedKey === 'natural' ? 'natural' : 'nonSite';
}

export interface MachineOverviewComputedMetrics {
  totalSmrWorked: number;
  productionDelayHours: number;
  nonProductionDelayHours: number;
  engineeringDelayHours: number;
  downtimeHours: number;
  operationalDelayHours: number;
  totalDelayHours: number;
  availableHours: number;
  availabilityPercent: number;
  utilizationPercent: number;
  maxDelaysAllowedHours: number;
  maxProductionAllowedHours: number;
  remainingShiftHours: number;
}

const PRODUCTION_DELAY_KEYS: readonly OverviewDelayKey[] = [
  'blasting',
  'lunches',
  'safetyTalks',
  'refueling',
  'noOperator',
  'standby',
];
const NON_PRODUCTION_DELAY_KEYS: readonly OverviewDelayKey[] = ['natural', 'other'];
const ENGINEERING_DELAY_KEYS: readonly OverviewDelayKey[] = [
  'gesMaintenance',
  'tyresTracks',
  'greasingStartups',
  'breakdown',
];

function sumOverviewDelayKeys(
  delays: OverviewDelayHours,
  keys: readonly OverviewDelayKey[]
): number {
  let sum = 0;
  for (const key of keys) {
    sum += Number(delays[key] ?? 0);
  }
  return Number(sum.toFixed(2));
}

function clampWorkedHours(startSmr: number, stopSmr: number, shiftHours: number): number {
  const safeStart = Number.isFinite(startSmr) ? startSmr : 0;
  const safeStop = Number.isFinite(stopSmr) ? stopSmr : safeStart;
  return Math.min(shiftHours, Math.max(0, Number((safeStop - safeStart).toFixed(2))));
}

function clampPercent(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.min(100, Math.max(0, Number(((part / whole) * 100).toFixed(1))));
}

export function computeMachineOverviewMetrics(
  startSmr: number,
  stopSmr: number,
  delays: OverviewDelayHours,
  shiftHours = MAX_SHIFT_HOURS
): MachineOverviewComputedMetrics {
  const totalSmrWorked = clampWorkedHours(startSmr, stopSmr, shiftHours);
  const productionDelayHours = sumOverviewDelayKeys(delays, PRODUCTION_DELAY_KEYS);
  const nonProductionDelayHours = sumOverviewDelayKeys(delays, NON_PRODUCTION_DELAY_KEYS);
  const engineeringDelayHours = sumOverviewDelayKeys(delays, ENGINEERING_DELAY_KEYS);

  const downtimeHours = engineeringDelayHours;
  const operationalDelayHours = Number((productionDelayHours + nonProductionDelayHours).toFixed(2));
  const totalDelayHours = Number((downtimeHours + operationalDelayHours).toFixed(2));
  const availableHours = Math.max(0, Number((shiftHours - downtimeHours).toFixed(2)));

  const availabilityPercent = clampPercent(availableHours, shiftHours);
  const utilizationPercent = availableHours > 0 ? clampPercent(totalSmrWorked, availableHours) : 0;

  const maxDelaysAllowedHours = Math.max(0, Number((shiftHours - totalSmrWorked).toFixed(2)));
  const maxProductionAllowedHours = Math.max(0, Number((shiftHours - totalDelayHours).toFixed(2)));
  const remainingShiftHours = Math.max(
    0,
    Number((shiftHours - totalSmrWorked - totalDelayHours).toFixed(2))
  );

  return {
    totalSmrWorked,
    productionDelayHours,
    nonProductionDelayHours,
    engineeringDelayHours,
    downtimeHours,
    operationalDelayHours,
    totalDelayHours,
    availableHours,
    availabilityPercent,
    utilizationPercent,
    maxDelaysAllowedHours,
    maxProductionAllowedHours,
    remainingShiftHours,
  };
}

function sumOverviewDelays(delays: OverviewDelayHours): number {
  let sum = 0;
  for (const key of OVERVIEW_DELAY_KEYS) {
    sum += Number(delays[key] ?? 0);
  }
  return Number(sum.toFixed(2));
}

function areAllStandardAllowancesAtDefault(delays: OverviewDelayHours): boolean {
  for (const col of OVERVIEW_DELAY_COLUMNS) {
    if (!col.isStandardAllowance) continue;
    const current = Number(delays[col.key] ?? 0);
    if (Math.abs(current - col.standardDefault) > 0.001) {
      return false;
    }
  }
  return true;
}

function trimDelayKey(
  delays: OverviewDelayHours,
  key: OverviewDelayKey,
  targetHours: number,
  excess: number
): number {
  const current = Number(delays[key] ?? 0);
  if (current <= targetHours || excess <= 0) return excess;
  const cut = Math.min(current - targetHours, excess);
  delays[key] = Number((current - cut).toFixed(2));
  return Number((excess - cut).toFixed(2));
}

function trimProtectedDelayKey(
  delays: OverviewDelayHours,
  key: OverviewDelayKey,
  protectedKey: OverviewDelayKey | undefined,
  targetHours: number,
  excess: number
): number {
  if (key === protectedKey) return excess;
  return trimDelayKey(delays, key, targetHours, excess);
}

function trimEngineeringStandardAllowances(
  delays: OverviewDelayHours,
  protectedKey: OverviewDelayKey | undefined,
  excess: number
): number {
  const keys: OverviewDelayKey[] = ['greasingStartups', 'tyresTracks', 'gesMaintenance'];
  let remaining = excess;
  for (const key of keys) {
    if (remaining <= 0) break;
    remaining = trimProtectedDelayKey(delays, key, protectedKey, 0, remaining);
  }
  return remaining;
}

function trimOtherNonStandardColumns(
  delays: OverviewDelayHours,
  protectedKey: OverviewDelayKey | undefined,
  excess: number
): number {
  const columns = [...OVERVIEW_DELAY_COLUMNS].filter((col) => !col.isStandardAllowance).reverse();
  let remaining = excess;
  for (const col of columns) {
    if (remaining <= 0) break;
    remaining = trimProtectedDelayKey(delays, col.key, protectedKey, 0, remaining);
  }
  return remaining;
}

function trimDelaysToMaxBudget(
  delays: OverviewDelayHours,
  maxTotalDelays: number,
  protectedKey?: OverviewDelayKey
): OverviewDelayHours {
  const nextDelays: OverviewDelayHours = { ...delays };
  let excess = Number((sumOverviewDelays(nextDelays) - maxTotalDelays).toFixed(2));
  if (excess <= 0) return nextDelays;

  // Refueling is trimmed first, before any engineering standard allowance.
  excess = trimProtectedDelayKey(nextDelays, 'refueling', protectedKey, 0, excess);
  excess = trimEngineeringStandardAllowances(nextDelays, protectedKey, excess);
  excess = trimOtherNonStandardColumns(nextDelays, protectedKey, excess);
  // Safety talks keep a 0.5h floor until the unavoidable trim below removes them.
  excess = trimProtectedDelayKey(nextDelays, 'safetyTalks', protectedKey, 0.5, excess);
  excess = trimProtectedDelayKey(nextDelays, 'safetyTalks', protectedKey, 0, excess);
  excess = trimProtectedDelayKey(nextDelays, 'lunches', protectedKey, 0, excess);

  return nextDelays;
}

export interface SmrOdometerValidationParams {
  startSmr: number | null;
  stopSmr: number | null;
  minAllowedStartSmr?: number | null;
  maxAllowedShiftHours?: number;
}

export interface SmrOdometerValidationResult {
  valid: boolean;
  hasInversion: boolean;
  hasStopBelowStart: boolean;
  hasExcessiveShiftHours: boolean;
  startSmrError: string | null;
  stopSmrError: string | null;
  error: string | null;
  violatedField: 'startSmr' | 'stopSmr' | null;
}

const SMR_EPSILON = 0.01;
const DECIMAL_PLACES_ONE = 1;
const DECIMAL_PLACES_TWO = 2;

/**
 * Validates Start SMR and Stop SMR against physical equipment hour-meter (odometer) constraints:
 * 1. Start SMR cannot be less than the machine's current/previous closing SMR (`minAllowedStartSmr`).
 * 2. Stop SMR cannot be less than Start SMR (or `minAllowedStartSmr`).
 * 3. Total shift hours (`stopSmr - startSmr`) cannot exceed `maxAllowedShiftHours`.
 */
interface SmrFieldValidation {
  error: string | null;
  inversion: boolean;
  belowStart: boolean;
  excessive: boolean;
}

const CLEAN_SMR_FIELD: SmrFieldValidation = {
  error: null,
  inversion: false,
  belowStart: false,
  excessive: false,
};

function smrFailure(
  error: string,
  flags: { inversion?: boolean; belowStart?: boolean; excessive?: boolean } = {}
): SmrFieldValidation {
  return {
    error,
    inversion: flags.inversion ?? false,
    belowStart: flags.belowStart ?? false,
    excessive: flags.excessive ?? false,
  };
}

function isUsableSmr(value: number | null): value is number {
  return value !== null && Number.isFinite(value);
}

function hasPositiveFloor(minAllowedStartSmr: number | null): minAllowedStartSmr is number {
  return isUsableSmr(minAllowedStartSmr) && minAllowedStartSmr > 0;
}

function validateStartSmrField(
  startSmr: number | null,
  minAllowedStartSmr: number | null
): SmrFieldValidation {
  if (!isUsableSmr(startSmr)) return CLEAN_SMR_FIELD;
  if (startSmr < 0) {
    return smrFailure('Start SMR cannot be negative.', { inversion: true });
  }
  if (hasPositiveFloor(minAllowedStartSmr) && startSmr < minAllowedStartSmr - SMR_EPSILON) {
    return smrFailure(
      `Impossible SMR: Start SMR (${startSmr.toFixed(DECIMAL_PLACES_ONE)}h) cannot be less than machine's current SMR (${minAllowedStartSmr.toFixed(DECIMAL_PLACES_ONE)}h). Equipment hour meters cannot run backward.`,
      { inversion: true }
    );
  }
  return CLEAN_SMR_FIELD;
}

function resolveEffectiveFloorSmr(
  startSmr: number | null,
  minAllowedStartSmr: number | null
): number {
  return isUsableSmr(startSmr)
    ? Math.max(startSmr, minAllowedStartSmr ?? 0)
    : (minAllowedStartSmr ?? 0);
}

function findStopFloorViolation(
  stopSmr: number,
  startSmr: number | null,
  minAllowedStartSmr: number | null
): SmrFieldValidation | null {
  if (isUsableSmr(startSmr) && stopSmr < startSmr - SMR_EPSILON) {
    return smrFailure(
      `Impossible SMR: Stop SMR (${stopSmr.toFixed(DECIMAL_PLACES_ONE)}h) cannot be less than Start SMR (${startSmr.toFixed(DECIMAL_PLACES_ONE)}h). Equipment hour meters cannot run backward.`,
      { inversion: true, belowStart: true }
    );
  }
  if (hasPositiveFloor(minAllowedStartSmr) && stopSmr < minAllowedStartSmr - SMR_EPSILON) {
    return smrFailure(
      `Impossible SMR: Stop SMR (${stopSmr.toFixed(DECIMAL_PLACES_ONE)}h) cannot be less than machine's current SMR (${minAllowedStartSmr.toFixed(DECIMAL_PLACES_ONE)}h). Equipment hour meters cannot run backward.`,
      { inversion: true, belowStart: true }
    );
  }
  return null;
}

function findStopCapViolation(
  stopSmr: number,
  startSmr: number | null,
  floorSmr: number,
  maxAllowedShiftHours: number
): SmrFieldValidation | null {
  if (!isUsableSmr(startSmr) || stopSmr - floorSmr <= maxAllowedShiftHours + SMR_EPSILON) {
    return null;
  }
  const maxStopSmr = Number((floorSmr + maxAllowedShiftHours).toFixed(DECIMAL_PLACES_ONE));
  return smrFailure(
    `Shift Cap Exceeded: Stop SMR (${stopSmr.toFixed(DECIMAL_PLACES_ONE)}h) exceeds max ${maxAllowedShiftHours.toFixed(DECIMAL_PLACES_ONE)}h shift limit (max Stop SMR: ${maxStopSmr.toFixed(DECIMAL_PLACES_ONE)}h).`,
    { excessive: true }
  );
}

function validateStopSmrField(
  stopSmr: number | null,
  startSmr: number | null,
  minAllowedStartSmr: number | null,
  maxAllowedShiftHours: number
): SmrFieldValidation {
  if (!isUsableSmr(stopSmr)) return CLEAN_SMR_FIELD;
  if (stopSmr < 0) {
    return smrFailure('Stop SMR cannot be negative.', { inversion: true, belowStart: true });
  }
  const floorViolation = findStopFloorViolation(stopSmr, startSmr, minAllowedStartSmr);
  if (floorViolation) return floorViolation;
  const capViolation = findStopCapViolation(
    stopSmr,
    startSmr,
    resolveEffectiveFloorSmr(startSmr, minAllowedStartSmr),
    maxAllowedShiftHours
  );
  return capViolation ?? CLEAN_SMR_FIELD;
}

export function validateSmrOdometerEntry(
  params: SmrOdometerValidationParams
): SmrOdometerValidationResult {
  const {
    startSmr,
    stopSmr,
    minAllowedStartSmr = null,
    maxAllowedShiftHours = MAX_SHIFT_HOURS,
  } = params;
  const start = validateStartSmrField(startSmr, minAllowedStartSmr);
  const stop = validateStopSmrField(stopSmr, startSmr, minAllowedStartSmr, maxAllowedShiftHours);
  const error = start.error ?? stop.error;
  return {
    valid: error === null,
    hasInversion: start.inversion || stop.inversion,
    hasStopBelowStart: stop.belowStart,
    hasExcessiveShiftHours: stop.excessive,
    startSmrError: start.error,
    stopSmrError: stop.error,
    error,
    violatedField: error === null ? null : start.error ? 'startSmr' : 'stopSmr',
  };
}

/**
 * Enforces the 12-hour shift cap and monotonic odometer floor when Start SMR or Stop SMR changes:
 * - Start SMR cannot drop below `minAllowedStartSmr` (machine's previous closing SMR).
 * - Stop SMR cannot drop below `startSmr`.
 * - Total worked hours (`stopSmr - startSmr`) cannot exceed `12 - explicitNonStandardDelays`
 *   (e.g. if Breakdown = 10h, max worked hours = 2.0h).
 * - Remaining delay budget is `12 - workedHours` (e.g. if 10h worked, max delays = 2.0h);
 *   any excess standard allowances are trimmed to fit the 12h cap.
 */
export function reconcileOverviewShiftHoursOnSmrChange(params: {
  currentStartSmr: number;
  currentStopSmr: number;
  changedField: 'startSmr' | 'stopSmr';
  nextValue: number;
  delays: OverviewDelayHours;
  maxShiftHours?: number;
  minAllowedStartSmr?: number;
}): {
  startSmr: number;
  stopSmr: number;
  delays: OverviewDelayHours;
  smrViolation: string | null;
} {
  const {
    currentStartSmr,
    currentStopSmr,
    changedField,
    nextValue,
    delays,
    maxShiftHours = MAX_SHIFT_HOURS,
    minAllowedStartSmr = 0,
  } = params;

  let nonStandardDelaySum = 0;
  for (const col of OVERVIEW_DELAY_COLUMNS) {
    if (!col.isStandardAllowance) {
      nonStandardDelaySum += Number(delays[col.key] ?? 0);
    }
  }
  const maxAllowedWorked = Math.max(
    0,
    Number((maxShiftHours - nonStandardDelaySum).toFixed(DECIMAL_PLACES_TWO))
  );

  const floorStartSmr = Math.max(0, Number(minAllowedStartSmr.toFixed(DECIMAL_PLACES_TWO)));
  let smrViolation: string | null = null;

  if (changedField === 'startSmr' && floorStartSmr > 0 && nextValue < floorStartSmr - SMR_EPSILON) {
    smrViolation = `Impossible SMR: Start SMR (${nextValue.toFixed(DECIMAL_PLACES_ONE)}h) cannot be less than machine's current SMR (${floorStartSmr.toFixed(DECIMAL_PLACES_ONE)}h). Equipment hour meters cannot run backward.`;
  }

  const startSmr =
    changedField === 'startSmr'
      ? Math.max(floorStartSmr, Number(nextValue.toFixed(DECIMAL_PLACES_TWO)))
      : Math.max(floorStartSmr, Number(currentStartSmr.toFixed(DECIMAL_PLACES_TWO)));

  if (changedField === 'stopSmr' && nextValue < startSmr - SMR_EPSILON) {
    smrViolation = `Impossible SMR: Stop SMR (${nextValue.toFixed(DECIMAL_PLACES_ONE)}h) cannot be less than Start SMR (${startSmr.toFixed(DECIMAL_PLACES_ONE)}h). Equipment hour meters cannot run backward.`;
  }

  const rawStopSmr =
    changedField === 'stopSmr'
      ? Math.max(startSmr, Number(nextValue.toFixed(DECIMAL_PLACES_TWO)))
      : Math.max(startSmr, Number(currentStopSmr.toFixed(DECIMAL_PLACES_TWO)));

  const rawWorked = Number((rawStopSmr - startSmr).toFixed(DECIMAL_PLACES_TWO));
  if (changedField === 'stopSmr' && !smrViolation && rawWorked > maxAllowedWorked + SMR_EPSILON) {
    const maxStopSmr = Number((startSmr + maxAllowedWorked).toFixed(DECIMAL_PLACES_ONE));
    smrViolation = `Shift Cap Exceeded: Stop SMR (${nextValue.toFixed(DECIMAL_PLACES_ONE)}h) exceeds max ${maxAllowedWorked.toFixed(DECIMAL_PLACES_ONE)}h shift limit (clamped to ${maxStopSmr.toFixed(DECIMAL_PLACES_ONE)}h).`;
  }

  const clampedWorked = Math.min(maxAllowedWorked, Math.max(0, rawWorked));
  const stopSmr = Number((startSmr + clampedWorked).toFixed(DECIMAL_PLACES_TWO));

  const maxDelaysAllowed = Math.max(
    0,
    Number((maxShiftHours - clampedWorked).toFixed(DECIMAL_PLACES_TWO))
  );
  const reconciledDelays = trimDelaysToMaxBudget(delays, maxDelaysAllowed);

  return {
    startSmr,
    stopSmr,
    delays: reconciledDelays,
    smrViolation,
  };
}

/**
 * Enforces the 12-hour shift cap when any Delay column changes:
 * - Total delays cannot exceed `12 - workedHours` (e.g. if 10h worked, max 2.0h for delays).
 * - When `breakdown` is entered on a row that still has default standard allowances,
 *   untouched standard allowances are zeroed so e.g. `10h breakdown` leaves `2.0h` for production.
 */
export function reconcileOverviewShiftHoursOnDelayChange(params: {
  startSmr: number;
  stopSmr: number;
  delays: OverviewDelayHours;
  changedKey: OverviewDelayKey;
  nextDelayValue: number;
  maxShiftHours?: number;
}): {
  startSmr: number;
  stopSmr: number;
  delays: OverviewDelayHours;
} {
  const {
    startSmr,
    stopSmr,
    delays,
    changedKey,
    nextDelayValue,
    maxShiftHours = MAX_SHIFT_HOURS,
  } = params;

  const workedHours = Math.min(maxShiftHours, Math.max(0, Number((stopSmr - startSmr).toFixed(2))));
  const maxDelaysAllowed = Math.max(0, Number((maxShiftHours - workedHours).toFixed(2)));
  let requested = Math.min(maxDelaysAllowed, Math.max(0, Number(nextDelayValue.toFixed(2))));

  // Item 11: Compulsory lunches locked at 0.5h (unless shift delay budget is less)
  if (changedKey === 'lunches') {
    requested = Math.min(maxDelaysAllowed, 0.5);
  }

  // Item 12: Safety talks minimum 0.5h (can only increase above 0.5h)
  if (changedKey === 'safetyTalks') {
    requested = Math.min(maxDelaysAllowed, Math.max(0.5, requested));
  }

  let candidateDelays: OverviewDelayHours = {
    ...delays,
    [changedKey]: requested,
  };

  if (changedKey === 'breakdown' && requested > 0 && areAllStandardAllowancesAtDefault(delays)) {
    for (const col of OVERVIEW_DELAY_COLUMNS) {
      if (col.isStandardAllowance) {
        candidateDelays[col.key] = 0;
      }
    }
  }

  candidateDelays = trimDelaysToMaxBudget(candidateDelays, maxDelaysAllowed, changedKey);

  let otherSum = 0;
  for (const key of OVERVIEW_DELAY_KEYS) {
    if (key !== changedKey) {
      otherSum += Number(candidateDelays[key] ?? 0);
    }
  }
  const maxForChangedKey = Math.max(0, Number((maxDelaysAllowed - otherSum).toFixed(2)));
  candidateDelays[changedKey] = Math.min(requested, maxForChangedKey);

  return {
    startSmr,
    stopSmr,
    delays: candidateDelays,
  };
}

export interface OverviewCommentValidationResult {
  valid: boolean;
  hasRecordedDelay: boolean;
  hasNonStandardDelay: boolean;
  activeDelayLabels: string[];
  error: string | null;
}

export function validateOverviewRowDelaysAndComment(
  delays: OverviewDelayHours,
  comment: string | null | undefined
): OverviewCommentValidationResult {
  const activeDelayLabels: string[] = [];
  let hasNonStandardDelay = false;

  for (const col of OVERVIEW_DELAY_COLUMNS) {
    const val = Number(delays[col.key] ?? 0);
    if (val > 0) {
      activeDelayLabels.push(`${col.label} (${val.toFixed(1)}h)`);
      if (!col.isStandardAllowance || Math.abs(val - col.standardDefault) > 0.001) {
        hasNonStandardDelay = true;
      }
    }
  }

  const hasRecordedDelay = activeDelayLabels.length > 0;
  const trimmedComment = (comment ?? '').trim();

  if (hasRecordedDelay && trimmedComment.length === 0) {
    return {
      valid: false,
      hasRecordedDelay,
      hasNonStandardDelay,
      activeDelayLabels,
      error: `A matching comment is required when any delay is recorded (${activeDelayLabels.join(', ')}).`,
    };
  }

  return {
    valid: true,
    hasRecordedDelay,
    hasNonStandardDelay,
    activeDelayLabels,
    error: null,
  };
}

/**
 * Computes the chronological next shift slot (`day` -> `night` on same date;
 * `night` -> `day` on next calendar date) for automatic breakdown carry-over.
 */
export function computeNextShiftSlot(
  shiftDate: string,
  shiftType: 'day' | 'night'
): {
  shiftDate: string;
  shiftType: 'day' | 'night';
  startTime: string;
} {
  if (shiftType === 'day') {
    return {
      shiftDate,
      shiftType: 'night',
      startTime: '18:00',
    };
  }
  const parsed = new Date(`${shiftDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    return {
      shiftDate,
      shiftType: 'day',
      startTime: '06:00',
    };
  }
  parsed.setUTCDate(parsed.getUTCDate() + 1);
  const nextDate = parsed.toISOString().slice(0, 10);
  return {
    shiftDate: nextDate,
    shiftType: 'day',
    startTime: '06:00',
  };
}

/**
 * Builds 12h-cap-compliant delay hours when a machine carries over into a new shift on breakdown.
 */
export function buildCarryOverBreakdownDelays(params: {
  carryOverDelayHours?: number;
  startSmr?: number;
  stopSmr?: number;
  baseDelays?: OverviewDelayHours;
}): OverviewDelayHours {
  const startSmr = params.startSmr ?? 0;
  const stopSmr = params.stopSmr ?? startSmr;
  const baseDelays = params.baseDelays ?? createStandardOverviewDelays();
  const targetBreakdownHours = params.carryOverDelayHours ?? MAX_SHIFT_HOURS;
  return reconcileOverviewShiftHoursOnDelayChange({
    startSmr,
    stopSmr,
    delays: baseDelays,
    changedKey: 'breakdown',
    nextDelayValue: targetBreakdownHours,
    maxShiftHours: MAX_SHIFT_HOURS,
  }).delays;
}

/**
 * Reconciles short shift hours (stopSmr > startSmr and worked + delays < 12h)
 * by performing a 50/50 split of the shortfall between Refueling and GES/Maintenance (GET under Engineering),
 * and appending an automated comment audit note.
 */
export function reconcileShortShiftHours(params: {
  startSmr: number;
  stopSmr: number;
  delays: OverviewDelayHours;
  comment?: string;
  maxShiftHours?: number;
}): {
  delays: OverviewDelayHours;
  comment: string;
  shortfallHours: number;
} {
  const { startSmr, stopSmr, delays, comment = '', maxShiftHours = MAX_SHIFT_HOURS } = params;

  if (stopSmr <= startSmr) {
    return {
      delays: { ...delays },
      comment,
      shortfallHours: 0,
    };
  }

  const workedHours = Number((stopSmr - startSmr).toFixed(DECIMAL_PLACES_TWO));
  const totalDelays = sumOverviewDelays(delays);
  const combined = Number((workedHours + totalDelays).toFixed(DECIMAL_PLACES_TWO));
  const shortfallHours = Number((maxShiftHours - combined).toFixed(DECIMAL_PLACES_TWO));

  if (shortfallHours <= 0.01) {
    return {
      delays: { ...delays },
      comment,
      shortfallHours: 0,
    };
  }

  // 50/50 split of the shortfall between refueling and gesMaintenance (GET under Engineering)
  const half = Number((shortfallHours / 2).toFixed(DECIMAL_PLACES_TWO));
  const refuelAdd = half;
  const gesAdd = Number((shortfallHours - half).toFixed(DECIMAL_PLACES_TWO));

  const nextDelays: OverviewDelayHours = {
    ...delays,
    refueling: Number(((delays.refueling ?? 0) + refuelAdd).toFixed(DECIMAL_PLACES_TWO)),
    gesMaintenance: Number(((delays.gesMaintenance ?? 0) + gesAdd).toFixed(DECIMAL_PLACES_TWO)),
  };

  const shortfallNote = `[Shift Shortfall 50/50 Reconciled: +${refuelAdd.toFixed(1)}h Refueling, +${gesAdd.toFixed(1)}h GES/Maintenance]`;
  const nextComment = comment.trim() ? `${comment.trim()} ${shortfallNote}` : shortfallNote;

  return {
    delays: nextDelays,
    comment: nextComment,
    shortfallHours,
  };
}
