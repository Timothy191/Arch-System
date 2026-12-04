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

// In-memory telemetry data for background jobs and database query profiling
interface JobMetricEntry {
  count: number;
  errors: number;
  totalDurationMs: number;
  lastDurationMs: number;
}

interface DbMetricEntry {
  count: number;
  errors: number;
  totalDurationMs: number;
}

const jobMetrics = new Map<string, JobMetricEntry>();
const dbMetrics = new Map<string, DbMetricEntry>();

export function clearObservabilityMetrics(): void {
  jobMetrics.clear();
  dbMetrics.clear();
}

export function recordJobExecution(jobId: string, durationMs: number, success: boolean): void {
  const entry = jobMetrics.get(jobId) || {
    count: 0,
    errors: 0,
    totalDurationMs: 0,
    lastDurationMs: 0,
  };
  entry.count++;
  if (!success) {
    entry.errors++;
  }
  entry.totalDurationMs += durationMs;
  entry.lastDurationMs = durationMs;
  jobMetrics.set(jobId, entry);
}

export function recordDbQuery(
  tableName: string,
  operation: string,
  durationMs: number,
  success: boolean
): void {
  const key = `${tableName}:${operation}`;
  const entry = dbMetrics.get(key) || {
    count: 0,
    errors: 0,
    totalDurationMs: 0,
  };
  entry.count++;
  if (!success) {
    entry.errors++;
  }
  entry.totalDurationMs += durationMs;
  dbMetrics.set(key, entry);
}

export async function getObservabilityMetrics() {
  return {
    jobMetrics,
    dbMetrics,
  };
}
