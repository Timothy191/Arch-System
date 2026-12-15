'use server';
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

import { logger } from '@repo/logger/server';
import { FixedWindowStrategy, MemoryStore, RateLimiter } from '@repo/rate-limiter';
import { CacheCategory, cacheInvalidateTags } from '@repo/redis';
import { type AuthenticatedPrincipal, getAuthenticatedEmployee } from '@repo/supabase';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { getOperationalToday } from '@repo/utils';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { withCache } from '@/lib/cache-utils';
import { getDeptId } from '@/lib/dept-registry';
import {
  AuthError,
  DatabaseError,
  ForbiddenError,
  RateLimitError,
  ValidationError,
} from '@/lib/errors/error-classes';
import {
  COMBINED_DELAY_GROUP_LABELS,
  COMBINED_DELAY_GROUP_ORDER,
  type CombinedDelayGroupKey,
  type CombinedDelayGroupSummary,
  classifyDelayGroup,
  type DailyProductionRollupRow,
  DEFAULT_PRODUCTION_PLATFORM_TARGETS,
  type ForemanReportSummary,
  type MonthlyProductionTarget,
  type ProductionDailyPerformanceRow,
  type ProductionHorizonTargets,
  type ProductionMachineComplianceRow,
  type ProductionMachineComplianceStatus,
  type ProductionMachineHorizonKey,
  type ProductionMachineHorizonMetrics,
  type ProductionMachinesHorizonSummary,
  type ProductionMachinesTargetReport,
  type ProductionMonthlyPerformanceRow,
  type ProductionMonthReportData,
  type ProductionPerformanceData,
  type ProductionPlatformTargets,
  type ProductionShiftPerformanceRow,
  type ProductionWeeklyPerformanceRow,
  productionPlatformTargetsSchema,
} from './production-types';

export type {
  MonthlyProductionTarget,
  ProductionMachinesTargetReport,
  ProductionMonthReportData,
  ProductionPerformanceData,
  ProductionPlatformTargets,
} from './production-types';

const DEFAULT_MONTHLY_TARGETS: Record<
  string,
  { coal: number; waste: number; bcm: number; notes: string }
> = {
  '2026-08': {
    coal: 120000,
    waste: 336000,
    bcm: 152000,
    notes: 'August 2026 Opencast ROM & Overburden Target',
  },
  '2026-09': {
    coal: 125000,
    waste: 350000,
    bcm: 160000,
    notes: 'September 2026 Opencast ROM & Overburden Target',
  },
  '2026-10': {
    coal: 130000,
    waste: 364000,
    bcm: 168000,
    notes: 'October 2026 Opencast ROM & Overburden Target',
  },
  '2026-11': {
    coal: 135000,
    waste: 378000,
    bcm: 175000,
    notes: 'November 2026 Opencast ROM & Overburden Target',
  },
};

const TARGET_REPORT_TYPE = 'production_platform_targets';
const DEFAULT_BIN_FACTOR = 18.5;
const DOZER_BCM_PER_HOUR = 250;
const MEETING_TARGET_THRESHOLD_PCT = 90;
const STANDARD_SHIFT_HOURS = 12;
const MINUTES_PER_HOUR = 60;
const POSTGREST_PAGE_SIZE = 1000;
const MAX_PAGINATED_PAGES = 10;

async function fetchAllPostgrestPages<T>(
  buildQuery: () => {
    range?: (
      from: number,
      to: number
    ) => PromiseLike<{ data: T[] | null; error?: { message?: string } | null }>;
  } & PromiseLike<{ data: T[] | null; error?: { message?: string } | null }>
): Promise<{ data: T[] | null; error: { message?: string } | null }> {
  const firstQuery = buildQuery();
  if (typeof firstQuery.range !== 'function') {
    const res = await firstQuery;
    return { data: res.data ?? null, error: res.error ?? null };
  }
  const allRows: T[] = [];
  for (let page = 0; page < MAX_PAGINATED_PAGES; page += 1) {
    const from = page * POSTGREST_PAGE_SIZE;
    const to = from + POSTGREST_PAGE_SIZE - 1;
    const q = page === 0 ? firstQuery : buildQuery();
    const res = await q.range!(from, to);
    if (res.error) {
      return { data: allRows.length > 0 ? allRows : null, error: res.error };
    }
    const batch = res.data ?? [];
    allRows.push(...batch);
    if (batch.length < POSTGREST_PAGE_SIZE) break;
  }
  return { data: allRows, error: null };
}

const targetsSaveLimiter = new RateLimiter({
  store: new MemoryStore(),
  strategy: new FixedWindowStrategy(),
  limit: 20,
  windowMs: 60_000,
  keyPrefix: 'ratelimit:production_platform_targets:',
});

function getMonthDateBounds(monthStr: string): {
  startDate: string;
  endDate: string;
  totalDays: number;
  monthLabel: string;
} {
  const [yStr, mStr] = monthStr.split('-');
  const year = Number(yStr) || new Date().getFullYear();
  const monthIndex = (Number(mStr) || new Date().getMonth() + 1) - 1;
  const firstDay = new Date(Date.UTC(year, monthIndex, 1));
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0));
  const startDate = firstDay.toISOString().split('T')[0]!;
  const endDate = lastDay.toISOString().split('T')[0]!;
  const totalDays = lastDay.getUTCDate();
  const monthLabel = firstDay.toLocaleDateString('en-ZA', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return { startDate, endDate, totalDays, monthLabel };
}

const MONTH_PARAM_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

function resolveSelectedMonth(monthStr: string | undefined, fallbackMonth: string): string {
  if (monthStr && MONTH_PARAM_PATTERN.test(monthStr)) {
    return monthStr;
  }
  return fallbackMonth;
}

function buildAvailableMonths(
  referenceDate: string = getOperationalToday()
): Array<{ value: string; label: string; isPastMonth: boolean }> {
  const [refYearStr, refMonthStr] = referenceDate.split('-');
  const now = new Date();
  const currentYear = Number(refYearStr) || now.getUTCFullYear();
  const currentMonth = (Number(refMonthStr) || now.getUTCMonth() + 1) - 1;
  const list: Array<{ value: string; label: string; isPastMonth: boolean }> = [];

  for (let offset = 0; offset <= 5; offset++) {
    const d = new Date(Date.UTC(currentYear, currentMonth - offset, 1));
    const value = d.toISOString().slice(0, 7);
    const label = d.toLocaleDateString('en-ZA', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
    list.push({
      value,
      label:
        offset === 0 ? `${label} (Current MTD)` : offset === 1 ? `${label} (Passed Month)` : label,
      isPastMonth: offset > 0,
    });
  }
  return list;
}

function formatCalendarDate(monthStr: string, day: number): string {
  return `${monthStr}-${String(day).padStart(2, '0')}`;
}

function cloneDefaultPlatformTargets(): ProductionPlatformTargets {
  return {
    shift: { ...DEFAULT_PRODUCTION_PLATFORM_TARGETS.shift },
    daily: { ...DEFAULT_PRODUCTION_PLATFORM_TARGETS.daily },
    weekly: { ...DEFAULT_PRODUCTION_PLATFORM_TARGETS.weekly },
    monthly: { ...DEFAULT_PRODUCTION_PLATFORM_TARGETS.monthly },
    notes: DEFAULT_PRODUCTION_PLATFORM_TARGETS.notes ?? null,
    updatedAt: null,
  };
}

function parseFiniteNonNegativeOrFallback(value: unknown, fallback: number): number {
  if (value === null || value === undefined || value === '') return fallback;
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

const monthlyProductionTargetInputSchema = z.object({
  target_month: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}$/, 'Target month must be in YYYY-MM format'),
  coal_target_tonnes: z.number().finite().min(0, 'Coal target must be >= 0'),
  waste_target_tonnes: z.number().finite().min(0, 'Waste target must be >= 0'),
  bcm_target: z.number().finite().min(0, 'BCM target must be >= 0'),
  notes: z.string().max(500, 'Notes cannot exceed 500 characters').optional(),
});

async function assertProductionTargetWriteAccess(
  principal: AuthenticatedPrincipal | null,
  options: {
    allowedRoles: readonly string[];
    allowedDeptSlugs: readonly string[];
    actionLabel: string;
  }
): Promise<AuthenticatedPrincipal & { employee: NonNullable<AuthenticatedPrincipal['employee']> }> {
  if (!principal?.user) {
    throw new AuthError('Unauthorized');
  }
  if (!principal.employee) {
    throw new ForbiddenError('Employee profile required to modify production targets');
  }

  const role = (principal.employee.role ?? '').toLowerCase();
  if (role === 'admin') {
    return { ...principal, employee: principal.employee };
  }
  if (!options.allowedRoles.includes(role)) {
    throw new ForbiddenError(
      `Role '${role || 'unknown'}' is not permitted to perform ${options.actionLabel}`
    );
  }

  const assigned = new Set<string>(
    [
      ...(principal.employee.department_id ? [principal.employee.department_id] : []),
      ...(principal.employee.accessible_departments ?? []),
      ...(principal.employee.writable_departments ?? []),
    ].filter(Boolean)
  );

  if (assigned.size === 0) {
    throw new ForbiddenError('Insufficient department access to modify production targets');
  }

  const hasSlugMatch = options.allowedDeptSlugs.some((slug) => assigned.has(slug));
  if (hasSlugMatch) {
    return { ...principal, employee: principal.employee };
  }

  const resolvedIds = await Promise.all(
    options.allowedDeptSlugs.map((slug) => getDeptId(slug).catch(() => null))
  );
  const hasUuidMatch = resolvedIds.some((id) => Boolean(id && assigned.has(id)));
  if (!hasUuidMatch) {
    throw new ForbiddenError('Insufficient department access to modify production targets');
  }

  return { ...principal, employee: principal.employee };
}

function mapMonthlyTargetRow(
  row: Record<string, unknown>,
  targetMonth: string
): MonthlyProductionTarget {
  return {
    target_month: String(row.target_month || targetMonth),
    coal_target_tonnes: parseFiniteNonNegativeOrFallback(row.coal_target_tonnes, 125000),
    waste_target_tonnes: parseFiniteNonNegativeOrFallback(row.waste_target_tonnes, 350000),
    bcm_target: parseFiniteNonNegativeOrFallback(row.bcm_target, 160000),
    notes: (row.notes as string | null) ?? null,
    updated_at: (row.updated_at as string | null) ?? null,
  };
}

async function fetchMonthlyTargetFromTable(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  targetMonth: string
): Promise<MonthlyProductionTarget | null> {
  try {
    const { data } = await supabase
      .from('production_monthly_targets' as never)
      .select(
        'target_month, coal_target_tonnes, waste_target_tonnes, bcm_target, notes, updated_at'
      )
      .eq('target_month', targetMonth)
      .maybeSingle();

    return data ? mapMonthlyTargetRow(data as Record<string, unknown>, targetMonth) : null;
  } catch {
    // Fallback to default target when migration 189 is pending on remote DB
    return null;
  }
}

interface AdminOperationalMonthlyConfig {
  coalTonnesTarget?: number;
  wasteTonnesTarget?: number;
  volumeBcmTarget?: number;
}

async function fetchMonthlyTargetFromAdminTemplates(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  targetMonth: string
): Promise<MonthlyProductionTarget | null> {
  try {
    const { data: adminTargetsRow } = await supabase
      .from('report_templates')
      .select('config')
      .eq('report_type', 'operational_targets')
      .is('deleted_at', null)
      .maybeSingle();

    const config = adminTargetsRow?.config;
    if (!config || typeof config !== 'object') return null;

    const monthly = (config as { monthly?: AdminOperationalMonthlyConfig }).monthly;
    if (!monthly) return null;

    return {
      target_month: targetMonth,
      coal_target_tonnes: parseFiniteNonNegativeOrFallback(monthly.coalTonnesTarget, 125000),
      waste_target_tonnes: parseFiniteNonNegativeOrFallback(monthly.wasteTonnesTarget, 350000),
      bcm_target: parseFiniteNonNegativeOrFallback(monthly.volumeBcmTarget, 160000),
      notes: `${targetMonth} Target (from Admin Operational Targets)`,
      updated_at: null,
    };
  } catch {
    // Fall back to static monthly defaults when report_templates is unavailable
    return null;
  }
}

function buildFallbackMonthlyTarget(targetMonth: string): MonthlyProductionTarget {
  const fallback = DEFAULT_MONTHLY_TARGETS[targetMonth] ?? {
    coal: 125000,
    waste: 350000,
    bcm: 160000,
    notes: `${targetMonth} Monthly Opencast Target`,
  };

  return {
    target_month: targetMonth,
    coal_target_tonnes: fallback.coal,
    waste_target_tonnes: fallback.waste,
    bcm_target: fallback.bcm,
    notes: fallback.notes,
    updated_at: null,
  };
}

/**
 * Shared SSoT query so ANY department (Production, Control Room, Drilling, Hub)
 * can pull the monthly Coal & Waste target and current actual progress.
 */
async function getMonthlyProductionTarget(monthStr?: string): Promise<MonthlyProductionTarget> {
  const supabase = await createServerSupabaseClient();
  const targetMonth = monthStr || getOperationalToday().slice(0, 7);

  const direct = await fetchMonthlyTargetFromTable(supabase, targetMonth);
  if (direct) return direct;

  const fromAdmin = await fetchMonthlyTargetFromAdminTemplates(supabase, targetMonth);
  if (fromAdmin) return fromAdmin;

  return buildFallbackMonthlyTarget(targetMonth);
}

/**
 * Set or update the monthly Coal, Waste, and BCM target for a given month ('YYYY-MM').
 */
export async function upsertMonthlyProductionTarget(input: {
  target_month: string;
  coal_target_tonnes: number;
  waste_target_tonnes: number;
  bcm_target: number;
  notes?: string;
}): Promise<MonthlyProductionTarget> {
  const supabase = await createServerSupabaseClient();
  const rawPrincipal = await getAuthenticatedEmployee(supabase);
  const principal = await assertProductionTargetWriteAccess(rawPrincipal, {
    allowedRoles: ['admin', 'supervisor', 'control_room_operator'],
    allowedDeptSlugs: ['production', 'control-room', 'drilling'],
    actionLabel: 'upsertMonthlyProductionTarget',
  });

  const parsed = monthlyProductionTargetInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError(
      parsed.error.issues[0]?.message ?? 'Invalid monthly production target input'
    );
  }

  const { allowed } = await targetsSaveLimiter.check(principal.user.id);
  if (!allowed) {
    throw new RateLimitError('Too many target updates. Please wait a minute before retrying.');
  }

  const month = parsed.data.target_month;
  const coalTarget = parsed.data.coal_target_tonnes;
  const wasteTarget = parsed.data.waste_target_tonnes;
  const bcmTarget = parsed.data.bcm_target;

  const payload = {
    target_month: month,
    coal_target_tonnes: coalTarget,
    waste_target_tonnes: wasteTarget,
    bcm_target: bcmTarget,
    notes: parsed.data.notes?.trim() || `${month} Production Target`,
    updated_by: principal.user.id,
    updated_at: new Date().toISOString(),
  };

  const { error } = await supabase
    .from('production_monthly_targets' as never)
    .upsert(payload as never, { onConflict: 'target_month' });

  if (error) {
    throw new DatabaseError('Failed to save monthly production target', {
      table: 'production_monthly_targets',
      cause: error,
    });
  }

  logger.info({
    event: 'production_monthly_target_upserted',
    actorId: principal.user.id,
    targetMonth: month,
    coalTarget,
    wasteTarget,
    bcmTarget,
  });

  await cacheInvalidateTags([
    'table:production_monthly_targets',
    'config:production_platform_targets',
    'table:production_logs',
    'table:daily_logs',
  ]);
  revalidatePath('/production');
  revalidatePath('/production/daily-log');
  revalidatePath('/production/history');
  revalidatePath('/production/machines');
  revalidatePath('/production/reports');
  revalidatePath('/control-room');
  revalidatePath('/control-room/reports');
  revalidatePath('/drilling');
  revalidatePath('/hub');

  return {
    target_month: month,
    coal_target_tonnes: coalTarget,
    waste_target_tonnes: wasteTarget,
    bcm_target: bcmTarget,
    notes: payload.notes,
    updated_at: payload.updated_at,
  };
}

interface AdminOperationalTargetsConfig {
  shift?: ProductionPlatformTargets['shift'] & { volumeBcmTarget?: number };
  daily?: ProductionPlatformTargets['daily'] & { volumeBcmTarget?: number };
  monthly?: ProductionPlatformTargets['monthly'] & { volumeBcmTarget?: number };
}

function parsePersistedPlatformTargets(
  row: { config?: unknown; updated_at?: string | null } | null | undefined
): ProductionPlatformTargets | null {
  const config = row?.config;
  if (!config || typeof config !== 'object') return null;

  const parsed = productionPlatformTargetsSchema.safeParse(config);
  if (!parsed.success) return null;

  return {
    ...parsed.data,
    notes: parsed.data.notes ?? null,
    updatedAt: parsed.data.updatedAt ?? row?.updated_at ?? null,
  };
}

function derivePlatformTargetsFromAdminConfig(
  row: { config?: unknown; updated_at?: string | null } | null | undefined
): ProductionPlatformTargets | null {
  const config = row?.config;
  if (!config || typeof config !== 'object') return null;

  const cfg = config as AdminOperationalTargetsConfig;
  if (!cfg.shift || !cfg.daily || !cfg.monthly) return null;

  const weeklyDays = 7;
  const dailyVolumeBcmTarget = cfg.daily.volumeBcmTarget ?? cfg.daily.pitBcmTarget;
  const dailyRolloverTargetBcm = cfg.daily.rolloverTargetBcm ?? 1300;

  return {
    shift: { ...cfg.shift },
    daily: { ...cfg.daily },
    weekly: {
      loadsTarget: cfg.daily.loadsTarget * weeklyDays,
      coalTonnesTarget: cfg.daily.coalTonnesTarget * weeklyDays,
      wasteTonnesTarget: cfg.daily.wasteTonnesTarget * weeklyDays,
      pitBcmTarget: dailyVolumeBcmTarget * weeklyDays,
      rolloverTargetBcm: dailyRolloverTargetBcm * weeklyDays,
      smrHoursTarget: cfg.daily.smrHoursTarget * weeklyDays,
    },
    monthly: { ...cfg.monthly },
    notes: 'Derived from Admin Operational Targets',
    updatedAt: row?.updated_at ?? null,
  };
}

/**
 * Reads Production Platform Targets (Shift, Daily, Weekly, Monthly) from `report_templates`.
 */
export async function getProductionPlatformTargets(): Promise<ProductionPlatformTargets> {
  try {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from('report_templates')
      .select('config, updated_at')
      .eq('report_type', TARGET_REPORT_TYPE)
      .is('deleted_at', null)
      .maybeSingle();

    const persisted = parsePersistedPlatformTargets(data);
    if (persisted) return persisted;

    const { data: adminTargetsRow } = await supabase
      .from('report_templates')
      .select('config, updated_at')
      .eq('report_type', 'operational_targets')
      .is('deleted_at', null)
      .maybeSingle();

    const derived = derivePlatformTargetsFromAdminConfig(adminTargetsRow);
    if (derived) return derived;
  } catch {
    // Fallback to structured industrial defaults when table/row is absent
  }

  return cloneDefaultPlatformTargets();
}

/**
 * Validates, rate-limits, persists, and broadcasts Production Platform Targets across horizons,
 * syncing monthly Coal, Waste, and Pit BCM targets to `production_monthly_targets`.
 */
export async function saveProductionPlatformTargets(
  rawInput: ProductionPlatformTargets
): Promise<{ success: true; targets: ProductionPlatformTargets }> {
  const supabase = await createServerSupabaseClient();
  const rawPrincipal = await getAuthenticatedEmployee(supabase);
  const principal = await assertProductionTargetWriteAccess(rawPrincipal, {
    allowedRoles: ['admin', 'supervisor'],
    allowedDeptSlugs: ['production'],
    actionLabel: 'saveProductionPlatformTargets',
  });

  const parsed = productionPlatformTargetsSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? 'Invalid production target input');
  }

  const { allowed } = await targetsSaveLimiter.check(principal.user.id);
  if (!allowed) {
    throw new RateLimitError('Too many target updates. Please wait a minute before retrying.');
  }

  const nowIso = new Date().toISOString();
  const normalizedTargets: ProductionPlatformTargets = {
    shift: parsed.data.shift,
    daily: parsed.data.daily,
    weekly: parsed.data.weekly,
    monthly: parsed.data.monthly,
    notes: parsed.data.notes?.trim() || null,
    updatedAt: nowIso,
  };

  const { data: existing, error: fetchError } = await supabase
    .from('report_templates')
    .select('id')
    .eq('report_type', TARGET_REPORT_TYPE)
    .is('deleted_at', null)
    .maybeSingle();

  if (fetchError) {
    throw new DatabaseError('Failed to check existing production targets', {
      table: 'report_templates',
      cause: fetchError,
    });
  }

  if (existing?.id) {
    const { error: updateError } = await supabase
      .from('report_templates')
      .update({
        config: normalizedTargets as never,
        updated_at: nowIso,
      })
      .eq('id', existing.id);

    if (updateError) {
      throw new DatabaseError('Failed to update production platform targets', {
        table: 'report_templates',
        cause: updateError,
      });
    }
  } else {
    const { error: insertError } = await supabase.from('report_templates').insert({
      name: 'Production Platform Targets (Shift, Daily, Weekly, Monthly)',
      description:
        'Multi-horizon Production targets for Pit BCM, ROM Coal, Overburden Waste, Loads, Rollover BCM, and Fleet SMR Hours',
      report_type: TARGET_REPORT_TYPE,
      config: normalizedTargets as never,
      updated_at: nowIso,
    });

    if (insertError) {
      throw new DatabaseError('Failed to save production platform targets', {
        table: 'report_templates',
        cause: insertError,
      });
    }
  }

  const currentMonth = getOperationalToday().slice(0, 7);
  try {
    await supabase.from('production_monthly_targets' as never).upsert(
      {
        target_month: currentMonth,
        coal_target_tonnes: Math.round(normalizedTargets.monthly.coalTonnesTarget),
        waste_target_tonnes: Math.round(normalizedTargets.monthly.wasteTonnesTarget),
        bcm_target: Math.round(normalizedTargets.monthly.pitBcmTarget),
        notes: normalizedTargets.notes || `${currentMonth} Production Target`,
        updated_by: principal.user.id,
        updated_at: nowIso,
      } as never,
      { onConflict: 'target_month' }
    );
  } catch {
    // Keep report_templates save resilient if production_monthly_targets migration is pending
  }

  logger.info({
    event: 'production_platform_targets_saved',
    actorId: principal.user.id,
    action: existing?.id ? 'update' : 'create',
    monthSynced: currentMonth,
  });

  await cacheInvalidateTags([
    'config:production_platform_targets',
    'table:production_monthly_targets',
    'table:production_logs',
    'table:daily_logs',
  ]);
  revalidatePath('/production');
  revalidatePath('/production/daily-log');
  revalidatePath('/production/machines');
  revalidatePath('/production/history');
  revalidatePath('/production/reports');
  revalidatePath('/control-room');
  revalidatePath('/drilling');
  revalidatePath('/hub');

  return { success: true as const, targets: normalizedTargets };
}

type ServerSupabaseClient = Awaited<ReturnType<typeof createServerSupabaseClient>>;
type MaterialClass = 'coal' | 'waste' | 'other';

interface MutableDayBucket {
  date: string;
  dayShiftCoalTonnes: number;
  nightShiftCoalTonnes: number;
  dayShiftWasteTonnes: number;
  nightShiftWasteTonnes: number;
  haulTruckLoads: number;
  haulTruckBcm: number;
  haulCoalBcm: number;
  haulWasteBcm: number;
  haulOtherBcm: number;
  excavatorBcm: number;
  excavatorCoalBcm: number;
  excavatorWasteBcm: number;
  excavatorOtherBcm: number;
  dozerPushBcm: number;
  fleetOperatingHours: number;
  machineIds: Set<string>;
}

interface MaterialDensities {
  coalDensity: number;
  wasteDensity: number;
  unspecifiedDensity: number;
}

interface DailyLogRow {
  id: string;
  log_date: string;
  shift: string | null;
  department_id: string | null;
}

interface ProductionLogRow {
  daily_log_id: string;
  coal_tonnes: number | null;
  waste_tonnes: number | null;
}

interface MachineRelation {
  name?: string | null;
  machine_type?: string | null;
  bin_factor?: number | null;
}

interface DeptHourlyLoadRow {
  id: string;
  machine_id: string | null;
  load_date: string;
  shift_type: string | null;
  material_type?: string | null;
  total_loads: number | null;
  machine?: MachineRelation | MachineRelation[] | null;
}

interface DeptExcavatorActivityRel {
  activity_date: string;
  shift_type: string | null;
}

interface DeptExcavatorAssignmentRow {
  total_loads?: number | null;
  total_bcm: number | null;
  material_type?: string | null;
  dumper_machine_id?: string | null;
  excavator_activity?: DeptExcavatorActivityRel | DeptExcavatorActivityRel[] | null;
}

interface DeptMachineOpRow {
  id: string;
  machine_id: string | null;
  shift_date: string;
  shift_type: string | null;
  hours_worked: number | null;
  machine?: MachineRelation | MachineRelation[] | null;
}

interface DeptDozerRollRow {
  id: string;
  machine_id: string | null;
  roll_date: string;
  shift_type: string | null;
  blade_passes: number | null;
  hours_operated: number | null;
}

interface MaterialDensityRow {
  material_type: string | null;
  density_factor: number | null;
}

function toNumOrFallback(value: unknown, fallback = 0): number {
  const num = Number(value);
  return num || fallback;
}

function unwrapSingle<T>(rel: T | T[] | null | undefined): T | undefined {
  return Array.isArray(rel) ? rel[0] : (rel ?? undefined);
}

function classifyMaterial(raw: string | null | undefined): MaterialClass {
  const norm = (raw ?? '').trim().toLowerCase();
  if (norm === 'coal') return 'coal';
  if (norm === 'waste') return 'waste';
  return 'other';
}

const DENSITY_KEY_BY_MATERIAL: Record<string, keyof MaterialDensities> = {
  coal: 'coalDensity',
  waste: 'wasteDensity',
  unspecified: 'unspecifiedDensity',
};

function resolveMaterialDensities(
  materialDensities: MaterialDensityRow[] | null | undefined
): MaterialDensities {
  const densities: MaterialDensities = {
    coalDensity: 1.45,
    wasteDensity: 2.25,
    unspecifiedDensity: 2.0,
  };
  for (const md of materialDensities ?? []) {
    const factor = Number(md.density_factor);
    if (!Number.isFinite(factor) || factor <= 0) continue;
    const key = DENSITY_KEY_BY_MATERIAL[(md.material_type ?? '').trim().toLowerCase()];
    if (key) densities[key] = factor;
  }
  return densities;
}

function createEmptyDayBucket(date: string): MutableDayBucket {
  return {
    date,
    dayShiftCoalTonnes: 0,
    nightShiftCoalTonnes: 0,
    dayShiftWasteTonnes: 0,
    nightShiftWasteTonnes: 0,
    haulTruckLoads: 0,
    haulTruckBcm: 0,
    haulCoalBcm: 0,
    haulWasteBcm: 0,
    haulOtherBcm: 0,
    excavatorBcm: 0,
    excavatorCoalBcm: 0,
    excavatorWasteBcm: 0,
    excavatorOtherBcm: 0,
    dozerPushBcm: 0,
    fleetOperatingHours: 0,
    machineIds: new Set<string>(),
  };
}

function initMonthDayMap(selectedMonth: string, totalDays: number): Map<string, MutableDayBucket> {
  const dayMap = new Map<string, MutableDayBucket>();
  // Pre-populate all calendar days 1..totalDays so every day of the month renders in the ledger
  for (let day = 1; day <= totalDays; day++) {
    const calendarDate = formatCalendarDate(selectedMonth, day);
    dayMap.set(calendarDate, createEmptyDayBucket(calendarDate));
  }
  return dayMap;
}

function ensureDayBucket(dayMap: Map<string, MutableDayBucket>, date: string): MutableDayBucket {
  let bucket = dayMap.get(date);
  if (!bucket) {
    bucket = createEmptyDayBucket(date);
    dayMap.set(date, bucket);
  }
  return bucket;
}

function addHaulMaterialBcm(b: MutableDayBucket, mat: MaterialClass, bcm: number): void {
  if (mat === 'coal') b.haulCoalBcm += bcm;
  else if (mat === 'waste') b.haulWasteBcm += bcm;
  else b.haulOtherBcm += bcm;
}

function addExcavatorMaterialBcm(b: MutableDayBucket, mat: MaterialClass, bcm: number): void {
  if (mat === 'coal') b.excavatorCoalBcm += bcm;
  else if (mat === 'waste') b.excavatorWasteBcm += bcm;
  else b.excavatorOtherBcm += bcm;
}

function applyDailyProductionLogs(
  dayMap: Map<string, MutableDayBucket>,
  dailyLogs: DailyLogRow[] | null | undefined,
  prodLogs: ProductionLogRow[] | null | undefined
): void {
  const logMetaById = new Map<string, { date: string; shift: 'day' | 'night' }>();
  for (const dl of dailyLogs ?? []) {
    logMetaById.set(dl.id, {
      date: dl.log_date,
      shift: dl.shift === 'night' ? 'night' : 'day',
    });
  }

  for (const pl of prodLogs ?? []) {
    const meta = logMetaById.get(pl.daily_log_id);
    if (!meta) continue;
    const b = ensureDayBucket(dayMap, meta.date);
    const coal = toNumOrFallback(pl.coal_tonnes, 0);
    const waste = toNumOrFallback(pl.waste_tonnes, 0);
    if (meta.shift === 'night') {
      b.nightShiftCoalTonnes += coal;
      b.nightShiftWasteTonnes += waste;
    } else {
      b.dayShiftCoalTonnes += coal;
      b.dayShiftWasteTonnes += waste;
    }
  }
}

function applyHourlyLoadsToDayMap(
  dayMap: Map<string, MutableDayBucket>,
  hourlyLoads: DeptHourlyLoadRow[] | null | undefined
): Set<string> {
  const hourlyDates = new Set<string>();
  for (const hl of hourlyLoads ?? []) {
    const b = ensureDayBucket(dayMap, hl.load_date);
    const loads = toNumOrFallback(hl.total_loads, 0);
    if (loads > 0) hourlyDates.add(hl.load_date);
    const machineObj = unwrapSingle(hl.machine);
    const binFactor = toNumOrFallback(machineObj?.bin_factor, DEFAULT_BIN_FACTOR);
    const bcm = loads * binFactor;
    b.haulTruckLoads += loads;
    b.haulTruckBcm += bcm;
    addHaulMaterialBcm(b, classifyMaterial(hl.material_type), bcm);
    if (hl.machine_id) b.machineIds.add(hl.machine_id);
  }
  return hourlyDates;
}

function applySingleExcavatorAssignment(
  dayMap: Map<string, MutableDayBucket>,
  ea: DeptExcavatorAssignmentRow,
  hourlyDates: Set<string>
): void {
  const act = unwrapSingle(ea.excavator_activity);
  const date = act?.activity_date;
  if (!date) return;

  const b = ensureDayBucket(dayMap, date);
  const exBcm = toNumOrFallback(ea.total_bcm, 0);
  const exLoads = toNumOrFallback(ea.total_loads, 0);
  const mat = classifyMaterial(ea.material_type);

  b.excavatorBcm += exBcm;
  addExcavatorMaterialBcm(b, mat, exBcm);

  if (!hourlyDates.has(date)) {
    if (exLoads > 0) b.haulTruckLoads += exLoads;
    if (exBcm > 0) {
      b.haulTruckBcm += exBcm;
      addHaulMaterialBcm(b, mat, exBcm);
    }
  }

  if (ea.dumper_machine_id) b.machineIds.add(ea.dumper_machine_id);
}

function applyExcavatorAssignmentsToDayMap(
  dayMap: Map<string, MutableDayBucket>,
  excavatorAssignments: DeptExcavatorAssignmentRow[] | null | undefined,
  hourlyDates: Set<string>
): void {
  for (const ea of excavatorAssignments ?? []) {
    applySingleExcavatorAssignment(dayMap, ea, hourlyDates);
  }
}

function applyDozerRollsToDayMap(
  dayMap: Map<string, MutableDayBucket>,
  dozerRolls: DeptDozerRollRow[] | null | undefined
): Set<string> {
  const dozerRollDates = new Set<string>();
  for (const dr of dozerRolls ?? []) {
    const b = ensureDayBucket(dayMap, dr.roll_date);
    const hrs = toNumOrFallback(dr.hours_operated, 0);
    if (hrs > 0) {
      dozerRollDates.add(dr.roll_date);
      b.dozerPushBcm += hrs * DOZER_BCM_PER_HOUR;
    }
    if (dr.machine_id) b.machineIds.add(dr.machine_id);
  }
  return dozerRollDates;
}

function isDozerMachineType(machineType: string | null | undefined): boolean {
  if (machineType === 'Dozer') return true;
  return Boolean(machineType?.toLowerCase().includes('dozer'));
}

function applyMachineOpsToDayMap(
  dayMap: Map<string, MutableDayBucket>,
  machineOps: DeptMachineOpRow[] | null | undefined,
  dozerRollDates: Set<string>
): void {
  for (const op of machineOps ?? []) {
    const b = ensureDayBucket(dayMap, op.shift_date);
    const hrs = toNumOrFallback(op.hours_worked, 0);
    b.fleetOperatingHours += hrs;
    if (op.machine_id) b.machineIds.add(op.machine_id);
    const machineObj = unwrapSingle(op.machine);
    const isDozer = isDozerMachineType(machineObj?.machine_type);
    if (isDozer && hrs > 0 && !dozerRollDates.has(op.shift_date)) {
      b.dozerPushBcm += hrs * DOZER_BCM_PER_HOUR;
    }
  }
}

function mapBucketToDailyRollupRow(b: MutableDayBucket): DailyProductionRollupRow {
  const hasData = [
    b.dayShiftCoalTonnes,
    b.nightShiftCoalTonnes,
    b.dayShiftWasteTonnes,
    b.nightShiftWasteTonnes,
    b.haulTruckLoads,
    b.excavatorBcm,
    b.dozerPushBcm,
    b.fleetOperatingHours,
  ].some((val) => val > 0);

  const totalBcm = Math.max(b.haulTruckBcm, b.excavatorBcm) + b.dozerPushBcm;
  const totalCoalTonnes = b.dayShiftCoalTonnes + b.nightShiftCoalTonnes;
  const totalWasteTonnes = b.dayShiftWasteTonnes + b.nightShiftWasteTonnes;
  const stripRatio =
    totalCoalTonnes > 0 ? Number((totalWasteTonnes / totalCoalTonnes).toFixed(2)) : 0;

  return {
    date: b.date,
    hasData,
    dayShiftCoalTonnes: Math.round(b.dayShiftCoalTonnes),
    nightShiftCoalTonnes: Math.round(b.nightShiftCoalTonnes),
    totalCoalTonnes: Math.round(totalCoalTonnes),
    dayShiftWasteTonnes: Math.round(b.dayShiftWasteTonnes),
    nightShiftWasteTonnes: Math.round(b.nightShiftWasteTonnes),
    totalWasteTonnes: Math.round(totalWasteTonnes),
    haulTruckLoads: b.haulTruckLoads,
    haulTruckBcm: Math.round(b.haulTruckBcm),
    excavatorBcm: Math.round(b.excavatorBcm),
    dozerPushBcm: Math.round(b.dozerPushBcm),
    totalBcm: Math.round(totalBcm),
    fleetOperatingHours: Number(b.fleetOperatingHours.toFixed(1)),
    activeMachinesCount: b.machineIds.size,
    stripRatio,
  };
}

function buildDailyRollupRows(dayMap: Map<string, MutableDayBucket>): DailyProductionRollupRow[] {
  return Array.from(dayMap.values())
    .sort((a, b) => b.date.localeCompare(a.date))
    .map(mapBucketToDailyRollupRow);
}

function sumDailyRollupTotals(dailyRows: DailyProductionRollupRow[]) {
  let coalTonnes = 0;
  let wasteTonnes = 0;
  let haulTruckLoads = 0;
  let haulTruckBcm = 0;
  let excavatorBcm = 0;
  let dozerPushBcm = 0;
  let totalBcm = 0;
  let totalFleetOperatingHours = 0;
  let daysLogged = 0;

  for (const r of dailyRows) {
    if (r.hasData) daysLogged += 1;
    coalTonnes += r.totalCoalTonnes;
    wasteTonnes += r.totalWasteTonnes;
    haulTruckLoads += r.haulTruckLoads;
    haulTruckBcm += r.haulTruckBcm;
    excavatorBcm += r.excavatorBcm;
    dozerPushBcm += r.dozerPushBcm;
    totalBcm += r.totalBcm;
    totalFleetOperatingHours += r.fleetOperatingHours;
  }

  return {
    coalTonnes,
    wasteTonnes,
    haulTruckLoads,
    haulTruckBcm,
    excavatorBcm,
    dozerPushBcm,
    totalBcm,
    fleetOperatingHours: Number(totalFleetOperatingHours.toFixed(1)),
    daysLogged,
  };
}

function computeReconciliationMetrics(
  dayMap: Map<string, MutableDayBucket>,
  densities: MaterialDensities,
  totalTonnes: number
): { expectedTonnesFromBcm: number; reconciliationDriftPct: number } {
  let coalBcm = 0;
  let wasteBcm = 0;
  let otherBcm = 0;

  for (const b of dayMap.values()) {
    if (b.haulTruckBcm >= b.excavatorBcm) {
      coalBcm += b.haulCoalBcm;
      wasteBcm += b.haulWasteBcm;
      otherBcm += b.haulOtherBcm;
    } else {
      coalBcm += b.excavatorCoalBcm;
      wasteBcm += b.excavatorWasteBcm;
      otherBcm += b.excavatorOtherBcm;
    }
    otherBcm += b.dozerPushBcm;
  }

  const expectedTonnesFromBcm = Math.round(
    coalBcm * densities.coalDensity +
      wasteBcm * densities.wasteDensity +
      otherBcm * densities.unspecifiedDensity
  );
  const reconciliationDriftPct =
    totalTonnes > 0 && expectedTonnesFromBcm > 0
      ? Number((((totalTonnes - expectedTonnesFromBcm) / expectedTonnesFromBcm) * 100).toFixed(2))
      : 0;

  return { expectedTonnesFromBcm, reconciliationDriftPct };
}

function computeCappedProgressPct(actual: number, targetValue: number): number {
  return targetValue > 0 ? Number(Math.min(100, (actual / targetValue) * 100).toFixed(1)) : 0;
}

function computeRemainingCalendarDays(
  selectedMonth: string,
  totalDays: number,
  referenceDate: string
): number {
  const refMonth = referenceDate.slice(0, 7);
  if (selectedMonth < refMonth) {
    return 0;
  }
  if (selectedMonth > refMonth) {
    return Math.max(1, totalDays);
  }
  const refDay = Number(referenceDate.slice(8, 10)) || 1;
  return Math.max(1, totalDays - refDay + 1);
}

function buildDepartmentMonthTotals(options: {
  dailyRows: DailyProductionRollupRow[];
  dayMap: Map<string, MutableDayBucket>;
  densities: MaterialDensities;
  target: MonthlyProductionTarget;
  totalDays: number;
  selectedMonth: string;
  referenceDate: string;
}): ProductionMonthReportData['totals'] {
  const { dailyRows, dayMap, densities, target, totalDays, selectedMonth, referenceDate } = options;
  const sums = sumDailyRollupTotals(dailyRows);
  const totalTonnes = sums.coalTonnes + sums.wasteTonnes;
  const stripRatio =
    sums.coalTonnes > 0 ? Number((sums.wasteTonnes / sums.coalTonnes).toFixed(2)) : 0;
  const { expectedTonnesFromBcm, reconciliationDriftPct } = computeReconciliationMetrics(
    dayMap,
    densities,
    totalTonnes
  );
  const remainingCoalTonnes = Math.max(0, target.coal_target_tonnes - sums.coalTonnes);
  const remainingWasteTonnes = Math.max(0, target.waste_target_tonnes - sums.wasteTonnes);
  const remainingDays = computeRemainingCalendarDays(selectedMonth, totalDays, referenceDate);

  return {
    ...sums,
    totalTonnes,
    stripRatio,
    expectedTonnesFromBcm,
    reconciliationDriftPct,
    totalDaysInMonth: totalDays,
    coalTargetProgressPct: computeCappedProgressPct(sums.coalTonnes, target.coal_target_tonnes),
    wasteTargetProgressPct: computeCappedProgressPct(sums.wasteTonnes, target.waste_target_tonnes),
    bcmTargetProgressPct: computeCappedProgressPct(sums.totalBcm, target.bcm_target),
    remainingCoalTonnes,
    remainingWasteTonnes,
    requiredDailyCoalRate: remainingDays > 0 ? Math.round(remainingCoalTonnes / remainingDays) : 0,
    requiredDailyWasteRate:
      remainingDays > 0 ? Math.round(remainingWasteTonnes / remainingDays) : 0,
  };
}

async function fetchDepartmentMonthSources(
  supabase: ServerSupabaseClient,
  selectedMonth: string,
  startDate: string,
  endDate: string
) {
  return Promise.all([
    getMonthlyProductionTarget(selectedMonth),
    supabase
      .from('daily_logs')
      .select('id, log_date, shift, department_id')
      .gte('log_date', startDate)
      .lte('log_date', endDate)
      .order('log_date', { ascending: false }),
    supabase
      .from('hourly_loads')
      .select(
        'id, machine_id, load_date, shift_type, material_type, total_loads, machine:machines!machine_id(name, machine_type, bin_factor)'
      )
      .gte('load_date', startDate)
      .lte('load_date', endDate),
    supabase
      .from('excavator_dumper_assignments')
      .select(
        'total_loads, total_bcm, material_type, dumper_machine_id, excavator_activity!inner(activity_date, shift_type)'
      )
      .gte('excavator_activity.activity_date', startDate)
      .lte('excavator_activity.activity_date', endDate),
    fetchAllPostgrestPages(() =>
      supabase
        .from('machine_operations')
        .select(
          'id, machine_id, shift_date, shift_type, hours_worked, machine:machines(name, machine_type, bin_factor)'
        )
        .gte('shift_date', startDate)
        .lte('shift_date', endDate)
    ),
    supabase
      .from('dozer_rolls')
      .select('id, machine_id, roll_date, shift_type, blade_passes, hours_operated')
      .gte('roll_date', startDate)
      .lte('roll_date', endDate),
    supabase.from('material_density').select('material_type, density_factor'),
  ]);
}

async function fetchProductionLogsForDailyLogs(
  supabase: ServerSupabaseClient,
  dailyLogs: DailyLogRow[] | null | undefined
): Promise<ProductionLogRow[]> {
  const logIds = (dailyLogs ?? []).map((l) => l.id);
  if (logIds.length === 0) return [];
  const { data } = await supabase
    .from('production_logs')
    .select('daily_log_id, coal_tonnes, waste_tonnes')
    .in('daily_log_id', logIds);
  return (data ?? []) as ProductionLogRow[];
}

async function computeProductionDepartmentReport(
  selectedMonth: string,
  availableMonths: Array<{ value: string; label: string; isPastMonth: boolean }>
): Promise<ProductionMonthReportData> {
  const supabase = await createServerSupabaseClient();
  const { startDate, endDate, totalDays, monthLabel } = getMonthDateBounds(selectedMonth);
  const [
    target,
    { data: dailyLogs },
    { data: hourlyLoads },
    { data: excavatorAssignments },
    { data: machineOps },
    { data: dozerRolls },
    { data: materialDensities },
  ] = await fetchDepartmentMonthSources(supabase, selectedMonth, startDate, endDate);

  const densities = resolveMaterialDensities(materialDensities as MaterialDensityRow[] | null);
  const prodLogs = await fetchProductionLogsForDailyLogs(
    supabase,
    dailyLogs as DailyLogRow[] | null
  );
  const dayMap = initMonthDayMap(selectedMonth, totalDays);

  applyDailyProductionLogs(dayMap, dailyLogs as DailyLogRow[] | null, prodLogs);
  const hourlyDates = applyHourlyLoadsToDayMap(
    dayMap,
    hourlyLoads as unknown as DeptHourlyLoadRow[] | null
  );
  applyExcavatorAssignmentsToDayMap(
    dayMap,
    excavatorAssignments as unknown as DeptExcavatorAssignmentRow[] | null,
    hourlyDates
  );
  const dozerRollDates = applyDozerRollsToDayMap(dayMap, dozerRolls as DeptDozerRollRow[] | null);
  applyMachineOpsToDayMap(
    dayMap,
    machineOps as unknown as DeptMachineOpRow[] | null,
    dozerRollDates
  );

  const referenceDate = getOperationalToday();
  const dailyRows = buildDailyRollupRows(dayMap);
  const totals = buildDepartmentMonthTotals({
    dailyRows,
    dayMap,
    densities,
    target,
    totalDays,
    selectedMonth,
    referenceDate,
  });

  return {
    selectedMonth,
    monthLabel,
    referenceDate,
    availableMonths,
    target,
    totals,
    dailyRows,
  };
}

/**
 * Automatically pulls Production Department data for any selected month,
 * populating every calendar day `1..totalDays` of the month.
 */
export async function getProductionDepartmentData(
  monthStr?: string,
  _deptId?: string
): Promise<ProductionMonthReportData> {
  const referenceDate = getOperationalToday();
  const availableMonths = buildAvailableMonths(referenceDate);
  const selectedMonth = resolveSelectedMonth(monthStr, availableMonths[0]!.value);

  const cached = await withCache(
    () => computeProductionDepartmentReport(selectedMonth, availableMonths),
    {
      category: CacheCategory.METRICS,
      keyParts: ['production', 'monthly-report-v3', selectedMonth],
      tags: [
        'table:production_logs',
        'table:production_monthly_targets',
        'table:daily_logs',
        'table:hourly_loads',
        'table:excavator_dumper_assignments',
        'table:dozer_rolls',
        'table:machine_operations',
      ],
    }
  );

  return {
    ...cached,
    referenceDate,
    availableMonths,
  };
}

// ─── Item 3: Production Machines Target Compliance ──────────────────────────

type MachineRoleCategory = 'haulage' | 'excavation' | 'dozer' | 'support';

function classifyProductionMachineRole(
  machineType: string | null | undefined
): MachineRoleCategory {
  const norm = (machineType ?? '').toLowerCase();
  if (/dozer/.test(norm)) return 'dozer';
  if (/excavator|shovel|loader/.test(norm)) return 'excavation';
  if (/haul|truck|adt|dumper|tipper/.test(norm)) return 'haulage';
  return 'support';
}

function isProductionFleetMachine(machineType: string | null | undefined): boolean {
  const norm = (machineType ?? '').toLowerCase();
  return /haul|truck|adt|dumper|tipper|excavator|dozer|loader|shovel|grader/.test(norm);
}

interface MachineActualAccumulator {
  loads: number;
  pitBcm: number;
  rolloverBcm: number;
  hours: number;
}

function createEmptyMachineAcc(): MachineActualAccumulator {
  return { loads: 0, pitBcm: 0, rolloverBcm: 0, hours: 0 };
}

function computeHorizonMetrics(options: {
  actual: MachineActualAccumulator;
  role: MachineRoleCategory;
  horizonTargets: ProductionHorizonTargets;
  roleCounts: Record<MachineRoleCategory, number>;
  totalActiveCount: number;
}): ProductionMachineHorizonMetrics {
  const { actual, role, horizonTargets, roleCounts, totalActiveCount } = options;
  const haulerCount = Math.max(1, roleCounts.haulage);
  const excavatorCount = Math.max(1, roleCounts.excavation);
  const dozerCount = Math.max(1, roleCounts.dozer);
  const fleetCount = Math.max(1, totalActiveCount);

  let targetLoads = 0;
  let targetPitBcm = 0;
  let targetRolloverBcm = 0;
  const targetHours = Number((horizonTargets.smrHoursTarget / fleetCount).toFixed(1));

  if (role === 'haulage') {
    targetLoads = Math.round(horizonTargets.loadsTarget / haulerCount);
    targetPitBcm = Math.round(horizonTargets.pitBcmTarget / haulerCount);
  } else if (role === 'excavation') {
    targetLoads = Math.round(horizonTargets.loadsTarget / excavatorCount);
    targetPitBcm = Math.round(horizonTargets.pitBcmTarget / excavatorCount);
  } else if (role === 'dozer') {
    targetRolloverBcm = Math.round(horizonTargets.rolloverTargetBcm / dozerCount);
    targetPitBcm = targetRolloverBcm;
  } else {
    targetPitBcm = Math.round(horizonTargets.pitBcmTarget / fleetCount);
  }

  const ratios: number[] = [];
  if (targetLoads > 0) ratios.push((actual.loads / targetLoads) * 100);
  if (targetPitBcm > 0) ratios.push((actual.pitBcm / targetPitBcm) * 100);
  if (targetRolloverBcm > 0) ratios.push((actual.rolloverBcm / targetRolloverBcm) * 100);
  if (targetHours > 0) ratios.push((actual.hours / targetHours) * 100);

  const hasAnyActivity =
    actual.loads > 0 || actual.pitBcm > 0 || actual.rolloverBcm > 0 || actual.hours > 0;
  const rawAttainment =
    ratios.length > 0 ? ratios.reduce((acc, r) => acc + r, 0) / ratios.length : 0;
  const attainmentPct = Number(Math.min(150, rawAttainment).toFixed(1));

  let status: ProductionMachineComplianceStatus = 'idle';
  if (hasAnyActivity) {
    status = attainmentPct >= MEETING_TARGET_THRESHOLD_PCT ? 'meeting' : 'below';
  }

  return {
    actualLoads: Math.round(actual.loads),
    targetLoads,
    actualPitBcm: Math.round(actual.pitBcm),
    targetPitBcm,
    actualRolloverBcm: Math.round(actual.rolloverBcm),
    targetRolloverBcm,
    actualHours: Number(actual.hours.toFixed(1)),
    targetHours,
    attainmentPct,
    status,
  };
}

function summarizeHorizonRows(
  rows: readonly ProductionMachineComplianceRow[],
  horizon: ProductionMachineHorizonKey
): ProductionMachinesHorizonSummary {
  let meetingCount = 0;
  let belowCount = 0;
  let idleCount = 0;
  let attainmentSum = 0;

  for (const row of rows) {
    const metrics = row.horizons[horizon];
    attainmentSum += metrics.attainmentPct;
    if (metrics.status === 'meeting') meetingCount += 1;
    else if (metrics.status === 'below') belowCount += 1;
    else idleCount += 1;
  }

  return {
    totalFleet: rows.length,
    meetingCount,
    belowCount,
    idleCount,
    avgAttainmentPct: rows.length > 0 ? Number((attainmentSum / rows.length).toFixed(1)) : 0,
  };
}

interface FleetMachineRow {
  id: string;
  name: string;
  machine_type: string | null;
  serial_number: string | null;
  bin_factor: number | null;
  active: boolean | null;
  site?: { name: string | null } | { name: string | null }[] | null;
}

interface FleetLoadRow {
  machine_id: string | null;
  load_date: string | null;
  shift_type: string | null;
  total_loads: number | null;
}

interface FleetExcavatorAssignmentRow {
  dumper_machine_id: string | null;
  total_loads: number | null;
  total_bcm: number | null;
  excavator_activity?:
    | { activity_date: string | null; shift_type: string | null; machine_id: string | null }
    | { activity_date: string | null; shift_type: string | null; machine_id: string | null }[]
    | null;
}

interface FleetDozerRollRow {
  machine_id: string | null;
  roll_date: string | null;
  shift_type: string | null;
  hours_operated: number | null;
}

interface FleetMachineOpRow {
  machine_id: string | null;
  shift_date: string | null;
  shift_type: string | null;
  hours_worked: number | null;
}

interface MachineHorizonContext {
  effectiveDate: string;
  activeShiftType: 'day' | 'night';
  binFactorByMachine: Map<string, number>;
  roleByMachine: Map<string, MachineRoleCategory>;
  roleCounts: Record<MachineRoleCategory, number>;
  shiftMap: Map<string, MachineActualAccumulator>;
  dailyMap: Map<string, MachineActualAccumulator>;
  monthlyMap: Map<string, MachineActualAccumulator>;
}

async function fetchMachinesReportSources(
  supabase: ServerSupabaseClient,
  startDate: string,
  effectiveDate: string
) {
  return Promise.all([
    getProductionPlatformTargets(),
    supabase
      .from('machines')
      .select('id, name, machine_type, serial_number, bin_factor, active, site:sites(name)')
      .eq('active', true)
      .order('name'),
    supabase
      .from('hourly_loads')
      .select('machine_id, load_date, shift_type, total_loads')
      .gte('load_date', startDate)
      .lte('load_date', effectiveDate),
    supabase
      .from('excavator_dumper_assignments')
      .select(
        'dumper_machine_id, total_loads, total_bcm, excavator_activity!inner(activity_date, shift_type, machine_id)'
      )
      .gte('excavator_activity.activity_date', startDate)
      .lte('excavator_activity.activity_date', effectiveDate),
    supabase
      .from('dozer_rolls')
      .select('machine_id, roll_date, shift_type, hours_operated')
      .gte('roll_date', startDate)
      .lte('roll_date', effectiveDate),
    supabase
      .from('machine_operations')
      .select('machine_id, shift_date, shift_type, hours_worked')
      .gte('shift_date', startDate)
      .lte('shift_date', effectiveDate),
  ]);
}

function determineActiveShiftType(
  loads: FleetLoadRow[],
  ops: FleetMachineOpRow[],
  effectiveDate: string
): 'day' | 'night' {
  const hasLoadNight = loads.some((r) => r.load_date === effectiveDate && r.shift_type === 'night');
  if (hasLoadNight) return 'night';
  const hasOpNight = ops.some((r) => r.shift_date === effectiveDate && r.shift_type === 'night');
  return hasOpNight ? 'night' : 'day';
}

function createMachineHorizonContext(
  fleet: FleetMachineRow[],
  effectiveDate: string,
  activeShiftType: 'day' | 'night'
): MachineHorizonContext {
  const binFactorByMachine = new Map<string, number>();
  const roleByMachine = new Map<string, MachineRoleCategory>();
  const roleCounts: Record<MachineRoleCategory, number> = {
    haulage: 0,
    excavation: 0,
    dozer: 0,
    support: 0,
  };

  for (const m of fleet) {
    binFactorByMachine.set(m.id, toNumOrFallback(m.bin_factor, DEFAULT_BIN_FACTOR));
    const role = classifyProductionMachineRole(m.machine_type);
    roleByMachine.set(m.id, role);
    roleCounts[role] += 1;
  }

  return {
    effectiveDate,
    activeShiftType,
    binFactorByMachine,
    roleByMachine,
    roleCounts,
    shiftMap: new Map<string, MachineActualAccumulator>(),
    dailyMap: new Map<string, MachineActualAccumulator>(),
    monthlyMap: new Map<string, MachineActualAccumulator>(),
  };
}

function getOrCreateMachineAcc(
  map: Map<string, MachineActualAccumulator>,
  machineId: string
): MachineActualAccumulator {
  let acc = map.get(machineId);
  if (!acc) {
    acc = createEmptyMachineAcc();
    map.set(machineId, acc);
  }
  return acc;
}

function applyMachineHorizonDelta(
  ctx: MachineHorizonContext,
  machineId: string | null | undefined,
  date: string | null | undefined,
  shiftType: string | null | undefined,
  delta: Partial<MachineActualAccumulator>
): void {
  if (!machineId || !date || !ctx.roleByMachine.has(machineId)) return;
  const targetsToUpdate: MachineActualAccumulator[] = [
    getOrCreateMachineAcc(ctx.monthlyMap, machineId),
  ];
  if (date === ctx.effectiveDate) {
    targetsToUpdate.push(getOrCreateMachineAcc(ctx.dailyMap, machineId));
    const normalizedShift = shiftType === 'night' ? 'night' : 'day';
    if (normalizedShift === ctx.activeShiftType) {
      targetsToUpdate.push(getOrCreateMachineAcc(ctx.shiftMap, machineId));
    }
  }
  for (const acc of targetsToUpdate) {
    acc.loads += delta.loads ?? 0;
    acc.pitBcm += delta.pitBcm ?? 0;
    acc.rolloverBcm += delta.rolloverBcm ?? 0;
    acc.hours += delta.hours ?? 0;
  }
}

function applyFleetHourlyLoads(ctx: MachineHorizonContext, loads: FleetLoadRow[]): void {
  for (const hl of loads) {
    const count = toNumOrFallback(hl.total_loads, 0);
    const binFactor = hl.machine_id
      ? (ctx.binFactorByMachine.get(hl.machine_id) ?? DEFAULT_BIN_FACTOR)
      : DEFAULT_BIN_FACTOR;
    applyMachineHorizonDelta(ctx, hl.machine_id, hl.load_date, hl.shift_type, {
      loads: count,
      pitBcm: count * binFactor,
    });
  }
}

function applyFleetExcavatorAssignments(
  ctx: MachineHorizonContext,
  assignments: FleetExcavatorAssignmentRow[]
): void {
  for (const ea of assignments) {
    const act = unwrapSingle(ea.excavator_activity);
    if (!act?.activity_date) continue;
    applyMachineHorizonDelta(ctx, act.machine_id, act.activity_date, act.shift_type, {
      loads: toNumOrFallback(ea.total_loads, 0),
      pitBcm: toNumOrFallback(ea.total_bcm, 0),
    });
  }
}

function applyFleetDozerRolls(
  ctx: MachineHorizonContext,
  dozerRolls: FleetDozerRollRow[]
): boolean {
  for (const dr of dozerRolls) {
    const hrs = toNumOrFallback(dr.hours_operated, 0);
    if (hrs > 0) {
      const rollover = hrs * DOZER_BCM_PER_HOUR;
      applyMachineHorizonDelta(ctx, dr.machine_id, dr.roll_date, dr.shift_type, {
        rolloverBcm: rollover,
        pitBcm: rollover,
      });
    }
  }
  return dozerRolls.length > 0;
}

function applyFleetMachineOps(
  ctx: MachineHorizonContext,
  ops: FleetMachineOpRow[],
  hasExplicitDozerRolls: boolean
): void {
  for (const op of ops) {
    const hrs = toNumOrFallback(op.hours_worked, 0);
    const role = op.machine_id ? ctx.roleByMachine.get(op.machine_id) : undefined;
    const isFallbackDozer = !hasExplicitDozerRolls && role === 'dozer' && hrs > 0;
    const rollover = isFallbackDozer ? hrs * DOZER_BCM_PER_HOUR : 0;
    applyMachineHorizonDelta(ctx, op.machine_id, op.shift_date, op.shift_type, {
      hours: hrs,
      rolloverBcm: rollover,
      pitBcm: rollover,
    });
  }
}

function buildMachineComplianceRow(
  m: FleetMachineRow,
  ctx: MachineHorizonContext,
  targets: ProductionPlatformTargets,
  totalActiveCount: number
): ProductionMachineComplianceRow {
  const siteRel = unwrapSingle(m.site);
  const role = ctx.roleByMachine.get(m.id) ?? 'support';
  return {
    machineId: m.id,
    name: m.name,
    machineType: m.machine_type || 'Production Equipment',
    serialNumber: m.serial_number ?? null,
    siteName: siteRel?.name || 'Main Pit',
    roleCategory: role,
    horizons: {
      shift: computeHorizonMetrics({
        actual: ctx.shiftMap.get(m.id) ?? createEmptyMachineAcc(),
        role,
        horizonTargets: targets.shift,
        roleCounts: ctx.roleCounts,
        totalActiveCount,
      }),
      daily: computeHorizonMetrics({
        actual: ctx.dailyMap.get(m.id) ?? createEmptyMachineAcc(),
        role,
        horizonTargets: targets.daily,
        roleCounts: ctx.roleCounts,
        totalActiveCount,
      }),
      monthly: computeHorizonMetrics({
        actual: ctx.monthlyMap.get(m.id) ?? createEmptyMachineAcc(),
        role,
        horizonTargets: targets.monthly,
        roleCounts: ctx.roleCounts,
        totalActiveCount,
      }),
    },
  };
}

/**
 * Evaluates active production fleet compliance against Shift, Daily, and Monthly targets.
 */
export async function getProductionMachinesTargetReport(
  asOfDate?: string
): Promise<ProductionMachinesTargetReport> {
  const effectiveDate = asOfDate || new Date().toISOString().split('T')[0]!;
  const { startDate } = getMonthDateBounds(effectiveDate.slice(0, 7));

  const supabase = await createServerSupabaseClient();
  const [targets, machinesRes, loadsRes, assignmentsRes, dozerRes, opsRes] =
    await fetchMachinesReportSources(supabase, startDate, effectiveDate);

  const rawMachines = (machinesRes.data ?? []) as unknown as FleetMachineRow[];
  const filteredMachines = rawMachines.filter((m) => isProductionFleetMachine(m.machine_type));
  const fleet = filteredMachines.length > 0 ? filteredMachines : rawMachines;

  const loads = (loadsRes.data ?? []) as unknown as FleetLoadRow[];
  const ops = (opsRes.data ?? []) as unknown as FleetMachineOpRow[];
  const activeShiftType = determineActiveShiftType(loads, ops, effectiveDate);
  const ctx = createMachineHorizonContext(fleet, effectiveDate, activeShiftType);

  applyFleetHourlyLoads(ctx, loads);
  applyFleetExcavatorAssignments(
    ctx,
    (assignmentsRes.data ?? []) as unknown as FleetExcavatorAssignmentRow[]
  );
  const hasExplicitDozerRolls = applyFleetDozerRolls(
    ctx,
    (dozerRes.data ?? []) as unknown as FleetDozerRollRow[]
  );
  applyFleetMachineOps(ctx, ops, hasExplicitDozerRolls);

  const rows = fleet.map((m) => buildMachineComplianceRow(m, ctx, targets, fleet.length));

  return {
    asOfDate: effectiveDate,
    activeShiftLabel: activeShiftType === 'night' ? 'Night Shift' : 'Day Shift',
    targets,
    summaryByHorizon: {
      shift: summarizeHorizonRows(rows, 'shift'),
      daily: summarizeHorizonRows(rows, 'daily'),
      monthly: summarizeHorizonRows(rows, 'monthly'),
    },
    machines: rows,
  };
}

// ─── Items 4, 5, 7: Performance, Combined Delays & Foreman Report ────────────

interface DelayAccumulator {
  hours: number;
  events: number;
}

interface RawDelayEntry {
  duration_hours: number | null;
  deleted_at: string | null;
  delay_category?: { name: string } | { name: string }[] | null;
}

function getDelayCategoryName(cat: RawDelayEntry['delay_category']): string | null {
  if (!cat) return null;
  return Array.isArray(cat) ? (cat[0]?.name ?? null) : cat.name;
}

interface MutableShiftBucket {
  date: string;
  shiftType: 'day' | 'night';
  haulBcm: number;
  excavatorBcm: number;
  rolloverBcm: number;
  haulLoads: number;
  smrHours: number;
  combinedDelayHours: number;
}

interface PerformanceContext {
  dailyDelayHours: Map<string, number>;
  delayGroupMap: Map<CombinedDelayGroupKey, DelayAccumulator>;
  shiftMap: Map<string, MutableShiftBucket>;
}

interface PerfHourlyLoadRow {
  load_date: string;
  shift_type: string | null;
  total_loads: number | null;
  machine?: { bin_factor?: number | null } | { bin_factor?: number | null }[] | null;
}

interface PerfExcavatorRow {
  total_loads?: number | null;
  total_bcm: number | null;
  excavator_activity?:
    | { activity_date: string | null; shift_type: string | null }
    | { activity_date: string | null; shift_type: string | null }[]
    | null;
}

interface PerfDozerRollRow {
  roll_date: string;
  shift_type: string | null;
  hours_operated: number | null;
}

interface PerfMachineOpRow {
  shift_date: string;
  shift_type: string | null;
  hours_worked: number | null;
  machine?: { machine_type?: string | null } | { machine_type?: string | null }[] | null;
  delay_entries?: unknown[] | null;
}

interface PerfDailyLogNoteRow {
  log_date: string;
  shift: string | null;
  notes: string | null;
}

async function fetchPerformanceSources(
  supabase: ServerSupabaseClient,
  selectedMonth: string,
  deptId: string | undefined,
  startDate: string,
  endDate: string
) {
  const baseLogsQuery = supabase.from('daily_logs').select('log_date, shift, notes');
  const scopedLogsQuery =
    deptId && typeof baseLogsQuery.eq === 'function'
      ? baseLogsQuery.eq('department_id', deptId)
      : baseLogsQuery;

  return Promise.all([
    getProductionDepartmentData(selectedMonth, deptId),
    getProductionPlatformTargets(),
    supabase
      .from('hourly_loads')
      .select('load_date, shift_type, total_loads, machine:machines!machine_id(bin_factor)')
      .gte('load_date', startDate)
      .lte('load_date', endDate),
    supabase
      .from('excavator_dumper_assignments')
      .select('total_loads, total_bcm, excavator_activity!inner(activity_date, shift_type)')
      .gte('excavator_activity.activity_date', startDate)
      .lte('excavator_activity.activity_date', endDate),
    supabase
      .from('dozer_rolls')
      .select('roll_date, shift_type, hours_operated')
      .gte('roll_date', startDate)
      .lte('roll_date', endDate),
    fetchAllPostgrestPages(() =>
      supabase
        .from('machine_operations')
        .select(
          'shift_date, shift_type, hours_worked, machine:machines(machine_type), delay_entries:delay_entries(duration_hours, deleted_at, delay_category:delay_categories(name))'
        )
        .gte('shift_date', startDate)
        .lte('shift_date', endDate)
    ),
    scopedLogsQuery
      .gte('log_date', startDate)
      .lte('log_date', endDate)
      .order('log_date', { ascending: false }),
  ]);
}

function createPerformanceContext(): PerformanceContext {
  const delayGroupMap = new Map<CombinedDelayGroupKey, DelayAccumulator>();
  for (const key of COMBINED_DELAY_GROUP_ORDER) {
    delayGroupMap.set(key, { hours: 0, events: 0 });
  }
  return {
    dailyDelayHours: new Map<string, number>(),
    delayGroupMap,
    shiftMap: new Map<string, MutableShiftBucket>(),
  };
}

function ensurePerformanceShift(
  shiftMap: Map<string, MutableShiftBucket>,
  date: string,
  rawShift: string | null | undefined
): MutableShiftBucket {
  const shiftType: 'day' | 'night' = rawShift === 'night' ? 'night' : 'day';
  const key = `${date}|${shiftType}`;
  let bucket = shiftMap.get(key);
  if (!bucket) {
    bucket = {
      date,
      shiftType,
      haulBcm: 0,
      excavatorBcm: 0,
      rolloverBcm: 0,
      haulLoads: 0,
      smrHours: 0,
      combinedDelayHours: 0,
    };
    shiftMap.set(key, bucket);
  }
  return bucket;
}

function applyPerformanceHourlyLoads(
  ctx: PerformanceContext,
  rows: PerfHourlyLoadRow[]
): Set<string> {
  const hourlyShiftKeys = new Set<string>();
  for (const hl of rows) {
    const b = ensurePerformanceShift(ctx.shiftMap, hl.load_date, hl.shift_type);
    const loads = toNumOrFallback(hl.total_loads, 0);
    if (loads > 0) hourlyShiftKeys.add(`${b.date}|${b.shiftType}`);
    const machineObj = unwrapSingle(hl.machine);
    const binFactor = toNumOrFallback(machineObj?.bin_factor, DEFAULT_BIN_FACTOR);
    b.haulLoads += loads;
    b.haulBcm += loads * binFactor;
  }
  return hourlyShiftKeys;
}

function applyPerformanceExcavatorAssignments(
  ctx: PerformanceContext,
  rows: PerfExcavatorRow[],
  hourlyShiftKeys: Set<string>
): void {
  for (const ea of rows) {
    const act = unwrapSingle(ea.excavator_activity);
    if (!act?.activity_date) continue;
    const b = ensurePerformanceShift(ctx.shiftMap, act.activity_date, act.shift_type);
    const exLoads = toNumOrFallback(ea.total_loads, 0);
    b.excavatorBcm += toNumOrFallback(ea.total_bcm, 0);
    if (!hourlyShiftKeys.has(`${b.date}|${b.shiftType}`) && exLoads > 0) {
      b.haulLoads += exLoads;
    }
  }
}

function applyPerformanceDozerRolls(
  ctx: PerformanceContext,
  rows: PerfDozerRollRow[]
): Set<string> {
  const dozerRollShifts = new Set<string>();
  for (const dr of rows) {
    const b = ensurePerformanceShift(ctx.shiftMap, dr.roll_date, dr.shift_type);
    const hrs = toNumOrFallback(dr.hours_operated, 0);
    if (hrs > 0) {
      dozerRollShifts.add(`${b.date}|${b.shiftType}`);
      b.rolloverBcm += hrs * DOZER_BCM_PER_HOUR;
    }
  }
  return dozerRollShifts;
}

function accumulateDelayEntriesForOp(
  ctx: PerformanceContext,
  shiftDate: string,
  bucket: MutableShiftBucket,
  entries: RawDelayEntry[]
): void {
  for (const entry of entries) {
    if (entry.deleted_at) continue;
    const delayHrs = toNumOrFallback(entry.duration_hours, 0);
    if (delayHrs <= 0) continue;
    bucket.combinedDelayHours += delayHrs;
    ctx.dailyDelayHours.set(shiftDate, (ctx.dailyDelayHours.get(shiftDate) ?? 0) + delayHrs);
    const groupKey = classifyDelayGroup(getDelayCategoryName(entry.delay_category));
    const groupAcc = ctx.delayGroupMap.get(groupKey)!;
    groupAcc.hours += delayHrs;
    groupAcc.events += 1;
  }
}

function applyPerformanceMachineOps(
  ctx: PerformanceContext,
  rows: PerfMachineOpRow[],
  dozerRollShifts: Set<string>
): void {
  for (const op of rows) {
    const b = ensurePerformanceShift(ctx.shiftMap, op.shift_date, op.shift_type);
    const hrs = toNumOrFallback(op.hours_worked, 0);
    b.smrHours += hrs;
    const machineObj = unwrapSingle(op.machine);
    const isDozer = Boolean(machineObj?.machine_type?.toLowerCase().includes('dozer'));
    if (isDozer && hrs > 0 && !dozerRollShifts.has(`${b.date}|${b.shiftType}`)) {
      b.rolloverBcm += hrs * DOZER_BCM_PER_HOUR;
    }
    const entries = (op.delay_entries ?? []) as RawDelayEntry[];
    accumulateDelayEntriesForOp(ctx, op.shift_date, b, entries);
  }
}

function computeAttainmentPct(actual: number, target: number): number {
  return target > 0 ? Number(((actual / target) * 100).toFixed(1)) : 0;
}

function computeShiftProductiveEfficiency(
  smrHours: number,
  combinedDelayHours: number,
  pitBcm: number
): number {
  const availableHrs = smrHours + combinedDelayHours;
  if (availableHrs > 0) {
    return Number(((smrHours / availableHrs) * 100).toFixed(1));
  }
  if (pitBcm <= 0) return 0;
  const netShiftPct = ((STANDARD_SHIFT_HOURS - combinedDelayHours) / STANDARD_SHIFT_HOURS) * 100;
  return Number(Math.max(0, netShiftPct).toFixed(1));
}

function buildPerformanceShiftRows(
  shiftMap: Map<string, MutableShiftBucket>,
  monthDailyRows: DailyProductionRollupRow[],
  pitBcmTarget: number
): ProductionShiftPerformanceRow[] {
  const dailyCoalWasteMap = new Map<string, DailyProductionRollupRow>();
  for (const dr of monthDailyRows) {
    dailyCoalWasteMap.set(dr.date, dr);
  }

  return Array.from(shiftMap.values())
    .sort((a, b) =>
      a.date === b.date ? (a.shiftType === 'night' ? -1 : 1) : b.date.localeCompare(a.date)
    )
    .map((b) => {
      const pitBcm = Math.round(Math.max(b.haulBcm, b.excavatorBcm) + b.rolloverBcm);
      const dayRow = dailyCoalWasteMap.get(b.date);
      const isNight = b.shiftType === 'night';
      const coalTonnes = isNight
        ? (dayRow?.nightShiftCoalTonnes ?? 0)
        : (dayRow?.dayShiftCoalTonnes ?? 0);
      const wasteTonnes = isNight
        ? (dayRow?.nightShiftWasteTonnes ?? 0)
        : (dayRow?.dayShiftWasteTonnes ?? 0);

      return {
        id: `${b.date}|${b.shiftType}`,
        date: b.date,
        shiftType: b.shiftType,
        pitBcm,
        pitBcmTarget,
        pitBcmAttainmentPct: computeAttainmentPct(pitBcm, pitBcmTarget),
        coalTonnes,
        wasteTonnes,
        haulLoads: b.haulLoads,
        rolloverBcm: Math.round(b.rolloverBcm),
        smrHours: Number(b.smrHours.toFixed(1)),
        combinedDelayHours: Number(b.combinedDelayHours.toFixed(1)),
        productiveEfficiencyPct: computeShiftProductiveEfficiency(
          b.smrHours,
          b.combinedDelayHours,
          pitBcm
        ),
      };
    });
}

function buildPerformanceDailyRows(
  monthDailyRows: DailyProductionRollupRow[],
  dailyDelayHours: Map<string, number>,
  pitBcmTarget: number
): ProductionDailyPerformanceRow[] {
  return monthDailyRows.map((row) => ({
    date: row.date,
    hasData: row.hasData,
    pitBcm: row.totalBcm,
    pitBcmTarget,
    pitBcmVariance: row.totalBcm - pitBcmTarget,
    pitBcmAttainmentPct: computeAttainmentPct(row.totalBcm, pitBcmTarget),
    coalTonnes: row.totalCoalTonnes,
    wasteTonnes: row.totalWasteTonnes,
    haulLoads: row.haulTruckLoads,
    rolloverBcm: row.dozerPushBcm,
    smrHours: row.fleetOperatingHours,
    combinedDelayHours: Number((dailyDelayHours.get(row.date) ?? 0).toFixed(1)),
  }));
}

function summarizeWeekRange(
  wk: { label: string; startDay: number; endDay: number },
  selectedMonth: string,
  dailyRows: ProductionDailyPerformanceRow[],
  pitBcmTarget: number
): ProductionWeeklyPerformanceRow {
  const wkStart = formatCalendarDate(selectedMonth, wk.startDay);
  const wkEnd = formatCalendarDate(selectedMonth, wk.endDay);
  const inWeek = dailyRows.filter((d) => d.date >= wkStart && d.date <= wkEnd);

  let daysCaptured = 0;
  let pitBcm = 0;
  let coalTonnes = 0;
  let wasteTonnes = 0;
  let haulLoads = 0;
  let rolloverBcm = 0;
  let smrHours = 0;
  let combinedDelayHours = 0;

  for (const d of inWeek) {
    if (d.hasData) daysCaptured += 1;
    pitBcm += d.pitBcm;
    coalTonnes += d.coalTonnes;
    wasteTonnes += d.wasteTonnes;
    haulLoads += d.haulLoads;
    rolloverBcm += d.rolloverBcm;
    smrHours += d.smrHours;
    combinedDelayHours += d.combinedDelayHours;
  }

  return {
    weekLabel: wk.label,
    dateRangeLabel: `${wkStart.slice(5)} to ${wkEnd.slice(5)}`,
    startDate: wkStart,
    endDate: wkEnd,
    daysCaptured,
    pitBcm,
    pitBcmTarget,
    pitBcmAttainmentPct: computeAttainmentPct(pitBcm, pitBcmTarget),
    coalTonnes,
    wasteTonnes,
    haulLoads,
    rolloverBcm,
    smrHours: Number(smrHours.toFixed(1)),
    combinedDelayHours: Number(combinedDelayHours.toFixed(1)),
  };
}

function buildPerformanceWeeklyRows(
  selectedMonth: string,
  totalDays: number,
  dailyRows: ProductionDailyPerformanceRow[],
  pitBcmTarget: number
): ProductionWeeklyPerformanceRow[] {
  const weekRanges: Array<{ label: string; startDay: number; endDay: number }> = [
    { label: 'Week 1', startDay: 1, endDay: 7 },
    { label: 'Week 2', startDay: 8, endDay: 14 },
    { label: 'Week 3', startDay: 15, endDay: 21 },
    { label: 'Week 4', startDay: 22, endDay: 28 },
  ];
  if (totalDays > 28) {
    weekRanges.push({ label: 'Week 5', startDay: 29, endDay: totalDays });
  }
  return weekRanges.map((wk) => summarizeWeekRange(wk, selectedMonth, dailyRows, pitBcmTarget));
}

function buildCombinedDelayGroups(
  delayGroupMap: Map<CombinedDelayGroupKey, DelayAccumulator>,
  totals: ProductionMonthReportData['totals']
): { delayGroups: CombinedDelayGroupSummary[]; totalCombinedDelayHours: number } {
  let totalCombinedDelayHours = 0;
  for (const acc of delayGroupMap.values()) {
    totalCombinedDelayHours += acc.hours;
  }

  const avgBcmPerSmrHour =
    totals.fleetOperatingHours > 0
      ? totals.totalBcm / totals.fleetOperatingHours
      : DEFAULT_BIN_FACTOR * 8;

  const delayGroups: CombinedDelayGroupSummary[] = COMBINED_DELAY_GROUP_ORDER.map((key) => {
    const acc = delayGroupMap.get(key)!;
    return {
      key,
      label: COMBINED_DELAY_GROUP_LABELS[key],
      delayHours: Number(acc.hours.toFixed(1)),
      delayMinutes: Math.round(acc.hours * MINUTES_PER_HOUR),
      sharePct: computeAttainmentPct(acc.hours, totalCombinedDelayHours),
      estimatedPitBcmImpact: Math.round(acc.hours * avgBcmPerSmrHour),
      eventCount: acc.events,
    };
  });

  return { delayGroups, totalCombinedDelayHours };
}

function buildMonthlyPerformanceRow(
  selectedMonth: string,
  monthLabel: string,
  totals: ProductionMonthReportData['totals'],
  monthlyTargets: ProductionPlatformTargets['monthly'],
  totalCombinedDelayHours: number
): ProductionMonthlyPerformanceRow {
  return {
    month: selectedMonth,
    monthLabel,
    pitBcm: totals.totalBcm,
    pitBcmTarget: monthlyTargets.pitBcmTarget,
    pitBcmAttainmentPct: computeAttainmentPct(totals.totalBcm, monthlyTargets.pitBcmTarget),
    coalTonnes: totals.coalTonnes,
    coalTarget: monthlyTargets.coalTonnesTarget,
    wasteTonnes: totals.wasteTonnes,
    wasteTarget: monthlyTargets.wasteTonnesTarget,
    haulLoads: totals.haulTruckLoads,
    loadsTarget: monthlyTargets.loadsTarget,
    rolloverBcm: totals.dozerPushBcm,
    rolloverTarget: monthlyTargets.rolloverTargetBcm,
    smrHours: totals.fleetOperatingHours,
    smrHoursTarget: monthlyTargets.smrHoursTarget,
    combinedDelayHours: Number(totalCombinedDelayHours.toFixed(1)),
    stripRatio: totals.stripRatio,
  };
}

function buildForemanHandoverNotes(logs: PerfDailyLogNoteRow[]): string[] {
  const notes = logs
    .filter((l) => Boolean(l.notes && l.notes.trim().length > 0))
    .slice(0, 5)
    .map((l) => `${l.log_date} (${l.shift}): ${l.notes!.trim()}`);

  if (notes.length === 0) {
    notes.push(
      'Maintain Pit BCM haul cycle focus and clear primary loading benches prior to shift handover.'
    );
  }
  return notes;
}

function buildForemanSummary(options: {
  endDate: string;
  monthLabel: string;
  totals: ProductionMonthReportData['totals'];
  monthlyTargets: ProductionPlatformTargets['monthly'];
  monthlyRow: ProductionMonthlyPerformanceRow;
  delayGroups: CombinedDelayGroupSummary[];
  totalCombinedDelayHours: number;
  logRows: PerfDailyLogNoteRow[];
}): ForemanReportSummary {
  const {
    endDate,
    monthLabel,
    totals,
    monthlyTargets,
    monthlyRow,
    delayGroups,
    totalCombinedDelayHours,
    logRows,
  } = options;

  const totalHoursPool = totals.fleetOperatingHours + totalCombinedDelayHours;
  const productiveEfficiencyPct =
    totalHoursPool > 0
      ? Number(((totals.fleetOperatingHours / totalHoursPool) * 100).toFixed(1))
      : 100;

  const topDelayGroup = [...delayGroups].sort((a, b) => b.delayHours - a.delayHours)[0];
  const topLabel = topDelayGroup?.label ?? 'Production Delays';
  const topHours = topDelayGroup?.delayHours.toFixed(1) ?? '0.0';
  const keyVariances: string[] = [
    `Pit BCM Moved: ${totals.totalBcm.toLocaleString('en-US')} BCM vs ${monthlyTargets.pitBcmTarget.toLocaleString('en-US')} BCM target (${monthlyRow.pitBcmAttainmentPct}% attainment).`,
    `Combined Delays recorded: ${totalCombinedDelayHours.toFixed(1)} hrs total — largest driver: ${topLabel} (${topHours} hrs).`,
    `Active production days captured: ${totals.daysLogged} of ${totals.totalDaysInMonth} calendar days in ${monthLabel}.`,
  ];

  return {
    reportDate: endDate,
    supervisorSummary: `${monthLabel} Foreman Production Summary across ${totals.daysLogged} active day(s): ${totals.totalBcm.toLocaleString('en-US')} Pit BCM moved with ${totalCombinedDelayHours.toFixed(1)} hrs combined delays.`,
    pitBenchProgress: `Haul Truck Pit BCM: ${totals.haulTruckBcm.toLocaleString('en-US')} BCM · Excavator Pit BCM: ${totals.excavatorBcm.toLocaleString('en-US')} BCM · Dozer Rollover: ${totals.dozerPushBcm.toLocaleString('en-US')} BCM.`,
    productiveEfficiencyPct,
    totalPitBcm: totals.totalBcm,
    pitBcmTarget: monthlyTargets.pitBcmTarget,
    pitBcmAttainmentPct: monthlyRow.pitBcmAttainmentPct,
    totalCoalTonnes: totals.coalTonnes,
    totalWasteTonnes: totals.wasteTonnes,
    totalHaulLoads: totals.haulTruckLoads,
    totalRolloverBcm: totals.dozerPushBcm,
    totalSmrHours: totals.fleetOperatingHours,
    totalCombinedDelayHours: Number(totalCombinedDelayHours.toFixed(1)),
    delayGroups,
    keyVariances,
    handoverNotes: buildForemanHandoverNotes(logRows),
  };
}

function populatePerformanceContext(options: {
  hourlyRows: PerfHourlyLoadRow[];
  excavatorRows: PerfExcavatorRow[];
  dozerRows: PerfDozerRollRow[];
  opRows: PerfMachineOpRow[];
}): PerformanceContext {
  const ctx = createPerformanceContext();
  const hourlyShiftKeys = applyPerformanceHourlyLoads(ctx, options.hourlyRows);
  applyPerformanceExcavatorAssignments(ctx, options.excavatorRows, hourlyShiftKeys);
  const dozerRollShifts = applyPerformanceDozerRolls(ctx, options.dozerRows);
  applyPerformanceMachineOps(ctx, options.opRows, dozerRollShifts);
  return ctx;
}

function resolveAlignedMonthlyTargets(
  platformMonthly: ProductionPlatformTargets['monthly'],
  monthTarget: MonthlyProductionTarget
): ProductionPlatformTargets['monthly'] {
  return {
    ...platformMonthly,
    coalTonnesTarget: monthTarget.coal_target_tonnes,
    wasteTonnesTarget: monthTarget.waste_target_tonnes,
    pitBcmTarget: monthTarget.bcm_target,
  };
}

function assemblePerformanceData(options: {
  selectedMonth: string;
  monthLabel: string;
  endDate: string;
  totalDays: number;
  availableMonths: Array<{ value: string; label: string; isPastMonth: boolean }>;
  monthReport: ProductionMonthReportData;
  targets: ProductionPlatformTargets;
  ctx: PerformanceContext;
  logRows: PerfDailyLogNoteRow[];
}): ProductionPerformanceData {
  const {
    selectedMonth,
    monthLabel,
    endDate,
    totalDays,
    availableMonths,
    monthReport,
    targets,
    ctx,
    logRows,
  } = options;
  const alignedMonthlyTargets = resolveAlignedMonthlyTargets(targets.monthly, monthReport.target);
  const alignedTargets: ProductionPlatformTargets = {
    ...targets,
    monthly: alignedMonthlyTargets,
  };
  const shiftRows = buildPerformanceShiftRows(
    ctx.shiftMap,
    monthReport.dailyRows,
    alignedTargets.shift.pitBcmTarget
  );
  const dailyRows = buildPerformanceDailyRows(
    monthReport.dailyRows,
    ctx.dailyDelayHours,
    alignedTargets.daily.pitBcmTarget
  );
  const weeklyRows = buildPerformanceWeeklyRows(
    selectedMonth,
    totalDays,
    dailyRows,
    alignedTargets.weekly.pitBcmTarget
  );
  const { delayGroups, totalCombinedDelayHours } = buildCombinedDelayGroups(
    ctx.delayGroupMap,
    monthReport.totals
  );
  const monthlyRow = buildMonthlyPerformanceRow(
    selectedMonth,
    monthLabel,
    monthReport.totals,
    alignedMonthlyTargets,
    totalCombinedDelayHours
  );
  const foremanSummary = buildForemanSummary({
    endDate,
    monthLabel,
    totals: monthReport.totals,
    monthlyTargets: alignedMonthlyTargets,
    monthlyRow,
    delayGroups,
    totalCombinedDelayHours,
    logRows,
  });
  return {
    selectedMonth,
    monthLabel,
    availableMonths,
    targets: alignedTargets,
    shiftRows,
    dailyRows,
    weeklyRows,
    monthlyRows: [monthlyRow],
    delayGroups,
    foremanSummary,
  };
}

/**
 * Aggregates Shift, Daily, Weekly, Monthly production performance vs targets,
 * Combined Delays across Production/Engineering/Natural/Non-Site groups, and Foreman Report summary.
 */
export async function getProductionPerformanceData(
  monthStr?: string,
  deptId?: string
): Promise<ProductionPerformanceData> {
  const availableMonths = buildAvailableMonths();
  const selectedMonth = resolveSelectedMonth(monthStr, availableMonths[0]!.value);
  const { startDate, endDate, totalDays, monthLabel } = getMonthDateBounds(selectedMonth);

  const supabase = await createServerSupabaseClient();
  const [monthReport, targets, hourlyRes, excavatorRes, dozerRes, opsRes, logsRes] =
    await fetchPerformanceSources(supabase, selectedMonth, deptId, startDate, endDate);

  const ctx = populatePerformanceContext({
    hourlyRows: (hourlyRes.data ?? []) as unknown as PerfHourlyLoadRow[],
    excavatorRows: (excavatorRes.data ?? []) as unknown as PerfExcavatorRow[],
    dozerRows: (dozerRes.data ?? []) as unknown as PerfDozerRollRow[],
    opRows: (opsRes.data ?? []) as unknown as PerfMachineOpRow[],
  });

  return assemblePerformanceData({
    selectedMonth,
    monthLabel,
    endDate,
    totalDays,
    availableMonths,
    monthReport,
    targets,
    ctx,
    logRows: (logsRes.data ?? []) as unknown as PerfDailyLogNoteRow[],
  });
}
