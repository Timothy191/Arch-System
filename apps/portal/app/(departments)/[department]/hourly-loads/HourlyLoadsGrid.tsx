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
import { getBrowserSupabaseClient } from '@repo/supabase/client';
import { GlassCard } from '@repo/ui/GlassCard';
import { AlertTriangle, Lock, Search, X } from 'lucide-react';
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { isAdtOrDumpTruck } from '@/lib/control-room/machine-utils';
import { logError } from '@/lib/errors/error-logger';

function applySplitLoadToState(
  prev: HourlyLoad[],
  splitMachineId: string,
  selectedShift: HourlyShift,
  prevEndHour: number,
  newLoad: HourlyLoad
): HourlyLoad[] {
  return [
    ...prev.map((l) =>
      l.machine_id === splitMachineId && l.shift_type === selectedShift && !l.is_locked
        ? { ...l, is_locked: true, end_hour: prevEndHour }
        : l
    ),
    newLoad,
  ];
}

function matchesMachineQuery(
  row: { machineName?: unknown; machineType?: unknown },
  query: string
): boolean {
  if (!query) return true;
  const name = String(row.machineName || '').toLowerCase();
  const type = String(row.machineType || '').toLowerCase();
  return name.includes(query) || type.includes(query);
}

function matchesExcavatorFilter(excavatorId: string, excavatorFilter: string): boolean {
  if (!excavatorFilter) return true;
  return excavatorFilter === '__unassigned__' ? !excavatorId : excavatorId === excavatorFilter;
}

function matchesSiteFilter(
  row: { machineId: string; excavatorId: string },
  selectedSiteId: string,
  machineSiteById: Record<string, string>,
  excavatorSites: Record<string, string>
): boolean {
  if (selectedSiteId === 'all') return true;
  const effectiveSiteId =
    machineSiteById[row.machineId] ||
    (row.excavatorId ? excavatorSites[row.excavatorId] : '') ||
    '';
  return selectedSiteId === '__unassigned__'
    ? !effectiveSiteId
    : effectiveSiteId === selectedSiteId;
}

import { trackClientMetric } from '@/lib/observability/client-telemetry';
import { saveHourlyLoad, saveHourlyLoadMachineOperation, splitMachineHourlyLoad } from './actions';
import {
  HourCell,
  HourlyLoadsSplitSection,
  HourlyLoadsTelemetryHeader,
  hourPropName,
} from './HourlyLoadsSummaryPanels';
import {
  type ActiveBreakdownRecord,
  applyOptimisticAsyncSourcePatch,
  buildActiveBreakdownByMachineMap,
  buildSyncSourceRows,
  computeHourlyLoadsTelemetry,
  DAY_HOUR_LABELS,
  type ExcavatorActivitySummary,
  formatBreakdownReasonSubtitle,
  type HourlyLoadGridRow,
  type HourlyLoadsGridProps,
  NIGHT_HOUR_LABELS,
} from './hourly-loads-utils';
import {
  buildHourlyLoadsGroupedMap,
  HOUR_PROP,
  HOURS_12,
  type HourlyLoad,
  type HourlyMaterial,
  type HourlyShift,
  isHourEditable,
  isRegularMachineExcavatorActivity,
  parseExcavatorMaterial,
  sumHourlyTotal,
} from './loads-utils';

const EMPTY_MINE_BLOCKS: NonNullable<HourlyLoadsGridProps['mineBlocks']> = [];
const EMPTY_EXCAVATOR_ACTIVITIES: NonNullable<HourlyLoadsGridProps['excavatorActivities']> = [];
const EMPTY_ACTIVE_BREAKDOWNS: NonNullable<HourlyLoadsGridProps['activeBreakdowns']> = [];
const EMPTY_OPERATORS: NonNullable<HourlyLoadsGridProps['operators']> = [];
const MAX_SHIFT_HOURS = 12;
const EMPTY_TODAY_OPERATIONS: NonNullable<HourlyLoadsGridProps['todayOperations']> = [];
const EMPTY_LATEST_SMR: Record<string, number> = {};

function HourlyLoadsGrid({
  departmentId,
  machines,
  excavators,
  hourlyLoads,
  sites,
  mineBlocks: _mineBlocks = EMPTY_MINE_BLOCKS,
  excavatorActivities = EMPTY_EXCAVATOR_ACTIVITIES,
  activeBreakdowns = EMPTY_ACTIVE_BREAKDOWNS,
  operators = EMPTY_OPERATORS,
  todayOperations = EMPTY_TODAY_OPERATIONS,
  latestSmrByMachine = EMPTY_LATEST_SMR,
  mineralRegistry,
  today,
  initialShift,
}: HourlyLoadsGridProps) {
  const supabase = useMemo(() => {
    try {
      return getBrowserSupabaseClient();
    } catch {
      return null;
    }
  }, []);

  // AGENT-TRACE: The grid owns its load/site state so edits apply optimistically.
  const [machineOpsState, setMachineOpsState] = useState<
    Record<string, { operatorId: string; stopSmr: string }>
  >(() => {
    const initial: Record<string, { operatorId: string; stopSmr: string }> = {};
    for (const op of todayOperations) {
      const opKey = `${op.machine_id}:${op.shift_type}`;
      if (!initial[opKey]) {
        initial[opKey] = {
          operatorId: op.operator_id ?? '',
          stopSmr: op.end_smu != null ? String(op.end_smu) : '',
        };
      }
    }
    return initial;
  });

  // No router.refresh() anywhere — each change updates local state instantly and
  // persists in the background, so the page never reloads between values.
  const [loadsState, setLoadsState] = useState<HourlyLoad[]>(hourlyLoads);
  const [excavatorSites, setExcavatorSites] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      excavators.map((e) => {
        const act = excavatorActivities.find((a) => a.machine_id === e.id);
        return [e.id, e.site_id ?? act?.site_id ?? ''];
      })
    )
  );
  const [excavatorMaterials, setExcavatorMaterials] = useState<Record<string, HourlyMaterial>>(() =>
    Object.fromEntries(
      excavators.map((e) => {
        const act = excavatorActivities.find((a) => a.machine_id === e.id);
        const load = hourlyLoads.find((l) => l.excavator_id === e.id && !l.is_locked);
        const mat = act?.material_type || load?.material_type;
        const parsed = parseExcavatorMaterial(mat, mineralRegistry).category;
        return [e.id, parsed === 'Coal' ? 'Coal' : 'Waste'];
      })
    )
  );

  // Split Modal State
  const [breakdownsState, setBreakdownsState] = useState<ActiveBreakdownRecord[]>(activeBreakdowns);
  useEffect(() => {
    setBreakdownsState(activeBreakdowns);
  }, [activeBreakdowns]);

  const activeBreakdownByMachine = useMemo(
    () => buildActiveBreakdownByMachineMap(machines, breakdownsState),
    [machines, breakdownsState]
  );

  const blockedMachineIds = useMemo(
    () => new Set(activeBreakdownByMachine.keys()),
    [activeBreakdownByMachine]
  );

  const [isSplitModalOpen, setIsSplitModalOpen] = useState(false);
  const [splitMachineId, setSplitMachineId] = useState<string>(
    () =>
      machines.find((m) => !buildActiveBreakdownByMachineMap(machines, activeBreakdowns).has(m.id))
        ?.id ??
      machines[0]?.id ??
      ''
  );
  const [splitExcavatorId, setSplitExcavatorId] = useState<string>(excavators[0]?.id ?? '');
  const [splitMaterial, setSplitMaterial] = useState<HourlyMaterial>('Waste');
  const [splitStartHour, setSplitStartHour] = useState<number>(2);
  const [isSubmittingSplit, setIsSubmittingSplit] = useState(false);

  useSupabaseRealtime<ActiveBreakdownRecord & { deleted_at?: string | null }>({
    supabaseClient: supabase,
    table: 'breakdowns',
    onChange: (payload) => {
      if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
        const record = payload.new;
        if (!record?.id) return;
        const isActive = (record.status ?? '').toLowerCase() === 'active' && !record.deleted_at;
        setBreakdownsState((prev) => {
          const without = prev.filter((item) => item.id !== record.id);
          return isActive ? [record, ...without] : without;
        });
      } else if (payload.eventType === 'DELETE' && payload.old.id) {
        setBreakdownsState((prev) => prev.filter((item) => item.id !== payload.old.id));
      }
    },
  });

  // AGENT-TRACE: Real-time synchronization of hourly_loads CDC events across operators
  useSupabaseRealtime<HourlyLoad>({
    supabaseClient: supabase,
    table: 'hourly_loads',
    filter: `department_id=eq.${departmentId}`,
    onChange: (payload) => {
      if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
        setLoadsState((prev) => {
          const index = prev.findIndex((item) => item.id === payload.new.id);
          if (index >= 0) {
            const next = [...prev];
            next[index] = { ...next[index], ...payload.new };
            return next;
          }
          return [...prev, payload.new];
        });
      } else if (payload.eventType === 'DELETE' && payload.old.id) {
        setLoadsState((prev) => prev.filter((item) => item.id !== payload.old.id));
      }
    },
  });

  useSupabaseRealtime<ExcavatorActivitySummary>({
    supabaseClient: supabase,
    table: 'excavator_activity',
    filter: `department_id=eq.${departmentId}`,
    onChange: (payload) => {
      if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
        const machineId = payload.new.machine_id;
        if (!machineId) return;
        if (payload.new.site_id !== undefined) {
          setExcavatorSites((prev) => ({
            ...prev,
            [machineId]: payload.new.site_id ?? '',
          }));
        }
        if (payload.new.material_type !== undefined) {
          const parsed = parseExcavatorMaterial(
            payload.new.material_type,
            mineralRegistry
          ).category;
          setExcavatorMaterials((prev) => ({
            ...prev,
            [machineId]: parsed === 'Coal' ? 'Coal' : 'Waste',
          }));
        }
      }
    },
  });

  const [selectedShift, setSelectedShift] = useState<HourlyShift>(
    initialShift ?? (new Date().getHours() >= 6 && new Date().getHours() < 18 ? 'day' : 'night')
  );
  const [selectedSiteId, setSelectedSiteId] = useState<string>('all');

  useEffect(() => {
    if (initialShift) {
      setSelectedShift(initialShift);
    }
  }, [initialShift]);

  useEffect(() => {
    if (typeof window === 'undefined' || !departmentId) return;
    try {
      const savedSite = window.localStorage.getItem(`arch:hourly-loads:site:v1:${departmentId}`);
      if (
        savedSite &&
        (savedSite === 'all' ||
          savedSite === '__unassigned__' ||
          sites.some((s) => s.id === savedSite))
      ) {
        setSelectedSiteId(savedSite);
      }
    } catch {
      // Ignore storage errors
    }
  }, [departmentId, sites]);

  const handleSelectSite = useCallback(
    (siteId: string) => {
      setSelectedSiteId(siteId);
      if (typeof window !== 'undefined' && departmentId) {
        try {
          window.localStorage.setItem(`arch:hourly-loads:site:v1:${departmentId}`, siteId);
        } catch {
          // Ignore storage errors
        }
      }
    },
    [departmentId]
  );

  const handleMachineOperatorChange = useCallback(
    async (machineId: string, operatorId: string) => {
      const opKey = `${machineId}:${selectedShift}`;
      const previous = machineOpsState[opKey];
      setMachineOpsState((prev) => ({
        ...prev,
        [opKey]: {
          operatorId,
          stopSmr: prev[opKey]?.stopSmr ?? '',
        },
      }));
      try {
        await saveHourlyLoadMachineOperation({
          departmentId,
          machineId,
          shiftDate: today,
          shiftType: selectedShift,
          operatorId: operatorId || null,
          startSmr: latestSmrByMachine[machineId] ?? null,
        });
      } catch (err) {
        setMachineOpsState((prev) => ({
          ...prev,
          [opKey]: previous ?? { operatorId: '', stopSmr: '' },
        }));
        toast.error(err instanceof Error ? err.message : 'Failed to save operator');
      }
    },
    [departmentId, latestSmrByMachine, machineOpsState, selectedShift, today]
  );

  const handleMachineStopSmrCommit = useCallback(
    async (machineId: string, rawValue: string) => {
      const trimmed = rawValue.trim();
      const parsedStopSmr = trimmed === '' ? null : Number.parseFloat(trimmed);
      if (
        trimmed !== '' &&
        (parsedStopSmr === null || Number.isNaN(parsedStopSmr) || parsedStopSmr < 0)
      ) {
        toast.error('Stop SMR must be a valid non-negative number');
        return;
      }
      const startSmr = latestSmrByMachine[machineId] ?? null;
      if (parsedStopSmr !== null && startSmr !== null && parsedStopSmr < startSmr) {
        toast.error(`Stop SMR (${parsedStopSmr}) cannot be less than Start SMR (${startSmr})`);
        return;
      }
      try {
        await saveHourlyLoadMachineOperation({
          departmentId,
          machineId,
          shiftDate: today,
          shiftType: selectedShift,
          stopSmr: parsedStopSmr,
          startSmr,
        });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to save Stop SMR');
      }
    },
    [departmentId, latestSmrByMachine, selectedShift, today]
  );

  const containerRef = useRef<HTMLDivElement>(null);

  const groupedLoadsByMachine = useMemo(() => buildHourlyLoadsGroupedMap(loadsState), [loadsState]);

  const hourLabels = selectedShift === 'day' ? DAY_HOUR_LABELS : NIGHT_HOUR_LABELS;

  // Check if any machine in this department has a bin_factor set
  const hasBinFactors = machines.some((m) => m.bin_factor != null && m.bin_factor > 0);

  const [asyncSource, setAsyncSource] = useState<HourlyLoadGridRow[]>([]);
  const workerRef = useRef<Worker | null>(null);
  const workerVersionRef = useRef<number>(0);
  const latestReceivedVersionRef = useRef<number>(0);

  useEffect(() => {
    if (typeof Worker === 'undefined') return;
    workerRef.current = new Worker(new URL('./aggregation.worker.ts', import.meta.url));
    workerRef.current.onmessage = (
      e: MessageEvent<{ rows: HourlyLoadGridRow[]; version: number }>
    ) => {
      const { rows, version } = e.data;
      if (version >= latestReceivedVersionRef.current) {
        latestReceivedVersionRef.current = version;
        setAsyncSource(rows);
      }
    };
    return () => {
      workerRef.current?.terminate();
    };
  }, []);

  const isLargeDataset =
    typeof Worker !== 'undefined' && (machines.length > 50 || loadsState.length > 100);

  const syncSource = useMemo(
    () =>
      buildSyncSourceRows({
        isLargeDataset,
        machines,
        groupedLoadsByMachine,
        selectedShift,
        hourLabels,
        hasBinFactors,
      }),
    [isLargeDataset, machines, groupedLoadsByMachine, selectedShift, hourLabels, hasBinFactors]
  );

  useEffect(() => {
    if (isLargeDataset && workerRef.current) {
      const version = ++workerVersionRef.current;
      workerRef.current.postMessage({
        machines,
        loadsState,
        selectedShift,
        hourLabels,
        hasBinFactors,
        version,
      });
    }
  }, [isLargeDataset, machines, loadsState, selectedShift, hourLabels, hasBinFactors]);

  const source = isLargeDataset ? asyncSource : syncSource;

  /**
   * Applies a patch to a specific load record in local state.
   */
  const applyLoadState = useCallback(
    (loadId: string, machineId: string, shiftType: HourlyShift, patch: Partial<HourlyLoad>) => {
      setLoadsState((prev) => {
        const existing = prev.find((load) => load.id === loadId);
        if (existing) {
          return prev.map((load) => {
            if (load.id !== loadId) return load;
            const merged = { ...load, ...patch };
            return { ...merged, total_loads: sumHourlyTotal(merged) };
          });
        }

        // Virtual local row
        const row: HourlyLoad = {
          id: loadId,
          machine_id: machineId,
          shift_type: shiftType,
          start_hour: 1,
          end_hour: 12,
          is_locked: false,
          hour_01: 0,
          hour_02: 0,
          hour_03: 0,
          hour_04: 0,
          hour_05: 0,
          hour_06: 0,
          hour_07: 0,
          hour_08: 0,
          hour_09: 0,
          hour_10: 0,
          hour_11: 0,
          hour_12: 0,
          total_loads: 0,
          material_type: 'Waste',
          excavator_id: null,
          ...patch,
        };
        return [...prev, { ...row, total_loads: sumHourlyTotal(row) }];
      });

      // Optimistically update asyncSource so the UI doesn't stutter before worker responds
      setAsyncSource((prev) => applyOptimisticAsyncSourcePatch(prev, loadId, patch));
    },
    []
  );

  /**
   * Persists changes to the database.
   */
  const persistLoad = useCallback(
    async (
      loadId: string,
      machineId: string,
      shiftType: HourlyShift,
      patch: Partial<HourlyLoad>
    ) => {
      const cleanPatch: Record<string, number | string | null> = {};
      HOURS_12.forEach((_, idx) => {
        const prop = HOUR_PROP(idx) as keyof HourlyLoad;
        const val = patch[prop];
        if (val !== undefined && typeof val === 'number') {
          cleanPatch[prop] = val;
        }
      });
      if (patch.material_type !== undefined) {
        cleanPatch.material_type = patch.material_type;
      }
      if ('excavator_id' in patch) {
        cleanPatch.excavator_id = patch.excavator_id || null;
      }

      const res = await saveHourlyLoad({
        departmentId,
        machineId,
        loadDate: today,
        shiftType,
        loadId: loadId.startsWith('local-') ? null : loadId,
        patch: cleanPatch,
      });

      if (!res?.success) {
        throw new Error('Failed to save hourly load');
      }

      if (res.load?.id && loadId.startsWith('local-')) {
        setLoadsState((prev) => {
          const hasDbRow = prev.some((l) => l.id === res.load.id);
          if (hasDbRow) {
            return prev.filter((l) => l.id !== loadId);
          }
          return prev.map((l) => (l.id === loadId ? { ...res.load, ...l, id: res.load.id } : l));
        });
      }

      return res.load;
    },
    [departmentId, today]
  );

  /**
   * Rolls a field back to its previous value on failure.
   */
  const revertField = useCallback(
    (
      loadId: string,
      field: string,
      newValue: number | string | null,
      previousValue: number | string | null
    ) => {
      setLoadsState((prev) => {
        const existing = prev.find((load) => load.id === loadId);
        if (!existing || existing[field as keyof HourlyLoad] !== newValue) return prev;
        const reverted = {
          ...existing,
          [field]: previousValue,
        } as HourlyLoad;
        reverted.total_loads = sumHourlyTotal(reverted);
        return prev.map((load) => (load === existing ? reverted : load));
      });
    },
    []
  );

  /**
   * Shared optimistic write path: apply locally, persist in the background.
   */
  const commitLoadChange = useCallback(
    async (
      loadId: string,
      machineId: string,
      shiftType: HourlyShift,
      field: string,
      previousValue: number | string | null,
      newValue: number | string | null,
      patch: Partial<HourlyLoad>,
      operation: string,
      attrs: Record<string, string | number | null | undefined>
    ) => {
      applyLoadState(loadId, machineId, shiftType, patch);
      try {
        await trackClientMetric(operation, () => persistLoad(loadId, machineId, shiftType, patch), {
          department_id: departmentId,
          machine_id: machineId,
          load_id: loadId,
          ...attrs,
        });
      } catch (err) {
        logError(err, {
          context: `hourly_loads_${operation}`,
        });
        revertField(loadId, field, newValue, previousValue);
        toast.error('Failed to save. Please try again.');
      }
    },
    [applyLoadState, persistLoad, revertField, departmentId]
  );

  // Handle increment/decrement for a specific cell
  const handleCellChange = useCallback(
    async (rowIndex: number, hourProp: string, delta: number) => {
      const row = source[rowIndex];
      if (!row || activeBreakdownByMachine.has(row.machineId)) return;

      const hourIndex = parseInt(hourProp.split('_')[1] ?? '0', 10) - 1;
      const hourNum = hourIndex + 1;

      if (!isHourEditable(row, hourNum)) {
        return;
      }

      const currentValue = (row[hourProp] as number) || 0;
      const newValue = Math.max(0, Math.min(100, currentValue + delta));
      if (newValue === currentValue) return;

      await commitLoadChange(
        row.loadId,
        row.machineId,
        selectedShift,
        hourProp,
        currentValue,
        newValue,
        { [hourProp]: newValue },
        'hourly_loads_update',
        {
          hour_prop: hourProp,
          previous_value: currentValue,
          new_value: newValue,
          operation: 'increment_decrement',
        }
      );
    },
    [source, selectedShift, activeBreakdownByMachine, commitLoadChange]
  );

  // Handle toggling material type for a row
  const handleMaterialToggle = useCallback(
    async (rowIndex: number) => {
      const row = source[rowIndex];
      if (!row || row.isLocked || activeBreakdownByMachine.has(row.machineId)) return;

      const currentMaterial = row.materialType as HourlyMaterial;
      const newMaterial: HourlyMaterial = currentMaterial === 'Waste' ? 'Coal' : 'Waste';

      await commitLoadChange(
        row.loadId,
        row.machineId,
        selectedShift,
        'material_type',
        currentMaterial,
        newMaterial,
        { material_type: newMaterial },
        'hourly_loads_material_toggle',
        {
          field: 'material_type',
          previous_value: currentMaterial,
          new_value: newMaterial,
          operation: 'toggle_material',
        }
      );
    },
    [source, selectedShift, activeBreakdownByMachine, commitLoadChange]
  );

  // Handle excavator assignment change for a row
  const handleExcavatorAssignment = useCallback(
    async (rowIndex: number, newExcavatorId: string | null) => {
      const row = source[rowIndex];
      if (!row || row.isLocked || activeBreakdownByMachine.has(row.machineId)) return;

      const currentExcavatorId = row.excavatorId || null;
      if (newExcavatorId === currentExcavatorId) return;

      const inheritedMaterial = newExcavatorId
        ? (excavatorMaterials[newExcavatorId] ?? 'Waste')
        : (row.materialType as HourlyMaterial) || 'Waste';

      await commitLoadChange(
        row.loadId,
        row.machineId,
        selectedShift,
        'excavator_id',
        currentExcavatorId,
        newExcavatorId,
        {
          excavator_id: newExcavatorId,
          material_type: inheritedMaterial,
        },
        'hourly_loads_excavator_assign',
        {
          field: 'excavator_id',
          previous_value: currentExcavatorId,
          new_value: newExcavatorId,
          operation: 'assign_excavator',
        }
      );
    },
    [source, selectedShift, excavatorMaterials, activeBreakdownByMachine, commitLoadChange]
  );

  // Handle split creation
  const validateSplitRequest = () => {
    if (!splitMachineId) {
      toast.warning('Please select a haul truck to split.');
      return false;
    }
    if (activeBreakdownByMachine.has(splitMachineId)) {
      toast.error('Cannot split machine loads: Breakdown booked by Engineering.');
      return false;
    }
    if (splitStartHour < 2 || splitStartHour > 12) {
      toast.warning('Split start hour must be between Hour 2 and Hour 12.');
      return false;
    }
    return true;
  };

  const handleCreateSplit = async () => {
    if (!validateSplitRequest()) return;

    setIsSubmittingSplit(true);
    try {
      const res = await splitMachineHourlyLoad({
        departmentId,
        machineId: splitMachineId,
        loadDate: today,
        shiftType: selectedShift,
        startHour: splitStartHour,
        excavatorId: splitExcavatorId || null,
        materialType: splitMaterial,
      });

      if (res.success && res.newLoad) {
        const prevEndHour = Math.max(1, splitStartHour - 1);
        const newLoad = res.newLoad as HourlyLoad;
        setLoadsState((prev) =>
          applySplitLoadToState(prev, splitMachineId, selectedShift, prevEndHour, newLoad)
        );
        setIsSplitModalOpen(false);
      }
    } catch (err) {
      logError(err, { context: 'create_hourly_load_split' });
      toast.error('Failed to add machine split. Please try again.');
    } finally {
      setIsSubmittingSplit(false);
    }
  };

  // Handle grid click for up/down buttons and material toggle
  const handleGridClick = useCallback(
    (e: React.MouseEvent) => {
      const target = e.target as HTMLElement;

      const toggleBtn = target.closest('[data-action="toggle-material"]') as HTMLElement | null;
      if (toggleBtn) {
        const rowIndex = parseInt(toggleBtn.dataset.row || '0', 10);
        handleMaterialToggle(rowIndex);
        return;
      }

      const button = target.closest(
        '[data-action="up"], [data-action="down"]'
      ) as HTMLElement | null;
      if (!button) return;

      const rowIndex = parseInt(button.dataset.row || '0', 10);
      const hourProp = button.dataset.hour;
      const action = button.dataset.action;

      if (!hourProp || !action) return;

      const delta = action === 'up' ? 1 : -1;
      handleCellChange(rowIndex, hourProp, delta);
    },
    [handleCellChange, handleMaterialToggle]
  );

  // Handle excavator dropdown change
  const handleGridChange = useCallback(
    async (e: React.FormEvent) => {
      const target = e.target as HTMLSelectElement;
      if (target.dataset.action !== 'select-excavator') return;

      const rowIndex = parseInt(target.dataset.row || '0', 10);
      const newExcavatorId = target.value || null;

      await handleExcavatorAssignment(rowIndex, newExcavatorId);
    },
    [handleExcavatorAssignment]
  );

  // Handle keyboard arrow increment/decrement on focused cells
  const handleGridKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;

      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'SELECT') return;

      const cellOrButton = (target.closest('[data-hour]') ||
        target.querySelector('[data-hour]')) as HTMLElement | null;
      if (!cellOrButton) return;

      const rowIndexStr = cellOrButton.dataset.row;
      const hourProp = cellOrButton.dataset.hour;
      if (!rowIndexStr || !hourProp) return;

      const rowIndex = parseInt(rowIndexStr, 10);
      const delta = e.key === 'ArrowUp' ? 1 : -1;
      e.preventDefault();
      handleCellChange(rowIndex, hourProp, delta);
    },
    [handleCellChange]
  );

  const handleDirectNumberEdit = useCallback(
    async (rowIndex: number, hourProp: string, value: number) => {
      const row = source[rowIndex];
      if (!row || activeBreakdownByMachine.has(row.machineId)) return;

      const hourIndex = parseInt(hourProp.split('_')[1] ?? '0', 10) - 1;
      const hourNum = hourIndex + 1;

      if (!isHourEditable(row, hourNum)) {
        toast.warning('This hour is locked for this machine segment.');
        applyLoadState(row.loadId, row.machineId, selectedShift, {
          [hourProp]: Number(row[hourPropName(hourIndex)] || 0),
        });
        return;
      }

      const currentValue = (row[hourProp] as number) || 0;
      const clampedValue = Math.max(0, Math.min(100, Number.isNaN(value) ? 0 : value));

      if (clampedValue === currentValue) return;

      await commitLoadChange(
        row.loadId,
        row.machineId,
        selectedShift,
        hourProp,
        currentValue,
        clampedValue,
        { [hourProp]: clampedValue },
        'hourly_loads_direct_edit',
        { hour_prop: hourProp, value: clampedValue, operation: 'direct_edit' }
      );
    },
    [source, selectedShift, activeBreakdownByMachine, applyLoadState, commitLoadChange]
  );

  const [machineSearch, setMachineSearch] = useState('');
  const deferredMachineSearch = useDeferredValue(machineSearch);
  const [excavatorFilter, setExcavatorFilter] = useState('');

  const {
    hourTotals,
    grandTotalLoads,
    grandTotalMaterial,
    hourlySeries,
    activeMachinesCount,
    avgLoadsPerMachine,
    wasteTotalLoads,
    coalTotalLoads,
    peakHour,
    maxHourLoads,
  } = useMemo(
    () => computeHourlyLoadsTelemetry(source, hourLabels, machines.length),
    [source, hourLabels, machines.length]
  );

  // Filter operators per machine type (ADT vs RDT) so the dropdown is shorter.
  const operatorsForMachineType = useCallback(
    (machineType: string) => {
      const isAdtMachine = isAdtOrDumpTruck(machineType);
      const matchesCode = (employeeCode: string) =>
        isAdtMachine
          ? employeeCode.toUpperCase().includes('ADT')
          : employeeCode.toUpperCase().includes('RDT');
      const matched = operators.filter((op) => matchesCode(op.employee_code ?? ''));
      return matched.length > 0 ? matched : operators;
    },
    [operators]
  );

  const machineSiteById = useMemo(
    () => Object.fromEntries(machines.map((m) => [m.id, m.site_id ?? ''])),
    [machines]
  );

  const filteredRows = useMemo(() => {
    const query = deferredMachineSearch.trim().toLowerCase();
    return source
      .map((row, originalRowIndex) => ({ row, originalRowIndex }))
      .filter(
        ({ row }) =>
          matchesMachineQuery(row, query) &&
          matchesExcavatorFilter(row.excavatorId, excavatorFilter) &&
          matchesSiteFilter(row, selectedSiteId, machineSiteById, excavatorSites)
      );
  }, [
    source,
    deferredMachineSearch,
    excavatorFilter,
    selectedSiteId,
    machineSiteById,
    excavatorSites,
  ]);

  if (machines.length === 0) {
    return (
      <GlassCard>
        <p className="py-8 text-center text-[var(--text-muted)] text-sm">
          No machines available. Add machines in the Machine DB tab first.
        </p>
      </GlassCard>
    );
  }

  return (
    <div className="space-y-4">
      <HourlyLoadsTelemetryHeader
        selectedShift={selectedShift}
        grandTotalLoads={grandTotalLoads}
        grandTotalMaterial={grandTotalMaterial}
        activeMachinesCount={activeMachinesCount}
        machinesCount={machines.length}
        avgLoadsPerMachine={avgLoadsPerMachine}
        peakHour={peakHour}
        wasteTotalLoads={wasteTotalLoads}
        coalTotalLoads={coalTotalLoads}
        hourlySeries={hourlySeries}
        maxHourLoads={maxHourLoads}
      />

      {/* Site Selector */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[var(--text-muted)] text-sm">Site:</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Hourly loads sites">
            <button
              type="button"
              data-testid="hourly-loads-site-tab-all"
              onClick={() => handleSelectSite('all')}
              className={`rounded-lg px-4 py-2 font-medium text-sm transition-colors ${
                selectedSiteId === 'all'
                  ? 'bg-arch-accent-blue text-arch-surface-secondary'
                  : 'border border-arch-border-primary bg-arch-surface-secondary text-arch-text-tertiary hover:text-arch-text-primary'
              }`}
            >
              All Sites
            </button>
            {sites.map((site) => (
              <button
                key={site.id}
                type="button"
                data-testid={`hourly-loads-site-tab-${site.id}`}
                onClick={() => handleSelectSite(site.id)}
                className={`rounded-lg px-4 py-2 font-medium text-sm transition-colors ${
                  selectedSiteId === site.id
                    ? 'bg-arch-accent-blue text-arch-surface-secondary'
                    : 'border border-arch-border-primary bg-arch-surface-secondary text-arch-text-tertiary hover:text-arch-text-primary'
                }`}
              >
                {site.name}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Loads Data Grid */}
      <div
        ref={containerRef}
        onClick={handleGridClick}
        onChange={handleGridChange}
        onKeyDown={handleGridKeyDown}
        className="revo-grid-visible"
      >
        <GlassCard className="overflow-hidden p-0">
          <div className="w-full overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-[var(--border-default)] border-b bg-[var(--bg-secondary)]/60 font-semibold text-[var(--text-muted)] text-xs">
                  <th
                    scope="col"
                    className="sticky left-0 z-20 min-w-[180px] bg-[var(--bg-secondary)] px-3 py-2.5 text-left align-top shadow-[1px_0_0_0_var(--border-default)]"
                  >
                    <div className="space-y-1.5">
                      <span className="block font-bold text-[var(--text-heading)] text-xs">
                        Machine
                      </span>
                      <div className="relative">
                        <Search className="pointer-events-none absolute top-1/2 left-2.5 z-10 h-3 w-3 -translate-y-1/2 text-[var(--accent-blue)]" />
                        <input
                          type="text"
                          value={machineSearch}
                          onChange={(e) => setMachineSearch(e.target.value)}
                          placeholder="Search machine..."
                          aria-label="Search machine"
                          className="gold-steel-border gold-steel-border-slim w-full rounded-full border border-accent-gold/60 bg-white/95 py-1 pr-6 pl-7 font-medium text-[11px] text-[var(--text-heading)] ring-1 ring-accent-gold/30 focus:outline-none"
                        />
                        {machineSearch && (
                          <button
                            type="button"
                            onClick={() => setMachineSearch('')}
                            aria-label="Clear machine search"
                            className="absolute top-1/2 right-1.5 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-heading)]"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  </th>
                  <th scope="col" className="min-w-[160px] px-3 py-2.5 text-left align-top">
                    <span className="block font-bold text-[var(--text-heading)] text-xs">
                      Operator
                    </span>
                  </th>
                  <th scope="col" className="min-w-[110px] px-3 py-2.5 text-left align-top">
                    <span className="block font-bold text-[var(--text-heading)] text-xs">
                      Stop SMR
                    </span>
                  </th>
                  <th scope="col" className="min-w-[165px] px-3 py-2.5 text-left align-top">
                    <div className="space-y-1.5">
                      <span className="block font-bold text-[var(--text-heading)] text-xs">
                        Excavator Assigned
                      </span>
                      <select
                        value={excavatorFilter}
                        onChange={(e) => setExcavatorFilter(e.target.value)}
                        aria-label="Filter by assigned excavator"
                        className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-primary)] px-2 py-1 font-normal text-[11px] text-[var(--text-heading)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-blue)]"
                      >
                        <option value="">All Excavators</option>
                        <option value="__unassigned__">Unassigned</option>
                        {excavators.map((exc) => (
                          <option key={exc.id} value={exc.id}>
                            {exc.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </th>
                  {HOURS_12.map((_, index) => (
                    <th
                      key={HOUR_PROP(index)}
                      scope="col"
                      className="min-w-[80px] px-1 py-3 text-center"
                    >
                      {hourLabels[index]}:00
                    </th>
                  ))}
                  <th scope="col" className="min-w-[70px] px-3 py-3 text-right">
                    Total
                  </th>
                  {hasBinFactors && (
                    <>
                      <th scope="col" className="min-w-[70px] px-2 py-3 text-right">
                        Bin Factor
                      </th>
                      <th scope="col" className="min-w-[100px] px-3 py-3 text-right">
                        Total Material (t)
                      </th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]/90 border border-[var(--border-default)]/60 text-[var(--text-heading)] text-xs">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={2 + 12 + 1 + (hasBinFactors ? 2 : 0)}
                      className="py-10 text-center text-[var(--text-muted)] text-sm"
                    >
                      {source.length === 0
                        ? 'No machine load records found for this shift.'
                        : 'No machines match the current search or excavator filter.'}
                    </td>
                  </tr>
                ) : (
                  filteredRows.map(({ row, originalRowIndex }) => {
                    const isLocked = Boolean(row.isLocked);
                    const isSplit = Boolean(row.isSplit);
                    const activeBreakdown = activeBreakdownByMachine.get(row.machineId);
                    const isBreakdownBlocked = Boolean(activeBreakdown);
                    const isRowDisabled = isLocked || isBreakdownBlocked;
                    const breakdownReason = formatBreakdownReasonSubtitle(activeBreakdown?.reason);

                    return (
                      <tr
                        key={row.rowKey || `row-${originalRowIndex}`}
                        data-testid={`hourly-load-row-${row.machineId}`}
                        data-breakdown-blocked={isBreakdownBlocked ? 'true' : undefined}
                        aria-disabled={isBreakdownBlocked ? 'true' : undefined}
                        className={
                          isBreakdownBlocked
                            ? 'border-red-300 border-y bg-red-50 text-red-900 transition-colors hover:bg-red-100/70'
                            : `transition-colors hover:bg-[var(--bg-secondary)]/40 ${
                                isLocked ? 'bg-black/[0.015]' : ''
                              }`
                        }
                      >
                        {/* Machine Column (sticky left) */}
                        <td
                          className={
                            isBreakdownBlocked
                              ? 'sticky left-0 z-10 border-red-300 border-r bg-red-50 px-3 py-2.5 font-medium text-red-900 shadow-[1px_0_0_0_var(--border-default)]'
                              : 'sticky left-0 z-10 bg-[var(--bg-primary)] px-3 py-2.5 font-medium shadow-[1px_0_0_0_var(--border-default)]'
                          }
                        >
                          <div className="flex min-w-[140px] max-w-[200px] flex-col gap-1">
                            <div className="flex items-center gap-1.5">
                              {(() => {
                                const hasOperator = Boolean(
                                  machineOpsState[`${row.machineId}:${selectedShift}`]?.operatorId
                                );
                                const hasExcavator = Boolean(row.excavatorId);
                                const hasLoads = (row.total ?? 0) > 0;
                                const completionCount =
                                  (hasOperator ? 1 : 0) +
                                  (hasExcavator ? 1 : 0) +
                                  (hasLoads ? 1 : 0);
                                if (isBreakdownBlocked) return null;
                                const dotClass =
                                  isLocked || completionCount === 3
                                    ? 'bg-emerald-500 shadow-[0_0_6px_1px_rgba(16,185,129,0.75)]'
                                    : completionCount >= 1
                                      ? 'bg-amber-400 shadow-[0_0_6px_1px_rgba(251,191,36,0.7)]'
                                      : 'bg-red-500 shadow-[0_0_6px_1px_rgba(239,68,68,0.7)]';
                                const dotLabel =
                                  isLocked || completionCount === 3
                                    ? 'All entries complete'
                                    : completionCount >= 1
                                      ? 'Some entries missing'
                                      : 'Incomplete entries';
                                return (
                                  <span
                                    data-testid={`machine-status-dot-${row.machineId}`}
                                    title={dotLabel}
                                    aria-label={dotLabel}
                                    className={`inline-block h-2 w-2 shrink-0 animate-pulse rounded-full ${dotClass}`}
                                  />
                                );
                              })()}
                              <span
                                className={`truncate font-semibold text-xs ${
                                  isBreakdownBlocked
                                    ? 'text-red-900'
                                    : isLocked
                                      ? 'text-[var(--text-muted)] line-through decoration-black/20'
                                      : 'text-[var(--text-heading)]'
                                }`}
                                title={row.machineName}
                              >
                                {row.machineName}
                              </span>
                              {isLocked ? (
                                <span
                                  className="inline-flex shrink-0 items-center gap-0.5 rounded bg-black/[0.06] px-1 py-0.5 font-semibold text-[10px] text-[var(--text-muted)]"
                                  title="Previous segment locked"
                                >
                                  <Lock className="h-2.5 w-2.5" />
                                  Locked
                                </span>
                              ) : isSplit ? (
                                <span className="shrink-0 rounded bg-[var(--accent-blue)]/15 px-1 py-0.5 font-semibold text-[10px] text-[var(--accent-blue)]">
                                  Split
                                </span>
                              ) : null}
                            </div>
                            {isBreakdownBlocked && (
                              <div
                                data-testid={`breakdown-note-${row.machineId}`}
                                className="rounded border border-red-300 bg-red-100 px-1.5 py-1 text-[10px] text-red-900"
                              >
                                <div className="flex items-center gap-1 font-bold">
                                  <AlertTriangle className="h-3 w-3 shrink-0 text-red-700" />
                                  <span>Breakdown booked by Engineering</span>
                                </div>
                                {breakdownReason && (
                                  <span
                                    className="mt-0.5 block truncate font-medium text-red-700"
                                    title={breakdownReason}
                                  >
                                    {breakdownReason}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Operator Column */}
                        <td
                          className={`min-w-[160px] px-3 py-2.5 ${isBreakdownBlocked ? 'bg-red-50' : ''}`}
                        >
                          <select
                            data-row={String(originalRowIndex)}
                            data-action="select-operator"
                            aria-label={`Select operator for ${row.machineName}`}
                            value={
                              machineOpsState[`${row.machineId}:${selectedShift}`]?.operatorId ?? ''
                            }
                            onChange={(e) => {
                              e.stopPropagation();
                              if (isBreakdownBlocked) return;
                              void handleMachineOperatorChange(row.machineId, e.target.value);
                            }}
                            disabled={isRowDisabled}
                            aria-disabled={isBreakdownBlocked ? 'true' : undefined}
                            className={`gold-steel-border gold-steel-border-slim w-full rounded-md border px-2 py-1 font-medium text-xs transition-colors ${
                              isBreakdownBlocked
                                ? 'cursor-not-allowed border-red-300 bg-red-100/80 text-red-900 opacity-85'
                                : isLocked
                                  ? 'cursor-not-allowed border-[var(--border-default)] bg-[var(--bg-secondary)] text-[var(--text-muted)] opacity-60'
                                  : 'cursor-pointer border-[var(--border-default)] bg-[var(--bg-secondary)] text-[var(--text-heading)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-blue)]'
                            }`}
                          >
                            <option value="">Select Operator</option>
                            {operatorsForMachineType(row.machineType).map((op) => (
                              <option key={op.id} value={op.id}>
                                {op.full_name} ({op.employee_code})
                              </option>
                            ))}
                          </select>
                        </td>

                        {/* Stop SMR Column */}
                        <td
                          className={`min-w-[110px] px-3 py-2.5 ${isBreakdownBlocked ? 'bg-red-50' : ''}`}
                        >
                          <input
                            type="number"
                            step="0.1"
                            min={latestSmrByMachine[row.machineId] ?? 0}
                            max={(latestSmrByMachine[row.machineId] ?? 0) + MAX_SHIFT_HOURS}
                            data-row={String(originalRowIndex)}
                            data-action="input-stop-smr"
                            aria-label={`Stop SMR for ${row.machineName}`}
                            placeholder={
                              latestSmrByMachine[row.machineId] != null
                                ? `${latestSmrByMachine[row.machineId]}`
                                : 'Stop SMR'
                            }
                            value={
                              machineOpsState[`${row.machineId}:${selectedShift}`]?.stopSmr ?? ''
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              const opKey = `${row.machineId}:${selectedShift}`;
                              setMachineOpsState((prev) => ({
                                ...prev,
                                [opKey]: {
                                  operatorId: prev[opKey]?.operatorId ?? '',
                                  stopSmr: val,
                                },
                              }));
                            }}
                            onBlur={(e) => {
                              if (isBreakdownBlocked) return;
                              void handleMachineStopSmrCommit(row.machineId, e.target.value);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.currentTarget.blur();
                              }
                            }}
                            disabled={isRowDisabled}
                            aria-disabled={isBreakdownBlocked ? 'true' : undefined}
                            className={`gold-steel-border gold-steel-border-slim w-full rounded-md border px-2 py-1 font-mono text-xs transition-colors ${
                              isBreakdownBlocked
                                ? 'cursor-not-allowed border-red-300 bg-red-100/80 text-red-900 opacity-85'
                                : isLocked
                                  ? 'cursor-not-allowed border-[var(--border-default)] bg-[var(--bg-secondary)] text-[var(--text-muted)] opacity-60'
                                  : 'border-[var(--border-default)] bg-[var(--bg-secondary)] text-[var(--text-heading)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-blue)]'
                            }`}
                          />
                        </td>

                        {/* Excavator Assigned Column */}
                        <td
                          className={`min-w-[150px] px-3 py-2.5 ${isBreakdownBlocked ? 'bg-red-50' : ''}`}
                        >
                          <select
                            data-row={String(originalRowIndex)}
                            data-action="select-excavator"
                            aria-label={`Assign excavator for ${row.machineName}`}
                            value={row.excavatorId || ''}
                            onChange={(e) => {
                              e.stopPropagation();
                              if (isBreakdownBlocked) return;
                              handleExcavatorAssignment(originalRowIndex, e.target.value || null);
                            }}
                            disabled={isRowDisabled}
                            aria-disabled={isBreakdownBlocked ? 'true' : undefined}
                            className={`w-full rounded-md border px-2 py-1 font-medium text-xs transition-colors ${
                              isBreakdownBlocked
                                ? 'cursor-not-allowed border-red-300 bg-red-100/80 text-red-900 opacity-85'
                                : isLocked
                                  ? 'cursor-not-allowed border-[var(--border-default)] bg-[var(--bg-secondary)] text-[var(--text-muted)] opacity-60'
                                  : 'cursor-pointer border-[var(--border-default)] bg-[var(--bg-secondary)] text-[var(--text-heading)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-blue)]'
                            }`}
                          >
                            <option value="">Select Excavator</option>
                            {excavators
                              .filter(
                                (excavator) =>
                                  !isRegularMachineExcavatorActivity(
                                    excavatorMaterials[excavator.id]
                                  )
                              )
                              .map((excavator) => (
                                <option key={excavator.id} value={excavator.id}>
                                  {excavator.name}
                                </option>
                              ))}
                          </select>
                        </td>

                        {/* 12 Hour Columns */}
                        {HOURS_12.map((_, hourIdx) => {
                          const hourProp = HOUR_PROP(hourIdx);
                          const hourNum = hourIdx + 1;
                          const value = (row[hourProp] as number) || 0;
                          const editable = isHourEditable(row, hourNum);

                          return (
                            <HourCell
                              key={`${row.rowKey || originalRowIndex}-${hourProp}`}
                              value={value}
                              rowIndex={originalRowIndex}
                              hourProp={hourProp}
                              hourLabel={hourLabels[hourIdx] ?? ''}
                              editable={editable}
                              isLocked={isRowDisabled}
                              isBlockedByBreakdown={isBreakdownBlocked}
                              startHour={row.startHour}
                              endHour={row.endHour}
                              onStep={handleCellChange}
                              onDirectEdit={handleDirectNumberEdit}
                            />
                          );
                        })}

                        {/* Total Column */}
                        <td
                          className={`min-w-[70px] px-3 py-2.5 text-right font-bold font-mono text-xs tabular-nums ${
                            isBreakdownBlocked
                              ? 'bg-red-50 text-red-900'
                              : 'text-[var(--text-heading)]'
                          }`}
                        >
                          {row.total ?? 0}
                        </td>

                        {/* Bin Factor & Total Material Columns */}
                        {hasBinFactors && (
                          <>
                            <td
                              className={`min-w-[70px] px-2 py-2.5 text-right font-mono text-xs tabular-nums ${
                                isBreakdownBlocked
                                  ? 'bg-red-50 text-red-800'
                                  : 'text-[var(--text-muted)]'
                              }`}
                            >
                              {row.binFactor ?? '-'}
                            </td>
                            <td
                              className={`min-w-[100px] px-3 py-2.5 text-right font-mono font-semibold text-xs tabular-nums ${
                                isBreakdownBlocked
                                  ? 'bg-red-50 text-red-900'
                                  : 'text-[var(--text-heading)]'
                              }`}
                            >
                              {row.totalMaterial ?? '-'}
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot className="border-[var(--border-default)] border-t-2 bg-[var(--bg-secondary)]/80 font-semibold text-[var(--text-heading)] text-xs">
                <tr>
                  <td className="sticky left-0 z-10 bg-[var(--bg-secondary)] px-3 py-3 text-left font-bold shadow-[1px_0_0_0_var(--border-default)]">
                    Total Loads
                  </td>
                  <td className="px-3 py-3 text-left text-[var(--text-muted)]">—</td>
                  {HOURS_12.map((_, index) => (
                    <td
                      key={`footer-hour-${HOUR_PROP(index)}`}
                      className="px-1 py-3 text-center font-bold font-mono text-[var(--text-heading)] text-xs tabular-nums"
                    >
                      {hourTotals[index] ?? 0}
                    </td>
                  ))}
                  <td className="px-3 py-3 text-right font-bold font-mono text-[var(--accent-blue)] text-xs tabular-nums">
                    {grandTotalLoads}
                  </td>
                  {hasBinFactors && (
                    <>
                      <td className="px-2 py-3 text-right font-mono text-[var(--text-muted)] text-xs">
                        —
                      </td>
                      <td className="px-3 py-3 text-right font-bold font-mono text-[var(--accent-blue)] text-xs tabular-nums">
                        {grandTotalMaterial > 0 ? `${grandTotalMaterial} t` : '-'}
                      </td>
                    </>
                  )}
                </tr>
              </tfoot>
            </table>
          </div>
        </GlassCard>
      </div>

      <HourlyLoadsSplitSection
        isSplitModalOpen={isSplitModalOpen}
        isSubmittingSplit={isSubmittingSplit}
        splitMachineId={splitMachineId}
        splitExcavatorId={splitExcavatorId}
        splitMaterial={splitMaterial}
        splitStartHour={splitStartHour}
        machines={machines}
        excavators={excavators}
        sites={sites}
        excavatorSites={excavatorSites}
        hourLabels={hourLabels}
        blockedMachineIds={blockedMachineIds}
        onOpenSplitModal={() => {
          if (!splitMachineId || blockedMachineIds.has(splitMachineId)) {
            const firstAvailable = machines.find((m) => !blockedMachineIds.has(m.id))?.id ?? '';
            setSplitMachineId(firstAvailable);
          }
          setIsSplitModalOpen(true);
        }}
        onCloseSplitModal={() => !isSubmittingSplit && setIsSplitModalOpen(false)}
        onSplitMachineChange={setSplitMachineId}
        onSplitExcavatorChange={setSplitExcavatorId}
        onSplitMaterialChange={setSplitMaterial}
        onSplitStartHourChange={setSplitStartHour}
        onConfirmSplit={handleCreateSplit}
      />
    </div>
  );
}

// AGENT-TRACE: Memoize HourlyLoadsGrid — the heaviest client component in the
// portal. Props (departmentId, machines, loads, etc.) are stable across renders;
// memo prevents re-rendering the entire RevoGrid + cell edit machinery.
const MemoizedHourlyLoadsGrid = memo(HourlyLoadsGrid);

export { MemoizedHourlyLoadsGrid as HourlyLoadsGrid };
