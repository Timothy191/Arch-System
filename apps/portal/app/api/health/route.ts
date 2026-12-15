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

// eslint-disable-next-line no-restricted-imports
import { type HealthCheckResponse, healthCheckResponseSchema } from '@repo/contract';
import { logger } from '@repo/logger/server';
import { connection, NextResponse } from 'next/server';
import { type DeployCheckState, readDeployBuildMeta } from '@/lib/observability/deploy-health';
import {
  probeFuxaEndpoint,
  probeRedis,
  probeSupabase,
  resolveFuxaUrl,
  resolveOverallStatus,
  type ServiceProbeResult,
} from '@/lib/observability/health-probes';

const HTTP_STATUS_OK = 200;
const HTTP_STATUS_SERVICE_UNAVAILABLE = 503;
const PROBE_TIMEOUT_MS = 3000;

async function withProbeTimeout(
  probePromise: Promise<ServiceProbeResult>,
  unhealthyOnTimeout: boolean
): Promise<{ result: ServiceProbeResult; timedOut: boolean }> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<{ result: ServiceProbeResult; timedOut: boolean }>(
    (resolve) => {
      timer = setTimeout(() => {
        resolve({
          timedOut: true,
          result: {
            status: unhealthyOnTimeout ? 'unhealthy' : 'degraded',
            latencyMs: PROBE_TIMEOUT_MS,
            error: 'Health probe timed out',
          },
        });
      }, PROBE_TIMEOUT_MS);
    }
  );

  try {
    return await Promise.race([
      probePromise.then((result) => ({ result, timedOut: false })),
      timeoutPromise,
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function toCheckState(status: ServiceProbeResult['status'], timedOut: boolean): DeployCheckState {
  if (timedOut) return 'timeout';
  return status === 'healthy' ? 'ok' : 'fail';
}

export async function GET() {
  try {
    await connection();
  } catch {
    // Unit tests invoke GET() outside Next.js request async storage
  }
  try {
    return await executeHealthProbe();
  } catch (err) {
    logger.error({ err }, 'Health route failed unexpectedly');
    return NextResponse.json(
      { status: 'unhealthy', timestamp: new Date().toISOString(), latencyMs: 0 },
      { status: HTTP_STATUS_SERVICE_UNAVAILABLE }
    );
  }
}

function buildHealthResponseBody(options: {
  overallStatus: HealthCheckResponse['status'];
  totalLatencyMs: number;
  supabaseOutcome: { result: ServiceProbeResult; timedOut: boolean };
  redisOutcome: { result: ServiceProbeResult; timedOut: boolean };
  fuxaResult: ServiceProbeResult;
}) {
  const { overallStatus, totalLatencyMs, supabaseOutcome, redisOutcome, fuxaResult } = options;
  const supabaseResult = supabaseOutcome.result;
  const redisResult = redisOutcome.result;
  const responsePayload: HealthCheckResponse = {
    status: overallStatus,
    timestamp: new Date().toISOString(),
    latencyMs: totalLatencyMs,
    services: {
      supabase: supabaseResult,
      redis: {
        status: redisResult.status,
        latencyMs: redisResult.latencyMs,
        ...(redisResult.error ? { error: redisResult.error } : {}),
      },
      fuxa: fuxaResult,
    },
  };
  const parsed = healthCheckResponseSchema.safeParse(responsePayload);
  const validatedPayload = parsed.success ? parsed.data : responsePayload;
  const { gitSha, builtAt } = readDeployBuildMeta();

  return {
    ...validatedPayload,
    checks: {
      supabase: toCheckState(supabaseResult.status, supabaseOutcome.timedOut),
      redis: toCheckState(redisResult.status, redisOutcome.timedOut),
    },
    gitSha,
    builtAt,
    services: {
      ...validatedPayload.services,
      redis: {
        ...validatedPayload.services.redis,
        mode: (redisResult as { mode?: string }).mode ?? 'tcp',
      },
    },
  };
}

async function executeHealthProbe() {
  const startedAt = Date.now();
  const fuxaUrl = resolveFuxaUrl();

  const [supabaseOutcome, redisOutcome, fuxaProbeResult] = await Promise.all([
    withProbeTimeout(probeSupabase(), true),
    withProbeTimeout(probeRedis(), false),
    fuxaUrl ? probeFuxaEndpoint(fuxaUrl) : Promise.resolve(null),
  ]);
  const fuxaResult: ServiceProbeResult = fuxaProbeResult ?? {
    status: 'degraded',
    latencyMs: 0,
    error: 'FUXA_URL is not configured',
  };

  const totalLatencyMs = Date.now() - startedAt;
  const overallStatus = resolveOverallStatus([
    supabaseOutcome.result.status,
    redisOutcome.result.status,
    fuxaUrl ? fuxaResult.status : null,
  ]);
  const responseBody = buildHealthResponseBody({
    overallStatus,
    totalLatencyMs,
    supabaseOutcome,
    redisOutcome,
    fuxaResult,
  });

  const httpStatus =
    overallStatus === 'unhealthy' ? HTTP_STATUS_SERVICE_UNAVAILABLE : HTTP_STATUS_OK;
  const serverTiming = [
    `supabase;dur=${supabaseOutcome.result.latencyMs}`,
    `redis;dur=${redisOutcome.result.latencyMs}`,
    `fuxa;dur=${fuxaResult.latencyMs}`,
    `total;dur=${totalLatencyMs}`,
  ].join(', ');

  return NextResponse.json(responseBody, {
    status: httpStatus,
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      'Server-Timing': serverTiming,
    },
  });
}
