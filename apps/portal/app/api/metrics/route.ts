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
 * @swagger
 * /api/metrics:
 *   get:
 *     summary: Prometheus Metrics
 *     description: Exposes business telemetry and error metrics for Prometheus scraping.
 */

import { timingSafeEqual } from 'node:crypto';
import { logger } from '@repo/logger/server';
import { getCacheStats } from '@repo/redis';
import { registry } from '@repo/utils/observability/metrics';
import { NextResponse } from 'next/server';
import { getMetrics as getControlRoomAndRuntimeMetrics } from '@/lib/observability/metrics';
import { getObservabilityMetrics } from '@/lib/observability/simple-metrics';

function escapeLabelValue(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('\n', '\\n');
}

function labelValue(value: string | number): string {
  return `"${escapeLabelValue(String(value))}"`;
}

const HTTP_UNAUTHORIZED = 401;
const BEARER_PREFIX_LEN = 7;

function tokensMatchConstantTime(provided: string | null, expected: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function GET(req?: Request) {
  const scrapeToken = process.env.METRICS_SCRAPE_TOKEN;
  if (scrapeToken) {
    const authHeader = req?.headers?.get('Authorization') ?? null;
    const queryToken = req?.url ? new URL(req.url).searchParams.get('token') : null;
    const token = authHeader?.startsWith('Bearer ')
      ? authHeader.substring(BEARER_PREFIX_LEN)
      : queryToken;

    if (!tokensMatchConstantTime(token, scrapeToken)) {
      return new NextResponse('Unauthorized', {
        status: HTTP_UNAUTHORIZED,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
  }

  try {
    return await buildMetricsResponse();
  } catch (err) {
    logger.error({ err }, 'Failed to build metrics response');
    return new NextResponse('Error generating metrics', {
      status: 500,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

function formatJobAndDbMetrics(
  jobMetrics: Map<string, { count: number; errors: number; totalDurationMs: number }>,
  dbMetrics: Map<string, { count: number; errors: number; totalDurationMs: number }>
): string {
  let out = `# HELP portal_inngest_job_executions_total Total number of Inngest job executions.\n# TYPE portal_inngest_job_executions_total counter\n`;
  for (const [jobId, entry] of jobMetrics.entries()) {
    out += `portal_inngest_job_executions_total{job_id=${labelValue(jobId)}} ${entry.count}\n`;
  }
  out += `\n# HELP portal_inngest_job_errors_total Total number of Inngest job execution errors.\n# TYPE portal_inngest_job_errors_total counter\n`;
  for (const [jobId, entry] of jobMetrics.entries()) {
    out += `portal_inngest_job_errors_total{job_id=${labelValue(jobId)}} ${entry.errors}\n`;
  }
  out += `\n# HELP portal_inngest_job_duration_ms_total Cumulative duration of Inngest job executions in milliseconds.\n# TYPE portal_inngest_job_duration_ms_total counter\n`;
  for (const [jobId, entry] of jobMetrics.entries()) {
    out += `portal_inngest_job_duration_ms_total{job_id=${labelValue(jobId)}} ${Math.round(entry.totalDurationMs * 100) / 100}\n`;
  }
  out += `\n# HELP portal_db_query_executions_total Total number of database query executions.\n# TYPE portal_db_query_executions_total counter\n`;
  for (const [key, entry] of dbMetrics.entries()) {
    const [tableName = '', operation = 'unknown'] = key.split(':');
    out += `portal_db_query_executions_total{table=${labelValue(tableName)},operation=${labelValue(operation)}} ${entry.count}\n`;
  }
  out += `\n# HELP portal_db_query_errors_total Total number of database query errors.\n# TYPE portal_db_query_errors_total counter\n`;
  for (const [key, entry] of dbMetrics.entries()) {
    const [tableName = '', operation = 'unknown'] = key.split(':');
    out += `portal_db_query_errors_total{table=${labelValue(tableName)},operation=${labelValue(operation)}} ${entry.errors}\n`;
  }
  out += `\n# HELP portal_db_query_duration_ms_total Cumulative duration of database queries in milliseconds.\n# TYPE portal_db_query_duration_ms_total counter\n`;
  for (const [key, entry] of dbMetrics.entries()) {
    const [tableName = '', operation = 'unknown'] = key.split(':');
    out += `portal_db_query_duration_ms_total{table=${labelValue(tableName)},operation=${labelValue(operation)}} ${Math.round(entry.totalDurationMs * 100) / 100}\n`;
  }
  return `${out}\n`;
}

async function buildMetricsResponse() {
  const [cacheStats, observability] = await Promise.all([
    getCacheStats().catch(() => ({
      hits: 0,
      misses: 0,
      l1Hits: 0,
      l2Hits: 0,
      redisErrors: 1,
      avgLatencyMs: 0,
      p95LatencyMs: 0,
      xFetchTriggers: 0,
    })),
    getObservabilityMetrics(),
  ]);
  const { jobMetrics, dbMetrics } = observability;
  let body = '';

  // 1. Cache Metrics
  body += `# HELP portal_cache_hits_total Cumulative number of cache hits.
# TYPE portal_cache_hits_total counter
portal_cache_hits_total{source="l1"} ${cacheStats.l1Hits}
portal_cache_hits_total{source="l2"} ${cacheStats.l2Hits}

# HELP portal_cache_misses_total Cumulative number of cache misses.
# TYPE portal_cache_misses_total counter
portal_cache_misses_total ${cacheStats.misses}

# HELP portal_cache_errors_total Cumulative number of Redis cache errors.
# TYPE portal_cache_errors_total counter
portal_cache_errors_total ${cacheStats.redisErrors}

# HELP portal_cache_latency_ms Average latency of cache accesses in milliseconds.
# TYPE portal_cache_latency_ms gauge
portal_cache_latency_ms{metric="avg"} ${cacheStats.avgLatencyMs}
portal_cache_latency_ms{metric="p95"} ${cacheStats.p95LatencyMs}

# HELP portal_cache_xfetch_triggers_total Cumulative X-Fetch probabilistic early expirations.
# TYPE portal_cache_xfetch_triggers_total counter
portal_cache_xfetch_triggers_total ${cacheStats.xFetchTriggers ?? 0}

`;
  // 2. Inngest Job Metrics
  body += formatJobAndDbMetrics(jobMetrics, dbMetrics);

  // 4. Prometheus Registry Metrics (@repo/utils + Control Room & Node 24 Runtime)
  const startedAt = Date.now();
  const [promMetrics, controlRoomRuntimeMetrics] = await Promise.all([
    registry.metrics(),
    getControlRoomAndRuntimeMetrics(),
  ]);
  const scrapeDurationMs = Date.now() - startedAt;
  body += `${promMetrics}\n${controlRoomRuntimeMetrics}`;

  return new NextResponse(body, {
    headers: {
      'Content-Type': 'text/plain; version=0.0.4; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'Server-Timing': `cache;dur=${cacheStats.avgLatencyMs}, scrape;dur=${scrapeDurationMs}`,
    },
  });
}
