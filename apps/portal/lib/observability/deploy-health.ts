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

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { getRedisClient } from '@repo/redis';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { BUILD_TIMESTAMP, GIT_COMMIT_FULL } from '@/lib/version';

export type DeployCheckState = 'ok' | 'fail' | 'timeout';

export interface DeployBuildMeta {
  gitSha: string;
  builtAt: string;
}

export interface DeployHealthPayload {
  status: 'ok' | 'fail';
  checks: {
    supabase: DeployCheckState;
    redis: DeployCheckState;
  };
  gitSha: string;
  builtAt: string;
}

const DEFAULT_TIMEOUT_MS = 3000;

function resolveFallbackBuildMeta(): DeployBuildMeta {
  const fallbackSha =
    process.env.VERCEL_GIT_COMMIT_SHA?.trim() ||
    (GIT_COMMIT_FULL && GIT_COMMIT_FULL !== 'dev' ? GIT_COMMIT_FULL : '');
  const fallbackBuiltAt = BUILD_TIMESTAMP?.trim() || '';
  return {
    gitSha: fallbackSha || 'unknown',
    builtAt: fallbackBuiltAt || 'unknown',
  };
}

export function readDeployBuildMeta(): DeployBuildMeta {
  const candidates = [
    path.join(process.cwd(), '.next', 'build-meta.json'),
    path.join(process.cwd(), 'apps', 'portal', '.next', 'build-meta.json'),
  ];

  for (const candidate of candidates) {
    try {
      if (!existsSync(candidate)) continue;
      const parsed = JSON.parse(readFileSync(candidate, 'utf8')) as {
        gitSha?: unknown;
        builtAt?: unknown;
      };
      return {
        gitSha:
          typeof parsed.gitSha === 'string' && parsed.gitSha.trim()
            ? parsed.gitSha.trim()
            : 'unknown',
        builtAt:
          typeof parsed.builtAt === 'string' && parsed.builtAt.trim()
            ? parsed.builtAt.trim()
            : 'unknown',
      };
    } catch {
      // Fall through to next candidate or fallback
    }
  }

  return resolveFallbackBuildMeta();
}

export async function withCheckTimeout(
  probe: () => Promise<boolean>,
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<DeployCheckState> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<DeployCheckState>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), timeoutMs);
  });

  const probePromise = probe()
    .then((ok): DeployCheckState => (ok ? 'ok' : 'fail'))
    .catch((): DeployCheckState => 'fail');

  try {
    return await Promise.race([probePromise, timeoutPromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export async function checkSupabaseRest(
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<DeployCheckState> {
  return withCheckTimeout(async () => {
    const supabase = await createServerSupabaseClient({ healthProbe: true });
    const { error } = await supabase.from('machines').select('id').limit(1);
    if (!error) return true;
    const msg = error.message || '';
    // RLS permission denied still proves PostgreSQL/PostgREST connectivity with valid key
    return error.code === '42501' || msg.includes('permission denied');
  }, timeoutMs);
}

export async function checkRedisPing(
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<DeployCheckState> {
  return withCheckTimeout(async () => {
    const client = await getRedisClient();
    const pong = await client.ping();
    return pong === 'PONG';
  }, timeoutMs);
}

export async function runDeployHealthChecks(
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<DeployHealthPayload> {
  const [supabase, redis] = await Promise.all([
    checkSupabaseRest(timeoutMs),
    checkRedisPing(timeoutMs),
  ]);
  const { gitSha, builtAt } = readDeployBuildMeta();
  const status: 'ok' | 'fail' = supabase === 'ok' && redis === 'ok' ? 'ok' : 'fail';

  return {
    status,
    checks: { supabase, redis },
    gitSha,
    builtAt,
  };
}
