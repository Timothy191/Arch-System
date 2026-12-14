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

/* global RequestInfo, RequestInit */

import { FetchTimeoutError } from '@repo/errors';
import { serverLogger } from '@repo/logger';
import { createServerClient } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { resolveSupabasePublicConfig } from './config';
import { normalizeSupabaseCookies } from './cookie-utils';

export { createClient, type SupabaseClient };

const SLOW_QUERY_THRESHOLD_MS = 500;
const HTTP_STATUS_UNAUTHORIZED = 401;
const HTTP_STATUS_FORBIDDEN = 403;

// A Supabase request must never block a prerender indefinitely. When the
// database is unreachable, fail fast so Next.js can degrade to a fallback
// snapshot instead of killing the page after the 60s prerender budget.
const FETCH_TIMEOUT_MS = 10_000;

export interface InstrumentedFetchOptions {
  readonly isHealthProbe?: boolean;
}

export interface ServerSupabaseClientOptions {
  readonly healthProbe?: boolean;
}

interface ExecuteInstrumentedFetchParams {
  readonly input: RequestInfo | URL;
  readonly init?: RequestInit;
  readonly isHealthProbe: boolean;
}

interface QueryOutcomeLogParams {
  readonly tableName: string;
  readonly method: string;
  readonly elapsedMs: number;
  readonly success: boolean;
  readonly statusCode: number | null;
  readonly isHealthProbe: boolean;
}

function resolveRequestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input;
  }
  if (input instanceof URL) {
    return input.toString();
  }
  return input.url;
}

function extractTableName(urlStr: string): string {
  if (!urlStr) {
    return 'unknown';
  }
  try {
    const parsedUrl = new URL(urlStr);
    const segments = parsedUrl.pathname.split('/');
    const restIndex = segments.indexOf('v1');
    if (restIndex !== -1 && segments[restIndex + 1]) {
      return segments[restIndex + 1]!.split('?')[0] || 'unknown';
    }
  } catch {
    // Ignore malformed URLs and fall back to unknown table label.
  }
  return 'unknown';
}

function logQueryOutcome(params: QueryOutcomeLogParams): void {
  const { tableName, method, elapsedMs, success, statusCode, isHealthProbe } = params;
  const roundedDurationMs = Math.round(elapsedMs);
  const logFields = {
    tableName,
    method,
    durationMs: roundedDurationMs,
    success,
  };

  const isExpectedProbeLockdown =
    isHealthProbe &&
    (statusCode === HTTP_STATUS_UNAUTHORIZED || statusCode === HTTP_STATUS_FORBIDDEN);

  if (isExpectedProbeLockdown) {
    serverLogger.debug(
      logFields,
      `Database query: ${tableName} (${method}) in ${roundedDurationMs}ms`
    );
    return;
  }

  if (elapsedMs > SLOW_QUERY_THRESHOLD_MS) {
    serverLogger.warn(
      logFields,
      `Slow database query detected: ${tableName} (${method}) took ${roundedDurationMs}ms`
    );
    return;
  }

  if (!success) {
    serverLogger.error(logFields, `Database query failed: ${tableName} (${method})`);
    return;
  }

  serverLogger.debug(
    logFields,
    `Database query: ${tableName} (${method}) in ${roundedDurationMs}ms`
  );
}

async function executeInstrumentedFetch(params: ExecuteInstrumentedFetchParams): Promise<Response> {
  const { input, init, isHealthProbe } = params;
  const start = performance.now();
  let response: Response | null = null;
  let success = false;

  // Bound every Supabase fetch so an unreachable/slow database cannot hang a
  // prerender (or request) beyond the timeout budget. `Promise.race`-style
  // timeouts in callers do not cancel the underlying fetch, so the abort
  // signal is attached directly to `fetch()` to tear down the TCP connection.
  const timeoutController = new AbortController();
  const timeoutTimer = setTimeout(() => timeoutController.abort(), FETCH_TIMEOUT_MS);
  const mergedSignal =
    init?.signal && typeof AbortSignal.any === 'function'
      ? AbortSignal.any([init.signal, timeoutController.signal])
      : timeoutController.signal;

  try {
    response = await fetch(input, { ...init, signal: mergedSignal });
    success = response.ok;
    return response;
  } catch (err) {
    // Translate a timeout-driven abort into a structured FetchTimeoutError so
    // callers (and Sentry/error boundaries) can distinguish it from other
    // network failures and degrade to a fallback snapshot. A caller-initiated
    // abort (request cancelled) must propagate unchanged instead.
    if ((err as DOMException)?.name === 'AbortError' && timeoutController.signal.aborted) {
      throw new FetchTimeoutError(`Supabase fetch timed out after ${FETCH_TIMEOUT_MS}ms`, {
        timeoutMs: FETCH_TIMEOUT_MS,
        url: resolveRequestUrl(input),
        method: init?.method ?? 'GET',
        cause: err,
        context: { isHealthProbe },
      });
    }
    throw err;
  } finally {
    clearTimeout(timeoutTimer);
    const elapsedMs = performance.now() - start;
    const urlStr = resolveRequestUrl(input);
    const method = init?.method ?? 'GET';
    const tableName = extractTableName(urlStr);

    logQueryOutcome({
      tableName,
      method,
      elapsedMs,
      success,
      statusCode: response?.status ?? null,
      isHealthProbe,
    });
  }
}

/**
 * Create an instrumented fetch wrapper for Supabase HTTP requests.
 */
export function createInstrumentedFetch(options?: InstrumentedFetchOptions) {
  const isHealthProbe = Boolean(options?.isHealthProbe);
  return async function configuredInstrumentedFetch(
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> {
    return executeInstrumentedFetch({ input, init, isHealthProbe });
  };
}

export async function instrumentedFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  return executeInstrumentedFetch({ input, init, isHealthProbe: false });
}

export async function createServerSupabaseClient(options?: ServerSupabaseClientOptions) {
  const cookieStore = await cookies();
  const { supabaseUrl, supabaseAnonKey } = resolveSupabasePublicConfig();
  const fetchImpl = options?.healthProbe
    ? createInstrumentedFetch({ isHealthProbe: true })
    : instrumentedFetch;

  return createServerClient(supabaseUrl, supabaseAnonKey, {
    global: {
      fetch: fetchImpl,
    },
    cookies: {
      getAll() {
        const all = cookieStore.getAll();
        return normalizeSupabaseCookies(all);
      },
      setAll(
        cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>
      ) {
        try {
          cookiesToSet.forEach(
            ({
              name,
              value,
              options,
            }: {
              name: string;
              value: string;
              options?: Record<string, unknown>;
            }) =>
              cookieStore.set(name, value, {
                ...options,
                maxAge: (options?.maxAge as number | undefined) ?? 34560000,
                path: (options?.path as string | undefined) ?? '/',
                sameSite:
                  (options?.sameSite as 'lax' | 'strict' | 'none' | boolean | undefined) ?? 'lax',
              })
          );
        } catch {
          // The `setAll` method was called from a Server Component.
          // This can be ignored if you have middleware refreshing
          // user sessions.
        }
      },
    },
  });
}

export function createBearerSupabaseClient(token: string) {
  const { supabaseUrl, supabaseAnonKey } = resolveSupabasePublicConfig();

  return createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      fetch: instrumentedFetch,
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/**
 * Verified identity derived from the session JWT.
 * Only the fields callers actually rely on are exposed.
 */
export interface AuthIdentity {
  id: string;
  email: string | null;
}

/**
 * Safely gets the current user's verified identity from Supabase auth.
 *
 * Uses `auth.getClaims()`, which verifies the JWT signature:
 * - with asymmetric signing keys: locally against the cached JWKS (no Auth round-trip)
 * - with a legacy symmetric secret: by falling back to `getUser()` (Auth round-trip)
 * Either way the identity is verified — unlike `getSession()`, which trusts the
 * cookie as-is and must never be used for authorization on the server.
 *
 * Swallows any error into `null` so callers can treat an unauthenticated
 * request and a transient Supabase error the same way.
 */
const userIdentityCache = new WeakMap<object, Promise<AuthIdentity | null>>();

type ServerSupabase = Awaited<ReturnType<typeof createServerSupabaseClient>>;

async function tryGetClaimsIdentity(
  supabase: ServerSupabase
): Promise<AuthIdentity | null | undefined> {
  if (typeof supabase.auth.getClaims !== 'function') {
    return undefined;
  }
  const { data, error } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  if (error || !sub) {
    return null;
  }
  const email = data.claims.email;
  return { id: sub, email: typeof email === 'string' ? email : null };
}

async function tryGetUserIdentity(supabase: ServerSupabase): Promise<AuthIdentity | null> {
  if (typeof supabase.auth.getUser !== 'function') {
    return null;
  }
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user?.id) {
    return null;
  }
  return { id: data.user.id, email: data.user.email ?? null };
}

async function resolveUserSafely(supabase: ServerSupabase): Promise<AuthIdentity | null> {
  try {
    const claimsIdentity = await tryGetClaimsIdentity(supabase);
    return claimsIdentity === undefined ? await tryGetUserIdentity(supabase) : claimsIdentity;
  } catch (_error) {
    return null;
  }
}

export async function getUserSafely(supabase: ServerSupabase): Promise<AuthIdentity | null> {
  if (!supabase || typeof supabase !== 'object') {
    return null;
  }
  const cached = userIdentityCache.get(supabase);
  if (cached) {
    return cached;
  }
  const pending = resolveUserSafely(supabase);
  userIdentityCache.set(supabase, pending);
  return pending;
}
