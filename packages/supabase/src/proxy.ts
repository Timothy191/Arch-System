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

export {
  createMiddlewareClient as createProxySessionClient,
  refreshSession,
} from './middleware';

/**
 * Updates the session by refreshing the Auth token if needed.
 * This implements the Supabase Proxy pattern for Server Components.
 *
 * @param request - The incoming Next.js request
 * @returns The response with updated cookies
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  // Create response to modify
  let supabaseResponse = NextResponse.next({
    request,
  });

  const { supabaseUrl, supabaseAnonKey } = resolveSupabasePublicConfig();

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(
        cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>
      ) {
        // First, set cookies on the request for Server Components
        cookiesToSet.forEach(({ name, value }: { name: string; value: string }) => {
          request.cookies.set(name, value);
        });

        // Recreate the response to apply cookie changes
        supabaseResponse = NextResponse.next({
          request,
        });

        // Then, set cookies on the response for the browser
        cookiesToSet.forEach(
          ({
            name,
            value,
            options,
          }: {
            name: string;
            value: string;
            options?: Record<string, unknown>;
          }) => {
            supabaseResponse.cookies.set(name, value, {
              ...options,
              maxAge: undefined,
              expires: undefined,
              httpOnly: Boolean(options?.httpOnly),
              secure: process.env.NODE_ENV === 'production',
              sameSite: 'lax',
            });
          }
        );
      },
    },
  });

  // IMPORTANT: Do NOT use supabase.auth.getSession() here!
  // Per Supabase docs: "It isn't guaranteed to revalidate the Auth token"
  // Use getUser() when you need fresh user data from Auth server

  try {
    // Refresh the token by calling getUser()
    // It's recommended by Supabase to use getUser() to ensure token is valid and refreshed
    const { error } = await supabase.auth.getUser();

    if (error) {
      // Token refresh failed - could be expired or invalid
      // The response will still be returned, but without valid auth
      console.error('Token refresh failed:', error.message);
    }
  } catch (err) {
    // Handle any unexpected errors during token refresh
    console.error('Unexpected error during token refresh:', err);
  }

  // IMPORTANT: Do NOT set any Response headers here!
  // The response headers are set by the cookie setAll above.
  // Setting additional headers here would overwrite the cookie changes.

  return supabaseResponse;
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
        cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>
      ) {
        cookiesToSet.forEach(({ name, value }: { name: string; value: string }) => {
          request.cookies.set(name, value);
        });
      },
    },
  });
}
