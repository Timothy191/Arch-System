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
 * /api/control-room/scada-status:
 *   get:
 *     summary: Retrieve SCADA & Redis Degraded Status
 *     description: Returns SCADA server health with state machine, hysteresis, and outage tracking.
 *     tags:
 *       - Control Room
 */

import { getRedisClient } from '@repo/redis';
import { getAuthenticatedEmployee } from '@repo/supabase';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { NextResponse } from 'next/server';
import { applyCors } from '@/lib/api/cors';
import { logError } from '@/lib/errors/error-logger';
import { addEvent, setAttributes, withAsyncSpan } from '@/lib/observability/tracing';

const ALLOWED_ROLES = new Set(['admin', 'operator', 'supervisor', 'control_room_operator']);
const SCADA_STATE_KEY = 'control-room:scada:state';

export async function GET(req: Request) {
  return withAsyncSpan('api_scada_status', {}, async () => {
    try {
      const startTime = Date.now();
      let latencyMs = 0;
      let redisConnected = false;
      let redisReadError = false;
      let lastGoodAt: string | null = null;
      let _previousState = 'offline';
      let cachedTagCount = 0;

      const redis = await getRedisClient().catch(() => null);
      const supabase = await createServerSupabaseClient();
      const principal = await getAuthenticatedEmployee(supabase);
      if (!principal) {
        return NextResponse.json(
          { success: false, error: { message: 'Unauthorized', code: 'UNAUTHORIZED' } },
          { status: 401 }
        );
      }
      if (!principal.employee || !ALLOWED_ROLES.has(principal.employee.role)) {
        return NextResponse.json(
          { success: false, error: { message: 'Forbidden', code: 'FORBIDDEN' } },
          { status: 403 }
        );
      }
      if (redis) {
        redisConnected = true;
        try {
          // Use SCAN (non-blocking) instead of KEYS (blocking) per Redis best practice.
          // KEYS blocks the single-threaded Redis event loop; SCAN iterates in chunks.
          let tagCount = 0;
          let cursor = 0;
          do {
            const result = (await redis.scan(cursor, {
              MATCH: 'telemetry:last:*',
              COUNT: 100,
            })) as { cursor: number; keys: string[] };
            cursor = result.cursor;
            tagCount += result.keys?.length ?? 0;
          } while (cursor !== 0);

          const [savedStateStr] = await Promise.all([
            typeof redis.get === 'function' ? redis.get(SCADA_STATE_KEY).catch(() => null) : null,
          ]);
          cachedTagCount = tagCount;
          if (savedStateStr) {
            const parsed = JSON.parse(savedStateStr);
            lastGoodAt = parsed.lastGoodAt || null;
            _previousState = parsed.state || 'offline';
          }
        } catch (e) {
          redisConnected = false;
          redisReadError = true;
          logError(e, { context: 'scada_status_cache_read' });
        }
      }

      latencyMs = Date.now() - startTime;

      setAttributes({
        scada_healthy: redisConnected,
        latency_ms: latencyMs,
        breaker_tripped: false,
      });

      let currentState = 'offline';
      if (redisConnected) {
        currentState = 'healthy';
        lastGoodAt = new Date().toISOString();
      } else {
        currentState = 'degraded';
      }

      const reasons: string[] = [];
      if (!redisConnected) {
        reasons.push(
          redisReadError ? 'Redis telemetry cache read failed' : 'Redis telemetry cache unavailable'
        );
      }

      const isStale = !!lastGoodAt && Date.now() - new Date(lastGoodAt).getTime() > 60000;

      const payload = {
        status: currentState,
        state: currentState,
        redis_connected: redisConnected,
        cached_tag_count: cachedTagCount,
        breakerTripped: false,
        latencyMs,
        lastGoodAt,
        staleSince: isStale ? lastGoodAt : null,
        reasons,
        timestamp: new Date().toISOString(),
      };

      if (redis && typeof redis.set === 'function') {
        try {
          await redis.set(SCADA_STATE_KEY, JSON.stringify(payload), { EX: 60 });
        } catch (cacheErr) {
          logError(cacheErr, { context: 'scada_status_cache_write' });
        }
      }

      addEvent('scada_probe_complete', { state: currentState, latencyMs });
      return applyCors(
        req,
        NextResponse.json(payload, {
          headers: {
            'Server-Timing': `redis;dur=${latencyMs}, total;dur=${latencyMs}`,
          },
        })
      );
    } catch (err: unknown) {
      logError(err, { context: 'scada_status_error' });
      return NextResponse.json(
        { success: false, error: { message: 'Internal server error', code: 'API_ERROR' } },
        { status: 500 }
      );
    }
  });
}
