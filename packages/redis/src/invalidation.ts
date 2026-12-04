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

import { incrementCounter } from './analytics';
import { getRedisClient } from './client';
import { getCircuitGuardedRedisClient } from './internal-utils';
import { memoryDeleteByPrefix, memoryDeleteKeys } from './l1';

const TAG_PREFIX = 'arch:__tags__';
const BROADCAST_CHANNEL = 'cache:invalidate:broadcast';
export const TAG_INDEX_TTL_SECONDS = 86_400;
const SCAN_COUNT = 100;
/**
 * A broadcast is one Pub/Sub message: past this many keys the payload is
 * dropped rather than shipping a megabyte of JSON to every subscriber.
 * Peers still converge because the L2 keys themselves were already unlinked.
 */
const BROADCAST_KEY_LIMIT = 1_000;

/** Envelope understood by the L1 subscriber in `cache.ts`. */
type InvalidationBroadcast =
  | { type: 'keys'; keys: string[] }
  | { type: 'prefixes'; prefixes: string[] };

async function broadcast(payload: InvalidationBroadcast): Promise<void> {
  try {
    const redis = await getRedisClient();
    await redis.publish(BROADCAST_CHANNEL, JSON.stringify(payload));
  } catch (err) {
    console.warn('[redis:invalidation:broadcast] Failed to publish invalidation broadcast:', err);
    await incrementCounter('cache.invalidate.broadcast_failed');
  }
}

/**
 * Associate a cache key with one or more tags in Redis.
 * Tags are stored as Redis Sets under arch:__tags__:<tag>.
 * Issued as a single pipelined round-trip rather than one command per tag.
 */
export async function indexCacheKeyByTags(key: string, tags: string[]): Promise<void> {
  if (tags.length === 0) return;
  const redis = await getCircuitGuardedRedisClient('redis:invalidation:getRedisClientSafe');
  if (!redis) return;
  try {
    const pipeline = redis.multi();
    for (const tag of tags) {
      pipeline.sAdd(`${TAG_PREFIX}:${tag}`, key);
    }
    if (typeof (pipeline as { expire?: unknown }).expire === 'function') {
      for (const tag of tags) {
        (pipeline as { expire: (k: string, s: number) => void }).expire(
          `${TAG_PREFIX}:${tag}`,
          TAG_INDEX_TTL_SECONDS
        );
      }
    }
    await pipeline.exec();
  } catch (err) {
    // Tag index inconsistency is acceptable; a miss costs one recompute.
    console.warn('[redis:invalidation:indexCacheKeyByTags] Failed to index cache key tags:', err);
    await incrementCounter('cache.invalidate.tag_index_failed');
  }
}

/**
 * Invalidate all cache keys associated with the given tags.
 * Uses SSCAN (not SMEMBERS) to avoid blocking, then UNLINK (non-blocking delete).
 *
 * The local L1 cache is purged unconditionally, BEFORE the broadcast, so
 * correctness on this instance never depends on Pub/Sub — which the serverless
 * REST transport cannot provide at all.
 */
export async function cacheInvalidateTags(tags: string[]): Promise<number> {
  if (tags.length === 0) return 0;
  const redis = await getCircuitGuardedRedisClient('redis:invalidation:getRedisClientSafe');
  if (!redis) return 0;

  let deleted = 0;
  const touched: string[] = [];

  try {
    for (const tag of tags) {
      const tagKey = `${TAG_PREFIX}:${tag}`;
      const keysToDelete: string[] = [];

      for await (const member of redis.sScanIterator(tagKey, { COUNT: SCAN_COUNT })) {
        keysToDelete.push(member);
        if (keysToDelete.length >= SCAN_COUNT) {
          await redis.unlink(keysToDelete);
          // Purge L1 first so this instance is never serving a deleted key.
          memoryDeleteKeys(keysToDelete);
          if (touched.length <= BROADCAST_KEY_LIMIT) touched.push(...keysToDelete);
          deleted += keysToDelete.length;
          keysToDelete.length = 0;
        }
      }

      if (keysToDelete.length > 0) {
        await redis.unlink(keysToDelete);
        memoryDeleteKeys(keysToDelete);
        if (touched.length <= BROADCAST_KEY_LIMIT) touched.push(...keysToDelete);
        deleted += keysToDelete.length;
      }

      await redis.unlink(tagKey);
    }

    // Best-effort cross-instance L1 invalidation. Peers only know how to purge
    // explicit keys or prefixes, so the resolved key set is what ships.
    if (deleted > 0) {
      if (deleted <= BROADCAST_KEY_LIMIT) {
        await broadcast({ type: 'keys', keys: touched });
      } else {
        await incrementCounter('cache.invalidate.broadcast_skipped', { dimension: tags.join(',') });
      }
    }
  } catch (err) {
    console.warn('[redis:invalidation:cacheInvalidateTags] Tag invalidation failed:', err);
    await incrementCounter('cache.invalidate.failed', { dimension: 'tags' });
  }

  return deleted;
}

const DEFAULT_TAG_BATCH_SIZE = 100;

/**
 * Batch invalidate all cache keys associated with multiple tags.
 * Deduplicates tags, scans tag sets, purges local L1 BEFORE broadcasting,
 * unlinks keys and tag sets in chunks of batchSize, and emits at most a single broadcast.
 */
export async function cacheInvalidateTagsBatch(
  tags: readonly string[],
  options?: { batchSize?: number }
): Promise<number> {
  if (tags.length === 0) return 0;
  const redis = await getCircuitGuardedRedisClient('redis:invalidation:getRedisClientSafe');
  if (!redis) return 0;

  const batchSize = options?.batchSize ?? DEFAULT_TAG_BATCH_SIZE;
  const uniqueTags = Array.from(new Set(tags));
  let totalDeleted = 0;
  const touchedKeys: string[] = [];
  const tagKeysToDelete: string[] = [];

  try {
    for (const tag of uniqueTags) {
      const tagKey = `${TAG_PREFIX}:${tag}`;
      tagKeysToDelete.push(tagKey);

      const keysForTag: string[] = [];
      for await (const member of redis.sScanIterator(tagKey, { COUNT: batchSize })) {
        keysForTag.push(member);
        if (keysForTag.length >= batchSize) {
          memoryDeleteKeys(keysForTag);
          await redis.unlink(keysForTag);
          if (touchedKeys.length <= BROADCAST_KEY_LIMIT) {
            touchedKeys.push(...keysForTag);
          }
          totalDeleted += keysForTag.length;
          keysForTag.length = 0;
        }
      }

      if (keysForTag.length > 0) {
        memoryDeleteKeys(keysForTag);
        await redis.unlink(keysForTag);
        if (touchedKeys.length <= BROADCAST_KEY_LIMIT) {
          touchedKeys.push(...keysForTag);
        }
        totalDeleted += keysForTag.length;
      }
    }

    for (let chunkIndex = 0; chunkIndex < tagKeysToDelete.length; chunkIndex += batchSize) {
      const tagChunk = tagKeysToDelete.slice(chunkIndex, chunkIndex + batchSize);
      await redis.unlink(tagChunk);
    }

    if (totalDeleted > 0) {
      if (totalDeleted <= BROADCAST_KEY_LIMIT) {
        await broadcast({ type: 'keys', keys: touchedKeys });
      } else {
        await incrementCounter('cache.invalidate.broadcast_skipped', {
          dimension: uniqueTags.join(','),
        });
      }
    }
  } catch (err) {
    console.warn(
      '[redis:invalidation:cacheInvalidateTagsBatch] Batch tag invalidation failed:',
      err
    );
    await incrementCounter('cache.invalidate.failed', { dimension: 'tags_batch' });
  }

  return totalDeleted;
}

/**
 * Invalidate all keys matching the given prefixes.
 * Uses SCAN (not KEYS) to avoid blocking the Redis server.
 *
 * The local L1 cache is purged unconditionally, BEFORE the broadcast, so
 * correctness on this instance never depends on Pub/Sub.
 */
export async function cacheInvalidatePrefixes(prefixes: string[]): Promise<number> {
  if (prefixes.length === 0) return 0;
  const redis = await getCircuitGuardedRedisClient('redis:invalidation:getRedisClientSafe');
  if (!redis) return 0;

  let deleted = 0;

  try {
    for (const prefix of prefixes) {
      // Drop the local copy first: correctness must not wait on a network round-trip.
      memoryDeleteByPrefix(prefix);

      const keysToDelete: string[] = [];

      for await (const key of redis.scanIterator({
        MATCH: `${prefix}*`,
        COUNT: SCAN_COUNT,
      })) {
        keysToDelete.push(key);
        if (keysToDelete.length >= SCAN_COUNT) {
          await redis.unlink(keysToDelete);
          deleted += keysToDelete.length;
          keysToDelete.length = 0;
        }
      }

      if (keysToDelete.length > 0) {
        await redis.unlink(keysToDelete);
        deleted += keysToDelete.length;
      }
    }

    // Best-effort cross-instance L1 invalidation.
    if (deleted > 0) {
      await broadcast({ type: 'prefixes', prefixes });
    }
  } catch (err) {
    console.warn('[redis:invalidation:cacheInvalidatePrefixes] Prefix invalidation failed:', err);
    await incrementCounter('cache.invalidate.failed', { dimension: 'prefixes' });
  }

  return deleted;
}
