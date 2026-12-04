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
 * @swagger
 * /api/health/cache:
 *   get:
 *     summary: Cache health check
 *     description: Returns cache statistics including hit rate, hits, misses, and Redis connection status. Monitors the performance of the caching layer used for department slug resolution.
 *     tags:
 *       - Health
 *     responses:
 *       200:
 *         description: Cache health status
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   enum: [healthy, degraded]
 *                 hitRate:
 *                   type: number
 *                   description: Cache hit rate (0-1)
 *                 hits:
 *                   type: integer
 *                 misses:
 *                   type: integer
 *                 redisConnected:
 *                   type: boolean
 *                 timestamp:
 *                   type: string
 *                   format: date-time
 */

import { getCacheStats, getRedisClient } from '@repo/redis';
import { NextResponse } from 'next/server';

export async function GET() {
  const stats = await getCacheStats();
  let redisConnected = false;
  try {
    const redis = await getRedisClient();
    redisConnected = redis.isOpen ?? false;
  } catch {
    // Redis not available
  }

  const total = stats.hits + stats.misses;
  const hitRate = total > 0 ? Math.round((stats.hits / total) * 10000) / 10000 : 0;

  return NextResponse.json(
    {
      status: redisConnected ? 'healthy' : 'degraded',
      hitRate,
      ...stats,
      redisConnected,
      timestamp: new Date().toISOString(),
    },
    {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      },
    }
  );
}
