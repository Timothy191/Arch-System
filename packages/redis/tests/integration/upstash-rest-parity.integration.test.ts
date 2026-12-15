/**
 * @jest-environment node
 *
 * Real-server parity for the serverless HTTP (Upstash REST) transport.
 *
 * Production talks to Redis over Upstash REST while development and the rest
 * of the integration suite use TCP. Unit tests mock the transport, so they
 * cannot catch a capability that exists on TCP but not over REST. These tests
 * exercise the same façade entry points against a real REST endpoint and are
 * skipped unless both variables are present:
 *
 *   UPSTASH_REDIS_REST_URL=... UPSTASH_REDIS_REST_TOKEN=... \
 *     pnpm --filter @repo/redis test:integration --testPathPatterns upstash-rest-parity
 *
 * Every key carries a per-run token; cache keys are deleted on the way out and
 * counters/locks expire through their own TTLs.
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

import { incrementCounter, readCounter } from '../../src/analytics';
import { cacheDelete, cacheGet, cacheSetWithTags } from '../../src/cache';
import { closeRedis, getRedisClient, isServerlessRedis } from '../../src/client';
import { acquireLock, releaseLock } from '../../src/locks';
import { currentTransport } from '../../src/raw';
import { flushStats } from '../../src/stats';

const REST_URL = process.env.UPSTASH_REDIS_REST_URL;
const REST_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN;
const describeRest = REST_URL && REST_TOKEN ? describe : describe.skip;

describeRest('Upstash REST transport parity', () => {
  const runId = `it-rest-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const originalRedisUrl = process.env.REDIS_URL;
  const originalRestToken = process.env.UPSTASH_REDIS_REST_TOKEN;

  beforeAll(() => {
    // An http(s) REDIS_URL selects the REST adapter regardless of NODE_ENV.
    process.env.REDIS_URL = REST_URL as string;
    process.env.UPSTASH_REDIS_REST_TOKEN = REST_TOKEN as string;
  });

  afterAll(async () => {
    // Drain pending cache-stats telemetry over REST before the transport is
    // closed and the TCP URL is restored. The stats flush timer (5s, unref'd)
    // would otherwise fire after teardown, reconnect over TCP, and leave an
    // open socket that keeps Jest alive.
    try {
      await flushStats();
      await closeRedis();
    } finally {
      if (originalRedisUrl === undefined) delete process.env.REDIS_URL;
      else process.env.REDIS_URL = originalRedisUrl;
      if (originalRestToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
      else process.env.UPSTASH_REDIS_REST_TOKEN = originalRestToken;
    }
  });

  it('selects the serverless REST transport', async () => {
    await getRedisClient();
    expect(isServerlessRedis()).toBe(true);
    expect(currentTransport()).toBe('serverless-rest');
  });

  it('round-trips cached values with a TTL', async () => {
    const key = `${runId}:cache`;
    await cacheSetWithTags(key, { site: 'LPX-105', tonnes: 42 }, 60);

    await expect(cacheGet(key)).resolves.toEqual({ site: 'LPX-105', tonnes: 42 });

    await cacheDelete(key);
    await expect(cacheGet(key)).resolves.toBeNull();
  });

  it('increments and reads analytics counters', async () => {
    const name = `${runId}:counter`;
    await incrementCounter(name, { by: 2 });
    await incrementCounter(name, { by: 3 });
    await expect(readCounter(name)).resolves.toBe(5);
  });

  it('acquires, fences, and releases a distributed lock', async () => {
    const handle = await acquireLock(`${runId}:lock`, { ttlMs: 10_000 });
    expect(handle).not.toBeNull();

    await expect(acquireLock(`${runId}:lock`, { ttlMs: 10_000 })).resolves.toBeNull();
    await expect(releaseLock(handle!)).resolves.toBe(true);
  });
});
