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

import { clearClientMetrics, getClientMetrics } from '@repo/shared/hooks';

export { trackClientMetric } from '@repo/shared/hooks';

const FLUSH_INTERVAL_MS = 30_000;
const MAX_VITALS_PER_FLUSH = 50;
const WEB_VITALS_KEYS = ['wv:LCP', 'wv:CLS', 'wv:FCP', 'wv:TTFB', 'wv:INP'] as const;
const INGEST_URL = '/api/observability/client-metrics';

interface WebVitalEntry {
  value: number;
  rating: string;
  timestamp: number;
}

interface PendingVital {
  name: string;
  value: number;
  rating: string;
  timestamp: number;
}

// Highest sessionStorage timestamp already shipped per vitals key, so repeat
// flushes only send new entries.
const lastSentVitalAt = new Map<string, number>();

interface VitalBatch {
  vitals: PendingVital[];
  // key -> highest timestamp included, committed only after a successful POST
  marks: Map<string, number>;
}

function isFreshVital(entry: unknown, lastSent: number): entry is WebVitalEntry {
  if (!entry || typeof entry !== 'object') return false;
  const vital = entry as WebVitalEntry;
  return (
    typeof vital.timestamp === 'number' &&
    vital.timestamp > lastSent &&
    typeof vital.value === 'number'
  );
}

function toPendingVital(key: string, entry: WebVitalEntry): PendingVital {
  return {
    name: key.slice(3),
    value: entry.value,
    rating: typeof entry.rating === 'string' ? entry.rating : 'unknown',
    timestamp: entry.timestamp,
  };
}

function collectVitalsForKey(key: string, batch: VitalBatch): void {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return;
    const entries: unknown = JSON.parse(raw);
    if (!Array.isArray(entries)) return;
    const lastSent = lastSentVitalAt.get(key) ?? 0;
    const fresh = entries.filter((entry): entry is WebVitalEntry => isFreshVital(entry, lastSent));
    if (fresh.length === 0) return;
    batch.marks.set(key, Math.max(...fresh.map((entry) => entry.timestamp)));
    const tail = fresh.slice(-MAX_VITALS_PER_FLUSH);
    batch.vitals.push(...tail.map((entry) => toPendingVital(key, entry)));
  } catch {
    // sessionStorage unavailable or malformed — skip this key
  }
}

function collectWebVitals(): VitalBatch {
  const batch: VitalBatch = { vitals: [], marks: new Map() };
  for (const key of WEB_VITALS_KEYS) {
    collectVitalsForKey(key, batch);
  }
  return batch;
}

/**
 * Drain the shared client-metric buffer plus unsent Web Vitals to the ingest
 * endpoint. Safe to call from visibilitychange/pagehide via keepalive fetch.
 */
export async function flushClientTelemetry(): Promise<void> {
  if (typeof window === 'undefined') return;

  const metrics = getClientMetrics();
  const { vitals, marks } = collectWebVitals();
  if (metrics.length === 0 && vitals.length === 0) return;

  try {
    const response = await fetch(INGEST_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ metrics, vitals }),
      keepalive: true,
    });
    if (response.ok) {
      clearClientMetrics();
      for (const [key, timestamp] of marks) {
        lastSentVitalAt.set(key, timestamp);
      }
    }
  } catch {
    // Telemetry must never break the app — drop the batch on network failure.
    clearClientMetrics();
  }
}

/**
 * Install periodic + lifecycle flush triggers. Returns a cleanup function.
 * Intended to be mounted once near the root client boundary.
 */
export function installClientTelemetryFlusher(): () => void {
  if (typeof window === 'undefined') return () => undefined;

  const interval = window.setInterval(() => {
    void flushClientTelemetry();
  }, FLUSH_INTERVAL_MS);

  const onHide = () => {
    void flushClientTelemetry();
  };
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', onHide);

  return () => {
    window.clearInterval(interval);
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('pagehide', onHide);
  };
}
