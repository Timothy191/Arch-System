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
 * /api/observability/client-metrics:
 *   post:
 *     summary: Ingest browser telemetry
 *     description: Receives batched client-side metrics (trackClientMetric) and Web Vitals from browsers, records them into Prometheus, and always returns 204 on accepted payloads. Unauthenticated by design (login page emits metrics pre-auth); guarded by IP rate limiting and strict payload caps.
 *     tags:
 *       - Observability
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               metrics:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     name: { type: string }
 *                     duration: { type: number }
 *                     value: { type: number }
 *                     timestamp: { type: number }
 *               vitals:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     name: { type: string }
 *                     value: { type: number }
 *                     rating: { type: string }
 *                     timestamp: { type: number }
 *     responses:
 *       204:
 *         description: Metrics accepted
 *       400:
 *         description: Malformed JSON body
 *       429:
 *         description: Rate limit exceeded
 */

import { logger } from '@repo/logger/server';
import { type NextRequest, NextResponse } from 'next/server';
import { withRateLimit } from '@/lib/api/rate-limit-middleware';
import { logError } from '@/lib/errors/error-logger';
import { recordClientOperationMetric } from '@/lib/observability/metrics';

const HTTP_NO_CONTENT = 204;
const HTTP_BAD_REQUEST = 400;
const MAX_METRICS_PER_BATCH = 200;
const MAX_VITALS_PER_BATCH = 50;
const MAX_NAME_LENGTH = 100;
const LABEL_NAME_MAX = 64;

interface ClientMetricPayload {
  name?: unknown;
  duration?: unknown;
  value?: unknown;
  timestamp?: unknown;
}

interface ClientVitalPayload {
  name?: unknown;
  value?: unknown;
  rating?: unknown;
  timestamp?: unknown;
}

interface ClientMetricsBody {
  metrics?: unknown;
  vitals?: unknown;
}

/**
 * Sanitize a client-supplied metric name into a low-cardinality Prometheus
 * label value: lowercase, restricted charset, bounded length.
 */
function toLabelName(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_.:-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, LABEL_NAME_MAX);
  return cleaned.length > 0 ? cleaned : 'unknown';
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function readMetricDurationMs(metric: ClientMetricPayload): number | null {
  // trackClientMetric records `duration` (ms) and mirrors it into `value`.
  if (isFiniteNumber(metric.duration) && metric.duration >= 0) {
    return metric.duration;
  }
  if (isFiniteNumber(metric.value) && metric.value >= 0) {
    return metric.value;
  }
  return null;
}

function sanitizeMetrics(input: unknown): Array<{ name: string; durationMs: number }> {
  if (!Array.isArray(input)) return [];
  const out: Array<{ name: string; durationMs: number }> = [];
  for (const item of input.slice(0, MAX_METRICS_PER_BATCH)) {
    if (!item || typeof item !== 'object') continue;
    const metric = item as ClientMetricPayload;
    if (typeof metric.name !== 'string' || metric.name.length === 0) continue;
    if (metric.name.length > MAX_NAME_LENGTH) continue;
    const durationMs = readMetricDurationMs(metric);
    if (durationMs === null) continue;
    out.push({ name: toLabelName(metric.name), durationMs });
  }
  return out;
}

function sanitizeVitals(input: unknown): Array<{ name: string; valueMs: number }> {
  if (!Array.isArray(input)) return [];
  const out: Array<{ name: string; valueMs: number }> = [];
  for (const item of input.slice(0, MAX_VITALS_PER_BATCH)) {
    if (!item || typeof item !== 'object') continue;
    const vital = item as ClientVitalPayload;
    if (typeof vital.name !== 'string' || vital.name.length === 0) continue;
    if (vital.name.length > MAX_NAME_LENGTH) continue;
    if (!isFiniteNumber(vital.value) || vital.value < 0) continue;
    out.push({ name: toLabelName(`vital_${vital.name}`), valueMs: vital.value });
  }
  return out;
}

async function handler(request: NextRequest): Promise<NextResponse> {
  let body: ClientMetricsBody;
  try {
    body = (await request.json()) as ClientMetricsBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: HTTP_BAD_REQUEST });
  }

  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: HTTP_BAD_REQUEST });
  }

  const metrics = sanitizeMetrics(body.metrics);
  const vitals = sanitizeVitals(body.vitals);

  for (const metric of metrics) {
    recordClientOperationMetric(metric.name, metric.durationMs);
  }
  for (const vital of vitals) {
    recordClientOperationMetric(vital.name, vital.valueMs);
  }

  return new NextResponse(null, { status: HTTP_NO_CONTENT });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    return await withRateLimit(request, () => handler(request), {
      customLimit: { windowMs: 60_000, maxRequests: 60 },
    });
  } catch (error: unknown) {
    logError(error, { context: 'client_metrics_ingest' });
    logger.error(
      {
        event: 'client_metrics_ingest_failed',
        err: error instanceof Error ? error.message : String(error),
      },
      'Client metrics ingest failed'
    );
    // Telemetry must never surface errors to the browser — acknowledge anyway.
    return new NextResponse(null, { status: HTTP_NO_CONTENT });
  }
}
