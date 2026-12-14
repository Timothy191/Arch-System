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
  createBrowserClient: jest.fn(),
}));

// Mock next/headers
jest.mock('next/headers', () => ({
  cookies: jest.fn(),
}));

// Mock @repo/logger
jest.mock('@repo/logger', () => ({
  serverLogger: {
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    info: jest.fn(),
  },
}));

// Kysely 0.29 is ESM-only ("type": "module"), which Jest's CommonJS test runtime
// cannot parse. These tests only exercise the pure URL/pool helpers, so stub the
// runtime exports and keep the type-level surface intact.
jest.mock('kysely', () => ({
  Kysely: class Kysely {},
  PostgresDialect: class PostgresDialect {},
}));

import { createBrowserSupabaseClient } from '../client';
import type { Database } from '../database.types';
import { type KyselyDatabase, resolveKyselyPoolOptions, resolvePooledDatabaseUrl } from '../kysely';
import { createReadReplicaClient } from '../read-replica';
import { createServerSupabaseClient, getUserSafely, instrumentedFetch } from '../server';

describe('instrumentedFetch', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  test('calls fetch with correct arguments', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce(new Response('ok', { status: 200 }));

    await instrumentedFetch('https://api.example.com/data', { method: 'GET' });

    expect(global.fetch).toHaveBeenCalledWith('https://api.example.com/data', {
      method: 'GET',
      signal: expect.any(AbortSignal),
    });
  });

  test('returns fetch response on success', async () => {
    const mockResponse = new Response('success', { status: 200 });
    (global.fetch as jest.Mock).mockResolvedValueOnce(mockResponse);

    const result = await instrumentedFetch('https://api.example.com/data');

    expect(result).toBe(mockResponse);
    expect(result.status).toBe(200);
  });

  test('returns response even on failure (does not throw)', async () => {
    const mockResponse = new Response('error', { status: 500 });
    (global.fetch as jest.Mock).mockResolvedValueOnce(mockResponse);

    const result = await instrumentedFetch('https://api.example.com/data');

    expect(result).toBe(mockResponse);
    expect(result.status).toBe(500);
  });

  test('logs slow queries (duration > 500ms)', async () => {
    const { serverLogger } = require('@repo/logger');

    // Mock fetch to simulate slow response
    (global.fetch as jest.Mock).mockImplementationOnce(
      () =>
        new Promise((resolve) =>
          setTimeout(() => resolve(new Response('ok', { status: 200 })), 600)
        )
    );

    await instrumentedFetch('https://api.supabase.co/v1/machines');

    expect(serverLogger.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        tableName: 'machines',
        method: 'GET',
      }),
      expect.stringContaining('Slow database query detected')
    );
  });

  test('logs failed queries', async () => {
    const { serverLogger } = require('@repo/logger');

    (global.fetch as jest.Mock).mockResolvedValueOnce(new Response('error', { status: 500 }));

    await instrumentedFetch('https://api.supabase.co/v1/users');

    expect(serverLogger.error).toHaveBeenCalledWith(
      expect.objectContaining({
        tableName: 'users',
        method: 'GET',
      }),
      expect.stringContaining('Database query failed')
    );
  });

  test('logs successful queries at debug level', async () => {
    const { serverLogger } = require('@repo/logger');

    (global.fetch as jest.Mock).mockResolvedValueOnce(new Response('ok', { status: 200 }));

    await instrumentedFetch('https://api.supabase.co/v1/equipment');

    expect(serverLogger.debug).toHaveBeenCalledWith(
      expect.objectContaining({
        tableName: 'equipment',
        method: 'GET',
      }),
      expect.stringContaining('Database query')
    );
  });

  test('extracts table name from Supabase REST URL', async () => {
    const { serverLogger } = require('@repo/logger');

    (global.fetch as jest.Mock).mockResolvedValueOnce(new Response('ok', { status: 200 }));

    await instrumentedFetch('https://mrwhtxbhrzyttlsyuofc.supabase.co/rest/v1/machines?select=*');

    expect(serverLogger.debug).toHaveBeenCalledWith(
      expect.objectContaining({
        tableName: 'machines',
      }),
      expect.any(String)
    );
  });

  test('handles URL object input', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce(new Response('ok', { status: 200 }));

    const url = new URL('https://api.supabase.co/v1/machines');
    const result = await instrumentedFetch(url);

    expect(result).toBeDefined();
    expect(global.fetch).toHaveBeenCalledWith(url, { signal: expect.any(AbortSignal) });
  });

  test('handles Request object input', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce(new Response('ok', { status: 200 }));

    const request = new Request('https://api.supabase.co/v1/machines');
    const result = await instrumentedFetch(request);

    expect(result).toBeDefined();
  });

  test('extracts method from init options', async () => {
    const { serverLogger } = require('@repo/logger');

    (global.fetch as jest.Mock).mockResolvedValueOnce(new Response('ok', { status: 200 }));

    await instrumentedFetch('https://api.supabase.co/v1/machines', { method: 'POST' });

    expect(serverLogger.debug).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'POST',
      }),
      expect.any(String)
    );
  });

  test('defaults to GET method', async () => {
    const { serverLogger } = require('@repo/logger');

    (global.fetch as jest.Mock).mockResolvedValueOnce(new Response('ok', { status: 200 }));

    await instrumentedFetch('https://api.supabase.co/v1/machines');

    expect(serverLogger.debug).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'GET',
      }),
      expect.any(String)
    );
  });

  test('handles invalid URL gracefully', async () => {
    const { serverLogger } = require('@repo/logger');

    (global.fetch as jest.Mock).mockResolvedValueOnce(new Response('ok', { status: 200 }));

    await instrumentedFetch('not-a-valid-url');

    expect(serverLogger.debug).toHaveBeenCalledWith(
      expect.objectContaining({
        tableName: 'unknown',
      }),
      expect.any(String)
    );
  });

  test('throws FetchTimeoutError when fetch exceeds the timeout budget', async () => {
    jest.useFakeTimers();
    try {
      (global.fetch as jest.Mock).mockImplementationOnce(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              const err = new Error('The operation was aborted');
              err.name = 'AbortError';
              reject(err);
            });
          })
      );

      const promise = instrumentedFetch('https://api.supabase.co/v1/machines');
      const assertion = expect(promise).rejects.toMatchObject({
        name: 'FetchTimeoutError',
        code: 'FETCH_TIMEOUT',
      });
      await jest.advanceTimersByTimeAsync(10_000);
      await assertion;
    } finally {
      jest.useRealTimers();
    }
  });

  test('propagates caller-initiated abort without wrapping it as a timeout', async () => {
    const controller = new AbortController();
    (global.fetch as jest.Mock).mockImplementationOnce(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('The operation was aborted');
            err.name = 'AbortError';
            reject(err);
          });
        })
    );

    const promise = instrumentedFetch('https://api.supabase.co/v1/machines', {
      signal: controller.signal,
    });
    const assertion = expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort();
    await assertion;
    await expect(promise).rejects.not.toMatchObject({ name: 'FetchTimeoutError' });
  });
});

describe('createServerSupabaseClient', () => {
  const originalEnv = process.env;
  const mockCookies = {
    getAll: jest.fn().mockReturnValue([]),
    set: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    // Build from a copy so real credential env vars never leak into the test env.
    const env = { ...originalEnv };
    delete env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    delete env.SUPABASE_PUBLISHABLE_KEY;
    process.env = {
      ...env,
      NEXT_PUBLIC_SUPABASE_URL: 'https://default.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'default-anon-key',
    };
    const { cookies } = require('next/headers');
    cookies.mockResolvedValue(mockCookies);

    const { createServerClient } = require('@supabase/ssr');
    createServerClient.mockReturnValue({
      auth: { getUser: jest.fn() },
      from: jest.fn(),
    });
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  test('creates Supabase client with correct configuration', async () => {
    const { createServerClient } = require('@supabase/ssr');

    await createServerSupabaseClient();

    expect(createServerClient).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      expect.objectContaining({
        global: expect.objectContaining({
          fetch: instrumentedFetch,
        }),
        cookies: expect.objectContaining({
          getAll: expect.any(Function),
          setAll: expect.any(Function),
        }),
      })
    );
  });

  test('uses environment variables when available', async () => {
    const originalEnv = process.env;
    process.env = {
      ...originalEnv,
      NEXT_PUBLIC_SUPABASE_URL: 'https://test.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key',
    };
    // Prevent real env values from leaking into tests.
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    const { createServerClient } = require('@supabase/ssr');

    await createServerSupabaseClient();

    expect(createServerClient).toHaveBeenCalledWith(
      'https://test.supabase.co',
      'test-anon-key',
      expect.any(Object)
    );

    process.env = originalEnv;
  });

  test('cookies.getAll returns all cookies', async () => {
    mockCookies.getAll.mockReturnValue([{ name: 'sb-auth-token', value: 'token123' }]);

    const client = await createServerSupabaseClient();

    // Verify the client was created successfully
    expect(client).toBeDefined();
  });

  test('cookies.setAll handles cookie setting', async () => {
    const _client = await createServerSupabaseClient();

    // Access the setAll function from the createServerClient call
    const { createServerClient } = require('@supabase/ssr');
    const cookieConfig = createServerClient.mock.calls[0][2].cookies;

    // Test setAll
    cookieConfig.setAll([{ name: 'sb-auth-token', value: 'new-token', options: { path: '/' } }]);

    // Should not throw (called from Server Component context)
  });

  test('suppresses slow and error logs for HTTP 401 and 403 when healthProbe is true', async () => {
    const { createServerClient } = require('@supabase/ssr');
    const { serverLogger } = require('@repo/logger');
    const originalFetch = global.fetch;
    const slowDelayMs = 550;
    const httpUnauthorized = 401;
    const httpForbidden = 403;

    try {
      await createServerSupabaseClient({ healthProbe: true });
      const probeFetch = createServerClient.mock.calls[0][2].global
        .fetch as typeof instrumentedFetch;

      global.fetch = jest
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise((resolve) =>
              setTimeout(
                () => resolve(new Response('permission denied', { status: httpUnauthorized })),
                slowDelayMs
              )
            )
        );

      const unauthorizedResponse = await probeFetch(
        'https://api.supabase.co/rest/v1/machines?select=id&limit=1'
      );
      expect(unauthorizedResponse.status).toBe(httpUnauthorized);
      expect(serverLogger.warn).not.toHaveBeenCalled();
      expect(serverLogger.error).not.toHaveBeenCalled();

      (global.fetch as jest.Mock).mockResolvedValueOnce(
        new Response('forbidden', { status: httpForbidden })
      );
      const forbiddenResponse = await probeFetch(
        'https://api.supabase.co/rest/v1/machines?select=id&limit=1'
      );
      expect(forbiddenResponse.status).toBe(httpForbidden);
      expect(serverLogger.warn).not.toHaveBeenCalled();
      expect(serverLogger.error).not.toHaveBeenCalled();
    } finally {
      global.fetch = originalFetch;
    }
  });

  test('keeps slow and error logs active for HTTP 401 when healthProbe is omitted or false', async () => {
    const { createServerClient } = require('@supabase/ssr');
    const { serverLogger } = require('@repo/logger');
    const originalFetch = global.fetch;
    const slowDelayMs = 550;
    const httpUnauthorized = 401;

    try {
      await createServerSupabaseClient();
      await createServerSupabaseClient({ healthProbe: false });
      const defaultFetch = createServerClient.mock.calls[0][2].global
        .fetch as typeof instrumentedFetch;
      const nonProbeFetch = createServerClient.mock.calls[1][2].global
        .fetch as typeof instrumentedFetch;

      expect(defaultFetch).toBe(instrumentedFetch);
      expect(nonProbeFetch).toBe(instrumentedFetch);

      global.fetch = jest
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise((resolve) =>
              setTimeout(
                () => resolve(new Response('unauthorized', { status: httpUnauthorized })),
                slowDelayMs
              )
            )
        );

      await defaultFetch('https://api.supabase.co/rest/v1/machines');
      expect(serverLogger.warn).toHaveBeenCalledWith(
        expect.objectContaining({ tableName: 'machines', method: 'GET', success: false }),
        expect.stringContaining('Slow database query detected')
      );

      (global.fetch as jest.Mock).mockResolvedValueOnce(
        new Response('unauthorized', { status: httpUnauthorized })
      );
      await nonProbeFetch('https://api.supabase.co/rest/v1/machines');
      expect(serverLogger.error).toHaveBeenCalledWith(
        expect.objectContaining({ tableName: 'machines', method: 'GET', success: false }),
        expect.stringContaining('Database query failed')
      );
    } finally {
      global.fetch = originalFetch;
    }
  });
});

describe('getUserSafely', () => {
  test('returns user when authenticated', async () => {
    const mockClaims = { sub: 'user-123', email: 'test@example.com' };
    const mockSupabase = {
      auth: {
        getClaims: jest.fn().mockResolvedValue({ data: { claims: mockClaims }, error: null }),
      },
    };

    const result = await getUserSafely(mockSupabase as any);

    expect(result).toEqual({ id: 'user-123', email: 'test@example.com' });
    expect(mockSupabase.auth.getClaims).toHaveBeenCalled();
  });

  test('returns null when not authenticated', async () => {
    const mockSupabase = {
      auth: {
        getClaims: jest.fn().mockResolvedValue({ data: null, error: null }),
      },
    };

    const result = await getUserSafely(mockSupabase as any);

    expect(result).toBeNull();
  });

  test('returns null on token validation error', async () => {
    const mockSupabase = {
      auth: {
        getClaims: jest.fn().mockResolvedValue({ data: null, error: { message: 'Invalid token' } }),
      },
    };

    const result = await getUserSafely(mockSupabase as any);

    expect(result).toBeNull();
  });

  test('returns null on network error', async () => {
    const mockSupabase = {
      auth: {
        getClaims: jest.fn().mockRejectedValue(new Error('Network request failed')),
      },
    };

    const result = await getUserSafely(mockSupabase as any);

    expect(result).toBeNull();
  });

  test('handles JWT validation failure gracefully', async () => {
    const mockSupabase = {
      auth: {
        getClaims: jest
          .fn()
          .mockResolvedValue({ data: null, error: { message: 'JWT validation failed' } }),
      },
    };

    const result = await getUserSafely(mockSupabase as any);

    expect(result).toBeNull();
  });

  test('falls back to getUser when getClaims is unavailable on mocked clients', async () => {
    const mockSupabase = {
      auth: {
        getUser: jest.fn().mockResolvedValue({
          data: { user: { id: 'user-fallback', email: 'fallback@example.com' } },
          error: null,
        }),
      },
    };

    const result = await getUserSafely(mockSupabase as any);

    expect(result).toEqual({ id: 'user-fallback', email: 'fallback@example.com' });
    expect(mockSupabase.auth.getUser).toHaveBeenCalled();
  });
});

describe('createBrowserSupabaseClient', () => {
  const originalWindow = global.window;
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = {
      ...originalEnv,
      NEXT_PUBLIC_SUPABASE_URL: 'https://default.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'default-anon-key',
    };
    // Prevent real env values from leaking into tests.
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  });

  afterEach(() => {
    global.window = originalWindow;
    process.env = originalEnv;
  });

  test('creates browser client with correct configuration', () => {
    const { createBrowserClient } = require('@supabase/ssr');

    createBrowserSupabaseClient();

    expect(createBrowserClient).toHaveBeenCalled();
    const callArgs = createBrowserClient.mock.calls[0];
    expect(callArgs[2]).toMatchObject({
      auth: expect.objectContaining({
        persistSession: true,
      }),
    });
  });

  test('uses environment variables when available', () => {
    const originalEnv = process.env;
    process.env = {
      ...originalEnv,
      NEXT_PUBLIC_SUPABASE_URL: 'https://test.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key',
    };
    // Prevent real env values from leaking into tests.
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    const { createBrowserClient } = require('@supabase/ssr');

    createBrowserSupabaseClient();

    expect(createBrowserClient).toHaveBeenCalledWith(
      'https://test.supabase.co',
      'test-anon-key',
      expect.any(Object)
    );

    process.env = originalEnv;
  });

  test('normalizes tab-isolated cookies and persists browser cookies via document.cookie', () => {
    const { createBrowserClient } = require('@supabase/ssr');
    const originalDocument = global.document;
    let cookieJar = '__tb42_sb-project-auth-token=base64-abc123; theme=light';
    Object.defineProperty(global, 'document', {
      configurable: true,
      value: {
        get cookie() {
          return cookieJar;
        },
        set cookie(nextCookie: string) {
          cookieJar = nextCookie;
        },
      },
    });

    try {
      createBrowserSupabaseClient();
      const cookieAdapter = createBrowserClient.mock.calls[0][2].cookies;
      const cookies = cookieAdapter.getAll();
      expect(cookies).toEqual([
        { name: '__tb42_sb-project-auth-token', value: 'base64-abc123' },
        { name: 'theme', value: 'light' },
        { name: 'sb-project-auth-token', value: 'base64-abc123' },
      ]);

      cookieAdapter.setAll([
        {
          name: 'sb-project-auth-token',
          value: 'base64-updated',
          options: { path: '/', maxAge: 3600, sameSite: 'lax' },
        },
      ]);
      expect(cookieJar).toContain('sb-project-auth-token=base64-updated');
      expect(cookieJar).toContain('Path=/');
      expect(cookieJar).toContain('Max-Age=3600');
      expect(cookieJar).toContain('SameSite=lax');
    } finally {
      Object.defineProperty(global, 'document', {
        configurable: true,
        value: originalDocument,
      });
    }
  });
});

describe('resolvePooledDatabaseUrl', () => {
  test('prefers DATABASE_POOLER_URL in production or Vercel environments', () => {
    const resolved = resolvePooledDatabaseUrl({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://postgres:pass@db.ref.supabase.co:5432/postgres',
      DATABASE_POOLER_URL:
        'postgresql://postgres.ref:pass@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
    });

    expect(resolved).toBe(
      'postgresql://postgres.ref:pass@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?pgbouncer=true'
    );
  });

  test('upgrades direct Supabase port 5432 URL to Supavisor port 6543 in serverless production', () => {
    const resolved = resolvePooledDatabaseUrl({
      VERCEL: '1',
      DATABASE_URL: 'postgresql://postgres:pass@db.ref.supabase.co:5432/postgres',
    });

    expect(resolved).toBe(
      'postgresql://postgres:pass@db.ref.supabase.co:6543/postgres?pgbouncer=true'
    );
  });

  test('preserves local development port 5432 URL when not in production or Vercel', () => {
    const resolved = resolvePooledDatabaseUrl({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/postgres',
    });

    expect(resolved).toBe('postgresql://postgres:postgres@localhost:5432/postgres');
  });

  test('appends pgbouncer=true when Supabase port 6543 pooler URL omits pgbouncer parameter', () => {
    const barePoolerUrl = resolvePooledDatabaseUrl({
      NODE_ENV: 'production',
      DATABASE_POOLER_URL:
        'postgresql://postgres.ref:pass@aws-1-eu-west-1.pooler.supabase.com:6543/postgres',
    });
    const queryPoolerUrl = resolvePooledDatabaseUrl({
      NODE_ENV: 'production',
      DATABASE_POOLER_URL:
        'postgresql://postgres.ref:pass@aws-1-eu-west-1.pooler.supabase.com:6543/postgres?connect_timeout=15',
    });

    expect(barePoolerUrl).toBe(
      'postgresql://postgres.ref:pass@aws-1-eu-west-1.pooler.supabase.com:6543/postgres?pgbouncer=true'
    );
    expect(queryPoolerUrl).toBe(
      'postgresql://postgres.ref:pass@aws-1-eu-west-1.pooler.supabase.com:6543/postgres?connect_timeout=15&pgbouncer=true'
    );
  });
});

describe('resolveKyselyPoolOptions', () => {
  test('configures serverless pool limits, 15s connect timeout, TCP keepalive, and pgbouncer flag', () => {
    const options = resolveKyselyPoolOptions({
      VERCEL: '1',
      DATABASE_POOLER_URL:
        'postgresql://postgres.ref:pass@aws-1-eu-west-1.pooler.supabase.com:6543/postgres',
    });

    expect(options).toEqual({
      connectionString:
        'postgresql://postgres.ref:pass@aws-1-eu-west-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
      max: 3,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
    });
  });

  test('configures default local pool limits with 15s connect timeout and TCP keepalive', () => {
    const options = resolveKyselyPoolOptions({
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/postgres',
    });

    expect(options).toEqual({
      connectionString: 'postgresql://postgres:postgres@localhost:5432/postgres',
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
    });
  });

  test('throws when no Postgres connection string is configured', () => {
    expect(() => resolveKyselyPoolOptions({})).toThrow(/Missing DATABASE_URL/);
  });

  test('aligns KyselyDatabase columns with generated Supabase schema types', () => {
    type MachineParity =
      keyof KyselyDatabase['machines'] extends keyof Database['public']['Tables']['machines']['Row']
        ? true
        : never;
    type DailyLogParity =
      keyof KyselyDatabase['daily_logs'] extends keyof Database['public']['Tables']['daily_logs']['Row']
        ? true
        : never;
    type HourlyLoadParity =
      keyof KyselyDatabase['hourly_loads'] extends keyof Database['public']['Tables']['hourly_loads']['Row']
        ? true
        : never;
    type ProductionLogParity =
      keyof KyselyDatabase['production_logs'] extends keyof Database['public']['Tables']['production_logs']['Row']
        ? true
        : never;
    type SiteParity =
      keyof KyselyDatabase['sites'] extends keyof Database['public']['Tables']['sites']['Row']
        ? true
        : never;

    const schemaParity: readonly [
      MachineParity,
      DailyLogParity,
      HourlyLoadParity,
      ProductionLogParity,
      SiteParity,
    ] = [true, true, true, true, true];

    expect(schemaParity).toEqual([true, true, true, true, true]);
  });
});

describe('createReadReplicaClient', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    // Build from a copy so real credential env vars never leak into the test env.
    const env = { ...originalEnv };
    delete env.SUPABASE_READ_REPLICA_URL;
    delete env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    delete env.SUPABASE_PUBLISHABLE_KEY;
    process.env = {
      ...env,
      NEXT_PUBLIC_SUPABASE_URL: 'https://default.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'default-anon-key',
      SUPABASE_SERVICE_KEY: 'server-service-key',
    };
    const { createServerClient } = require('@supabase/ssr');
    createServerClient.mockReturnValue({ from: jest.fn() });
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  test('uses service key when called inside use cache scope without auth cookies', async () => {
    const { cookies } = require('next/headers');
    cookies.mockRejectedValueOnce(new Error('cookies() called inside use cache'));
    const { createServerClient } = require('@supabase/ssr');

    await createReadReplicaClient();

    expect(createServerClient).toHaveBeenCalledWith(
      'https://default.supabase.co',
      'server-service-key',
      expect.any(Object)
    );
  });

  test('uses anon key when authenticated session cookies are provided', async () => {
    const { createServerClient } = require('@supabase/ssr');

    await createReadReplicaClient([{ name: 'sb-default-auth-token', value: 'jwt-123' }]);

    expect(createServerClient).toHaveBeenCalledWith(
      'https://default.supabase.co',
      'default-anon-key',
      expect.any(Object)
    );
  });
});
