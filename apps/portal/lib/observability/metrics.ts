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

import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import v8 from 'node:v8';
import { getCacheStats } from '@repo/redis';
import promClient from 'prom-client';

const NANOSECONDS_PER_MILLISECOND = 1_000_000;
const EVENT_LOOP_RESOLUTION_MS = 10;
const ROUNDING_FACTOR = 100;

const eventLoopHistogram = monitorEventLoopDelay({ resolution: EVENT_LOOP_RESOLUTION_MS });
eventLoopHistogram.enable();

export interface RealLayerRuntimeSnapshot {
  readonly eventLoopUtilization: number;
  readonly eventLoopDelayP50Ms: number;
  readonly eventLoopDelayP95Ms: number;
  readonly eventLoopDelayP99Ms: number;
  readonly v8HeapUsedBytes: number;
  readonly v8HeapLimitBytes: number;
}

export function collectRealLayerRuntimeSnapshot(): RealLayerRuntimeSnapshot {
  const elu = performance.eventLoopUtilization();
  const heap = v8.getHeapStatistics();
  const toMs = (ns: number): number =>
    Number.isFinite(ns) && ns > 0
      ? Math.round((ns / NANOSECONDS_PER_MILLISECOND) * ROUNDING_FACTOR) / ROUNDING_FACTOR
      : 0;

  return {
    eventLoopUtilization: Math.round(elu.utilization * 10000) / 10000,
    eventLoopDelayP50Ms: toMs(eventLoopHistogram.percentile(50)),
    eventLoopDelayP95Ms: toMs(eventLoopHistogram.percentile(95)),
    eventLoopDelayP99Ms: toMs(eventLoopHistogram.percentile(99)),
    v8HeapUsedBytes: heap.used_heap_size,
    v8HeapLimitBytes: heap.heap_size_limit,
  };
}

// AGENT-TRACE: Performance metrics for Control Room operations
// Uses prom-client for Prometheus-compatible metrics

// Create a Registry with default metrics
const register = new promClient.Registry();

// Add default metrics (CPU, memory, etc.)
promClient.collectDefaultMetrics({ register });

// AGENT-TRACE: Shift closeout metrics
const shiftCloseoutDuration = new promClient.Histogram({
  name: 'control_room_shift_closeout_duration_seconds',
  help: 'Duration of shift closeout operations in seconds',
  labelNames: ['department_id', 'shift_type', 'success'],
  buckets: [0.5, 1, 2, 5, 10, 30, 60], // Buckets for 0.5s, 1s, 2s, 5s, 10s, 30s, 60s
});

const shiftCloseoutTotal = new promClient.Counter({
  name: 'control_room_shift_closeout_total',
  help: 'Total number of shift closeout attempts',
  labelNames: ['department_id', 'shift_type', 'success'],
});

const shiftCloseoutValidationErrors = new promClient.Counter({
  name: 'control_room_shift_closeout_validation_errors_total',
  help: 'Total number of validation errors during shift closeout',
  labelNames: ['department_id', 'error_type'],
});

// AGENT-TRACE: Machine status update metrics
const machineStatusUpdateDuration = new promClient.Histogram({
  name: 'control_room_machine_status_update_duration_seconds',
  help: 'Duration of machine status update operations in seconds',
  labelNames: ['machine_id', 'operation_type'],
  buckets: [0.1, 0.5, 1, 2, 5, 10],
});

const machineStatusUpdateTotal = new promClient.Counter({
  name: 'control_room_machine_status_update_total',
  help: 'Total number of machine status update operations',
  labelNames: ['machine_id', 'operation_type', 'success'],
});

// AGENT-TRACE: SCADA metrics
const scadaPanelLoadDuration = new promClient.Histogram({
  name: 'control_room_scada_panel_load_duration_seconds',
  help: 'Duration of SCADA panel load operations in seconds',
  labelNames: ['panel_type'], // machine_list or scada_dashboard
  buckets: [0.5, 1, 2, 5, 10, 15, 30],
});

const scadaFetchMachineDuration = new promClient.Histogram({
  name: 'control_room_scada_fetch_machines_duration_seconds',
  help: 'Duration of SCADA machine fetch operations in seconds',
  labelNames: ['department_id'],
  buckets: [0.1, 0.5, 1, 2, 5, 10],
});

const scadaConnectionStatus = new promClient.Gauge({
  name: 'control_room_scada_connection_status',
  help: 'SCADA connection status (1 = connected, 0 = disconnected)',
  labelNames: ['fuxa_url'],
});

// AGENT-TRACE: Alert panel metrics
const alertPanelLoadDuration = new promClient.Histogram({
  name: 'control_room_alert_panel_load_duration_seconds',
  help: 'Duration of alert panel load operations in seconds',
  labelNames: ['department_id'],
  buckets: [0.1, 0.5, 1, 2, 5, 10],
});

const alertCount = new promClient.Gauge({
  name: 'control_room_active_alerts',
  help: 'Number of active (unacknowledged) alerts',
  labelNames: ['department_id', 'severity'],
});

// AGENT-TRACE: Hourly loads metrics
const hourlyLoadsUpdateDuration = new promClient.Histogram({
  name: 'control_room_hourly_loads_update_duration_seconds',
  help: 'Duration of hourly loads update operations in seconds',
  labelNames: ['department_id', 'update_type'], // increment or direct_edit
  buckets: [0.1, 0.5, 1, 2, 5],
});

const hourlyLoadsUpdateTotal = new promClient.Counter({
  name: 'control_room_hourly_loads_update_total',
  help: 'Total number of hourly loads update operations',
  labelNames: ['department_id', 'update_type'],
});

// AGENT-TRACE: API response time metrics
const apiResponseTime = new promClient.Histogram({
  name: 'control_room_api_response_time_seconds',
  help: 'API response time in seconds',
  labelNames: ['endpoint', 'method', 'status_code'],
  buckets: [0.1, 0.5, 1, 2, 5, 10, 30],
});

const apiTotalRequests = new promClient.Counter({
  name: 'control_room_api_requests_total',
  help: 'Total number of API requests',
  labelNames: ['endpoint', 'method', 'status_code'],
});

// AGENT-TRACE: Data integrity metrics
const dataIntegrityScore = new promClient.Gauge({
  name: 'control_room_data_integrity_score',
  help: 'Data integrity score (0-100)',
  labelNames: ['department_id'],
});

const orphanedRecordsCount = new promClient.Gauge({
  name: 'control_room_orphaned_records_count',
  help: 'Number of orphaned records detected',
  labelNames: ['table_name', 'issue_type'],
});

const shiftCompletenessRate = new promClient.Gauge({
  name: 'control_room_shift_completeness_rate',
  help: 'Shift completeness rate (percentage)',
  labelNames: ['department_id', 'shift_type'],
});

// AGENT-TRACE: Register all metrics
register.registerMetric(shiftCloseoutDuration);
register.registerMetric(shiftCloseoutTotal);
register.registerMetric(shiftCloseoutValidationErrors);
register.registerMetric(machineStatusUpdateDuration);
register.registerMetric(machineStatusUpdateTotal);
register.registerMetric(scadaPanelLoadDuration);
register.registerMetric(scadaFetchMachineDuration);
register.registerMetric(scadaConnectionStatus);
register.registerMetric(alertPanelLoadDuration);
register.registerMetric(alertCount);
register.registerMetric(hourlyLoadsUpdateDuration);
register.registerMetric(hourlyLoadsUpdateTotal);
register.registerMetric(apiResponseTime);
register.registerMetric(apiTotalRequests);
register.registerMetric(dataIntegrityScore);
register.registerMetric(orphanedRecordsCount);
register.registerMetric(shiftCompletenessRate);

/**
 * Get metrics in Prometheus format
 */
// AGENT-TRACE: Redis L1/L2 & X-Fetch metrics
const xFetchTriggersTotal = new promClient.Counter({
  name: 'redis_cache_xfetch_triggers_total',
  help: 'Total number of X-Fetch probabilistic early expirations triggered',
});

const xFetchLatency = new promClient.Histogram({
  name: 'redis_cache_xfetch_latency_ms',
  help: 'Latency of X-Fetch probabilistic early expirations',
  buckets: [1, 5, 10, 50, 100],
});

const redisCacheHitsTotal = new promClient.Counter({
  name: 'redis_cache_hits_total',
  help: 'Cumulative Redis/L1 cache hits by tier',
  labelNames: ['tier'],
});

const redisCacheMissesTotal = new promClient.Counter({
  name: 'redis_cache_misses_total',
  help: 'Cumulative Redis/L1 cache misses',
});

const redisCacheErrorsTotal = new promClient.Counter({
  name: 'redis_cache_errors_total',
  help: 'Cumulative Redis cache errors',
});

const redisCacheLatencyGauge = new promClient.Gauge({
  name: 'redis_cache_latency_ms',
  help: 'Redis/L1 cache latency in milliseconds (avg and p95)',
  labelNames: ['quantile'],
});

const nodeEventLoopUtilizationGauge = new promClient.Gauge({
  name: 'node_event_loop_utilization_ratio',
  help: 'Node.js 24 event loop utilization ratio (0.0 to 1.0)',
});

const nodeEventLoopDelayGauge = new promClient.Gauge({
  name: 'node_event_loop_delay_ms',
  help: 'Node.js 24 event loop delay in milliseconds by percentile',
  labelNames: ['quantile'],
});

const nodeV8HeapUsedGauge = new promClient.Gauge({
  name: 'node_v8_heap_used_bytes',
  help: 'Node.js V8 used heap size in bytes',
});

// AGENT-TRACE: Browser-reported client telemetry (trackClientMetric + Web Vitals)
const clientOperationDuration = new promClient.Histogram({
  name: 'portal_client_operation_duration_seconds',
  help: 'Duration of client-side operations and web vitals reported by browsers',
  labelNames: ['name'],
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
});

const clientMetricsReceivedTotal = new promClient.Counter({
  name: 'portal_client_metrics_received_total',
  help: 'Total client telemetry observations received by the ingest endpoint',
  labelNames: ['name'],
});

register.registerMetric(xFetchTriggersTotal);
register.registerMetric(xFetchLatency);
register.registerMetric(redisCacheHitsTotal);
register.registerMetric(redisCacheMissesTotal);
register.registerMetric(redisCacheErrorsTotal);
register.registerMetric(redisCacheLatencyGauge);
register.registerMetric(nodeEventLoopUtilizationGauge);
register.registerMetric(nodeEventLoopDelayGauge);
register.registerMetric(nodeV8HeapUsedGauge);
register.registerMetric(clientOperationDuration);
register.registerMetric(clientMetricsReceivedTotal);

/**
 * Record one browser-reported client metric. `name` must already be sanitized
 * to a low-cardinality Prometheus label value.
 */
export function recordClientOperationMetric(name: string, durationMs: number): void {
  const seconds = durationMs / 1000;
  if (!Number.isFinite(seconds) || seconds < 0) return;
  clientOperationDuration.observe({ name }, seconds);
  clientMetricsReceivedTotal.inc({ name });
}

type CacheStatsSnapshot = Awaited<ReturnType<typeof getCacheStats>>;

function applyRuntimeSnapshotGauges(snapshot: RealLayerRuntimeSnapshot): void {
  nodeEventLoopUtilizationGauge.set(snapshot.eventLoopUtilization);
  nodeEventLoopDelayGauge.set({ quantile: 'p50' }, snapshot.eventLoopDelayP50Ms);
  nodeEventLoopDelayGauge.set({ quantile: 'p95' }, snapshot.eventLoopDelayP95Ms);
  nodeEventLoopDelayGauge.set({ quantile: 'p99' }, snapshot.eventLoopDelayP99Ms);
  nodeV8HeapUsedGauge.set(snapshot.v8HeapUsedBytes);
}

function applyCacheCounters(stats: CacheStatsSnapshot): void {
  xFetchTriggersTotal.reset();
  xFetchTriggersTotal.inc(stats.xFetchTriggers || 0);
  redisCacheHitsTotal.reset();
  redisCacheHitsTotal.inc({ tier: 'l1' }, stats.l1Hits || 0);
  redisCacheHitsTotal.inc({ tier: 'l2' }, stats.l2Hits || 0);
  redisCacheMissesTotal.reset();
  redisCacheMissesTotal.inc(stats.misses || 0);
  redisCacheErrorsTotal.reset();
  redisCacheErrorsTotal.inc(stats.redisErrors || 0);
}

function applyCacheLatency(stats: CacheStatsSnapshot): void {
  redisCacheLatencyGauge.set({ quantile: 'avg' }, stats.avgLatencyMs || 0);
  redisCacheLatencyGauge.set({ quantile: 'p95' }, stats.p95LatencyMs || 0);
}

export async function getMetrics(): Promise<string> {
  try {
    applyRuntimeSnapshotGauges(collectRealLayerRuntimeSnapshot());
    const stats = await getCacheStats();
    applyCacheCounters(stats);
    applyCacheLatency(stats);
  } catch {
    // Ignore error
  }

  return await register.metrics();
}
