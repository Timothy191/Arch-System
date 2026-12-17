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
import { type NextRequest, NextResponse } from 'next/server';
import { resolveSupabasePublicConfig } from './config';
import { normalizeSupabaseCookies } from './cookie-utils';

/**
 * Creates a Supabase client for use in Next.js middleware.
 *
 * Per Supabase official docs (https://supabase.com/docs/guides/auth/server-side/creating-a-client):
 * - Use getClaims() to verify identity (validates JWT signature locally)
 * - Use getUser() only when you need fresh user data from Auth server
 * - Never trust getSession() for authorization decisions
 */
export async function createMiddlewareClient(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });
  const { supabaseUrl, supabaseAnonKey } = resolveSupabasePublicConfig();

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        const all = request.cookies.getAll();
        return normalizeSupabaseCookies(all);
      },
      setAll(
        cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>,
        headers?: Record<string, string>
      ) {
        cookiesToSet.forEach(({ name, value }: { name: string; value: string }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({ request });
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
            supabaseResponse.cookies.set(name, value, {
              ...options,
              maxAge: (options?.maxAge as number | undefined) ?? 34560000,
              path: (options?.path as string | undefined) ?? '/',
              httpOnly: Boolean(options?.httpOnly),
              secure: process.env.NODE_ENV === 'production',
              sameSite: 'lax',
            })
        );
        if (headers && typeof supabaseResponse.headers?.set === 'function') {
          for (const [key, value] of Object.entries(headers)) {
            supabaseResponse.headers.set(key, value);
          }
        }
      },
    },
  });

  return {
    supabase,
    get response() {
      return supabaseResponse;
    },
  };
}

/**
 * Refreshes and validates the session against the Supabase Auth server using `getUser()`.
 *
 * Unlike `getClaims()` (which verifies the JWT signature locally via cached JWKS),
 * `getUser()` makes a network round-trip to the Auth server to detect server-side
 * session revocation and return the freshest user record.
 */
export async function refreshSession(supabase: ReturnType<typeof createServerClient>) {
  try {
    // Use getUser() to validate and refresh the token
    // This is preferred over getSession() which doesn't guarantee revalidation
    const { error } = await supabase.auth.getUser();

    if (error) {
      console.error('Session refresh failed:', error.message);
      return false;
    }

    return true;
  } catch (err) {
    console.error('Unexpected error during session refresh:', err);
    return false;
  }
}
