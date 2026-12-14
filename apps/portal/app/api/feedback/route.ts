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

import { randomUUID } from 'node:crypto';
import { submitFeedbackSchema } from '@repo/contract';
import { serverLogger as logger } from '@repo/logger';
import { NextResponse } from 'next/server';
import { withRateLimit } from '@/lib/api/rate-limit-middleware';
import { recordSystemLog } from '@/lib/logging/system-logs';

const HTTP_BAD_REQUEST = 400;
const HTTP_INTERNAL_ERROR = 500;
const TICKET_ID_SLICE_LEN = 8;
const FEEDBACK_RATE_LIMIT = { windowMs: 60_000, maxRequests: 15 } as const;

async function handlePost(req: Request): Promise<NextResponse> {
  try {
    const rawBody: unknown = await req.json();
    const parsed = submitFeedbackSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: parsed.error.issues[0]?.message ?? 'Invalid feedback payload',
          code: 'VALIDATION_ERROR',
        },
        { status: HTTP_BAD_REQUEST }
      );
    }

    const { type, message, userEmail, pageUrl, rating, metadata } = parsed.data;
    const ticketId = `FB-${randomUUID().slice(0, TICKET_ID_SLICE_LEN).toUpperCase()}`;

    logger.info({ userEmail, metadata }, `[FEEDBACK] Type: ${type} - ${message}`);

    await recordSystemLog({
      level: type === 'bug' ? 'warn' : 'info',
      source: 'client',
      category: `feedback:${type}`,
      message,
      url: pageUrl,
      method: 'POST',
      context: {
        ticketId,
        userEmail: userEmail ?? null,
        rating: rating ?? null,
        ...(metadata ?? {}),
      },
    });

    return NextResponse.json({ success: true, ticketId });
  } catch (error) {
    logger.error({ error }, 'Failed to process feedback submission');
    return NextResponse.json({ success: false }, { status: HTTP_INTERNAL_ERROR });
  }
}

export async function POST(req: Request): Promise<NextResponse> {
  return withRateLimit(req, () => handlePost(req), { customLimit: FEEDBACK_RATE_LIMIT });
}
