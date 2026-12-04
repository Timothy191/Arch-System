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

import {
  computeAdaptiveTtl,
  getKeyFrequency,
  mutateCache,
  RedisCircuitBreaker,
  recordKeyAccess,
  schedulePredictiveCacheWarm,
  swrCacheWrap,
} from '../src/adaptive';
import { cacheDelete, clearMemoryCache } from '../src/cache';

const rawStore = new Map<string, string>();

jest.mock('../src/stats', () => ({
  recordCacheHit: jest.fn(),
  recordCacheMiss: jest.fn(),
  recordRedisError: jest.fn(),
  recordXFetchTrigger: jest.fn(),
}));

jest.mock('../src/client', () => ({
  getRedisClient: jest.fn(async () => ({
    get: jest.fn(async (key: string) => rawStore.get(key) ?? null),
    setEx: jest.fn(async (key: string, _ttl: number, value: string) => {
      rawStore.set(key, value);
      return 'OK';
    }),
    del: jest.fn(async (key: string) => (rawStore.delete(key) ? 1 : 0)),
    isOpen: true,
  })),
  createRedisSubscriber: jest.fn(async () => ({
    subscribe: jest.fn(async () => undefined),
  })),
  closeRedis: jest.fn(async () => undefined),
}));

const runId = `${process.pid.toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const keyFor = (label: string) => `test:swr:${label}:${runId}`;

const createdKeys: string[] = [];
const track = (key: string) => {
  createdKeys.push(key);
  return key;
};

describe('Autonomously Adaptive Caching Engine', () => {
  beforeEach(() => {
    rawStore.clear();
    clearMemoryCache();
    jest.clearAllMocks();
  });

  afterEach(async () => {
    await Promise.all(createdKeys.splice(0).map((key) => cacheDelete(key)));
  });

  describe('TinyLFU Frequency Tracker (Dragonfly/Redis)', () => {
    it('accurately increments and tracks access frequency', () => {
      const key = track(keyFor('frequency'));
      expect(getKeyFrequency(key)).toBe(0);

      const score1 = recordKeyAccess(key);
      expect(score1).toBe(1);

      const score2 = recordKeyAccess(key);
      expect(score2).toBeGreaterThanOrEqual(1.9);
      expect(getKeyFrequency(key)).toBeGreaterThanOrEqual(1.8);
    });
  });

  describe('Adaptive TTL with Avalanche Jitter', () => {
    it('computes dynamic TTL scaled by key access frequency', () => {
      const key = track(keyFor('metrics'));
      const baseTtl = 60;

      // Single access -> baseline TTL with +/- 10% jitter
      const ttl1 = computeAdaptiveTtl(key, { baseTtlSeconds: baseTtl });
      expect(ttl1).toBeGreaterThanOrEqual(baseTtl * 0.85);
      expect(ttl1).toBeLessThanOrEqual(baseTtl * 1.15);

      // Access repeatedly to simulate hot key
      for (let i = 0; i < 15; i++) {
        recordKeyAccess(key);
      }

      const hotTtl = computeAdaptiveTtl(key, { baseTtlSeconds: baseTtl });
      // Hot key should scale up significantly (above base TTL)
      expect(hotTtl).toBeGreaterThan(baseTtl);
    });
  });

  describe('BFE Adaptive Circuit Breaker', () => {
    it('transitions between CLOSED, OPEN, and HALF_OPEN states', () => {
      const breaker = new RedisCircuitBreaker({
        failureThreshold: 3,
        cooldownPeriodMs: 50,
      });

      expect(breaker.getState()).toBe('CLOSED');
      expect(breaker.isOpen()).toBe(false);

      breaker.recordFailure();
      breaker.recordFailure();
      expect(breaker.getState()).toBe('CLOSED');

      // 3rd failure trips the breaker open
      breaker.recordFailure();
      expect(breaker.getState()).toBe('OPEN');
      expect(breaker.isOpen()).toBe(true);

      // Success resets after cooldown
      return new Promise<void>((resolve) => {
        setTimeout(() => {
          expect(breaker.getState()).toBe('HALF_OPEN');
          breaker.recordSuccess();
          expect(breaker.getState()).toBe('CLOSED');
          resolve();
        }, 60);
      });
    });
  });

  describe('Serverless SWR with Single-Flight Coalescing (Vercel SWR & Nuke)', () => {
    it('coalesces concurrent cache misses into a single fetch invocation', async () => {
      let callCount = 0;
      const fetcher = async () => {
        callCount++;
        await new Promise((r) => setTimeout(r, 20));
        return { status: 'operational', timestamp: Date.now() };
      };

      const key = track(keyFor('coalesce'));

      // 5 concurrent requests executed at the exact same moment
      const results = await Promise.all([
        swrCacheWrap(key, fetcher),
        swrCacheWrap(key, fetcher),
        swrCacheWrap(key, fetcher),
        swrCacheWrap(key, fetcher),
        swrCacheWrap(key, fetcher),
      ]);

      expect(callCount).toBe(1);
      expect(results[0].status).toBe('operational');
      expect(results[1].timestamp).toBe(results[0].timestamp);
    });

    it('performs negative caching on null/empty results to prevent cache penetration', async () => {
      let callCount = 0;
      const nullFetcher = async () => {
        callCount++;
        return null;
      };

      const key = track(keyFor('null-penetration'));

      const res1 = await swrCacheWrap(key, nullFetcher, { negativeCacheTtl: 10 });
      expect(res1).toBeNull();
      expect(callCount).toBe(1);

      // Second read hits negative cache, avoiding fetcher re-invocation
      const res2 = await swrCacheWrap(key, nullFetcher, { negativeCacheTtl: 10 });
      expect(res2).toBeNull();
      expect(callCount).toBe(1);
    });

    it('supports optimistic mutation via mutateCache', async () => {
      const key = track(keyFor('mutation'));
      const initial = { count: 1 };
      await mutateCache(key, initial);

      const read = await swrCacheWrap(key, async () => ({ count: 99 }));
      expect(read.count).toBe(1);
    });
  });

  describe('Predictive Cache Warming', () => {
    it('warms keys with frequency >= minFrequency and skips others', async () => {
      const hotKey = track(keyFor('warm-hot'));
      const coldKey = track(keyFor('warm-cold'));

      recordKeyAccess(hotKey);
      recordKeyAccess(hotKey);
      recordKeyAccess(hotKey);

      const hotFetcher = jest.fn(async () => ({ temperature: 'hot' }));
      const coldFetcher = jest.fn(async () => ({ temperature: 'cold' }));

      const { warmedKeys, skippedKeys } = await schedulePredictiveCacheWarm([
        { key: hotKey, fetcher: hotFetcher, minFrequency: 2 },
        { key: coldKey, fetcher: coldFetcher, minFrequency: 2 },
      ]);

      expect(warmedKeys).toContain(hotKey);
      expect(skippedKeys).toContain(coldKey);
      expect(hotFetcher).toHaveBeenCalledTimes(1);
      expect(coldFetcher).not.toHaveBeenCalled();
    });
  });
});
