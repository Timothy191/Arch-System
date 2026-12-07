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

import { createServiceRoleClient } from '@repo/supabase/service-role';
import { inngest } from '@repo/utils/inngest';
import { logError } from '@/lib/errors/error-logger';
import { CLOSEOUT_REPORT_JOB_KIND } from '@/lib/jobs/closeout-report-queue';
import { recordJobExecution } from '@/lib/observability/simple-metrics';
import { addEvent, withAsyncSpan } from '@/lib/observability/tracing';

function isCloseoutReportJob(payload: unknown): boolean {
  return (
    typeof payload === 'object' &&
    payload !== null &&
    (payload as Record<string, unknown>).kind === CLOSEOUT_REPORT_JOB_KIND
  );
}

interface OutboxItem {
  readonly id: string;
  readonly attempts: number;
  readonly next_attempt_at: string;
  readonly payload: unknown;
}

type OutboxItemOutcome = 'processed' | 'dlq' | 'skipped';

async function pushTelemetry(item: OutboxItem): Promise<void> {
  const portalUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  const res = await fetch(`${portalUrl}/api/telemetry/push`, {
    method: 'POST',
    body: JSON.stringify(item.payload),
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(2000),
  });
  if (!res.ok) throw new Error(`Portal rejected telemetry push: ${res.status}`);
}

async function processOutboxItem(
  supabase: ReturnType<typeof createServiceRoleClient>,
  item: OutboxItem
): Promise<OutboxItemOutcome> {
  if (Date.now() < new Date(item.next_attempt_at).getTime()) return 'skipped';
  // Closeout report jobs are drained by /api/cron/closeout-reports, not telemetry push
  if (isCloseoutReportJob(item.payload)) return 'skipped';

  try {
    await pushTelemetry(item);
    await supabase.from('control_room_outbox').update({ status: 'completed' }).eq('id', item.id);
    return 'processed';
  } catch (writeErr: unknown) {
    const writeError = writeErr instanceof Error ? writeErr : new Error(String(writeErr));
    logError(writeError, { context: 'outbox_drain_item_fail', id: item.id });

    const newAttempts = item.attempts + 1;
    const status = newAttempts >= 5 ? 'failed' : 'pending';
    // Exponential backoff: 2s, 4s, 8s, 16s...
    const backoffDelay = 2 ** newAttempts * 1000;

    await supabase
      .from('control_room_outbox')
      .update({
        status,
        attempts: newAttempts,
        next_attempt_at: new Date(Date.now() + backoffDelay).toISOString(),
      })
      .eq('id', item.id);

    return status === 'failed' ? 'dlq' : 'skipped';
  }
}

/**
 * SCADA Outbox Drain Job
 *
 * Replaces the legacy Vercel Cron.
 * Iterates through the control_room_outbox queue to apply degraded writes with exponential backoff and DLQ logic.
 *
 * Schedule: Every 5 minutes
 */
export const outboxDrainFn = inngest.createFunction(
  {
    id: 'scada-outbox-drain',
    // Run every 5 minutes
    triggers: [{ cron: '*/5 * * * *' }],
  },
  async ({ step }) => {
    return withAsyncSpan('cron_outbox_drain', {}, async () => {
      const start = performance.now();
      let success = true;

      try {
        const supabase = createServiceRoleClient();

        // Fetch pending outbox items (max 50 to prevent timeout)
        const { data: pending, error } = await supabase
          .from('control_room_outbox')
          .select('*')
          .eq('status', 'pending')
          .order('created_at', { ascending: true })
          .limit(50);

        if (error) throw new Error(error.message);

        if (!pending || pending.length === 0) {
          return { status: 'ok', processed: 0 };
        }

        let processedCount = 0;
        let dlqCount = 0;

        for (const item of pending as unknown as OutboxItem[]) {
          const outcome = await processOutboxItem(supabase, item);
          if (outcome === 'processed') processedCount++;
          if (outcome === 'dlq') dlqCount++;
        }

        addEvent('outbox_drain_complete', { processed: processedCount, failed: dlqCount });
        return { status: 'ok', processed: processedCount, failed: dlqCount };
      } catch (err: unknown) {
        success = false;
        logError(err instanceof Error ? err : new Error(String(err)), {
          context: 'cron_outbox_drain_fatal',
        });
        throw err;
      } finally {
        recordJobExecution('scada-outbox-drain', performance.now() - start, success);
      }
    });
  }
);
