/**
 * @jest-environment node
 */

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
import { NextRequest, NextResponse } from 'next/server';
import { skipForInternal, withRateLimit } from './rate-limit-middleware';

const mockCache = new Map<string, string>();

const redisState = { available: true };

jest.mock('@repo/redis', () => ({
  getRedisClient: jest.fn(async () => {
    if (!redisState.available) throw new Error('ECONNREFUSED');
    return { get: jest.fn(async () => null) };
  }),
  // Emulates `incrWithExpire`: INCR + PEXPIRE applied as one atomic step.
  incrWithExpire: jest.fn(async (key: string, options: { ttlMs: number }) => {
    const count = parseInt(mockCache.get(key) || '0', 10) + 1;
    mockCache.set(key, String(count));
    return { value: count, resetMs: options.ttlMs };
  }),
}));

const { incrWithExpire } = jest.requireMock('@repo/redis') as { incrWithExpire: jest.Mock };

function makeRequest(url: string, headers?: Record<string, string>): NextRequest {
  return new NextRequest(url, { headers });
}

const handler = jest.fn(async () => NextResponse.json({ ok: true }));

describe('withRateLimit', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCache.clear();
    handler.mockResolvedValue(NextResponse.json({ ok: true }));
  });

  it('allows the first request and adds rate limit headers', async () => {
    const req = makeRequest('http://localhost/api/export/machines');
    const res = await withRateLimit(req, handler);

    expect(res.status).toBe(200);
    expect(res.headers.get('X-RateLimit-Limit')).toBeTruthy();
    expect(res.headers.get('X-RateLimit-Remaining')).toBeTruthy();
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('blocks requests when limit is exceeded and does not call handler', async () => {
    const req = makeRequest('http://localhost/api/ai/chat', {
      'x-forwarded-for': '10.0.0.1',
    });

    // Exhaust the AI limit (30 req/min)
    for (let i = 0; i < 30; i++) {
      await withRateLimit(
        makeRequest('http://localhost/api/ai/chat', {
          'x-forwarded-for': '10.0.0.1',
        }),
        handler
      );
    }

    handler.mockClear();
    const blockedRes = await withRateLimit(req, handler);

    expect(blockedRes.status).toBe(429);
    expect(handler).not.toHaveBeenCalled();
    const body = await blockedRes.json();
    expect(body.error).toBe('Rate limit exceeded');
    expect(blockedRes.headers.get('Retry-After')).toBeTruthy();
  });

  it('returns 429 headers without calling handler when rate limited', async () => {
    const customLimit = { windowMs: 60_000, maxRequests: 1 };
    const req = makeRequest('http://localhost/api/test', {
      'x-forwarded-for': '10.0.0.2',
    });

    await withRateLimit(req, handler, { customLimit });
    handler.mockClear();

    const res = await withRateLimit(
      makeRequest('http://localhost/api/test', {
        'x-forwarded-for': '10.0.0.2',
      }),
      handler,
      { customLimit }
    );

    expect(res.status).toBe(429);
    expect(handler).not.toHaveBeenCalled();
    expect(res.headers.get('X-RateLimit-Remaining')).toBe('0');
  });

  it('skips rate limiting when skipIf returns true', async () => {
    const customLimit = { windowMs: 60_000, maxRequests: 0 };
    const req = makeRequest('http://localhost/api/test');

    const res = await withRateLimit(req, handler, {
      customLimit,
      skipIf: () => true,
    });

    expect(res.status).toBe(200);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('does not allow DISABLE_RATE_LIMIT=true to bypass rate limiting in production', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevDisable = process.env.DISABLE_RATE_LIMIT;
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    process.env.DISABLE_RATE_LIMIT = 'true';

    try {
      const customLimit = { windowMs: 60_000, maxRequests: 1 };
      const req = makeRequest('http://localhost/api/prod-test', {
        'x-forwarded-for': '10.0.0.99',
      });

      await withRateLimit(req, handler, { customLimit });
      handler.mockClear();

      const res = await withRateLimit(
        makeRequest('http://localhost/api/prod-test', {
          'x-forwarded-for': '10.0.0.99',
        }),
        handler,
        { customLimit }
      );

      expect(res.status).toBe(429);
      expect(handler).not.toHaveBeenCalled();
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
      if (prevDisable === undefined) {
        delete process.env.DISABLE_RATE_LIMIT;
      } else {
        process.env.DISABLE_RATE_LIMIT = prevDisable;
      }
    }
  });

  it('does not trust the client-supplied x-user-id header', async () => {
    const customLimit = { windowMs: 60_000, maxRequests: 1 };

    await withRateLimit(
      makeRequest('http://localhost/api/ai/chat', { 'x-user-id': 'user-abc' }),
      handler,
      { customLimit }
    );
    handler.mockClear();

    // Same network identity, different claimed user — the bucket is shared.
    const res = await withRateLimit(
      makeRequest('http://localhost/api/ai/chat', { 'x-user-id': 'user-xyz' }),
      handler,
      { customLimit }
    );

    expect(res.status).toBe(429);
    expect(handler).not.toHaveBeenCalled();
  });

  it('uses a separate counter per endpoint path', async () => {
    const customLimit = { windowMs: 60_000, maxRequests: 1 };
    const headers = { 'x-forwarded-for': '10.0.0.60' };

    await withRateLimit(makeRequest('http://localhost/api/export/machines', headers), handler, {
      customLimit,
    });
    handler.mockClear();

    const res = await withRateLimit(
      makeRequest('http://localhost/api/export/reports', headers),
      handler,
      { customLimit }
    );

    expect(res.status).toBe(200);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('bypasses rate limiting for whitelisted IPs', async () => {
    const req = makeRequest('http://localhost/api/export/machines', {
      'x-forwarded-for': '127.0.0.1',
    });
    const res = await withRateLimit(req, handler);

    expect(res.status).toBe(200);
    expect(res.headers.get('X-RateLimit-Limit')).toBeNull();
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('counts through the atomic Redis primitive when Redis is reachable', async () => {
    const req = makeRequest('http://localhost/api/export/machines', {
      'x-forwarded-for': '10.0.0.50',
    });

    const res = await withRateLimit(req, handler);

    expect(res.status).toBe(200);
    expect(incrWithExpire).toHaveBeenCalledWith(expect.stringContaining('ratelimit:'), {
      ttlMs: expect.any(Number),
    });
  });

  it('falls back to the in-process counter when Redis is unreachable', async () => {
    redisState.available = false;
    const req = makeRequest('http://localhost/api/export/machines', {
      'x-forwarded-for': '10.0.0.51',
    });

    const res = await withRateLimit(req, handler, {
      customLimit: { windowMs: 60_000, maxRequests: 2 },
    });

    redisState.available = true;

    expect(res.status).toBe(200);
    expect(res.headers.get('RateLimit')).toContain('remaining=1');
  });

  it('halves request limits when system is under high load', async () => {
    process.env.ENABLE_LOAD_ADAPTIVE_TEST = 'true';
    const os = require('node:os');
    const originalLoadavg = os.loadavg;
    const originalCpus = os.cpus;

    // Mock high CPU load: 4 CPUs, load average of 8.0 (200% utilization)
    os.loadavg = () => [8.0, 8.0, 8.0];
    os.cpus = () => Array(4).fill({});

    const req = makeRequest('http://localhost/api/export/machines', {
      'x-forwarded-for': '10.0.0.99',
    });
    const customLimit = { windowMs: 60_000, maxRequests: 10 };
    const res = await withRateLimit(req, handler, { customLimit });

    expect(res.status).toBe(200);
    // Limit of 10 should be halved to 5
    expect(res.headers.get('X-RateLimit-Limit')).toBe('5');

    // Restore original functions
    os.loadavg = originalLoadavg;
    os.cpus = originalCpus;
    delete process.env.ENABLE_LOAD_ADAPTIVE_TEST;
  });
});

describe('skipForInternal', () => {
  const originalEnv = process.env.INTERNAL_API_SECRET;

  beforeAll(() => {
    process.env.INTERNAL_API_SECRET = 'test-secret-123';
  });

  afterAll(() => {
    process.env.INTERNAL_API_SECRET = originalEnv;
  });

  it('returns true when secret matches', () => {
    const req = makeRequest('http://localhost/api/sync/playback', {
      'x-internal-secret': 'test-secret-123',
    });
    expect(skipForInternal(req)).toBe(true);
  });

  it('returns false when secret does not match', () => {
    const req = makeRequest('http://localhost/api/sync/playback', {
      'x-internal-secret': 'wrong-secret',
    });
    expect(skipForInternal(req)).toBe(false);
  });
});
