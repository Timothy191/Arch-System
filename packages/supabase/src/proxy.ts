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
 * Supabase Proxy for Token Refresh in Server Components
 *
 * Per Supabase official docs (https://supabase.com/docs/guides/auth/server-side/creating-a-client):
 * - Server Components can't write cookies directly
 * - A Proxy is needed to refresh expired Auth tokens and store them
 * - The Proxy handles:
 *   1. Refreshing the Auth token by calling supabase.auth.getClaims()
 *   2. Passing the refreshed Auth token to Server Components via request.cookies.set
 *   3. Passing the refreshed Auth token to the browser via response.cookies.set
 *
 * This implementation follows the recommended pattern from Supabase docs.
 */

import { createServerClient } from '@supabase/ssr';
import { type NextRequest, NextResponse } from 'next/server';
import { resolveSupabasePublicConfig } from './config';
import { createMiddlewareClient, refreshSession } from './middleware';

export { createMiddlewareClient as createProxySessionClient, refreshSession };

/**
 * Updates the session by refreshing the Auth token if needed.
 * Delegates client, cookie normalization, and cache-control header propagation
 * to `createMiddlewareClient`, then validates the JWT via `getClaims()`.
 *
 * @param request - The incoming Next.js request
 * @returns The response with updated cookies and auth cache headers
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  const client = await createMiddlewareClient(request);

  try {
    const { error } = await client.supabase.auth.getClaims();
    if (error) {
      console.error('Token refresh failed:', error.message);
    }
  } catch (err) {
    console.error('Unexpected error during token refresh:', err);
  }

  return client.response;
}

/**
 * Creates a Supabase client for use in the Proxy.
 * This is used internally by updateSession.
 *
 * @deprecated Use updateSession() directly instead
 */
export async function createProxyClient(request: NextRequest) {
  const { supabaseUrl, supabaseAnonKey } = resolveSupabasePublicConfig();

  return createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(
        cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>,
        headers?: Record<string, string>
      ) {
        cookiesToSet.forEach(({ name, value }: { name: string; value: string }) => {
          request.cookies.set(name, value);
        });
      },
    },
  });
}
