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
import { createServiceRoleClient } from '@repo/supabase/service-role';
import { NextResponse } from 'next/server';
import { authorizeCronRequest } from '@/lib/api/cron-auth';
import { recordJobExecution } from '@/lib/observability/simple-metrics';

export const maxDuration = 60;

const JOB_ID = 'cron.system-log-retention';
const HTTP_INTERNAL_ERROR = 500;
const DEFAULT_RETENTION_DAYS = 90;
const MIN_RETENTION_DAYS = 7;
const MAX_RETENTION_DAYS = 3650;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function resolveRetentionDays(): number {
  const parsed = Number.parseInt(process.env.SYSTEM_LOG_RETENTION_DAYS ?? '', 10);
  if (!Number.isFinite(parsed)) {
    return DEFAULT_RETENTION_DAYS;
  }
  return Math.min(Math.max(parsed, MIN_RETENTION_DAYS), MAX_RETENTION_DAYS);
}

/**
 * Daily prune of `public.system_logs` rows older than the retention window.
 * Without it the table grows unbounded, extending PII exposure and audit-table cost.
 */
export async function GET(req: Request) {
  const unauthorizedResponse = authorizeCronRequest(req);
  if (unauthorizedResponse) {
    recordJobExecution(JOB_ID, 0, false);
    return unauthorizedResponse;
  }

  const startedAtMs = Date.now();
  const retentionDays = resolveRetentionDays();
  const cutoffIso = new Date(startedAtMs - retentionDays * MS_PER_DAY).toISOString();

  try {
    const serviceRole = createServiceRoleClient();
    const { error, count } = await serviceRole
      .from('system_logs')
      .delete({ count: 'exact' })
      .lt('created_at', cutoffIso);

    if (error) {
      throw new Error(error.message);
    }

    recordJobExecution(JOB_ID, Date.now() - startedAtMs, true);
    return NextResponse.json({
      success: true,
      deleted: count ?? 0,
      retentionDays,
      cutoff: cutoffIso,
    });
  } catch (err) {
    recordJobExecution(JOB_ID, Date.now() - startedAtMs, false);
    logger.error(
      {
        event: 'system_log_retention_cron_failed',
        retentionDays,
        err: err instanceof Error ? err.message : String(err),
      },
      'System log retention cron failed'
    );
    return NextResponse.json({ success: false }, { status: HTTP_INTERNAL_ERROR });
  }
}
