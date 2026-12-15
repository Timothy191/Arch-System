'use client';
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

import { useSupabaseRealtime } from '@repo/shared/hooks';
import type { createBrowserSupabaseClient } from '@repo/supabase/client';
import { useCallback, useEffect, useState } from 'react';
import type { HourlyLoadSegmentSummary, HourlyShift } from '../hourly-loads/loads-utils';

export type HourlyLoadsSyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

export interface PulledMachineOperation {
  machine_id: string;
  shift_type: HourlyShift;
  operator_id: string | null;
  start_smu: number | null;
  end_smu: number | null;
  shift_date?: string | null;
}

interface UseHourlyLoadsAutoPullOptions {
  supabase: ReturnType<typeof createBrowserSupabaseClient>;
  departmentId: string;
  today?: string;
  excavatorIds: string[];
  onHourlyLoadsPulled: (rows: Array<HourlyLoadSegmentSummary & { id?: string }>) => void;
  onMachineOperationsPulled: (rows: PulledMachineOperation[]) => void;
}

export function useHourlyLoadsAutoPull({
  supabase,
  departmentId,
  today,
  excavatorIds,
  onHourlyLoadsPulled,
  onMachineOperationsPulled,
}: UseHourlyLoadsAutoPullOptions) {
  const [syncStatus, setSyncStatus] = useState<HourlyLoadsSyncStatus>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const pullFromHourlyLoads = useCallback(async () => {
    if (!departmentId || !today || excavatorIds.length === 0) return;
    setSyncStatus('syncing');
    setSyncError(null);
    try {
      const [loadsRes, opsRes] = await Promise.all([
        supabase
          .from('hourly_loads')
          .select('id, excavator_id, machine_id, shift_type, material_type, total_loads, is_locked')
          .eq('department_id', departmentId)
          .eq('load_date', today),
        supabase
          .from('machine_operations')
          .select('machine_id, shift_type, operator_id, start_smu, end_smu, shift_date')
          .eq('department_id', departmentId)
          .eq('shift_date', today)
          .in('machine_id', excavatorIds),
      ]);

      if (loadsRes.error) throw new Error(loadsRes.error.message);
      if (opsRes.error) throw new Error(opsRes.error.message);

      if (Array.isArray(loadsRes.data)) {
        onHourlyLoadsPulled(loadsRes.data as Array<HourlyLoadSegmentSummary & { id?: string }>);
      }
      if (Array.isArray(opsRes.data)) {
        onMachineOperationsPulled(opsRes.data as PulledMachineOperation[]);
      }

      setSyncStatus('synced');
      setLastSyncedAt(new Date().toISOString());
    } catch (err) {
      setSyncStatus('error');
      setSyncError(err instanceof Error ? err.message : 'Failed to sync from Hourly Loads');
    }
  }, [supabase, departmentId, today, excavatorIds, onHourlyLoadsPulled, onMachineOperationsPulled]);

  useEffect(() => {
    void pullFromHourlyLoads();
  }, [pullFromHourlyLoads]);

  useSupabaseRealtime<PulledMachineOperation>({
    supabaseClient: supabase,
    table: 'machine_operations',
    filter: `department_id=eq.${departmentId}`,
    onChange: (payload) => {
      if (payload.eventType !== 'INSERT' && payload.eventType !== 'UPDATE') return;
      if (today && payload.new.shift_date && payload.new.shift_date !== today) return;
      if (!excavatorIds.includes(payload.new.machine_id)) return;
      onMachineOperationsPulled([payload.new]);
      setSyncStatus('synced');
      setLastSyncedAt(new Date().toISOString());
    },
  });

  return {
    syncStatus,
    syncError,
    lastSyncedAt,
    retrySync: pullFromHourlyLoads,
  };
}
