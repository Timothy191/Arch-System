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
        cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>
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
 * Refreshes the session token using getClaims().
 *
 * Per Supabase docs, this should be called in middleware to:
 * 1. Validate the JWT signature
 * 2. Refresh the token if needed
 * 3. Update cookies for both server and browser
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
