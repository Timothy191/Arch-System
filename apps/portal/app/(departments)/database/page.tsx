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

import { getCacheStats, getRedisClient, isServerlessRedis } from '@repo/redis';
import { headers } from 'next/headers';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { DatabaseDashboardView, type RedisPanelState } from './database-dashboard-view';
import {
  evaluateDepartmentReadiness,
  fetchDatabaseTableCounts,
} from './department-database-catalog';
import DatabaseLoading from './loading';
import { fetchSupabaseClusterTelemetry } from './supabase-telemetry';

async function probeRedis(): Promise<RedisPanelState> {
  let isRedisHealthy = false;
  let redisHitRatePct = 100;
  let redisL1Hits = 0;
  let redisL2Hits = 0;
  let redisXFetchTriggers = 0;
  let redisP95LatencyMs = 0.8;
  const redisMode =
    typeof isServerlessRedis === 'function' && isServerlessRedis()
      ? 'Serverless REST'
      : 'TCP :6379';

  try {
    const redis = await getRedisClient();
    if (redis?.isOpen) {
      await redis.ping();
      isRedisHealthy = true;
    }
    if (typeof getCacheStats === 'function') {
      const stats = await getCacheStats();
      if (stats) {
        const totalLookups = (stats.hits ?? 0) + (stats.misses ?? 0);
        redisHitRatePct =
          totalLookups > 0 ? Math.round(((stats.hits ?? 0) / totalLookups) * 1000) / 10 : 100;
        redisL1Hits = stats.l1Hits ?? 0;
        redisL2Hits = stats.l2Hits ?? 0;
        redisXFetchTriggers = stats.xFetchTriggers ?? 0;
        redisP95LatencyMs = stats.p95LatencyMs ?? 0.8;
      }
    }
  } catch {
    isRedisHealthy = false;
  }

  return {
    isRedisHealthy,
    redisMode,
    redisInsightHref: null,
    redisHitRatePct,
    redisL1Hits,
    redisL2Hits,
    redisXFetchTriggers,
    redisP95LatencyMs,
  };
}

export async function DatabaseDashboardContent() {
  await connection();
  const requestHost = (await headers()).get('host') ?? '';
  const isLocalHost = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(requestHost);
  const grafanaHref =
    process.env.GRAFANA_PUBLIC_URL ?? (isLocalHost ? 'http://localhost:9091' : null);
  const grafanaLabel = process.env.GRAFANA_PUBLIC_URL ? 'Open Grafana' : 'Open Grafana (:9091)';
  const redisInsightHref = isLocalHost ? 'http://localhost:5540' : null;

  const [clusterTelemetry, tableCountsResult, redis] = await Promise.all([
    fetchSupabaseClusterTelemetry(),
    fetchDatabaseTableCounts(),
    probeRedis(),
  ]);
  const readinessSummary = evaluateDepartmentReadiness({
    rowCounts: tableCountsResult.rowCounts,
    isLiveConnected: tableCountsResult.isLiveConnected,
  });

  return (
    <DatabaseDashboardView
      readinessSummary={readinessSummary}
      rowCounts={tableCountsResult.rowCounts}
      isLiveConnected={tableCountsResult.isLiveConnected}
      totalLiveRows={tableCountsResult.totalLiveRows}
      clusterTelemetry={clusterTelemetry}
      redis={{ ...redis, redisInsightHref }}
      grafana={{ href: grafanaHref, label: grafanaLabel }}
    />
  );
}

export default function DatabaseDashboardPage() {
  return (
    <Suspense fallback={<DatabaseLoading />}>
      <DatabaseDashboardContent />
    </Suspense>
  );
}
