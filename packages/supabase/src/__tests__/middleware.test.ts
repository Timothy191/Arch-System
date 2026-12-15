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

// Mock @supabase/ssr
jest.mock('@supabase/ssr', () => ({
  createServerClient: jest.fn(),
}));

// Mock next/server
jest.mock('next/server', () => ({
  NextResponse: {
    next: jest.fn(() => ({
      cookies: {
        set: jest.fn(),
      },
      headers: {
        set: jest.fn(),
      },
    })),
  },
}));

import { createMiddlewareClient, refreshSession } from '../middleware';
import { updateSession } from '../proxy';

describe('@repo/supabase middleware suite', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    // Build from a copy so real credential env vars never leak into the test env.
    const env = { ...originalEnv };
    delete env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    delete env.SUPABASE_PUBLISHABLE_KEY;
    process.env = {
      ...env,
      NEXT_PUBLIC_SUPABASE_URL: 'https://test.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key',
    };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('Given createMiddlewareClient', () => {
    it('When called with a valid NextRequest and environment variables, Then it creates a Supabase server client and normalizes prefixed cookies', async () => {
      const { createServerClient } = require('@supabase/ssr');
      const mockClient = { auth: { getUser: jest.fn() } };
      createServerClient.mockReturnValue(mockClient);

      const mockRequest = {
        cookies: {
          getAll: jest
            .fn()
            .mockReturnValue([{ name: '__tb123_sb-access-token', value: 'tok-abc' }]),
          set: jest.fn(),
        },
      };

      const { supabase, response } = await createMiddlewareClient(mockRequest as never);

      expect(supabase).toBe(mockClient);
      expect(response).toBeDefined();

      const cookieHandlers = createServerClient.mock.calls[0][2].cookies;
      const allCookies = cookieHandlers.getAll();
      expect(allCookies).toEqual([
        { name: '__tb123_sb-access-token', value: 'tok-abc' },
        { name: 'sb-access-token', value: 'tok-abc' },
      ]);

      cookieHandlers.setAll(
        [{ name: 'sb-access-token', value: 'new-tok', options: { path: '/' } }],
        {
          'Cache-Control': 'private, no-cache, no-store, must-revalidate, max-age=0',
          Expires: '0',
          Pragma: 'no-cache',
        }
      );
      expect(mockRequest.cookies.set).toHaveBeenCalledWith('sb-access-token', 'new-tok');
      const { NextResponse } = require('next/server');
      const latestResponse = NextResponse.next.mock.results.at(-1)?.value;
      expect(latestResponse.cookies.set).toHaveBeenCalledWith(
        'sb-access-token',
        'new-tok',
        expect.objectContaining({
          path: '/',
          httpOnly: false,
          sameSite: 'lax',
        })
      );
      expect(latestResponse.headers.set).toHaveBeenCalledWith(
        'Cache-Control',
        'private, no-cache, no-store, must-revalidate, max-age=0'
      );
      expect(latestResponse.headers.set).toHaveBeenCalledWith('Expires', '0');
      expect(latestResponse.headers.set).toHaveBeenCalledWith('Pragma', 'no-cache');
    });

    it('When NEXT_PUBLIC_SUPABASE_URL is missing, Then it throws a descriptive configuration error', async () => {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      delete process.env.SUPABASE_URL;

      const mockRequest = {
        cookies: { getAll: jest.fn(), set: jest.fn() },
      };

      await expect(createMiddlewareClient(mockRequest as never)).rejects.toThrow(
        'Missing Supabase URL'
      );
    });
  });

  describe('Given refreshSession', () => {
    it('When supabase.auth.getUser succeeds, Then it returns true', async () => {
      const mockSupabase = {
        auth: {
          getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'u1' } }, error: null }),
        },
      };

      const result = await refreshSession(mockSupabase as never);
      expect(result).toBe(true);
    });

    it('When supabase.auth.getUser returns an error or throws, Then it returns false gracefully', async () => {
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      const mockSupabaseError = {
        auth: {
          getUser: jest.fn().mockResolvedValue({
            data: null,
            error: { message: 'Token expired' },
          }),
        },
      };

      expect(await refreshSession(mockSupabaseError as never)).toBe(false);

      const mockSupabaseThrow = {
        auth: {
          getUser: jest.fn().mockRejectedValue(new Error('Network offline')),
        },
      };

      expect(await refreshSession(mockSupabaseThrow as never)).toBe(false);
      errorSpy.mockRestore();
    });
  });

  describe('Given updateSession', () => {
    it('delegates to createMiddlewareClient, calls getClaims(), and returns the response', async () => {
      const { createServerClient } = require('@supabase/ssr');
      const getClaimsMock = jest
        .fn()
        .mockResolvedValue({ data: { claims: { sub: 'u1' } }, error: null });
      createServerClient.mockReturnValue({ auth: { getClaims: getClaimsMock } });

      const mockRequest = {
        cookies: {
          getAll: jest.fn().mockReturnValue([]),
          set: jest.fn(),
        },
      };

      const res = await updateSession(mockRequest as never);
      expect(getClaimsMock).toHaveBeenCalledTimes(1);
      expect(res).toBeDefined();
    });

    it('handles getClaims errors gracefully without throwing', async () => {
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      const { createServerClient } = require('@supabase/ssr');
      createServerClient.mockReturnValue({
        auth: {
          getClaims: jest.fn().mockRejectedValue(new Error('JWKS unavailable')),
        },
      });

      const mockRequest = {
        cookies: {
          getAll: jest.fn().mockReturnValue([]),
          set: jest.fn(),
        },
      };

      const res = await updateSession(mockRequest as never);
      expect(res).toBeDefined();
      expect(errorSpy).toHaveBeenCalled();
      errorSpy.mockRestore();
    });
  });
});
