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

import { readDeployBuildMeta, runDeployHealthChecks } from '@/lib/observability/deploy-health';
import { GET } from './route';

jest.mock('@repo/supabase/server', () => ({
  createServerSupabaseClient: jest.fn(),
}));

jest.mock('@repo/redis', () => ({
  getRedisClient: jest.fn(),
}));

const { createServerSupabaseClient } = require('@repo/supabase/server');
const { getRedisClient } = require('@repo/redis');

describe('GET /api/health/deploy', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns 200 with ok checks and never leaks configured secret values', async () => {
    process.env.SUPABASE_SERVICE_KEY = 'secret-sb-service-key-value';
    process.env.CRON_SECRET = 'secret-cron-token-value';
    process.env.REDIS_URL = 'rediss://default:secret-redis-pass@upstash.io:6379';

    createServerSupabaseClient.mockResolvedValue({
      from: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue({ data: [{ id: 'm-1' }], error: null }),
    });
    getRedisClient.mockResolvedValue({
      ping: jest.fn().mockResolvedValue('PONG'),
    });

    const res = await GET();
    const rawBody = await res.text();
    const body = JSON.parse(rawBody);

    expect(res.status).toBe(200);
    expect(body).toEqual({
      status: 'ok',
      checks: { supabase: 'ok', redis: 'ok' },
      gitSha: expect.any(String),
      builtAt: expect.any(String),
    });
    expect(rawBody).not.toContain('secret-sb-service-key-value');
    expect(rawBody).not.toContain('secret-cron-token-value');
    expect(rawBody).not.toContain('secret-redis-pass');
  });

  it('returns 503 with redis: fail when Redis ping rejects', async () => {
    createServerSupabaseClient.mockResolvedValue({
      from: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue({ data: [{ id: 'm-1' }], error: null }),
    });
    getRedisClient.mockResolvedValue({
      ping: jest.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    });

    const res = await GET();
    const body = await res.json();

    expect(res.status).toBe(503);
    expect(body.status).toBe('fail');
    expect(body.checks).toEqual({ supabase: 'ok', redis: 'fail' });
  });

  it('returns timeout when Supabase probe exceeds timeout budget', async () => {
    createServerSupabaseClient.mockReturnValue(new Promise(() => undefined));
    getRedisClient.mockResolvedValue({
      ping: jest.fn().mockResolvedValue('PONG'),
    });

    const payload = await runDeployHealthChecks(25);
    expect(payload.status).toBe('fail');
    expect(payload.checks).toEqual({ supabase: 'timeout', redis: 'ok' });
  });

  it('falls back to VERCEL_GIT_COMMIT_SHA and BUILD_TIMESTAMP when build-meta.json is absent', () => {
    const prevVercelSha = process.env.VERCEL_GIT_COMMIT_SHA;
    const cwdSpy = jest.spyOn(process, 'cwd').mockReturnValue('/nonexistent-cwd-for-test');
    process.env.VERCEL_GIT_COMMIT_SHA = '1234567890abcdef1234567890abcdef12345678';

    try {
      const meta = readDeployBuildMeta();
      expect(meta.gitSha).toBe('1234567890abcdef1234567890abcdef12345678');
      expect(meta.builtAt).not.toBe('unknown');
    } finally {
      cwdSpy.mockRestore();
      if (prevVercelSha === undefined) {
        delete process.env.VERCEL_GIT_COMMIT_SHA;
      } else {
        process.env.VERCEL_GIT_COMMIT_SHA = prevVercelSha;
      }
    }
  });
});
