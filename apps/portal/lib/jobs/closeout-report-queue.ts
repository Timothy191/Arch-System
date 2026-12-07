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
import { inngest, shiftCloseoutReportEvent } from '@repo/utils/inngest';
import { logError } from '@/lib/errors/error-logger';
import { runShiftCloseoutReport } from '@/lib/jobs/shift-closeout-report';

/**
 * Durable hand-off for shift closeout report generation.
 *
 * Closeout has already committed by the time we get here, so enqueueing must
 * never fail the request: try Inngest when both keys exist, otherwise (or on
 * failure) park the job in control_room_outbox for the Vercel Cron drain.
 */

export const CLOSEOUT_REPORT_JOB_KIND = 'shift_closeout_report';

const INNGEST_SEND_TIMEOUT_MS = 5_000;
const MAX_ATTEMPTS = 5;
const DRAIN_BATCH_SIZE = 3;

export type CloseoutEnqueueResult = 'inngest' | 'outbox' | 'failed';

export function isInngestConfigured(): boolean {
  return Boolean(process.env.INNGEST_EVENT_KEY?.trim() && process.env.INNGEST_SIGNING_KEY?.trim());
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out after ${ms}ms`)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function toError(value: unknown): Error {
  return value instanceof Error ? value : new Error(String(value));
}

export async function enqueueShiftCloseoutReport(reportId: string): Promise<CloseoutEnqueueResult> {
  if (isInngestConfigured()) {
    try {
      await withTimeout(
        inngest.send({ name: shiftCloseoutReportEvent, data: { reportId } }),
        INNGEST_SEND_TIMEOUT_MS
      );
      return 'inngest';
    } catch (error) {
      logError(toError(error), {
        context: 'shift_closeout_inngest_enqueue_fallback',
        reportId,
      });
    }
  }

  try {
    const supabase = createServiceRoleClient();
    const { error } = await supabase.from('control_room_outbox').insert({
      payload: { kind: CLOSEOUT_REPORT_JOB_KIND, reportId },
      target: CLOSEOUT_REPORT_JOB_KIND,
      next_attempt_at: new Date().toISOString(),
    });
    if (error) {
      logError(new Error(error.message), {
        context: 'shift_closeout_outbox_enqueue',
        reportId,
      });
      return 'failed';
    }
    return 'outbox';
  } catch (error) {
    logError(toError(error), { context: 'shift_closeout_outbox_enqueue', reportId });
    return 'failed';
  }
}

export interface CloseoutReportDrainResult {
  readonly scanned: number;
  readonly completed: number;
  readonly retried: number;
  readonly failed: number;
}

interface OutboxRow {
  readonly id: string;
  readonly attempts: number;
  readonly next_attempt_at: string;
  readonly payload: unknown;
}

function readCloseoutReportId(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const record = payload as Record<string, unknown>;
  if (record.kind !== CLOSEOUT_REPORT_JOB_KIND) return null;
  return typeof record.reportId === 'string' && record.reportId ? record.reportId : null;
}

type ServiceClient = ReturnType<typeof createServiceRoleClient>;
type DrainOutcome = 'completed' | 'retried' | 'failed';

async function markJob(
  supabase: ServiceClient,
  id: string,
  patch: Record<string, unknown>
): Promise<void> {
  await supabase.from('control_room_outbox').update(patch).eq('id', id);
}

async function loadDueCloseoutJobs(supabase: ServiceClient, limit: number): Promise<OutboxRow[]> {
  const { data, error } = await supabase
    .from('control_room_outbox')
    .select('id, attempts, payload, next_attempt_at')
    .eq('status', 'pending')
    .contains('payload', { kind: CLOSEOUT_REPORT_JOB_KIND })
    .lte('next_attempt_at', new Date().toISOString())
    .order('created_at', { ascending: true })
    .limit(limit);

  if (error) {
    throw new Error(`Failed to load closeout report jobs: ${error.message}`);
  }

  const now = Date.now();
  return ((data ?? []) as OutboxRow[])
    .filter((row) => readCloseoutReportId(row.payload) !== null)
    .filter((row) => Date.parse(row.next_attempt_at) <= now)
    .slice(0, limit);
}

async function processCloseoutRow(supabase: ServiceClient, row: OutboxRow): Promise<DrainOutcome> {
  const reportId = readCloseoutReportId(row.payload);

  if (!reportId) {
    await markJob(supabase, row.id, { status: 'failed', attempts: row.attempts + 1 });
    return 'failed';
  }

  try {
    await runShiftCloseoutReport(reportId);
    await markJob(supabase, row.id, { status: 'completed' });
    return 'completed';
  } catch (error) {
    const attempts = row.attempts + 1;
    logError(toError(error), {
      context: 'shift_closeout_report_drain',
      reportId,
      attempts,
    });

    if (attempts >= MAX_ATTEMPTS) {
      await markJob(supabase, row.id, { status: 'failed', attempts });
      return 'failed';
    }

    const nextAttemptAt = new Date(Date.now() + 2 ** attempts * 1000).toISOString();
    await markJob(supabase, row.id, {
      status: 'pending',
      attempts,
      next_attempt_at: nextAttemptAt,
    });
    return 'retried';
  }
}

export async function drainShiftCloseoutReportJobs(
  limit = DRAIN_BATCH_SIZE
): Promise<CloseoutReportDrainResult> {
  const supabase = createServiceRoleClient();
  const due = await loadDueCloseoutJobs(supabase, limit);
  const result = { scanned: due.length, completed: 0, retried: 0, failed: 0 };

  for (const row of due) {
    result[await processCloseoutRow(supabase, row)]++;
  }

  return result;
}
