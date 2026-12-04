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

import { trace } from '@opentelemetry/api';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { type NextRequest, NextResponse } from 'next/server';
import { withRateLimit } from '@/lib/api/rate-limit-middleware';

const tracer = trace.getTracer('auth-service');

function stripWww(hostname: string): string {
  return hostname.toLowerCase().replace(/^www\./, '');
}

/**
 * Compare an Origin/Referer value against trusted origins, treating the apex
 * and `www.` hosts of the same site as equivalent. Production 308-redirects
 * apex → www, so a browser request to the apex keeps `Origin: https://apex`
 * while arriving with `Host: www`; that must not be rejected as cross-origin.
 */
function isTrustedOrigin(
  candidate: string | null,
  expected: ReadonlyArray<string | null>
): boolean {
  if (!candidate) {
    return false;
  }
  let candidateUrl: URL;
  try {
    candidateUrl = new URL(candidate);
  } catch {
    return false;
  }
  return expected.some((value) => {
    if (!value) {
      return false;
    }
    try {
      const expectedUrl = new URL(value);
      return (
        candidateUrl.protocol === expectedUrl.protocol &&
        candidateUrl.port === expectedUrl.port &&
        stripWww(candidateUrl.hostname) === stripWww(expectedUrl.hostname)
      );
    } catch {
      return false;
    }
  });
}

/**
 * @swagger
 * /api/auth/login:
 *   post:
 *     summary: Authenticate user with email and password
 *     description: Authenticates a user using Supabase auth with rate limiting and CSRF protection
 *     tags:
 *       - Authentication
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - email
 *               - password
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *                 description: User email address
 *               password:
 *                 type: string
 *                 format: password
 *                 description: User password
 *     responses:
 *       200:
 *         description: Authentication successful
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                   example: true
 *                 redirectTo:
 *                   type: string
 *                   example: "/"
 *       400:
 *         description: Invalid request (missing credentials, invalid JSON, or wrong content type)
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 error:
 *                   type: string
 *       401:
 *         description: Invalid credentials or rate limit exceeded
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 error:
 *                   type: string
 *       403:
 *         description: Invalid request origin (CSRF protection)
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 error:
 *                   type: string
 *       415:
 *         description: Unsupported Media Type
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 error:
 *                   type: string
 *       500:
 *         description: Internal server error
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 error:
 *                   type: string
 */

/**
 * Login API Route with Server-Side Rate Limiting & CSRF Protection
 *
 * This endpoint wraps Supabase authentication with server-side rate limiting
 * to prevent brute-force attacks, CSRF origin validation, and content-type
 * enforcement.
 *
 * Security measures:
 * - CSRF protection via Origin/Referer header validation (production only)
 * - Content-Type enforcement (must be application/json)
 * - Rate limiting: 5 requests per 15 minutes per IP address
 * - Generic error messages to prevent account enumeration
 * - Session cookies set server-side by Supabase; response body does not
 *   expose session tokens
 *
 * Rate limits:
 * - 5 requests per 15 minutes per IP address
 * - Applies stricter limits during high system load
 */
export async function POST(request: NextRequest) {
  // ── Content-Type validation ──────────────────────────────────────────
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    return NextResponse.json(
      {
        success: false,
        error: 'Content-Type must be application/json',
      },
      { status: 415 }
    );
  }

  // ── CSRF protection (production only) ────────────────────────────────
  if (process.env.NODE_ENV === 'production') {
    const appUrl = process.env.NEXT_PUBLIC_APP_URL;
    if (appUrl) {
      // Parse the app URL origin once; fail closed if config is invalid
      let appOrigin: string;
      try {
        appOrigin = new URL(appUrl).origin;
      } catch {
        return NextResponse.json(
          { success: false, error: { message: 'Invalid request origin', code: 'API_ERROR' } },
          { status: 403 }
        );
      }

      const origin = request.headers.get('origin');
      const referer = request.headers.get('referer');
      const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
      const hostOrigin = host
        ? host.includes('localhost')
          ? `http://${host}`
          : `https://${host}`
        : null;
      const trustedOrigins = [appOrigin, hostOrigin];

      if (origin) {
        if (!isTrustedOrigin(origin, trustedOrigins)) {
          return NextResponse.json(
            { success: false, error: { message: 'Invalid request origin', code: 'API_ERROR' } },
            { status: 403 }
          );
        }
      } else if (referer) {
        // Parse the Referer and compare origins to prevent subdomain suffix
        // attacks (e.g., app.example.com.evil.com)
        if (!isTrustedOrigin(referer, trustedOrigins)) {
          return NextResponse.json(
            { success: false, error: { message: 'Invalid request origin', code: 'API_ERROR' } },
            { status: 403 }
          );
        }
      } else {
        // Neither Origin nor Referer present — reject
        return NextResponse.json(
          { success: false, error: { message: 'Invalid request origin', code: 'API_ERROR' } },
          { status: 403 }
        );
      }
    }
  }

  return withRateLimit(
    request,
    async () => {
      return tracer.startActiveSpan('loginAttempt', async (span) => {
        try {
          const body = await request.json();
          const { email, password } = body;

          // Validate input
          if (!email || !password) {
            return NextResponse.json(
              {
                success: false,
                error: 'Email and password are required',
              },
              { status: 400 }
            );
          }

          const supabase = await createServerSupabaseClient();
          const { data, error } = await supabase.auth.signInWithPassword({
            email,
            password,
          });

          if (error) {
            const errMsg = error.message ? error.message.toLowerCase() : '';
            const status = (error as { status?: number }).status || 0;

            // 1. Upstream / Network / Outage / Connection failure / Timeout
            const isUpstreamFailure =
              status >= 500 ||
              errMsg.includes('fetch failed') ||
              errMsg.includes('networkerror') ||
              errMsg.includes('timeout') ||
              errMsg.includes('econnrefused') ||
              errMsg.includes('failed to fetch') ||
              errMsg.includes('invalid api key');

            if (isUpstreamFailure) {
              span.recordException(new Error(error.message));
              span.setStatus({ code: 2, message: 'Upstream auth failure' });
              // eslint-disable-next-line no-console
              console.error(
                JSON.stringify({ event: 'auth_failed', reason: 'upstream_failure', error: errMsg })
              );
              return NextResponse.json(
                {
                  error:
                    'Authentication service is temporarily unavailable. Please try again later.',
                },
                { status: 503 }
              );
            }

            // 2. Auth Rate Limiting
            const isRateLimitError = status === 429 || errMsg.includes('rate limit');
            if (isRateLimitError) {
              span.setStatus({ code: 2, message: 'Rate limit exceeded' });
              // eslint-disable-next-line no-console
              console.error(JSON.stringify({ event: 'auth_failed', reason: 'rate_limit' }));
              return NextResponse.json(
                {
                  error: 'Too many attempts. Please wait a moment and try again.',
                },
                { status: 429 }
              );
            }

            // 3. Invalid credentials (status 400 or default credential rejection)
            span.setStatus({ code: 2, message: 'Invalid credentials' });
            // eslint-disable-next-line no-console
            console.error(JSON.stringify({ event: 'auth_failed', reason: 'invalid_credentials' }));
            return NextResponse.json(
              {
                error: 'Invalid credentials',
              },
              { status: 401 }
            );
          }

          // Log successful login (avoiding PII, just user ID)
          span.setStatus({ code: 1, message: 'Success' });
          // eslint-disable-next-line no-console
          console.log(JSON.stringify({ event: 'auth_success', user_id: data?.session?.user?.id }));

          // Session cookies are set server-side via Set-Cookie headers by the
          // Supabase SSR client; the response body must not expose tokens.
          return NextResponse.json(
            {
              success: true,
              redirectTo: '/',
            },
            { status: 200 }
          );
        } catch (err) {
          // Distinguish malformed JSON from internal server errors
          if (err instanceof SyntaxError) {
            span.setStatus({ code: 2, message: 'Invalid JSON' });
            return NextResponse.json(
              {
                success: false,
                error: { message: 'Invalid JSON in request body', code: 'API_ERROR' },
              },
              { status: 400 }
            );
          }

          const isNetworkOrTimeout =
            err instanceof Error &&
            (err.message.toLowerCase().includes('fetch failed') ||
              err.message.toLowerCase().includes('timeout') ||
              err.message.toLowerCase().includes('econnrefused'));

          if (isNetworkOrTimeout) {
            span.recordException(err as Error);
            span.setStatus({ code: 2, message: 'Upstream connection error' });
            return NextResponse.json(
              {
                error: 'Authentication service is temporarily unavailable. Please try again later.',
              },
              { status: 503 }
            );
          }

          span.recordException(err as Error);
          span.setStatus({ code: 2, message: 'Internal server error' });
          return NextResponse.json(
            {
              success: false,
              error: { message: 'An error occurred during sign in', code: 'API_ERROR' },
            },
            { status: 500 }
          );
        } finally {
          span.end();
        }
      });
    },
    {
      customLimit: {
        windowMs: 15 * 60 * 1000, // 15 minutes
        maxRequests: 5, // 5 attempts per 15 minutes
      },
    }
  );
}
