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

import { clientLogPayloadSchema } from '@repo/contract';
import { serverLogger as logger } from '@repo/logger';
import { NextResponse } from 'next/server';
import { withRateLimit } from '@/lib/api/rate-limit-middleware';

const HTTP_BAD_REQUEST = 400;
const CLIENT_LOG_RATE_LIMIT = { windowMs: 60_000, maxRequests: 60 } as const;
const RESERVED_LOG_KEYS = new Set([
  'level',
  'msg',
  'time',
  'v',
  'pid',
  'hostname',
  '__proto__',
  'constructor',
  'prototype',
]);

function sanitizeClientData(rawData: unknown): Record<string, unknown> {
  if (!rawData || typeof rawData !== 'object' || Array.isArray(rawData)) {
    return {};
  }
  const safeEntries: Record<string, unknown> = {};
  for (const [key, entryValue] of Object.entries(rawData as Record<string, unknown>)) {
    if (!RESERVED_LOG_KEYS.has(key)) {
      safeEntries[key] = entryValue;
    }
  }
  return safeEntries;
}

async function handlePost(req: Request): Promise<NextResponse> {
  try {
    const rawBody: unknown = await req.json();
    const parsed = clientLogPayloadSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ success: false }, { status: HTTP_BAD_REQUEST });
    }

    const { level, msg, timestamp, data } = parsed.data;
    const safeData = sanitizeClientData(data);

    // Server-side logging of client-side events
    const clientLogPrefix = '[CLIENT]';

    switch (level) {
      case 'error':
        logger.error({ clientTimestamp: timestamp, ...safeData }, `${clientLogPrefix} ${msg}`);
        break;
      case 'warn':
        logger.warn({ clientTimestamp: timestamp, ...safeData }, `${clientLogPrefix} ${msg}`);
        break;
      case 'info':
        logger.info({ clientTimestamp: timestamp, ...safeData }, `${clientLogPrefix} ${msg}`);
        break;
      default:
        logger.debug({ clientTimestamp: timestamp, ...safeData }, `${clientLogPrefix} ${msg}`);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error({ error }, 'Failed to parse client log payload');
    return NextResponse.json({ success: false }, { status: HTTP_BAD_REQUEST });
  }
}

export async function POST(req: Request): Promise<NextResponse> {
  return withRateLimit(req, () => handlePost(req), { customLimit: CLIENT_LOG_RATE_LIMIT });
}
