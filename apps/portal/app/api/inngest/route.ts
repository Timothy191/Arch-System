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

import { logger } from '@repo/logger/server';
import { inngest } from '@repo/utils/inngest';
import { serve } from 'inngest/next';
import { NextRequest, NextResponse } from 'next/server';
import { dailyPdfReportGenerationFn } from '@/lib/jobs/daily-pdf-report-generation';
import { generateEmbeddingFn } from '@/lib/jobs/embedding-generation';
import { machineBreakdownNotificationFn } from '@/lib/jobs/machine-breakdown-notification';
import { memoryPersistFn } from '@/lib/jobs/memory-persist';
import { orphanedRecordDetectionFn } from '@/lib/jobs/orphaned-record-detection';
import { outboxDrainFn } from '@/lib/jobs/outbox-drain';
import { generateReportFn } from '@/lib/jobs/report-generation';
import { shiftCloseoutReportFn } from '@/lib/jobs/shift-closeout-report';
import { shiftCompletenessCheckFn } from '@/lib/jobs/shift-completeness-check';
import { shiftRolloverNotificationFn } from '@/lib/jobs/shift-rollover-notification';
import { syncPlaybackFn } from '@/lib/jobs/sync-playback';
import { shiftIntegrityReportFn } from '@/lib/reports/shift-integrity';

export const maxDuration = 60;

type ServeHandlers = ReturnType<typeof serve>;

let handlers: ServeHandlers | null = null;

function getHandlers(): ServeHandlers {
  handlers ??= serve({
    client: inngest,
    functions: [
      syncPlaybackFn,
      outboxDrainFn,
      generateReportFn,
      generateEmbeddingFn,
      memoryPersistFn,
      shiftCompletenessCheckFn,
      orphanedRecordDetectionFn,
      shiftIntegrityReportFn,
      shiftCloseoutReportFn,
      shiftRolloverNotificationFn,
      dailyPdfReportGenerationFn,
      machineBreakdownNotificationFn,
    ],
  });
  return handlers;
}

function isServingConfigured(): boolean {
  return Boolean(process.env.INNGEST_SIGNING_KEY?.trim()) || process.env.INNGEST_DEV === '1';
}

function unconfiguredResponse(): NextResponse {
  return NextResponse.json(
    {
      success: false,
      error:
        'Inngest is not configured. Set INNGEST_SIGNING_KEY and INNGEST_EVENT_KEY to enable event-driven jobs; scheduled drains still run via Vercel Cron.',
    },
    { status: 503 }
  );
}

type ServeMethod = 'GET' | 'POST' | 'PUT';

async function handle(request: NextRequest, method: ServeMethod): Promise<Response> {
  if (!isServingConfigured()) {
    return unconfiguredResponse();
  }
  try {
    return await getHandlers()[method](request, undefined);
  } catch (error) {
    logger.error(
      {
        event: 'inngest_serve_handler_failed',
        method,
        err: error instanceof Error ? error.message : String(error),
      },
      'Inngest serve handler failed'
    );
    return NextResponse.json({ success: false, error: 'Inngest handler failed' }, { status: 500 });
  }
}

export async function GET(request: NextRequest) {
  return handle(request, 'GET');
}

export async function POST(request: NextRequest) {
  return handle(request, 'POST');
}

export async function PUT(request: NextRequest) {
  return handle(request, 'PUT');
}
