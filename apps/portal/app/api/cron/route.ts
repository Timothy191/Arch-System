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

import { createLogger } from '@repo/logger';
import { NextResponse } from 'next/server';
import { authorizeCronRequest } from '@/lib/api/cron-auth';
import { recordJobExecution } from '@/lib/observability/simple-metrics';

const logger = createLogger('portal:cron-orchestrator');

export const maxDuration = 30;

export interface CronScheduleDescriptor {
  readonly path: string;
  readonly schedule: string;
  readonly description: string;
}

export const REGISTERED_VERCEL_CRONS: readonly CronScheduleDescriptor[] = [
  {
    path: '/api/cron',
    schedule: '0 10 * * *',
    description:
      'Daily Vercel cron heartbeat, operational telemetry verification, and schedule registry',
  },
  {
    path: '/api/cron/shift-handoff',
    schedule: '45 5 * * *',
    description: 'Daily shift handoff summary aggregation 15 minutes prior to 06:00 shift change',
  },
  {
    path: '/api/cron/contractor-expiry',
    schedule: '0 6 * * *',
    description: 'Daily contractor credential and medical certificate expiration check',
  },
  {
    path: '/api/cron/visitor-auto-exit',
    schedule: '*/15 * * * *',
    description: 'Quarter-hourly auto-exit sweep for overdue Access Control visitors (>=12h)',
  },
  {
    path: '/api/cron/preventative-maintenance',
    schedule: '0 2 * * *',
    description: 'Daily plant and mobile equipment preventative maintenance work-order generator',
  },
  {
    path: '/api/cron/webhook-deliveries',
    schedule: '0 8 * * *',
    description: 'Daily processing of queued webhook deliveries from database triggers',
  },
  {
    path: '/api/cron/observability-slo',
    schedule: '*/15 * * * *',
    description: 'Quarter-hourly uptime probe, SLO budget evaluation, and slo_metrics snapshot',
  },
  {
    path: '/api/cron/closeout-reports',
    schedule: '*/5 * * * *',
    description:
      'Five-minute drain of outbox-queued shift closeout PDF reports when Inngest is unavailable',
  },
  {
    path: '/api/cron/system-log-retention',
    schedule: '30 3 * * *',
    description:
      'Daily prune of system_logs rows beyond the retention window (SYSTEM_LOG_RETENTION_DAYS, default 90)',
  },
] as const;

export async function GET(req: Request): Promise<NextResponse> {
  const authError = authorizeCronRequest(req);
  if (authError) {
    recordJobExecution('cron.heartbeat', 0, false);
    return authError;
  }

  const executedAtIso = new Date().toISOString();

  try {
    recordJobExecution('cron.heartbeat', 0, true);

    logger.info(
      {
        executedAt: executedAtIso,
        registeredJobsCount: REGISTERED_VERCEL_CRONS.length,
      },
      'Vercel Cron heartbeat executed successfully'
    );

    return NextResponse.json({
      ok: true,
      status: 'healthy',
      executedAt: executedAtIso,
      jobs: REGISTERED_VERCEL_CRONS,
    });
  } catch (error) {
    recordJobExecution('cron.heartbeat', 0, false);
    logger.error(
      {
        event: 'cron_heartbeat_failed',
        err: error instanceof Error ? error.message : String(error),
      },
      'Vercel Cron heartbeat failed'
    );
    return NextResponse.json({ ok: false, status: 'error' }, { status: 500 });
  }
}
