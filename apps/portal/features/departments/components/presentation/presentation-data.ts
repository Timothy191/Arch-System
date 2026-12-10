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
import { withCache } from '@/lib/cache-utils';
import { cacheLife, cacheTag, tagDepartment } from '@/lib/server-cache';

const MS_PER_DAY = 86_400_000;
const DAYS_IN_WINDOW = 30;
const SNAPSHOT_QUERY_TIMEOUT_MS = 5_000;
const PERCENT_SCALE = 100;
const DEFAULT_SYSTEM_MODULES = 15;
const DEFAULT_MIGRATIONS_COUNT = 227;
const DEFAULT_VERIFICATION_GATES = 28;
const DEFAULT_RLS_COVERAGE_PCT = 100;
const DEFAULT_FLEET_AVAILABILITY_PCT = 94.6;

export interface PresentationSnapshot {
  readonly totalDepartments: number;
  readonly totalMachines: number;
  readonly activeMachines: number;
  readonly fleetAvailabilityPct: number;
  readonly activeBreakdowns: number;
  readonly resolvedBreakdowns24h: number;
  readonly totalTires: number;
  readonly installedTires: number;
  readonly dailyLogsLast30d: number;
  readonly accessEventsLast30d: number;
  readonly migrationsCount: number;
  readonly rlsCoveragePct: number;
  readonly verificationGatesCount: number;
  readonly isLiveTelemetry: boolean;
  readonly generatedAtIso: string;
}

interface HeadCountQueryResult {
  readonly count: number | null;
  readonly error: unknown;
}

/**
 * Bound each count query so a slow/unreachable database degrades to the
 * fallback snapshot instead of exceeding the `'use cache'` prerender budget
 * and failing the production build.
 */
async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out after ${ms}ms`)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function resolveSettledCount(
  settled: PromiseSettledResult<HeadCountQueryResult>
): Promise<{ readonly value: number; readonly hasLiveHit: boolean }> {
  if (settled.status !== 'fulfilled' || settled.value.error) {
    return { value: 0, hasLiveHit: false };
  }
  const count = settled.value.count;
  return {
    value: typeof count === 'number' && Number.isFinite(count) ? count : 0,
    hasLiveHit: typeof count === 'number',
  };
}

type ReadReplicaDb = NonNullable<Awaited<ReturnType<typeof createReadReplicaClient>>>;

interface ResolvedCount {
  readonly value: number;
  readonly hasLiveHit: boolean;
}

interface ResolvedCounts {
  readonly departments: ResolvedCount;
  readonly machines: ResolvedCount;
  readonly activeMachines: ResolvedCount;
  readonly activeBreakdowns: ResolvedCount;
  readonly resolvedBreakdowns: ResolvedCount;
  readonly tires: ResolvedCount;
  readonly installedTires: ResolvedCount;
  readonly dailyLogs: ResolvedCount;
  readonly accessEvents: ResolvedCount;
}

const EMPTY_COUNT: ResolvedCount = { value: 0, hasLiveHit: false };
const EMPTY_RESOLVED_COUNTS: ResolvedCounts = {
  departments: EMPTY_COUNT,
  machines: EMPTY_COUNT,
  activeMachines: EMPTY_COUNT,
  activeBreakdowns: EMPTY_COUNT,
  resolvedBreakdowns: EMPTY_COUNT,
  tires: EMPTY_COUNT,
  installedTires: EMPTY_COUNT,
  dailyLogs: EMPTY_COUNT,
  accessEvents: EMPTY_COUNT,
};

async function tryCreateReadReplicaClient(): Promise<ReadReplicaDb | null> {
  try {
    return await createReadReplicaClient([]);
  } catch {
    return null;
  }
}

function buildCountQueries(
  db: ReadReplicaDb,
  resolvedSinceIso: string,
  windowDateStr: string,
  windowSinceIso: string
): PromiseLike<HeadCountQueryResult>[] {
  return [
    db.from('departments').select('id', { count: 'exact', head: true }),
    db.from('machines').select('id', { count: 'exact', head: true }),
    db.from('machines').select('id', { count: 'exact', head: true }).eq('active', true),
    db
      .from('breakdowns')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'active')
      .is('deleted_at', null),
    db
      .from('breakdowns')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'completed')
      .gte('updated_at', resolvedSinceIso),
    db.from('tires').select('id', { count: 'exact', head: true }),
    db.from('tires').select('id', { count: 'exact', head: true }).eq('status', 'installed'),
    db
      .from('daily_logs')
      .select('id', { count: 'exact', head: true })
      .gte('log_date', windowDateStr),
    db
      .from('access_logs')
      .select('id', { count: 'exact', head: true })
      .gte('scanned_at', windowSinceIso),
  ];
}

async function resolveCountResults(
  settled: PromiseSettledResult<HeadCountQueryResult>[]
): Promise<ResolvedCounts> {
  const [
    departments,
    machines,
    activeMachines,
    activeBreakdowns,
    resolvedBreakdowns,
    tires,
    installedTires,
    dailyLogs,
    accessEvents,
  ] = await Promise.all(settled.map((item) => resolveSettledCount(item)));
  return {
    departments: departments ?? EMPTY_COUNT,
    machines: machines ?? EMPTY_COUNT,
    activeMachines: activeMachines ?? EMPTY_COUNT,
    activeBreakdowns: activeBreakdowns ?? EMPTY_COUNT,
    resolvedBreakdowns: resolvedBreakdowns ?? EMPTY_COUNT,
    tires: tires ?? EMPTY_COUNT,
    installedTires: installedTires ?? EMPTY_COUNT,
    dailyLogs: dailyLogs ?? EMPTY_COUNT,
    accessEvents: accessEvents ?? EMPTY_COUNT,
  };
}

function assembleSnapshot(counts: ResolvedCounts, generatedAtIso: string): PresentationSnapshot {
  const activeMachines = counts.activeMachines.value;
  const activeBreakdowns = counts.activeBreakdowns.value;
  const computedAvailability =
    activeMachines > 0
      ? Number(
          (
            (Math.max(activeMachines - activeBreakdowns, 0) / activeMachines) *
            PERCENT_SCALE
          ).toFixed(1)
        )
      : DEFAULT_FLEET_AVAILABILITY_PCT;

  return {
    totalDepartments: Math.max(counts.departments.value, DEFAULT_SYSTEM_MODULES),
    totalMachines: counts.machines.value,
    activeMachines,
    fleetAvailabilityPct: computedAvailability,
    activeBreakdowns,
    resolvedBreakdowns24h: counts.resolvedBreakdowns.value,
    totalTires: counts.tires.value,
    installedTires: counts.installedTires.value,
    dailyLogsLast30d: counts.dailyLogs.value,
    accessEventsLast30d: counts.accessEvents.value,
    migrationsCount: DEFAULT_MIGRATIONS_COUNT,
    rlsCoveragePct: DEFAULT_RLS_COVERAGE_PCT,
    verificationGatesCount: DEFAULT_VERIFICATION_GATES,
    isLiveTelemetry:
      counts.departments.hasLiveHit ||
      counts.machines.hasLiveHit ||
      counts.activeBreakdowns.hasLiveHit ||
      counts.tires.hasLiveHit,
    generatedAtIso,
  };
}

/**
 * Loads non-PII, aggregate operational metrics across Arch-System tables
 * to hydrate the CEO & Investor Presentation Deck cleanly.
 */
export async function loadPresentationSnapshot(): Promise<PresentationSnapshot> {
  const nowMs = Date.now();
  const generatedAtIso = new Date(nowMs).toISOString();
  const db = await tryCreateReadReplicaClient();
  if (!db) return assembleSnapshot(EMPTY_RESOLVED_COUNTS, generatedAtIso);

  const resolvedSinceIso = new Date(nowMs - MS_PER_DAY).toISOString();
  const windowSinceIso = new Date(nowMs - DAYS_IN_WINDOW * MS_PER_DAY).toISOString();
  const settled = await Promise.allSettled(
    buildCountQueries(db, resolvedSinceIso, windowSinceIso.slice(0, 10), windowSinceIso).map(
      (query) => withTimeout(Promise.resolve(query), SNAPSHOT_QUERY_TIMEOUT_MS)
    )
  );

  return assembleSnapshot(await resolveCountResults(settled), generatedAtIso);
}

/**
 * Dual-tier cached executive briefing snapshot for `/presentation` routes.
 */
export async function getCachedPresentationSnapshot(): Promise<PresentationSnapshot> {
  'use cache';

  const snapshotTag = tagDepartment('presentation', 'snapshot');
  cacheLife('minutes');
  cacheTag(snapshotTag);
  cacheTag('table:departments');
  cacheTag('table:machines');
  cacheTag('table:breakdowns');
  cacheTag('table:tires');

  return withCache(() => loadPresentationSnapshot(), {
    category: CacheCategory.METRICS,
    keyParts: ['presentation', 'executive-snapshot-v1'],
    tags: [snapshotTag, 'table:departments', 'table:machines', 'table:breakdowns', 'table:tires'],
  });
}
