'use client';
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

import { useReportWebVitals } from 'next/web-vitals';
import { type MutableRefObject, useCallback, useEffect, useRef } from 'react';
import { installClientTelemetryFlusher } from '@/lib/observability/client-telemetry';
import { analyzePerformance, INPMonitor, LCPMonitor } from '@/lib/performance-analyzer';

interface Metric {
  name: string;
  value: number;
  rating: string;
  delta: number;
  id?: string;
  label?: string;
  attribution?: Record<string, unknown>;
}

function isDevAnalyzedVital(metric: Metric): boolean {
  return process.env.NODE_ENV === 'development' && (metric.name === 'LCP' || metric.name === 'INP');
}

function logBreakdownSection<B extends Record<string, number>, K extends keyof B & string>(
  section: { breakdown: B; longestSubpart: K; strategies: string[] } | undefined
): void {
  if (!section) return;
  // eslint-disable-next-line no-console
  console.log('Breakdown:', section.breakdown);
  // eslint-disable-next-line no-console
  console.log(
    `Longest subpart: ${section.longestSubpart} (${section.breakdown[section.longestSubpart]}ms)`
  );
  // eslint-disable-next-line no-console
  console.log('Optimization strategies:', section.strategies);
}

function logDevVitalAnalysis(metric: Metric): void {
  const analysis = analyzePerformance({
    lcp: metric.name === 'LCP' ? metric.value : undefined,
    inp: metric.name === 'INP' ? metric.value : undefined,
  });

  // eslint-disable-next-line no-console
  console.group(`[Web Vitals] ${metric.name} Analysis`);
  // eslint-disable-next-line no-console
  console.log(`Value: ${metric.value.toFixed(0)}ms (${metric.rating})`);
  if (metric.name === 'LCP') {
    logBreakdownSection(analysis.lcp);
  } else {
    logBreakdownSection(analysis.inp);
  }
  // eslint-disable-next-line no-console
  console.groupEnd();
}

function stampWebVitalAttribute(metric: Metric): void {
  const attrName = `data-web-vital-${metric.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
  try {
    document.body.setAttribute(attrName, String(metric.value));
  } catch {
    // Silently ignore
  }
}

interface StoredVitalEntry {
  value: number;
  rating: string;
  attribution?: Record<string, unknown>;
  timestamp: number;
}

interface PendingSessionVital {
  key: string;
  entry: StoredVitalEntry;
}

const MAX_STORED_VITALS_PER_KEY = 50;
const VITAL_FLUSH_DEBOUNCE_MS = 5_000;

function appendSessionVital(key: string, entry: StoredVitalEntry): void {
  const raw = window.sessionStorage.getItem(key);
  const entries: StoredVitalEntry[] = raw ? JSON.parse(raw) : [];
  entries.push(entry);
  if (entries.length > MAX_STORED_VITALS_PER_KEY) entries.shift();
  window.sessionStorage.setItem(key, JSON.stringify(entries));
}

function flushPendingSessionVitals(pending: PendingSessionVital[]): void {
  if (typeof window === 'undefined' || pending.length === 0) return;
  try {
    const batch = pending.splice(0);
    for (const { key, entry } of batch) {
      appendSessionVital(key, entry);
    }
  } catch {
    // sessionStorage may be full or unavailable
  }
}

interface VitalHandlerDeps {
  pendingRef: MutableRefObject<PendingSessionVital[]>;
  timerRef: MutableRefObject<ReturnType<typeof setTimeout> | null>;
  loggedIdsRef: MutableRefObject<Set<string>>;
  flush: () => void;
}

function handleWebVitalMetric(metric: Metric, deps: VitalHandlerDeps): void {
  const dedupeKey = `${metric.name}:${metric.id ?? metric.value.toFixed(0)}`;
  if (deps.loggedIdsRef.current.has(dedupeKey)) {
    return;
  }
  deps.loggedIdsRef.current.add(dedupeKey);

  // Dev-only: rich console breakdown for LCP and INP
  if (isDevAnalyzedVital(metric)) {
    logDevVitalAnalysis(metric);
    return;
  }

  // Production: stamp metric on body for scraping
  stampWebVitalAttribute(metric);

  // Buffer sessionStorage writes — flush on visibilitychange or after debounce
  deps.pendingRef.current.push({
    key: `wv:${metric.name}`,
    entry: {
      value: metric.value,
      rating: metric.rating,
      attribution: metric.attribution,
      timestamp: Date.now(),
    },
  });

  if (deps.timerRef.current) clearTimeout(deps.timerRef.current);
  deps.timerRef.current = setTimeout(deps.flush, VITAL_FLUSH_DEBOUNCE_MS);
}

/**
 * WebVitalsReporter
 *
 * Reports Core Web Vitals (LCP, CLS, FCP, TTFB, INP) in production.
 * Enhanced with real-time performance analysis and actionable insights.
 *
 * Data is collected and made available via:
 *   - `data-web-vital-*` attributes on <body> for scraping by monitoring
 *   - `sessionStorage` for single-session aggregation with experimental attribution
 *   - Console logging in development with performance breakdown
 *   - OpenTelemetry spans for production monitoring
 */
export function WebVitalsReporter() {
  // AGENT-TRACE: Accumulate metrics in a buffer and flush to sessionStorage
  // on page hide or after a debounce window — avoids writing on every metric report.
  const pendingRef = useRef<PendingSessionVital[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loggedIdsRef = useRef<Set<string>>(new Set());

  const flush = useCallback(() => {
    flushPendingSessionVitals(pendingRef.current);
  }, []);

  useEffect(() => {
    const onHidden = () => flush();
    document.addEventListener('visibilitychange', onHidden);
    return () => document.removeEventListener('visibilitychange', onHidden);
  }, [flush]);

  // AGENT-TRACE: Ship buffered client metrics + web vitals to the ingest
  // endpoint on an interval and on page hide.
  useEffect(() => installClientTelemetryFlusher(), []);

  const handleMetric = useCallback(
    (metric: Metric) => handleWebVitalMetric(metric, { pendingRef, timerRef, loggedIdsRef, flush }),
    [flush]
  );

  useReportWebVitals(handleMetric);

  return null;
}

/**
 * Real-time performance monitoring hook
 * Sets up INP and LCP observers for continuous monitoring
 */
export function usePerformanceMonitoring(options?: {
  onINPChange?: (_inp: number, _rating: string) => void;
  onLCPChange?: (_lcp: number, _rating: string) => void;
}) {
  const { onINPChange, onLCPChange } = options || {};

  // AGENT-TRACE: Fixed unreachable cleanup — monitors are now created inside
  // useEffect and their cleanup runs on unmount via the return value.
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const inpMonitor = new INPMonitor((inp) => {
      const rating = inp <= 200 ? 'good' : inp <= 500 ? 'needs-improvement' : 'poor';
      onINPChange?.(inp, rating);
    });

    const lcpMonitor = new LCPMonitor((lcp) => {
      const rating = lcp <= 2500 ? 'good' : lcp <= 4000 ? 'needs-improvement' : 'poor';
      onLCPChange?.(lcp, rating);
    });

    const startTimer = setTimeout(() => {
      inpMonitor.start();
      lcpMonitor.start();
    }, 1000);

    return () => {
      clearTimeout(startTimer);
      inpMonitor.stop();
      lcpMonitor.stop();
    };
  }, [onINPChange, onLCPChange]);
}
