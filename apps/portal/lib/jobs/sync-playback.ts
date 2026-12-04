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

import type { SyncPlaybackInput } from '@repo/contract/types/sync.types';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { inngest } from '@repo/utils/inngest';
import { revalidatePath } from 'next/cache';
import { logError } from '@/lib/errors/error-logger';
import { recordJobExecution } from '@/lib/observability/simple-metrics';

export const syncPlaybackFn = inngest.createFunction(
  { id: 'sync-playback', triggers: [{ event: 'sync/playback' }] },
  async ({ event }) => {
    const { idempotencyKey, actionType, payload, departmentId } =
      event.data as unknown as SyncPlaybackInput;
    const supabase = await createServerSupabaseClient();
    const start = performance.now();
    let success = true;

    try {
      if (actionType === 'ADD_BREAKDOWN') {
        const { data: existing } = await supabase
          .from('breakdowns')
          .select('id')
          .eq('idempotency_key', idempotencyKey)
          .maybeSingle();

        if (existing) return { success: true, bypassed: true };

        const { error } = await supabase.from('breakdowns').insert({
          department_id: departmentId,
          fleet_id: payload.fleetId,
          machine_type: payload.machineType,
          date_in: payload.dateIn,
          time_in: payload.timeIn || '00:00',
          reason: payload.reason,
          status: 'active',
          idempotency_key: idempotencyKey,
          sync_status: 'synced',
        });

        if (error) throw error;
        revalidatePath('/[department]/breakdowns', 'page');
        return { success: true };
      }

      if (actionType === 'RESOLVE_BREAKDOWN') {
        const { error } = await supabase
          .from('breakdowns')
          .update({
            status: 'completed',
            date_out: new Date().toISOString().split('T')[0],
            time_out: new Date().toLocaleTimeString('en-US', { hour12: false }),
            sync_status: 'synced',
          })
          .eq('id', payload.id);

        if (error) throw error;
        revalidatePath('/[department]/breakdowns', 'page');
        return { success: true };
      }

      if (actionType === 'ADD_DAILY_LOG') {
        const { data: existing } = await supabase
          .from('daily_logs')
          .select('id')
          .eq('idempotency_key', idempotencyKey)
          .maybeSingle();

        if (existing) return { success: true, bypassed: true };

        const { error } = await supabase.from('daily_logs').insert({
          department_id: departmentId,
          log_date: payload.logDate,
          shift: payload.shift,
          notes: payload.notes,
          idempotency_key: idempotencyKey,
          sync_status: 'synced',
        });

        if (error) throw error;
        revalidatePath('/[department]/daily-log', 'page');
        return { success: true };
      }

      return { error: `Unknown action type: ${actionType}` };
    } catch (err) {
      success = false;
      logError(err, {
        context: 'sync_playback_job',
        actionType,
        idempotencyKey,
      });
      throw err;
    } finally {
      recordJobExecution('sync-playback', performance.now() - start, success);
    }
  }
);
