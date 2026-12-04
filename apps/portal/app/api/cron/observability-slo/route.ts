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
import { triggerOperationalAlertWorkflow } from '@/lib/alerts/operational-alert-triggers';
import { authorizeCronRequest } from '@/lib/api/cron-auth';
import { recordJobExecution } from '@/lib/observability/simple-metrics';
import { captureAndPersistSloSnapshot } from '@/lib/observability/slo-snapshot';

export const maxDuration = 60;

const JOB_ID = 'cron.observability-slo';
const HTTP_INTERNAL_ERROR = 500;

export async function GET(req: Request) {
  const unauthorizedResponse = authorizeCronRequest(req);
  if (unauthorizedResponse) {
    recordJobExecution(JOB_ID, 0, false);
    return unauthorizedResponse;
  }

  const startedAtMs = Date.now();
  try {
    const snapshot = await captureAndPersistSloSnapshot();
    const checkedAt = new Date().toISOString();
    await Promise.allSettled(
      snapshot.summaries.map((summary) =>
        triggerOperationalAlertWorkflow({
          event: {
            eventType: 'observability.slo.breached',
            source: 'cron.observability-slo',
            targetId: summary.targetId,
            label: summary.label,
            currentStatus: summary.currentStatus,
            sloBudgetState: summary.sloBudgetState,
            sla24hPct: summary.sla24hPct,
            p95LatencyMs: summary.p95LatencyMs,
            checkedAt,
          },
        })
      )
    );
    recordJobExecution(JOB_ID, Date.now() - startedAtMs, true);

    return NextResponse.json({
      success: true,
      recordedTargets: snapshot.recordedTargets,
      persistence: snapshot.persistence,
      targets: snapshot.summaries.map((summary) => ({
        targetId: summary.targetId,
        sla24hPct: summary.sla24hPct,
        sloBudgetState: summary.sloBudgetState,
        p95LatencyMs: summary.p95LatencyMs,
      })),
    });
  } catch (err) {
    recordJobExecution(JOB_ID, Date.now() - startedAtMs, false);
    logger.error(
      {
        event: 'observability_slo_cron_failed',
        err: err instanceof Error ? err.message : String(err),
      },
      'Observability SLO cron failed'
    );
    return NextResponse.json({ success: false }, { status: HTTP_INTERNAL_ERROR });
  }
}
