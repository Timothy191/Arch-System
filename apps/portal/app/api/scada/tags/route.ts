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
 * /api/scada/tags:
 *   get:
 *     summary: FUXA WebAPI tag source (reverse-flow ingest)
 *     description: Serves the current telemetry tag values from the Redis cache in the FUXA WebAPI device shape (`[{id,name,value,type}]`). FUXA polls this endpoint via its WebAPI device `getTags` URL — FUXA exposes no /api/tag write endpoint, so ingest is pull-based (D2-a).
 *     tags:
 *       - SCADA
 *     responses:
 *       200:
 *         description: FUXA WebAPI tag array
 *         content:
 *           application/json:
 *             schema:
 *               type: array
 *               items:
 *                 type: object
 *                 properties:
 *                   id:
 *                     type: string
 *                   name:
 *                     type: string
 *                   value:
 *                     oneOf:
 *                       - type: number
 *                       - type: string
 *                       - type: "null"
 *                   type:
 *                     type: string
 *                     enum: [number, string]
 *       500:
 *         description: Failed to read SCADA tags
 */

import { getRedisClient } from '@repo/redis';
import { NextResponse } from 'next/server';
import { applyCors } from '@/lib/api/cors';
import { authorizeTelemetryStream } from '@/lib/api/telemetry-auth';

export interface FuxaWebApiTag {
  id: string;
  name: string;
  value: number | string | null;
  type: 'number' | 'string';
}

// AGENT-TRACE: FUXA ingests external data by *pulling* a flat tag list from a
// WebAPI device (upstream frangoteam/FUXA issue #650 + DeepWiki). The portal's
// telemetry is persisted to Redis by /api/telemetry/push; this route is the
// `getTags` source that FUXA polls. Configure a FUXA WebAPI device with
// getTags = http://host.docker.internal:3000/api/scada/tags (dev) — see
// docs/operations/fuxa-integration-plan.md.

export async function GET(req: Request) {
  const unauthorized = authorizeTelemetryStream(req);
  if (unauthorized) {
    return applyCors(req, unauthorized);
  }

  try {
    const redis = await getRedisClient();

    // Use SCAN (non-blocking) instead of KEYS (blocking) per Redis best practice.
    // KEYS blocks the single-threaded Redis event loop; SCAN iterates in chunks.
    const keys: string[] = [];
    let cursor = 0;
    do {
      const result = (await redis.scan(cursor, {
        MATCH: 'telemetry:last:*',
        COUNT: 100,
      })) as { cursor: number; keys: string[] };
      cursor = result.cursor;
      if (result.keys && result.keys.length > 0) {
        keys.push(...result.keys);
      }
    } while (cursor !== 0);

    const tags: FuxaWebApiTag[] = [];

    if (keys.length > 0) {
      const values = (await redis.mGet(keys)) as (string | null)[];
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        if (key === undefined) continue; // noUncheckedIndexedAccess guard
        const name = key.replace(/^telemetry:last:/, '');
        const raw = values[i] ?? null; // coalesce undefined → null
        const num = raw !== null ? Number(raw) : NaN;
        const isNum = !Number.isNaN(num);
        tags.push({
          id: name,
          name,
          value: isNum ? num : raw,
          type: isNum ? 'number' : 'string',
        });
      }
    }

    return applyCors(req, NextResponse.json(tags));
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to read SCADA tags';
    return NextResponse.json(
      { success: false, error: { message: message, code: 'API_ERROR' } },
      { status: 500 }
    );
  }
}
