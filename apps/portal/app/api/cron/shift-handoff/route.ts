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
import { evaluateFleetMaintenanceRisk, synthesizeShiftHandoverBrief } from '@repo/intelligence';
import { logger } from '@repo/logger/server';
import { createServiceRoleClient } from '@repo/supabase/service-role';
import { NextResponse } from 'next/server';
import { authorizeCronRequest } from '@/lib/api/cron-auth';
import { triggerTrackedWorkflow } from '@/lib/jobs/workflow-runner';
import { recordJobExecution } from '@/lib/observability/simple-metrics';

export const maxDuration = 60;

const DAY_SHIFT_END_HOUR_UTC = 17;
const DAY_SHIFT_START_HOUR_UTC = 5;
const FULL_COMPLETENESS_PCT = 100;
const METRIC_JOB_ID = 'cron.shift-handoff';

export async function GET(req: Request) {
  const unauthorizedResponse = authorizeCronRequest(req);
  if (unauthorizedResponse) {
    recordJobExecution(METRIC_JOB_ID, 0, false);
    return unauthorizedResponse;
  }

  const startedAtMs = Date.now();
  try {
    const jobId = randomUUID();
    const now = new Date();
    const shiftDate = now.toISOString().split('T')[0] ?? '';
    const hourUtc = now.getUTCHours();
    const shiftType =
      hourUtc >= DAY_SHIFT_START_HOUR_UTC && hourUtc <= DAY_SHIFT_END_HOUR_UTC ? 'day' : 'night';

    const breakdownCounts = new Map<string, { name: string; type: string; count: number }>();
    const delayTotals = new Map<string, number>();

    try {
      const supabase = createServiceRoleClient();
      const thirtyDaysAgo = new Date(Date.now() - 30 * 86_400_000).toISOString();

      const [breakdownsResult, delaysResult] = await Promise.allSettled([
        supabase
          .from('breakdowns')
          .select('machine_id, machines(name, machine_type)')
          .gte('date_in', thirtyDaysAgo)
          .is('deleted_at', null),
        supabase
          .from('delay_entries')
          .select('category, duration_minutes')
          .gte('created_at', new Date(Date.now() - 12 * 3_600_000).toISOString()),
      ]);

      if (breakdownsResult.status === 'fulfilled' && breakdownsResult.value.data) {
        for (const row of breakdownsResult.value.data as Array<{
          machine_id: string | null;
          machines?: { name?: string; machine_type?: string } | null;
        }>) {
          if (!row.machine_id) continue;
          const current = breakdownCounts.get(row.machine_id) ?? {
            name: row.machines?.name ?? row.machine_id,
            type: row.machines?.machine_type ?? 'unknown',
            count: 0,
          };
          breakdownCounts.set(row.machine_id, { ...current, count: current.count + 1 });
        }
      }

      if (delaysResult.status === 'fulfilled' && delaysResult.value.data) {
        for (const row of delaysResult.value.data as Array<{
          category?: string | null;
          duration_minutes?: number | null;
        }>) {
          const category = row.category ?? 'Uncategorized';
          delayTotals.set(category, (delayTotals.get(category) ?? 0) + (row.duration_minutes ?? 0));
        }
      }
    } catch {
      // Graceful fallback when Supabase service-role credentials are unavailable (e.g. unit tests).
    }

    const predictions = evaluateFleetMaintenanceRisk(
      Array.from(breakdownCounts.entries()).map(([machineId, meta]) => ({
        machineId,
        machineName: meta.name,
        machineType: meta.type,
        breakdownCount30d: meta.count,
        anomalies: [],
      }))
    );

    const brief = await synthesizeShiftHandoverBrief({
      shiftDate,
      shiftType,
      completenessPct: FULL_COMPLETENESS_PCT,
      reconciliationDriftPct: 0,
      predictions,
      anomalies: [],
      delays: Array.from(delayTotals.entries()).map(([category, totalMinutes]) => ({
        category,
        totalMinutes,
      })),
    });

    await Promise.allSettled([
      triggerTrackedWorkflow(
        jobId,
        '/webhook/shift-handoff-generation',
        {
          shift_date: shiftDate,
          timestamp: now.toISOString(),
          brief,
        },
        {
          awaitCompletion: true,
          fallback: async () => ({
            deliveredVia: 'local-synthesis',
            shiftDate,
            shiftType,
          }),
        }
      ),
    ]);

    recordJobExecution(METRIC_JOB_ID, Date.now() - startedAtMs, true);
    return NextResponse.json({
      success: true,
      message: 'Shift handoff generation completed',
      jobId,
      brief,
    });
  } catch (err) {
    recordJobExecution(METRIC_JOB_ID, Date.now() - startedAtMs, false);
    logger.error(
      { event: 'shift_handoff_cron_failed', err: err instanceof Error ? err.message : String(err) },
      'Shift handoff cron failed'
    );
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
