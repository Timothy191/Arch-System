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
import { deliverQueuedWebhooks } from '@/lib/webhooks/deliveries';

const logger = createLogger('portal:cron-webhook-deliveries');

export const maxDuration = 60;

export async function GET(req: Request): Promise<NextResponse> {
  const authError = authorizeCronRequest(req);
  if (authError) {
    recordJobExecution('cron.webhook_deliveries', 0, false);
    return authError;
  }

  const startedAtMs = Date.now();
  try {
    const summary = await deliverQueuedWebhooks(50);
    recordJobExecution('cron.webhook_deliveries', Date.now() - startedAtMs, summary.failed === 0);
    logger.info({ ...summary }, 'Webhook delivery worker completed');
    return NextResponse.json({ success: true, ...summary });
  } catch (error) {
    recordJobExecution('cron.webhook_deliveries', Date.now() - startedAtMs, false);
    logger.error(
      { error: error instanceof Error ? error.message : String(error) },
      'Webhook delivery worker failed'
    );
    return NextResponse.json({ success: false, error: 'Webhook delivery failed' }, { status: 500 });
  }
}
