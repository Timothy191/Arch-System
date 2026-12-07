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
import { NextResponse } from 'next/server';
import { authorizeCronRequest } from '@/lib/api/cron-auth';
import { drainShiftCloseoutReportJobs } from '@/lib/jobs/closeout-report-queue';
import { recordJobExecution } from '@/lib/observability/simple-metrics';

export const maxDuration = 60;

const JOB_ID = 'cron.closeout-reports';
const HTTP_INTERNAL_ERROR = 500;
const DRAIN_LIMIT = 3;

/**
 * Vercel Cron fallback for shift closeout report generation. The closeout route
 * enqueues into control_room_outbox when Inngest is unavailable; this drain runs
 * the same idempotent generator against those rows.
 */
export async function GET(req: Request) {
  const unauthorizedResponse = authorizeCronRequest(req);
  if (unauthorizedResponse) {
    recordJobExecution(JOB_ID, 0, false);
    return unauthorizedResponse;
  }

  const startedAtMs = Date.now();
  try {
    const result = await drainShiftCloseoutReportJobs(DRAIN_LIMIT);
    recordJobExecution(JOB_ID, Date.now() - startedAtMs, true);
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    recordJobExecution(JOB_ID, Date.now() - startedAtMs, false);
    logger.error(
      {
        event: 'closeout_reports_cron_failed',
        err: err instanceof Error ? err.message : String(err),
      },
      'Closeout reports cron failed'
    );
    return NextResponse.json({ success: false }, { status: HTTP_INTERNAL_ERROR });
  }
}
