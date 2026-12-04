/**
 * @jest-environment node
 */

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
  collectRealLayerRuntimeSnapshot,
  type RealLayerRuntimeSnapshot,
} from '@/lib/observability/metrics';
import {
  clearObservabilityMetrics,
  recordDbQuery,
  recordJobExecution,
} from '@/lib/observability/simple-metrics';
import { GET } from './route';

// Mock @repo/redis stats
jest.mock('@repo/redis', () => ({
  getCacheStats: jest.fn().mockResolvedValue({
    hits: 40,
    misses: 10,
    l1Hits: 25,
    l2Hits: 15,
    redisErrors: 0,
    avgLatencyMs: 4.5,
    p95LatencyMs: 12.2,
  }),
}));

describe('GET /api/metrics', () => {
  beforeEach(() => {
    clearObservabilityMetrics();
  });

  it('returns cache, job, and query metrics in Prometheus text format', async () => {
    // Record mock Inngest job execution
    recordJobExecution('test-job', 150.5, true);
    recordJobExecution('test-job', 200, false);

    // Record mock DB query execution
    recordDbQuery('machines', 'SELECT', 45.2, true);
    recordDbQuery('machines', 'SELECT', 80, false);

    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/plain');

    const text = await res.text();

    // 1. Verify cache metrics
    expect(text).toContain('portal_cache_hits_total{source="l1"} 25');
    expect(text).toContain('portal_cache_hits_total{source="l2"} 15');
    expect(text).toContain('portal_cache_misses_total 10');
    expect(text).toContain('portal_cache_latency_ms{metric="avg"} 4.5');
    expect(text).toContain('portal_cache_latency_ms{metric="p95"} 12.2');

    // 2. Verify Inngest job metrics
    expect(text).toContain('portal_inngest_job_executions_total{job_id="test-job"} 2');
    expect(text).toContain('portal_inngest_job_errors_total{job_id="test-job"} 1');
    expect(text).toContain('portal_inngest_job_duration_ms_total{job_id="test-job"} 350.5');

    // 3. Verify DB query metrics
    expect(text).toContain(
      'portal_db_query_executions_total{table="machines",operation="SELECT"} 2'
    );
    expect(text).toContain('portal_db_query_errors_total{table="machines",operation="SELECT"} 1');
    expect(text).toContain(
      'portal_db_query_duration_ms_total{table="machines",operation="SELECT"} 125.2'
    );

    // 4. Verify unified Control Room & Node 24 real-layer runtime metrics + Server-Timing header
    const snapshot: RealLayerRuntimeSnapshot = collectRealLayerRuntimeSnapshot();
    expect(snapshot.v8HeapUsedBytes).toBeGreaterThan(0);
    expect(text).toContain('node_event_loop_utilization_ratio');
    expect(text).toContain('node_event_loop_delay_ms{quantile="p95"}');
    expect(text).toContain('node_v8_heap_used_bytes');
    expect(text).toContain('control_room_shift_closeout_duration_seconds');
    expect(res.headers.get('Server-Timing')).toContain('cache;dur=4.5');
  });

  it('enforces METRICS_SCRAPE_TOKEN when configured', async () => {
    const prev = process.env.METRICS_SCRAPE_TOKEN;
    process.env.METRICS_SCRAPE_TOKEN = 'secret-scrape-token-123';
    try {
      const unauthorizedRes = await GET(new Request('http://localhost:3000/api/metrics'));
      expect(unauthorizedRes.status).toBe(401);

      const authorizedRes = await GET(
        new Request('http://localhost:3000/api/metrics', {
          headers: { Authorization: 'Bearer secret-scrape-token-123' },
        })
      );
      expect(authorizedRes.status).toBe(200);
    } finally {
      if (prev === undefined) {
        delete process.env.METRICS_SCRAPE_TOKEN;
      } else {
        process.env.METRICS_SCRAPE_TOKEN = prev;
      }
    }
  });
});
