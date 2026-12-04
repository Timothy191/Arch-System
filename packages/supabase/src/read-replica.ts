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

import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { normalizeSupabaseCookies } from './cookie-utils';
import { instrumentedFetch } from './server';

/**
 * Creates a Supabase client pointed at the read replica (if configured).
 * Falls back to the primary URL when SUPABASE_READ_REPLICA_URL is not set.
 *
 * Use this for read-only Server Component queries (dashboards, reports, hub page).
 * Always use createServerSupabaseClient() for mutations.
 */
export async function createReadReplicaClient(cookieList?: Array<{ name: string; value: string }>) {
  let cookieStore: Awaited<ReturnType<typeof cookies>> | null = null;
  if (!cookieList) {
    try {
      cookieStore = await cookies();
    } catch {
      // Called inside a 'use cache' scope or unit test outside request context; fall back to empty cookies.
      cookieStore = null;
    }
  }
  const replicaUrl =
    process.env.SUPABASE_READ_REPLICA_URL && process.env.SUPABASE_READ_REPLICA_URL.trim() !== ''
      ? process.env.SUPABASE_READ_REPLICA_URL
      : process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  if (!replicaUrl) {
    throw new Error(
      'Missing Supabase URL: set SUPABASE_READ_REPLICA_URL, NEXT_PUBLIC_SUPABASE_URL, or SUPABASE_URL in the environment.'
    );
  }

  // Per Supabase docs: use NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  // Fallback to NEXT_PUBLIC_SUPABASE_ANON_KEY for backward compatibility
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    '';

  const resolvedCookies = normalizeSupabaseCookies(
    cookieList || (cookieStore ? cookieStore.getAll() : [])
  );
  const hasAuthCookie = resolvedCookies.some(
    (cookie) =>
      cookie.name === 'sb-access-token' ||
      (cookie.name.startsWith('sb-') && cookie.name.includes('-auth-token'))
  );
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    '';
  const supabaseKey = !hasAuthCookie && serviceKey ? serviceKey : anonKey;

  return createServerClient(replicaUrl, supabaseKey, {
    global: {
      fetch: instrumentedFetch,
    },
    cookies: {
      getAll() {
        return resolvedCookies;
      },
      setAll(
        cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>
      ) {
        if (cookieList) return;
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
              cookieStore?.set(
                name,
                value,
                options as Parameters<NonNullable<typeof cookieStore>['set']>[2]
              )
          );
        } catch {
          // Called from a Server Component — safe to ignore.
        }
      },
    },
  });
}
