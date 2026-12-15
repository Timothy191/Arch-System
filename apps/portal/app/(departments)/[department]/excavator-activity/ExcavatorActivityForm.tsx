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
import { createBrowserSupabaseClient } from '@repo/supabase/client';
import { GlassCard } from '@repo/ui/GlassCard';
import { Logo } from '@repo/ui/Logo';
import { cn } from '@repo/ui/lib/utils';
import { getCurrentShift } from '@repo/utils/client';
import { LazyMotion, MotionConfig, m, useReducedMotion } from 'framer-motion';
import { Check, Lock, Plus, RotateCcw, Sparkles, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  Fragment,
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { toast } from 'sonner';
import { logError } from '@/lib/errors/error-logger';
import { quickAddMineBlock, updateExcavatorAssignmentConfig } from '../hourly-loads/actions';
import {
  EXCAVATOR_ACTIVITY_MATERIALS,
  type ExcavatorActivityMaterial,
  formatExcavatorMaterial,
  getMaterialSubCategories,
  type HourlyLoadSegmentSummary,
  type HourlyShift,
  isRegularMachineExcavatorActivity,
  isValidSubCategoryForMaterial,
  normalizeQuickBlockFormat,
  parseExcavatorMaterial,
} from '../hourly-loads/loads-utils';
import { batchHydrateExcavatorShiftDrafts, saveExcavatorShiftTelemetry } from './actions';
import { ExcavatorCollapsibleSection } from './ExcavatorCollapsibleSection';
import { ExcavatorDropdown } from './ExcavatorDropdown';
import { ExcavatorLoadsTable } from './ExcavatorLoadsTable';
import {
  type ExcavatorOperatorOption,
  ExcavatorShiftTelemetryControls,
  type ExcavatorShiftTelemetryDraft,
} from './ExcavatorShiftTelemetryControls';
import { buildSiteTabs, ExcavatorSiteTabs, pickInitialSiteTab } from './ExcavatorSiteTabs';
import {
  loadExcavatorDataState,
  loadExcavatorUiState,
  mergePersistedConfigs,
  mergePersistedShiftDrafts,
  saveExcavatorDataState,
  saveExcavatorUiState,
} from './excavator-activity-persistence';
import {
  CARD_TOP_HIGHLIGHT_CLASS,
  EXCAVATOR_CARD_CLASS,
  FIELD_LABEL_CLASS,
  GOLD_FIELD_CLASS,
  MATERIAL_PILL_ACTIVE_STYLE,
  MATERIAL_PILL_ACTIVE_TEXT,
  MATERIAL_PILL_PILL_CLASS,
  MATERIAL_SEGMENT_BUTTON_CLASS,
  MATERIAL_SEGMENT_IDLE_TEXT,
  MATERIAL_SEGMENT_SHELL_CLASS,
  PILL_SPRING,
  REDUCED_MOTION_TRANSITION,
} from './excavator-activity-styles';
import {
  buildExcavatorShiftTelemetryKey,
  buildInitialShiftTelemetryMap,
  type DumperShiftTelemetryDefault,
  type ExcavatorShiftSmrDefaults,
  isPlantSite,
  resolveDumperBinFactor,
  sortExcavatorsForLog,
  UNASSIGNED_SITE_FILTER_ID,
  validateStopSmrCap,
} from './excavator-shift-helpers';
import {
  buildCategoryLoadTable,
  buildInitialCategorySubLedger,
  computeCategoryLoadCounts,
  computeLiveSmrTelemetry,
  createEmptyCategorySubLedger,
  type ExcavatorCategorySubLedger,
  type ExcavatorShiftTemplate,
} from './excavator-shift-hydration';
import {
  type PlantRelocationMachineTarget,
  PlantRelocationReportModal,
} from './PlantRelocationReportModal';
import { type PulledMachineOperation, useHourlyLoadsAutoPull } from './useHourlyLoadsAutoPull';

/** Async-loaded domMax features (layout / layoutId animations) for the material selector. */
const loadMotionFeatures = () => import('framer-motion').then((mod) => mod.domMax);

interface ExcavatorMachine {
  id: string;
  name: string;
  machine_type: string;
  serial_number: string | null;
  site_id?: string | null;
  starting_smr?: number | null;
}

interface DumperMachine {
  id: string;
  name: string;
  machine_type: string;
  bin_factor: number | null;
  bin_factor_waste?: number | null;
  bin_factor_coal?: number | null;
  site_id: string | null;
}

interface Site {
  id: string;
  name: string;
  site_code: string;
}

interface MineBlock {
  id: string;
  name: string;
  code: string;
  site_id: string | null;
}

interface ExcavatorActivityConfig {
  id?: string;
  machine_id: string;
  shift_type: string;
  site_id?: string | null;
  block_mined_id?: string | null;
  material_type?: string | null;
  operator_id?: string | null;
  notes?: string | null;
  activity_date?: string;
}

interface SavedDumperAssignment {
  id: string;
  excavator_activity_id: string;
  dumper_machine_id: string;
  material_type: string;
  total_loads: number;
  total_bcm: number | null;
}

interface ExcavatorActivityFormProps {
  departmentId: string;
  excavators: ExcavatorMachine[];
  dumpers: DumperMachine[];
  operators?: ExcavatorOperatorOption[];
  sites?: Site[];
  mineBlocks: MineBlock[];
  todayDumperLoads: HourlyLoadSegmentSummary[];
  todayActivities?: ExcavatorActivityConfig[];
  todayAssignments?: SavedDumperAssignment[];
  initialShiftTelemetry?: Record<string, ExcavatorShiftSmrDefaults>;
  initialDumperShiftTelemetry?: Record<string, DumperShiftTelemetryDefault>;
  shiftTemplates?: Record<string, ExcavatorShiftTemplate>;
  /** Logged delay hours per `${excavatorId}|${shift}` (machine_operations_with_delays). */
  shiftDelayHours?: Record<string, number>;
  mineralRegistry?: {
    waste: string[];
    coal: string[];
  };
  today?: string;
  initialShift?: HourlyShift;
  /** True for admins (and while site grants are unconfigured): every site is writable. */
  canWriteAllSites?: boolean;
  /** Sites this user holds an explicit write grant for; all other sites are read-only. */
  writableSiteIds?: readonly string[];
}

/** Stable empty default: a fresh `{}` identity per render re-fires the hydration effect forever. */
const EMPTY_SHIFT_TELEMETRY: Record<string, ExcavatorShiftSmrDefaults> = {};
const EMPTY_DUMPER_SHIFT_TELEMETRY: Record<string, DumperShiftTelemetryDefault> = {};
const EMPTY_SHIFT_TEMPLATES: Record<string, ExcavatorShiftTemplate> = {};

const GOLDEN_SEPARATOR_CLASS =
  'h-px w-full bg-gradient-to-r from-accent-gold/80 via-accent-gold/25 to-transparent';

const REGULAR_DIVIDER_CLASS =
  'col-span-full flex items-center gap-2 pt-1 font-bold text-[11px] text-[var(--text-heading)] uppercase tracking-wider';

const QUICK_ADD_BTN_CLASS = cn(
  'gold-steel-border gold-steel-border-slim inline-flex h-[31px] w-[31px] shrink-0 cursor-pointer',
  'border-accent-gold/55 items-center justify-center rounded-lg border bg-[var(--bg-primary)]',
  'hover:bg-accent-gold/15 text-[var(--text-heading)] shadow-2xs transition-colors'
);

function resolveNextSubCategory(
  newMaterial: ExcavatorActivityMaterial,
  context: {
    readonly prevSubCategory: string;
    readonly mineralRegistry: ExcavatorActivityFormProps['mineralRegistry'];
  }
): string {
  return isValidSubCategoryForMaterial(
    newMaterial,
    context.prevSubCategory,
    context.mineralRegistry
  )
    ? context.prevSubCategory
    : '';
}

interface ExcavatorMaterialTransitionInput {
  readonly excavatorId: string;
  readonly newMaterial: ExcavatorActivityMaterial;
  readonly excavatorMaterials: Record<string, ExcavatorActivityMaterial>;
  readonly excavatorMaterialSubCategories: Record<string, string>;
  readonly excavatorSites: Record<string, string>;
  readonly excavatorBlocks: Record<string, string>;
  readonly mineralRegistry: ExcavatorActivityFormProps['mineralRegistry'];
}

function buildExcavatorMaterialTransition(input: ExcavatorMaterialTransitionInput) {
  const prevMaterial = input.excavatorMaterials[input.excavatorId] ?? 'Waste';
  const prevSubCategory = input.excavatorMaterialSubCategories[input.excavatorId] ?? '';
  const nextSubCategory = resolveNextSubCategory(input.newMaterial, {
    prevSubCategory,
    mineralRegistry: input.mineralRegistry,
  });
  return {
    prevMaterial,
    prevSubCategory,
    nextSubCategory,
    currentSiteId: input.excavatorSites[input.excavatorId] || null,
    currentBlockId: input.excavatorBlocks[input.excavatorId] || null,
    nextFormattedMaterial: formatExcavatorMaterial(input.newMaterial, nextSubCategory || null),
    prevFormattedMaterial: formatExcavatorMaterial(prevMaterial, prevSubCategory || null),
  };
}

function notifyRegularMachineMaterial(
  excavators: readonly ExcavatorMachine[],
  target: { readonly excavatorId: string; readonly newMaterial: ExcavatorActivityMaterial }
): void {
  if (!isRegularMachineExcavatorActivity(target.newMaterial)) return;
  const machineName = excavators.find((e) => e.id === target.excavatorId)?.name ?? 'Excavator';
  toast.success(`${machineName} set to ${target.newMaterial} (logged as regular machine).`);
}

function adjustPendingMutationCount(
  counts: Record<string, number>,
  adjustment: { readonly excavatorId: string; readonly delta: 1 | -1 }
): void {
  const current = counts[adjustment.excavatorId] ?? 0;
  counts[adjustment.excavatorId] = Math.max(0, current + adjustment.delta);
}

export function ExcavatorActivityForm({
  departmentId,
  excavators,
  dumpers,
  operators = [],
  sites = [],
  mineBlocks,
  todayDumperLoads,
  todayActivities = [],
  todayAssignments = [],
  initialShiftTelemetry = EMPTY_SHIFT_TELEMETRY,
  initialDumperShiftTelemetry = EMPTY_DUMPER_SHIFT_TELEMETRY,
  shiftTemplates = EMPTY_SHIFT_TEMPLATES,
  shiftDelayHours = {},
  mineralRegistry,
  today,
  initialShift,
  canWriteAllSites = true,
  writableSiteIds = [],
}: ExcavatorActivityFormProps) {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const supabase = useMemo(() => createBrowserSupabaseClient(), []);

  const [selectedShift, setSelectedShift] = useState<HourlyShift>(
    initialShift ?? getCurrentShift()
  );
  const [loadsState, setLoadsState] = useState<HourlyLoadSegmentSummary[]>(todayDumperLoads);
  const [activitiesState, setActivitiesState] =
    useState<ExcavatorActivityConfig[]>(todayActivities);
  const [localMineBlocks, setLocalMineBlocks] = useState<MineBlock[]>(mineBlocks);
  const [quickAddExcavatorId, setQuickAddExcavatorId] = useState<string | null>(null);
  const [quickBlockName, setQuickBlockName] = useState<string>('');
  const [quickBlockCode, setQuickBlockCode] = useState<string>('');
  const [isSavingQuickBlock, setIsSavingQuickBlock] = useState<boolean>(false);

  const pendingMutationCountRef = useRef<Record<string, number>>({});
  const loadsStateRef = useRef<HourlyLoadSegmentSummary[]>(todayDumperLoads);
  loadsStateRef.current = loadsState;

  useEffect(() => {
    setLoadsState(todayDumperLoads);
  }, [todayDumperLoads]);

  useEffect(() => {
    setLocalMineBlocks((prev) => {
      const merged = new Map<string, MineBlock>();
      for (const mb of mineBlocks) merged.set(mb.id, mb);
      for (const mb of prev) {
        if (!merged.has(mb.id)) merged.set(mb.id, mb);
      }
      return Array.from(merged.values());
    });
  }, [mineBlocks]);

  useEffect(() => {
    setActivitiesState((prev) => {
      const hasPending = Object.values(pendingMutationCountRef.current).some((count) => count > 0);
      if (!hasPending) return todayActivities;
      // Preserve optimistic activity overrides for excavators with in-flight mutations
      const merged = [...todayActivities];
      for (const [excId, count] of Object.entries(pendingMutationCountRef.current)) {
        if (count > 0) {
          const optimistic = prev.find((a) => a.machine_id === excId);
          if (optimistic) {
            const idx = merged.findIndex(
              (a) => a.machine_id === excId && a.shift_type === optimistic.shift_type
            );
            if (idx >= 0) {
              merged[idx] = optimistic;
            } else {
              merged.unshift(optimistic);
            }
          }
        }
      }
      return merged;
    });
  }, [todayActivities]);

  const writableSiteIdSet = useMemo(() => new Set(writableSiteIds), [writableSiteIds]);

  const isSiteWritable = useCallback(
    (siteId: string | null) => canWriteAllSites || (siteId ? writableSiteIdSet.has(siteId) : false),
    [canWriteAllSites, writableSiteIdSet]
  );

  const resolveActivityForExcavator = useCallback(
    (
      excavatorId: string,
      activities: ExcavatorActivityConfig[],
      shift: HourlyShift
    ): ExcavatorActivityConfig | undefined =>
      activities.find((a) => a.machine_id === excavatorId && a.shift_type === shift) ??
      activities.find((a) => a.machine_id === excavatorId),
    []
  );

  const upsertOptimisticActivity = useCallback(
    (
      prev: ExcavatorActivityConfig[],
      excavatorId: string,
      shift: HourlyShift,
      patch: Partial<ExcavatorActivityConfig>
    ): ExcavatorActivityConfig[] => {
      const exactIdx = prev.findIndex(
        (a) => a.machine_id === excavatorId && a.shift_type === shift
      );
      if (exactIdx >= 0) {
        const next = [...prev];
        next[exactIdx] = { ...next[exactIdx]!, ...patch };
        return next;
      }
      const fallback = prev.find((a) => a.machine_id === excavatorId);
      return [
        {
          machine_id: excavatorId,
          shift_type: shift,
          site_id: fallback?.site_id ?? null,
          block_mined_id: fallback?.block_mined_id ?? null,
          material_type: fallback?.material_type ?? 'Waste',
          ...patch,
        },
        ...prev,
      ];
    },
    []
  );

  const [excavatorSites, setExcavatorSites] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      excavators.map((e) => {
        const shift = initialShift ?? getCurrentShift();
        const act = resolveActivityForExcavator(e.id, todayActivities, shift);
        const tpl = shiftTemplates[buildExcavatorShiftTelemetryKey(e.id, shift)];
        const carriedSite = !act && tpl?.hasPreviousTemplate ? tpl.siteId : null;
        return [e.id, act?.site_id ?? carriedSite ?? e.site_id ?? ''];
      })
    )
  );

  const [excavatorBlocks, setExcavatorBlocks] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      excavators.map((e) => {
        const shift = initialShift ?? getCurrentShift();
        const act = resolveActivityForExcavator(e.id, todayActivities, shift);
        if (act?.block_mined_id) {
          return [e.id, act.block_mined_id];
        }
        const tpl = shiftTemplates[buildExcavatorShiftTelemetryKey(e.id, shift)];
        if (!act && tpl?.hasPreviousTemplate && tpl.blockId) {
          return [e.id, tpl.blockId];
        }
        const siteId =
          act?.site_id ?? (tpl?.hasPreviousTemplate ? tpl.siteId : null) ?? e.site_id ?? '';
        const siteSpecificBlocks = siteId
          ? localMineBlocks.filter((mb) => mb.site_id === siteId)
          : [];
        return [e.id, siteSpecificBlocks.length === 1 ? (siteSpecificBlocks[0]?.id ?? '') : ''];
      })
    )
  );

  const [excavatorMaterials, setExcavatorMaterials] = useState<
    Record<string, ExcavatorActivityMaterial>
  >(() =>
    Object.fromEntries(
      excavators.map((e) => {
        const currentShift = initialShift ?? getCurrentShift();
        const act = resolveActivityForExcavator(e.id, todayActivities, currentShift);
        const load =
          todayDumperLoads.find(
            (l) => l.excavator_id === e.id && l.shift_type === currentShift && !l.is_locked
          ) ?? todayDumperLoads.find((l) => l.excavator_id === e.id && !l.is_locked);
        const tpl = shiftTemplates[buildExcavatorShiftTelemetryKey(e.id, currentShift)];
        if (!act && !load && tpl?.hasPreviousTemplate) {
          return [e.id, tpl.category];
        }
        const mat = act?.material_type || load?.material_type;
        return [e.id, parseExcavatorMaterial(mat, mineralRegistry).category];
      })
    )
  );

  const [excavatorMaterialSubCategories, setExcavatorMaterialSubCategories] = useState<
    Record<string, string>
  >(() =>
    Object.fromEntries(
      excavators.map((e) => {
        const shift = initialShift ?? getCurrentShift();
        const act = resolveActivityForExcavator(e.id, todayActivities, shift);
        const tpl = shiftTemplates[buildExcavatorShiftTelemetryKey(e.id, shift)];
        if (!act && tpl?.hasPreviousTemplate) {
          return [e.id, tpl.subCategory];
        }
        return [e.id, parseExcavatorMaterial(act?.material_type, mineralRegistry).subCategory];
      })
    )
  );

  // Sync excavator mapping state when selectedShift or activitiesState updates
  useEffect(() => {
    const currentLoads = loadsStateRef.current;
    setExcavatorSites((prev) =>
      Object.fromEntries(
        excavators.map((e) => {
          if ((pendingMutationCountRef.current[e.id] ?? 0) > 0 && prev[e.id] !== undefined) {
            return [e.id, prev[e.id]!];
          }
          const act = resolveActivityForExcavator(e.id, activitiesState, selectedShift);
          const tpl = shiftTemplates[buildExcavatorShiftTelemetryKey(e.id, selectedShift)];
          const carriedSite = !act && tpl?.hasPreviousTemplate ? tpl.siteId : null;
          return [e.id, act?.site_id ?? carriedSite ?? e.site_id ?? ''];
        })
      )
    );
    setExcavatorBlocks((prev) =>
      Object.fromEntries(
        excavators.map((e) => {
          if ((pendingMutationCountRef.current[e.id] ?? 0) > 0 && prev[e.id] !== undefined) {
            return [e.id, prev[e.id]!];
          }
          const act = resolveActivityForExcavator(e.id, activitiesState, selectedShift);
          if (act?.block_mined_id) {
            return [e.id, act.block_mined_id];
          }
          const tpl = shiftTemplates[buildExcavatorShiftTelemetryKey(e.id, selectedShift)];
          if (!act && tpl?.hasPreviousTemplate && tpl.blockId) {
            return [e.id, tpl.blockId];
          }
          const siteId =
            act?.site_id ?? (tpl?.hasPreviousTemplate ? tpl.siteId : null) ?? e.site_id ?? '';
          const siteSpecificBlocks = siteId
            ? localMineBlocks.filter((mb) => mb.site_id === siteId)
            : [];
          return [e.id, siteSpecificBlocks.length === 1 ? (siteSpecificBlocks[0]?.id ?? '') : ''];
        })
      )
    );
    setExcavatorMaterials((prev) =>
      Object.fromEntries(
        excavators.map((e) => {
          if ((pendingMutationCountRef.current[e.id] ?? 0) > 0 && prev[e.id] !== undefined) {
            return [e.id, prev[e.id]!];
          }
          const act = resolveActivityForExcavator(e.id, activitiesState, selectedShift);
          const load =
            currentLoads.find(
              (l) => l.excavator_id === e.id && l.shift_type === selectedShift && !l.is_locked
            ) ?? currentLoads.find((l) => l.excavator_id === e.id && !l.is_locked);
          const tpl = shiftTemplates[buildExcavatorShiftTelemetryKey(e.id, selectedShift)];
          if (!act && !load && tpl?.hasPreviousTemplate) {
            return [e.id, tpl.category];
          }
          const mat = act?.material_type || load?.material_type;
          return [e.id, parseExcavatorMaterial(mat, mineralRegistry).category];
        })
      )
    );
    setExcavatorMaterialSubCategories((prev) =>
      Object.fromEntries(
        excavators.map((e) => {
          if ((pendingMutationCountRef.current[e.id] ?? 0) > 0 && prev[e.id] !== undefined) {
            return [e.id, prev[e.id]!];
          }
          const act = resolveActivityForExcavator(e.id, activitiesState, selectedShift);
          const tpl = shiftTemplates[buildExcavatorShiftTelemetryKey(e.id, selectedShift)];
          if (!act && tpl?.hasPreviousTemplate) {
            return [e.id, tpl.subCategory];
          }
          return [e.id, parseExcavatorMaterial(act?.material_type, mineralRegistry).subCategory];
        })
      )
    );
  }, [
    excavators,
    activitiesState,
    selectedShift,
    localMineBlocks,
    mineralRegistry,
    resolveActivityForExcavator,
    shiftTemplates,
  ]);

  const excavatorIds = useMemo(() => excavators.map((e) => e.id), [excavators]);

  const handleHourlyLoadsPulled = useCallback(
    (rows: Array<HourlyLoadSegmentSummary & { id?: string }>) => {
      if (rows.length > 0) setLoadsState(rows);
    },
    []
  );

  const handleMachineOperationsPulled = useCallback((rows: PulledMachineOperation[]) => {
    setShiftDrafts((prev) => {
      const next = { ...prev };
      for (const op of rows) {
        const key = buildExcavatorShiftTelemetryKey(op.machine_id, op.shift_type);
        const existing = next[key];
        if (!existing) continue;
        next[key] = {
          ...existing,
          operatorId: op.operator_id ?? existing.operatorId,
          stopSmrInput:
            op.end_smu !== null && op.end_smu !== undefined
              ? String(op.end_smu)
              : existing.stopSmrInput,
        };
      }
      return next;
    });
  }, []);

  useHourlyLoadsAutoPull({
    supabase,
    departmentId,
    today,
    excavatorIds,
    onHourlyLoadsPulled: handleHourlyLoadsPulled,
    onMachineOperationsPulled: handleMachineOperationsPulled,
  });

  useSupabaseRealtime<HourlyLoadSegmentSummary & { id?: string; load_date?: string }>({
    supabaseClient: supabase,
    table: 'hourly_loads',
    filter: `department_id=eq.${departmentId}`,
    onChange: (payload) => {
      if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
        if (today && payload.new.load_date && payload.new.load_date !== today) {
          return;
        }
        setLoadsState((prev) => {
          if (payload.new.id) {
            const index = prev.findIndex((item) => item.id === payload.new.id);
            if (index >= 0) {
              const next = [...prev];
              next[index] = { ...next[index], ...payload.new };
              return next;
            }
          }
          return [...prev, payload.new];
        });
      } else if (payload.eventType === 'DELETE' && payload.old.id) {
        setLoadsState((prev) => prev.filter((item) => item.id !== payload.old.id));
      }
    },
  });

  useSupabaseRealtime<ExcavatorActivityConfig>({
    supabaseClient: supabase,
    table: 'excavator_activity',
    filter: `department_id=eq.${departmentId}`,
    onChange: (payload) => {
      if (payload.eventType === 'INSERT' || payload.eventType === 'UPDATE') {
        if (today && payload.new.activity_date && payload.new.activity_date !== today) {
          return;
        }
        setActivitiesState((prev) => {
          if (payload.new.id) {
            const index = prev.findIndex((item) => item.id === payload.new.id);
            if (index >= 0) {
              const next = [...prev];
              next[index] = { ...next[index], ...payload.new };
              return next;
            }
          }
          return [payload.new, ...prev];
        });
      } else if (payload.eventType === 'DELETE' && payload.old.id) {
        setActivitiesState((prev) => prev.filter((item) => item.id !== payload.old.id));
      }
    },
  });

  const effectiveToday = useMemo(
    () => today || new Date().toISOString().split('T')[0] || '',
    [today]
  );

  const fallbackTelemetryMap = useMemo(
    () =>
      buildInitialShiftTelemetryMap({
        excavators,
        machineOperations: [],
        todayActivities,
        today: effectiveToday,
      }),
    [excavators, todayActivities, effectiveToday]
  );

  const buildDraftFromTelemetry = useCallback(
    (excavatorId: string, shiftType: HourlyShift): ExcavatorShiftTelemetryDraft => {
      const key = buildExcavatorShiftTelemetryKey(excavatorId, shiftType);
      const source = initialShiftTelemetry[key] ?? fallbackTelemetryMap[key];
      const exactAct = todayActivities.find(
        (a) => a.machine_id === excavatorId && a.shift_type === shiftType
      );
      const excSiteId =
        exactAct?.site_id ?? excavators.find((e) => e.id === excavatorId)?.site_id ?? null;
      const status: 'draft' | 'finalized' | undefined =
        source?.stopSmr != null && source?.operatorId && excSiteId
          ? 'finalized'
          : source?.startSmrSource === 'current_shift' || exactAct
            ? 'draft'
            : undefined;
      return {
        startSmrInput: source?.startSmr != null ? String(source.startSmr) : '',
        stopSmrInput: source?.stopSmr != null ? String(source.stopSmr) : '',
        startSmrSource: source?.startSmrSource ?? 'none',
        operatorId: source?.operatorId ?? '',
        comment: source?.comment ?? '',
        isDirty: false,
        isSaving: false,
        lastSavedAt: null,
        status,
      };
    },
    [initialShiftTelemetry, fallbackTelemetryMap, todayActivities, excavators]
  );

  const [shiftDrafts, setShiftDrafts] = useState<Record<string, ExcavatorShiftTelemetryDraft>>(
    () => {
      const seeded: Record<string, ExcavatorShiftTelemetryDraft> = {};
      for (const exc of excavators) {
        for (const sh of ['day', 'night'] as const) {
          const key = buildExcavatorShiftTelemetryKey(exc.id, sh);
          seeded[key] = buildDraftFromTelemetry(exc.id, sh);
        }
      }
      return seeded;
    }
  );

  useEffect(() => {
    setShiftDrafts((prev) => {
      const next: Record<string, ExcavatorShiftTelemetryDraft> = {};
      for (const exc of excavators) {
        for (const sh of ['day', 'night'] as const) {
          const key = buildExcavatorShiftTelemetryKey(exc.id, sh);
          const existing = prev[key];
          if (existing && (existing.isDirty || existing.isSaving)) {
            next[key] = existing;
          } else {
            const fresh = buildDraftFromTelemetry(exc.id, sh);
            next[key] = existing?.lastSavedAt
              ? { ...fresh, lastSavedAt: existing.lastSavedAt }
              : fresh;
          }
        }
      }
      return next;
    });
  }, [excavators, buildDraftFromTelemetry]);

  const [carriedOverUnverified, setCarriedOverUnverified] = useState<Record<string, boolean>>({});
  const [finalizeErrors, setFinalizeErrors] = useState<Record<string, string | null>>({});
  const [isBatchHydrating, setIsBatchHydrating] = useState(false);
  const dirtySubLedgersRef = useRef<Set<string>>(new Set());

  const [dumperTelemetryDrafts, setDumperTelemetryDrafts] = useState<
    Record<string, { readonly stopSmrInput: string; readonly operatorId: string }>
  >(() => {
    const seeded: Record<string, { readonly stopSmrInput: string; readonly operatorId: string }> =
      {};
    for (const d of dumpers) {
      for (const sh of ['day', 'night'] as const) {
        const key = buildExcavatorShiftTelemetryKey(d.id, sh);
        const def = initialDumperShiftTelemetry[key];
        seeded[key] = {
          stopSmrInput: def?.stopSmr != null ? String(def.stopSmr) : '',
          operatorId: def?.operatorId ?? '',
        };
      }
    }
    return seeded;
  });

  const handleUpdateDumperTelemetry = useCallback(
    (dumperId: string, patch: { readonly stopSmrInput?: string; readonly operatorId?: string }) => {
      const key = buildExcavatorShiftTelemetryKey(dumperId, selectedShift);
      setDumperTelemetryDrafts((prev) => {
        const current = prev[key] ?? { stopSmrInput: '', operatorId: '' };
        return {
          ...prev,
          [key]: {
            stopSmrInput:
              patch.stopSmrInput !== undefined ? patch.stopSmrInput : current.stopSmrInput,
            operatorId: patch.operatorId !== undefined ? patch.operatorId : current.operatorId,
          },
        };
      });
    },
    [selectedShift]
  );

  const [subLedgers, setSubLedgers] = useState<Record<string, ExcavatorCategorySubLedger>>(() => {
    const seeded: Record<string, ExcavatorCategorySubLedger> = {};
    for (const exc of excavators) {
      for (const sh of ['day', 'night'] as const) {
        const key = buildExcavatorShiftTelemetryKey(exc.id, sh);
        const exactAct = todayActivities.find(
          (a) => a.machine_id === exc.id && a.shift_type === sh
        );
        seeded[key] = buildInitialCategorySubLedger({
          excavatorId: exc.id,
          shift: sh,
          activityId: exactAct?.id ?? null,
          loads: todayDumperLoads,
          assignments: todayAssignments,
          mineralRegistry,
          previousShiftTemplate: shiftTemplates[key] ?? null,
          hasCurrentShiftActivity: Boolean(exactAct),
        });
      }
    }
    return seeded;
  });

  useEffect(() => {
    setSubLedgers((prev) => {
      const next: Record<string, ExcavatorCategorySubLedger> = {};
      for (const exc of excavators) {
        for (const sh of ['day', 'night'] as const) {
          const key = buildExcavatorShiftTelemetryKey(exc.id, sh);
          if (dirtySubLedgersRef.current.has(key) && prev[key]) {
            next[key] = prev[key]!;
          } else {
            const exactAct = activitiesState.find(
              (a) => a.machine_id === exc.id && a.shift_type === sh
            );
            next[key] = buildInitialCategorySubLedger({
              excavatorId: exc.id,
              shift: sh,
              activityId: exactAct?.id ?? null,
              loads: loadsState,
              assignments: todayAssignments,
              mineralRegistry,
              previousShiftTemplate: shiftTemplates[key] ?? null,
              hasCurrentShiftActivity: Boolean(exactAct),
            });
          }
        }
      }
      return next;
    });
  }, [excavators, loadsState, activitiesState, todayAssignments, mineralRegistry, shiftTemplates]);

  const confirmCarriedOver = useCallback(
    (excavatorId: string) => {
      const key = buildExcavatorShiftTelemetryKey(excavatorId, selectedShift);
      setCarriedOverUnverified((prev) => (prev[key] ? { ...prev, [key]: false } : prev));
    },
    [selectedShift]
  );

  const handleUpdateSubLedger = useCallback(
    (
      excavatorId: string,
      material: ExcavatorActivityMaterial,
      updater: (
        entries: ExcavatorCategorySubLedger[ExcavatorActivityMaterial]
      ) => ExcavatorCategorySubLedger[ExcavatorActivityMaterial]
    ) => {
      const key = buildExcavatorShiftTelemetryKey(excavatorId, selectedShift);
      dirtySubLedgersRef.current.add(key);
      setSubLedgers((prev) => {
        const current = prev[key] ?? createEmptyCategorySubLedger();
        return {
          ...prev,
          [key]: {
            ...current,
            [material]: updater(current[material]),
          },
        };
      });
    },
    [selectedShift]
  );

  const handleClonePreviousCircuit = useCallback(
    (excavatorId: string, material: ExcavatorActivityMaterial) => {
      const key = buildExcavatorShiftTelemetryKey(excavatorId, selectedShift);
      const template = shiftTemplates[key];
      if (!template || template.assignedTruckIds.length === 0) return;
      handleUpdateSubLedger(excavatorId, material, (entries) => {
        const existingIds = new Set(entries.map((e) => e.machineId));
        const added = template.assignedTruckIds
          .filter((id) => !existingIds.has(id))
          .map((machineId) => ({ machineId, loads: 0 }));
        return [...entries, ...added];
      });
    },
    [selectedShift, shiftTemplates, handleUpdateSubLedger]
  );

  const handleResetToPrevShift = useCallback(
    (excavatorId: string) => {
      const key = buildExcavatorShiftTelemetryKey(excavatorId, selectedShift);
      const template = shiftTemplates[key];
      if (!template?.hasPreviousTemplate) return;

      setExcavatorSites((prev) => ({ ...prev, [excavatorId]: template.siteId ?? '' }));
      setExcavatorBlocks((prev) => ({ ...prev, [excavatorId]: template.blockId ?? '' }));
      setExcavatorMaterials((prev) => ({ ...prev, [excavatorId]: template.category }));
      setExcavatorMaterialSubCategories((prev) => ({
        ...prev,
        [excavatorId]: template.subCategory,
      }));
      setShiftDrafts((prev) => {
        const current = prev[key] ?? buildDraftFromTelemetry(excavatorId, selectedShift);
        return {
          ...prev,
          [key]: {
            ...current,
            startSmrInput:
              template.startSmr != null ? String(template.startSmr) : current.startSmrInput,
            startSmrSource: template.startSmrSource,
            operatorId: template.suggestedOperatorId ?? current.operatorId,
            isDirty: true,
          },
        };
      });
      if (template.assignedTruckIds.length > 0) {
        handleUpdateSubLedger(excavatorId, template.category, (entries) => {
          const existingIds = new Set(entries.map((e) => e.machineId));
          const added = template.assignedTruckIds
            .filter((id) => !existingIds.has(id))
            .map((machineId) => ({ machineId, loads: 0 }));
          return [...entries, ...added];
        });
      }
      setCarriedOverUnverified((prev) => ({ ...prev, [key]: true }));
      toast.success('Hydrated card from previous shift template.');
    },
    [selectedShift, shiftTemplates, buildDraftFromTelemetry, handleUpdateSubLedger]
  );

  const handleBatchClonePreviousShift = useCallback(async () => {
    const candidates = excavators.filter((exc) => {
      const key = buildExcavatorShiftTelemetryKey(exc.id, selectedShift);
      const tpl = shiftTemplates[key];
      const hasExisting = activitiesState.some(
        (a) => a.machine_id === exc.id && a.shift_type === selectedShift
      );
      const candidateSiteId = tpl?.siteId ?? excavatorSites[exc.id] ?? null;
      return Boolean(tpl?.hasPreviousTemplate) && !hasExisting && isSiteWritable(candidateSiteId);
    });

    if (candidates.length === 0) {
      toast.info('No unlogged excavators with previous shift templates to clone.');
      return;
    }

    setIsBatchHydrating(true);
    try {
      const draftsPayload = candidates.map((exc) => {
        const key = buildExcavatorShiftTelemetryKey(exc.id, selectedShift);
        const tpl = shiftTemplates[key]!;
        const op = operators.find((o) => o.id === tpl.suggestedOperatorId);
        return {
          excavatorId: exc.id,
          siteId: tpl.siteId,
          blockMinedId: tpl.blockId,
          materialType: formatExcavatorMaterial(tpl.category, tpl.subCategory || null),
          operatorId: tpl.suggestedOperatorId,
          operatorName: op?.full_name ?? null,
          startSmr: tpl.startSmr,
          assignedTruckIds: [...tpl.assignedTruckIds],
        };
      });

      await batchHydrateExcavatorShiftDrafts({
        departmentId,
        loadDate: effectiveToday,
        shiftType: selectedShift,
        drafts: draftsPayload,
      });

      for (const exc of candidates) {
        handleResetToPrevShift(exc.id);
      }
      toast.success(`Cloned previous shift setup for ${candidates.length} loading unit(s).`);
      startTransition(() => {
        router.refresh();
      });
    } catch (err) {
      logError(err, { context: 'batch_hydrate_excavator_shift_drafts' });
      toast.error(err instanceof Error ? err.message : 'Failed to clone previous shift setup.');
    } finally {
      setIsBatchHydrating(false);
    }
  }, [
    excavators,
    selectedShift,
    shiftTemplates,
    activitiesState,
    operators,
    departmentId,
    effectiveToday,
    excavatorSites,
    isSiteWritable,
    handleResetToPrevShift,
    router,
  ]);

  const handleUpdateTelemetryDraft = useCallback(
    (
      excavatorId: string,
      patch: Partial<
        Pick<
          ExcavatorShiftTelemetryDraft,
          'startSmrInput' | 'stopSmrInput' | 'operatorId' | 'comment'
        >
      >
    ) => {
      const key = buildExcavatorShiftTelemetryKey(excavatorId, selectedShift);
      setShiftDrafts((prev) => {
        const current = prev[key] ?? buildDraftFromTelemetry(excavatorId, selectedShift);
        return {
          ...prev,
          [key]: { ...current, ...patch, isDirty: true },
        };
      });
    },
    [selectedShift, buildDraftFromTelemetry]
  );

  const handleSaveShiftTelemetry = useCallback(
    async (excavator: ExcavatorMachine, mode: 'draft' | 'finalize' = 'finalize') => {
      const key = buildExcavatorShiftTelemetryKey(excavator.id, selectedShift);
      const draft = shiftDrafts[key] ?? buildDraftFromTelemetry(excavator.id, selectedShift);
      if (draft.isSaving) return;

      const parsedStart = draft.startSmrInput.trim() ? Number(draft.startSmrInput) : null;
      const parsedStop = draft.stopSmrInput.trim() ? Number(draft.stopSmrInput) : null;

      if (
        (parsedStart !== null && (!Number.isFinite(parsedStart) || parsedStart < 0)) ||
        (parsedStop !== null && (!Number.isFinite(parsedStop) || parsedStop < 0))
      ) {
        const msg = 'Enter valid non-negative SMR values.';
        setFinalizeErrors((prev) => ({ ...prev, [key]: msg }));
        toast.error(msg);
        return;
      }

      if (parsedStart !== null && parsedStop !== null && parsedStop < parsedStart) {
        const msg = 'Stop SMR must be greater than or equal to Start SMR.';
        setFinalizeErrors((prev) => ({ ...prev, [key]: msg }));
        toast.error(msg);
        return;
      }
      const capError = validateStopSmrCap({
        startSmr: parsedStart,
        stopSmr: parsedStop,
        delayHours: shiftDelayHours[key] ?? 0,
      });
      if (capError) {
        setFinalizeErrors((prev) => ({ ...prev, [key]: capError }));
        toast.error(capError);
        return;
      }

      const currentSiteId = excavatorSites[excavator.id] || null;
      if (mode === 'finalize') {
        if (parsedStop === null || !draft.operatorId || !currentSiteId) {
          const msg = 'Finalize requires Stop SMR, Operator, and Site / Location.';
          setFinalizeErrors((prev) => ({ ...prev, [key]: msg }));
          toast.error(msg);
          return;
        }
      }
      setFinalizeErrors((prev) => ({ ...prev, [key]: null }));

      const selectedOp = operators.find((op) => op.id === draft.operatorId) ?? null;
      const currentBlockId = excavatorBlocks[excavator.id] || null;
      const currentMat = excavatorMaterials[excavator.id] ?? 'Waste';
      const currentSub = excavatorMaterialSubCategories[excavator.id] ?? null;

      const dumperById = new Map(dumpers.map((d) => [d.id, d]));
      const ledger = subLedgers[key] ?? createEmptyCategorySubLedger();
      const dumperAssignments = (
        Object.entries(ledger) as Array<
          [ExcavatorActivityMaterial, readonly { machineId: string; loads: number }[]]
        >
      ).flatMap(([matType, entries]) =>
        entries.map((entry) => {
          const binFactor = resolveDumperBinFactor(dumperById.get(entry.machineId), matType);
          const dumperKey = buildExcavatorShiftTelemetryKey(entry.machineId, selectedShift);
          const dumperDraft = dumperTelemetryDrafts[dumperKey];
          const parsedDumperStopSmr =
            dumperDraft?.stopSmrInput.trim() !== '' && dumperDraft?.stopSmrInput != null
              ? Number(dumperDraft.stopSmrInput)
              : null;
          const dumperOperatorId = dumperDraft?.operatorId || null;
          const dumperOperatorName = dumperOperatorId
            ? (operators.find((o) => o.id === dumperOperatorId)?.full_name ?? null)
            : null;
          return {
            dumperMachineId: entry.machineId,
            materialType: matType,
            totalLoads: entry.loads,
            totalBcm: binFactor !== null ? Math.round(entry.loads * binFactor * 100) / 100 : null,
            stopSmr:
              parsedDumperStopSmr !== null && Number.isFinite(parsedDumperStopSmr)
                ? parsedDumperStopSmr
                : null,
            operatorId: dumperOperatorId,
            operatorName: dumperOperatorName,
          };
        })
      );

      setShiftDrafts((prev) => ({
        ...prev,
        [key]: { ...draft, isSaving: true },
      }));

      try {
        const res = await saveExcavatorShiftTelemetry({
          departmentId,
          excavatorId: excavator.id,
          loadDate: effectiveToday,
          shiftType: selectedShift,
          mode,
          startSmr: parsedStart,
          stopSmr: parsedStop,
          operatorId: draft.operatorId || null,
          operatorName: selectedOp?.full_name ?? null,
          comment: draft.comment.trim() || null,
          siteId: currentSiteId,
          blockMinedId: currentBlockId,
          materialType: formatExcavatorMaterial(currentMat, currentSub),
          dumperAssignments,
        });

        dirtySubLedgersRef.current.delete(key);
        setShiftDrafts((prev) => ({
          ...prev,
          [key]: {
            ...draft,
            startSmrInput: res.startSmr != null ? String(res.startSmr) : '',
            stopSmrInput: res.stopSmr != null ? String(res.stopSmr) : '',
            startSmrSource: res.startSmr != null ? 'current_shift' : draft.startSmrSource,
            operatorId: res.operatorId ?? '',
            comment: res.comment ?? '',
            isDirty: false,
            isSaving: false,
            lastSavedAt: new Date().toISOString(),
            status: mode === 'finalize' ? 'finalized' : 'draft',
          },
        }));
        toast.success(
          mode === 'finalize'
            ? `Finalized shift log for ${excavator.name}.`
            : `Saved draft for ${excavator.name}.`
        );
        startTransition(() => {
          router.refresh();
        });
      } catch (err) {
        logError(err, { context: 'save_excavator_shift_telemetry' });
        dirtySubLedgersRef.current.delete(key);
        setShiftDrafts((prev) => ({
          ...prev,
          [key]: { ...draft, isSaving: false },
        }));
        toast.error(err instanceof Error ? err.message : 'Failed to save shift telemetry.');
      }
    },
    [
      selectedShift,
      shiftDrafts,
      shiftDelayHours,
      buildDraftFromTelemetry,
      operators,
      dumpers,
      subLedgers,
      excavatorSites,
      excavatorBlocks,
      excavatorMaterials,
      excavatorMaterialSubCategories,
      departmentId,
      effectiveToday,
      router,
    ]
  );

  // Handle excavator site assignment change
  const handleExcavatorSiteChange = useCallback(
    async (excavatorId: string, newSiteId: string | null) => {
      const prevSiteId = excavatorSites[excavatorId] ?? '';
      if ((newSiteId || '') === prevSiteId) return;

      const prevBlockId = excavatorBlocks[excavatorId] ?? '';
      const validBlockForNewSite = prevBlockId
        ? localMineBlocks.some(
            (mb) => mb.id === prevBlockId && (!newSiteId || mb.site_id === newSiteId || !mb.site_id)
          )
        : false;
      const siteSpecificBlocks = newSiteId
        ? localMineBlocks.filter((mb) => mb.site_id === newSiteId)
        : [];
      const nextBlockId = validBlockForNewSite
        ? prevBlockId
        : siteSpecificBlocks.length === 1
          ? (siteSpecificBlocks[0]?.id ?? '')
          : '';

      pendingMutationCountRef.current[excavatorId] =
        (pendingMutationCountRef.current[excavatorId] ?? 0) + 1;
      setExcavatorSites((prev) => ({ ...prev, [excavatorId]: newSiteId || '' }));
      setExcavatorBlocks((prev) => ({ ...prev, [excavatorId]: nextBlockId }));
      setActivitiesState((prev) =>
        upsertOptimisticActivity(prev, excavatorId, selectedShift, {
          site_id: newSiteId || null,
          block_mined_id: nextBlockId || null,
        })
      );
      try {
        await updateExcavatorAssignmentConfig({
          departmentId,
          excavatorId,
          loadDate: effectiveToday,
          shiftType: selectedShift,
          siteId: newSiteId || null,
          blockMinedId: nextBlockId || null,
        });
        startTransition(() => {
          router.refresh();
        });
      } catch (err) {
        logError(err, { context: 'update_excavator_site' });
        setExcavatorSites((prev) => ({ ...prev, [excavatorId]: prevSiteId }));
        setExcavatorBlocks((prev) => ({ ...prev, [excavatorId]: prevBlockId }));
        setActivitiesState((prev) =>
          upsertOptimisticActivity(prev, excavatorId, selectedShift, {
            site_id: prevSiteId || null,
            block_mined_id: prevBlockId || null,
          })
        );
        toast.error('Failed to update excavator site.');
      } finally {
        pendingMutationCountRef.current[excavatorId] = Math.max(
          0,
          (pendingMutationCountRef.current[excavatorId] ?? 1) - 1
        );
      }
    },
    [
      excavatorSites,
      excavatorBlocks,
      localMineBlocks,
      departmentId,
      effectiveToday,
      selectedShift,
      upsertOptimisticActivity,
      router,
    ]
  );

  // Handle excavator block mined / area change
  const handleExcavatorBlockChange = useCallback(
    async (excavatorId: string, newBlockId: string | null) => {
      const prevBlockId = excavatorBlocks[excavatorId] ?? '';
      if ((newBlockId || '') === prevBlockId) return;

      const currentSiteId = excavatorSites[excavatorId] || null;
      pendingMutationCountRef.current[excavatorId] =
        (pendingMutationCountRef.current[excavatorId] ?? 0) + 1;
      setExcavatorBlocks((prev) => ({ ...prev, [excavatorId]: newBlockId || '' }));
      setActivitiesState((prev) =>
        upsertOptimisticActivity(prev, excavatorId, selectedShift, {
          site_id: currentSiteId,
          block_mined_id: newBlockId || null,
        })
      );
      try {
        await updateExcavatorAssignmentConfig({
          departmentId,
          excavatorId,
          loadDate: effectiveToday,
          shiftType: selectedShift,
          siteId: currentSiteId,
          blockMinedId: newBlockId || null,
        });
        startTransition(() => {
          router.refresh();
        });
      } catch (err) {
        logError(err, { context: 'update_excavator_block' });
        setExcavatorBlocks((prev) => ({ ...prev, [excavatorId]: prevBlockId }));
        setActivitiesState((prev) =>
          upsertOptimisticActivity(prev, excavatorId, selectedShift, {
            site_id: currentSiteId,
            block_mined_id: prevBlockId || null,
          })
        );
        toast.error('Failed to update excavator block mined.');
      } finally {
        pendingMutationCountRef.current[excavatorId] = Math.max(
          0,
          (pendingMutationCountRef.current[excavatorId] ?? 1) - 1
        );
      }
    },
    [
      excavatorSites,
      excavatorBlocks,
      departmentId,
      effectiveToday,
      selectedShift,
      upsertOptimisticActivity,
      router,
    ]
  );

  const applyExcavatorMaterialState = useCallback(
    (
      excavatorId: string,
      snapshot: {
        readonly material: ExcavatorActivityMaterial;
        readonly subCategory: string;
        readonly formattedMaterial: string;
      }
    ) => {
      setExcavatorMaterials((prev) => ({ ...prev, [excavatorId]: snapshot.material }));
      setExcavatorMaterialSubCategories((prev) => ({
        ...prev,
        [excavatorId]: snapshot.subCategory,
      }));
      setActivitiesState((prev) =>
        upsertOptimisticActivity(prev, excavatorId, selectedShift, {
          material_type: snapshot.formattedMaterial,
        })
      );
    },
    [selectedShift, upsertOptimisticActivity]
  );

  // Handle excavator material change (Waste / Coal / Plant / Other)
  const handleExcavatorMaterialChange = useCallback(
    async (excavatorId: string, newMaterial: ExcavatorActivityMaterial) => {
      const transition = buildExcavatorMaterialTransition({
        excavatorId,
        newMaterial,
        excavatorMaterials,
        excavatorMaterialSubCategories,
        excavatorSites,
        excavatorBlocks,
        mineralRegistry,
      });
      if (newMaterial === transition.prevMaterial) return;

      adjustPendingMutationCount(pendingMutationCountRef.current, { excavatorId, delta: 1 });
      applyExcavatorMaterialState(excavatorId, {
        material: newMaterial,
        subCategory: transition.nextSubCategory,
        formattedMaterial: transition.nextFormattedMaterial,
      });

      try {
        await updateExcavatorAssignmentConfig({
          departmentId,
          excavatorId,
          loadDate: effectiveToday,
          shiftType: selectedShift,
          siteId: transition.currentSiteId,
          blockMinedId: transition.currentBlockId,
          materialType: newMaterial,
          materialSubCategory: transition.nextSubCategory || null,
        });
        notifyRegularMachineMaterial(excavators, { excavatorId, newMaterial });
        startTransition(() => {
          router.refresh();
        });
      } catch (err) {
        logError(err, { context: 'update_excavator_material' });
        applyExcavatorMaterialState(excavatorId, {
          material: transition.prevMaterial,
          subCategory: transition.prevSubCategory,
          formattedMaterial: transition.prevFormattedMaterial,
        });
        toast.error('Failed to update excavator material.');
      } finally {
        adjustPendingMutationCount(pendingMutationCountRef.current, { excavatorId, delta: -1 });
      }
    },
    [
      excavators,
      excavatorSites,
      excavatorBlocks,
      excavatorMaterials,
      excavatorMaterialSubCategories,
      departmentId,
      effectiveToday,
      selectedShift,
      mineralRegistry,
      applyExcavatorMaterialState,
      router,
    ]
  );

  // Handle excavator material sub-category change
  const handleExcavatorMaterialSubCategoryChange = useCallback(
    async (excavatorId: string, newSubCategory: string | null) => {
      const currentMaterial = excavatorMaterials[excavatorId] ?? 'Waste';
      const prevSubCategory = excavatorMaterialSubCategories[excavatorId] ?? '';
      const validNext = isValidSubCategoryForMaterial(
        currentMaterial,
        newSubCategory,
        mineralRegistry
      )
        ? (newSubCategory ?? '')
        : '';

      if (validNext === prevSubCategory) return;

      const currentSiteId = excavatorSites[excavatorId] || null;
      const currentBlockId = excavatorBlocks[excavatorId] || null;
      const nextFormattedMaterial = formatExcavatorMaterial(currentMaterial, validNext || null);
      const prevFormattedMaterial = formatExcavatorMaterial(
        currentMaterial,
        prevSubCategory || null
      );

      pendingMutationCountRef.current[excavatorId] =
        (pendingMutationCountRef.current[excavatorId] ?? 0) + 1;
      setExcavatorMaterialSubCategories((prev) => ({ ...prev, [excavatorId]: validNext }));
      setActivitiesState((prev) =>
        upsertOptimisticActivity(prev, excavatorId, selectedShift, {
          material_type: nextFormattedMaterial,
        })
      );

      try {
        await updateExcavatorAssignmentConfig({
          departmentId,
          excavatorId,
          loadDate: effectiveToday,
          shiftType: selectedShift,
          siteId: currentSiteId,
          blockMinedId: currentBlockId,
          materialType: currentMaterial,
          materialSubCategory: validNext || null,
        });
        startTransition(() => {
          router.refresh();
        });
      } catch (err) {
        logError(err, { context: 'update_excavator_material_subcategory' });
        setExcavatorMaterialSubCategories((prev) => ({ ...prev, [excavatorId]: prevSubCategory }));
        setActivitiesState((prev) =>
          upsertOptimisticActivity(prev, excavatorId, selectedShift, {
            material_type: prevFormattedMaterial,
          })
        );
        toast.error('Failed to update excavator material sub-category.');
      } finally {
        pendingMutationCountRef.current[excavatorId] = Math.max(
          0,
          (pendingMutationCountRef.current[excavatorId] ?? 1) - 1
        );
      }
    },
    [
      excavatorSites,
      excavatorBlocks,
      excavatorMaterials,
      excavatorMaterialSubCategories,
      departmentId,
      effectiveToday,
      selectedShift,
      mineralRegistry,
      upsertOptimisticActivity,
      router,
    ]
  );

  // Handle Quick Add Block (auto-configures/fixes format for Block name & BLK-* code)
  const handleQuickAddBlockSubmit = useCallback(
    async (excavatorId: string) => {
      if (!quickBlockName.trim()) {
        toast.error('Please enter a block or bench name.');
        return;
      }

      const currentSiteId = excavatorSites[excavatorId] || null;
      const siteName = sites.find((s) => s.id === currentSiteId)?.name ?? null;
      const preview = normalizeQuickBlockFormat(quickBlockName, quickBlockCode, siteName);

      setIsSavingQuickBlock(true);
      try {
        const res = await quickAddMineBlock({
          departmentId,
          excavatorId,
          siteId: currentSiteId,
          name: preview.formattedName,
          code: preview.formattedCode,
        });

        if (res?.success && res.block) {
          const newBlock: MineBlock = {
            id: res.block.id,
            name: res.block.name,
            code: res.block.code,
            site_id: res.block.site_id,
          };
          setLocalMineBlocks((prev) => [...prev, newBlock]);
          setQuickAddExcavatorId(null);
          setQuickBlockName('');
          setQuickBlockCode('');
          toast.success(`Block "${newBlock.name} (${newBlock.code})" added and assigned.`);
          await handleExcavatorBlockChange(excavatorId, newBlock.id);
        }
      } catch (err) {
        logError(err, { context: 'quick_add_mine_block' });
        toast.error('Failed to quick-add mine block.');
      } finally {
        setIsSavingQuickBlock(false);
      }
    },
    [
      quickBlockName,
      quickBlockCode,
      excavatorSites,
      sites,
      departmentId,
      handleExcavatorBlockChange,
    ]
  );

  // Plant / Other excavators move to the end of the log (stable order otherwise).
  const orderedExcavators = useMemo(
    () => sortExcavatorsForLog(excavators, excavatorMaterials),
    [excavators, excavatorMaterials]
  );

  const countsBySiteId = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const exc of excavators) {
      const siteId = excavatorSites[exc.id] || UNASSIGNED_SITE_FILTER_ID;
      counts[siteId] = (counts[siteId] ?? 0) + 1;
    }
    return counts;
  }, [excavators, excavatorSites]);

  const siteTabs = useMemo(
    () => buildSiteTabs({ sites, countsBySiteId, canWriteSite: isSiteWritable }),
    [sites, countsBySiteId, isSiteWritable]
  );

  const [activeSiteTabId, setActiveSiteTabId] = useState<string | null>(() =>
    pickInitialSiteTab(siteTabs)
  );
  const [relocationTargets, setRelocationTargets] = useState<PlantRelocationMachineTarget[]>([]);
  const [relocatedMachineIds, setRelocatedMachineIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const activeTabExists =
      activeSiteTabId !== null && siteTabs.some((tab) => tab.id === activeSiteTabId);
    if (!activeTabExists) {
      setActiveSiteTabId(pickInitialSiteTab(siteTabs));
    }
  }, [activeSiteTabId, siteTabs]);

  const hasHydratedPersistenceRef = useRef(false);

  useEffect(() => {
    const uiState = loadExcavatorUiState(departmentId);
    if (uiState.selectedShift && !initialShift) {
      setSelectedShift(uiState.selectedShift);
    }
    if (uiState.activeSiteTabId && siteTabs.some((tab) => tab.id === uiState.activeSiteTabId)) {
      setActiveSiteTabId(uiState.activeSiteTabId);
    }
    const dataState = loadExcavatorDataState(departmentId, today ?? '');
    const activeShiftForHydration =
      uiState.selectedShift && !initialShift ? uiState.selectedShift : selectedShift;
    if (Object.keys(dataState.configs).length > 0) {
      const merged = mergePersistedConfigs(
        {
          sites: excavatorSites,
          blocks: excavatorBlocks,
          materials: excavatorMaterials,
          subCategories: excavatorMaterialSubCategories,
        },
        dataState.configs,
        activeShiftForHydration
      );
      setExcavatorSites(merged.sites);
      setExcavatorBlocks(merged.blocks);
      setExcavatorMaterials(merged.materials);
      setExcavatorMaterialSubCategories(merged.subCategories);
    }
    if (Object.keys(dataState.shiftDrafts).length > 0) {
      setShiftDrafts((prev) => mergePersistedShiftDrafts(prev, dataState.shiftDrafts));
    }
    if (Object.keys(dataState.subLedgers).length > 0) {
      setSubLedgers((prev) => {
        const next = { ...prev };
        for (const [key, saved] of Object.entries(dataState.subLedgers)) {
          const existing = next[key];
          if (!existing) continue;
          const hasExistingRows = Object.values(existing).some(
            (entries) => Array.isArray(entries) && entries.length > 0
          );
          const hasSavedRows =
            saved.ledger != null &&
            Object.values(saved.ledger).some(
              (entries) => Array.isArray(entries) && entries.length > 0
            );
          if (saved.isDirty || (!hasExistingRows && hasSavedRows)) {
            next[key] = saved.ledger;
            if (saved.isDirty) dirtySubLedgersRef.current.add(key);
          }
        }
        return next;
      });
    }
    if (dataState.quickBlockDraft) {
      setQuickAddExcavatorId(dataState.quickBlockDraft.excavatorId);
      setQuickBlockName(dataState.quickBlockDraft.name);
      setQuickBlockCode(dataState.quickBlockDraft.code);
    }
    hasHydratedPersistenceRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [departmentId, today]);

  useEffect(() => {
    if (!hasHydratedPersistenceRef.current) return;
    saveExcavatorUiState(departmentId, {
      selectedShift,
      activeSiteTabId: activeSiteTabId ?? undefined,
    });
  }, [departmentId, selectedShift, activeSiteTabId]);

  useEffect(() => {
    if (!hasHydratedPersistenceRef.current) return;
    const now = Date.now();
    const configs: Record<
      string,
      {
        siteId?: string;
        blockId?: string;
        material?: ExcavatorActivityMaterial;
        materialSubCategory?: string;
        updatedAt: number;
      }
    > = {};
    for (const exc of excavators) {
      const key = buildExcavatorShiftTelemetryKey(exc.id, selectedShift);
      configs[key] = {
        siteId: excavatorSites[exc.id],
        blockId: excavatorBlocks[exc.id],
        material: excavatorMaterials[exc.id],
        materialSubCategory: excavatorMaterialSubCategories[exc.id],
        updatedAt: now,
      };
    }
    const persistedDrafts: Record<
      string,
      {
        operatorId: string;
        startSmrInput: string;
        stopSmrInput: string;
        comment: string;
        isDirty: boolean;
        updatedAt: number;
      }
    > = {};
    for (const [key, draft] of Object.entries(shiftDrafts)) {
      persistedDrafts[key] = {
        operatorId: draft.operatorId,
        startSmrInput: draft.startSmrInput,
        stopSmrInput: draft.stopSmrInput,
        comment: draft.comment,
        isDirty: draft.isDirty,
        updatedAt: now,
      };
    }
    const persistedSubLedgers: Record<
      string,
      { ledger: ExcavatorCategorySubLedger; isDirty: boolean; updatedAt: number }
    > = {};
    for (const [key, ledger] of Object.entries(subLedgers)) {
      persistedSubLedgers[key] = {
        ledger,
        isDirty: dirtySubLedgersRef.current.has(key),
        updatedAt: now,
      };
    }
    saveExcavatorDataState(departmentId, today ?? '', {
      configs,
      shiftDrafts: persistedDrafts,
      subLedgers: persistedSubLedgers,
      quickBlockDraft: quickAddExcavatorId
        ? { excavatorId: quickAddExcavatorId, name: quickBlockName, code: quickBlockCode }
        : undefined,
    });
  }, [
    departmentId,
    today,
    excavators,
    selectedShift,
    excavatorSites,
    excavatorBlocks,
    excavatorMaterials,
    excavatorMaterialSubCategories,
    shiftDrafts,
    subLedgers,
    quickAddExcavatorId,
    quickBlockName,
    quickBlockCode,
  ]);

  const tabExcavators = useMemo(() => {
    if (!activeSiteTabId) return orderedExcavators;
    return orderedExcavators.filter(
      (exc) => (excavatorSites[exc.id] || UNASSIGNED_SITE_FILTER_ID) === activeSiteTabId
    );
  }, [orderedExcavators, excavatorSites, activeSiteTabId]);

  const activeSiteTabLabel =
    siteTabs.find((tab) => tab.id === activeSiteTabId)?.label ?? 'this site';

  const firstRegularExcavatorId = useMemo(
    () =>
      tabExcavators.find((e) =>
        isRegularMachineExcavatorActivity(excavatorMaterials[e.id] || 'Waste')
      )?.id ?? null,
    [tabExcavators, excavatorMaterials]
  );

  return (
    <LazyMotion features={loadMotionFeatures}>
      <MotionConfig reducedMotion="user">
        <div className="space-y-4">
          <GlassCard className="p-4">
            <div className="mb-3 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <h3 className="font-bold text-[var(--text-heading)] text-sm">
                  Excavator Location, Block Mined & Material Mapping
                </h3>
                <div
                  data-testid="excavator-mapping-header-separator"
                  aria-hidden="true"
                  className={`my-1.5 ${GOLDEN_SEPARATOR_CLASS}`}
                />
                <p className="font-medium text-[var(--text-secondary)] text-xs">
                  Assign each Excavator to a Site, Block Mined / Area, and Material (Waste, Coal,
                  Plant, or Other). Excavators are grouped under their site tabs; moving one to
                  another site hands its complete machine log to that site unchanged. Selecting
                  Plant or Other logs the Excavator as a regular machine and moves it to the end of
                  the log.
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isBatchHydrating || (!canWriteAllSites && writableSiteIdSet.size === 0)}
                  onClick={handleBatchClonePreviousShift}
                  title={
                    !canWriteAllSites && writableSiteIdSet.size === 0
                      ? 'Requires write access to at least one site'
                      : undefined
                  }
                  data-testid="clone-prev-shift-setup-btn"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-accent-gold/60 bg-white px-3 py-1 font-semibold text-[var(--text-heading)] text-xs shadow-2xs transition hover:border-accent-gold hover:bg-accent-gold/10 disabled:opacity-45"
                >
                  <RotateCcw className="h-3 w-3 text-accent-amber" aria-hidden="true" />
                  <span>{isBatchHydrating ? 'Cloning...' : 'Clone Previous Shift Setup'}</span>
                </button>
                <span className="font-semibold text-[var(--text-heading)] text-xs">Shift:</span>
                <div className="flex items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-secondary)] p-0.5">
                  <button
                    type="button"
                    onClick={() => setSelectedShift('day')}
                    className={`rounded-full px-2.5 py-1 font-semibold text-xs transition-all ${
                      selectedShift === 'day'
                        ? 'bg-[var(--accent-blue)] text-[var(--bg-secondary)] shadow-xs'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
                    }`}
                  >
                    Day (06:00 - 17:59)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedShift('night')}
                    className={`rounded-full px-2.5 py-1 font-semibold text-xs transition-all ${
                      selectedShift === 'night'
                        ? 'bg-[var(--accent-blue)] text-[var(--bg-secondary)] shadow-xs'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-heading)]'
                    }`}
                  >
                    Night (18:00 - 05:59)
                  </button>
                </div>
              </div>
            </div>
            <ExcavatorSiteTabs
              tabs={siteTabs}
              activeTabId={activeSiteTabId}
              totalExcavators={orderedExcavators.length}
              onSelectTab={setActiveSiteTabId}
            />
            {(() => {
              const activeSite = sites.find((s) => s.id === activeSiteTabId);
              if (!isPlantSite(activeSite) || tabExcavators.length === 0) return null;
              return (
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs">
                  <p className="text-[var(--text-primary)]">
                    Equipment listed under <strong>{activeSite?.name}</strong> is non-functional in
                    a pit environment. Relocate units to the Plant Department and file a formal
                    maintenance report.
                  </p>
                  <button
                    type="button"
                    data-testid="relocate-all-plant-btn"
                    onClick={() =>
                      setRelocationTargets(
                        tabExcavators.map((exc) => ({ id: exc.id, name: exc.name }))
                      )
                    }
                    className="rounded-lg bg-[var(--accent-gold)] px-3 py-1.5 font-semibold text-white text-xs"
                  >
                    Relocate All to Plant &amp; File Maintenance Report
                  </button>
                </div>
              );
            })()}
            <div
              id="excavator-site-tabpanel"
              role="tabpanel"
              className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3"
            >
              {tabExcavators.map((excavator) => {
                const currentSiteId = excavatorSites[excavator.id] || '';
                const currentBlockId = excavatorBlocks[excavator.id] || '';
                const currentMaterial = excavatorMaterials[excavator.id] || 'Waste';
                const currentSubCategory = excavatorMaterialSubCategories[excavator.id] || '';
                const cardWritable = isSiteWritable(currentSiteId || null);
                const materialSubCategories = getMaterialSubCategories(
                  currentMaterial,
                  mineralRegistry
                );
                const availableBlocks = currentSiteId
                  ? localMineBlocks.filter(
                      (mb) => mb.site_id === currentSiteId || mb.site_id === null
                    )
                  : localMineBlocks;

                const shiftKey = buildExcavatorShiftTelemetryKey(excavator.id, selectedShift);
                const template = shiftTemplates[shiftKey];
                const isCarriedOverUnverified = Boolean(carriedOverUnverified[shiftKey]);
                const ledger = subLedgers[shiftKey] ?? createEmptyCategorySubLedger();
                const categoryLoadCounts = computeCategoryLoadCounts(ledger);
                const loadTable = buildCategoryLoadTable(
                  ledger[currentMaterial] ?? [],
                  dumpers,
                  currentMaterial
                );
                const previousCircuitTrucks = (template?.assignedTruckIds ?? []).map((id) => ({
                  id,
                  name: dumpers.find((d) => d.id === id)?.name ?? id,
                }));

                const isRegularMachine = isRegularMachineExcavatorActivity(currentMaterial);
                const isQuickAddOpen = quickAddExcavatorId === excavator.id;
                const currentSiteName = sites.find((s) => s.id === currentSiteId)?.name ?? null;
                const currentBlock = availableBlocks.find((mb) => mb.id === currentBlockId) ?? null;
                const quickFormatPreview = quickBlockName.trim()
                  ? normalizeQuickBlockFormat(quickBlockName, quickBlockCode, currentSiteName)
                  : null;

                const siteOptions = [
                  { value: '', label: 'No Site' },
                  ...sites
                    .filter((s) => isSiteWritable(s.id) || s.id === currentSiteId)
                    .map((s) => ({ value: s.id, label: s.name })),
                ];
                const blockOptions = [
                  { value: '', label: 'Select block / area...' },
                  ...availableBlocks.map((mb) => ({
                    value: mb.id,
                    label: `${mb.name} (${mb.code})`,
                  })),
                ];
                const subCategoryPlaceholder = `Select ${currentMaterial.toLowerCase()} ${
                  isRegularMachine ? 'activity...' : 'material...'
                }`;
                const subCategoryOptions = [
                  { value: '', label: subCategoryPlaceholder },
                  ...materialSubCategories.map((subCat) => ({ value: subCat, label: subCat })),
                ];
                const step1Summary = [
                  currentSiteName || 'No Site',
                  !isRegularMachine ? (currentBlock ? currentBlock.name : null) : null,
                  currentSubCategory || currentMaterial,
                ]
                  .filter(Boolean)
                  .join(' › ');

                const currentDraft =
                  shiftDrafts[shiftKey] ?? buildDraftFromTelemetry(excavator.id, selectedShift);
                const liveSmr = computeLiveSmrTelemetry(
                  currentDraft.startSmrInput,
                  currentDraft.stopSmrInput,
                  shiftDelayHours[shiftKey] ?? 0
                );
                const isFinalizeReady =
                  liveSmr.isValid &&
                  liveSmr.stopVal !== null &&
                  Boolean(currentDraft.operatorId) &&
                  Boolean(currentSiteId);

                const showRegularDivider = firstRegularExcavatorId === excavator.id;

                return (
                  <Fragment key={excavator.id}>
                    {showRegularDivider && (
                      <div data-testid="regular-machines-divider" className={REGULAR_DIVIDER_CLASS}>
                        <Logo variant="gold" className="h-3.5 w-3.5 shrink-0" />
                        <span>Plant / Other — logged as regular machines</span>
                        <span aria-hidden="true" className={`flex-1 ${GOLDEN_SEPARATOR_CLASS}`} />
                      </div>
                    )}
                    <div
                      data-testid={`excavator-activity-card-${excavator.name}`}
                      data-material={currentMaterial}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                          e.preventDefault();
                          if (currentDraft.isSaving || !cardWritable) return;
                          handleSaveShiftTelemetry(
                            excavator,
                            isFinalizeReady ? 'finalize' : 'draft'
                          );
                        }
                      }}
                      className={EXCAVATOR_CARD_CLASS}
                    >
                      <span aria-hidden="true" className={CARD_TOP_HIGHLIGHT_CLASS} />
                      {isPlantSite(sites.find((s) => s.id === currentSiteId)) && (
                        <div className="mb-2 flex items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px]">
                          <span className="font-medium text-amber-800">
                            {relocatedMachineIds[excavator.id]
                              ? 'Relocated to Plant · Report Filed'
                              : 'Non-functional in pit'}
                          </span>
                          {!relocatedMachineIds[excavator.id] && (
                            <button
                              type="button"
                              data-testid={`relocate-plant-btn-${excavator.name}`}
                              onClick={() =>
                                setRelocationTargets([{ id: excavator.id, name: excavator.name }])
                              }
                              className="rounded bg-[var(--accent-gold)] px-2 py-0.5 font-semibold text-white"
                            >
                              Relocate to Plant &amp; Report
                            </button>
                          )}
                        </div>
                      )}
                      {/* Header: Excavator Name (with Gold Arch Logo + Golden Separator) + Active Machines Subtitle + Material Toggle */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-[var(--border-default)]/60 border-b pb-2.5">
                        <div className="flex min-w-0 flex-col">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center gap-1.5 font-bold text-[var(--text-heading)] text-base tracking-tight">
                              <Logo variant="gold" className="h-4 w-4 shrink-0" />
                              <span>{excavator.name}</span>
                            </span>
                            {!cardWritable && (
                              <span
                                data-testid={`card-readonly-badge-${excavator.name}`}
                                className="inline-flex items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--bg-secondary)] px-2 py-0.5 font-semibold text-[10px] text-[var(--text-secondary)]"
                              >
                                <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                                <span>Read-only</span>
                              </span>
                            )}
                            {template?.hasPreviousTemplate && (
                              <button
                                type="button"
                                disabled={!cardWritable}
                                onClick={() => handleResetToPrevShift(excavator.id)}
                                data-testid={`reset-prev-shift-${excavator.name}`}
                                className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-accent-gold/55 bg-white px-2 py-0.5 font-semibold text-[10px] text-[var(--text-heading)] transition hover:bg-accent-gold/10 disabled:cursor-not-allowed disabled:opacity-45"
                              >
                                <RotateCcw
                                  className="h-2.5 w-2.5 text-accent-amber"
                                  aria-hidden="true"
                                />
                                <span>Reset to Prev Shift</span>
                              </button>
                            )}
                          </div>
                          {isCarriedOverUnverified && (
                            <div
                              data-testid={`carried-over-badge-${excavator.name}`}
                              className="mt-1 flex flex-wrap items-center gap-1"
                            >
                              <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 font-semibold text-[10px] text-amber-900">
                                Carried from Prev Shift • Verify
                              </span>
                              <button
                                type="button"
                                disabled={!cardWritable}
                                onClick={() => confirmCarriedOver(excavator.id)}
                                data-testid={`confirm-carried-over-${excavator.name}`}
                                className="inline-flex cursor-pointer items-center gap-0.5 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-semibold text-[10px] text-emerald-800 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-45"
                              >
                                <Check className="h-2.5 w-2.5" aria-hidden="true" />
                                <span>Confirm</span>
                              </button>
                            </div>
                          )}
                          <div
                            data-testid={`excavator-machine-id-separator-${excavator.name}`}
                            aria-hidden="true"
                            className={`my-1 ${GOLDEN_SEPARATOR_CLASS}`}
                          />
                          {isRegularMachine && (
                            <span className="truncate font-semibold text-[11px] text-[var(--text-secondary)]">
                              Regular Machine Mode ({currentMaterial})
                            </span>
                          )}
                        </div>

                        {/* Material Selector (Waste / Coal / Plant / Other) */}
                        <div
                          role="group"
                          aria-label={`Material for ${excavator.name}`}
                          className={MATERIAL_SEGMENT_SHELL_CLASS}
                        >
                          {EXCAVATOR_ACTIVITY_MATERIALS.map((matOption) => {
                            const isSelected = currentMaterial === matOption;
                            return (
                              <button
                                key={matOption}
                                type="button"
                                disabled={!cardWritable}
                                aria-pressed={isSelected}
                                onClick={() =>
                                  handleExcavatorMaterialChange(excavator.id, matOption)
                                }
                                title={
                                  matOption === 'Plant' || matOption === 'Other'
                                    ? `${matOption} — Logs ${excavator.name} as a regular machine`
                                    : `Set ${excavator.name} material to ${matOption}`
                                }
                                className={cn(
                                  MATERIAL_SEGMENT_BUTTON_CLASS,
                                  isSelected
                                    ? MATERIAL_PILL_ACTIVE_TEXT
                                    : MATERIAL_SEGMENT_IDLE_TEXT,
                                  !cardWritable && 'cursor-not-allowed opacity-60'
                                )}
                              >
                                {isSelected && (
                                  <m.span
                                    layoutId={`material-pill-${excavator.id}`}
                                    aria-hidden="true"
                                    data-testid={`material-pill-${excavator.name}`}
                                    className={cn(
                                      MATERIAL_PILL_PILL_CLASS,
                                      MATERIAL_PILL_ACTIVE_STYLE[matOption]
                                    )}
                                    transition={
                                      prefersReducedMotion ? REDUCED_MOTION_TRANSITION : PILL_SPRING
                                    }
                                  />
                                )}
                                <span className="relative z-10 inline-flex items-center gap-1">
                                  <span>{matOption}</span>
                                  {categoryLoadCounts[matOption] > 0 && (
                                    <span
                                      data-testid={`tab-active-dot-${excavator.name}-${matOption}`}
                                      aria-hidden="true"
                                      className={cn(
                                        'h-1.5 w-1.5 rounded-full',
                                        isSelected ? 'bg-white' : 'bg-accent-amber'
                                      )}
                                    />
                                  )}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Step 1: Site, Block Mined / Area (+ Quick Add) & Material Sub-Category */}
                      <ExcavatorCollapsibleSection
                        id={`section-location-material-${excavator.name}`}
                        title="1. Location & Material"
                        summary={step1Summary}
                        staggerIndex={0}
                        testId={`collapsible-location-material-${excavator.name}`}
                      >
                        <div className="space-y-2.5">
                          <div
                            className={`grid grid-cols-1 gap-2.5 ${isRegularMachine ? '' : 'sm:grid-cols-2'}`}
                          >
                            <div className="space-y-1">
                              <label className={FIELD_LABEL_CLASS}>Site / Location</label>
                              <ExcavatorDropdown
                                ariaLabel={`Select Site / Location for ${excavator.name}`}
                                value={currentSiteId}
                                options={siteOptions}
                                placeholder="No Site"
                                disabled={!cardWritable}
                                onChange={(val) => {
                                  confirmCarriedOver(excavator.id);
                                  handleExcavatorSiteChange(excavator.id, val || null);
                                }}
                                testId={`site-dropdown-${excavator.name}`}
                              />
                            </div>

                            {!isRegularMachine && (
                              <div className="space-y-1">
                                <div className="flex items-center justify-between gap-1">
                                  <label className={FIELD_LABEL_CLASS}>Block Mined / Area</label>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <ExcavatorDropdown
                                    ariaLabel={`Select Block Mined / Area for ${excavator.name}`}
                                    value={currentBlockId}
                                    options={blockOptions}
                                    placeholder="Select block / area..."
                                    disabled={!cardWritable}
                                    onChange={(val) => {
                                      confirmCarriedOver(excavator.id);
                                      handleExcavatorBlockChange(excavator.id, val || null);
                                    }}
                                    testId={`block-dropdown-${excavator.name}`}
                                  />
                                  {cardWritable && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (isQuickAddOpen) {
                                          setQuickAddExcavatorId(null);
                                        } else {
                                          setQuickAddExcavatorId(excavator.id);
                                          setQuickBlockName('');
                                          setQuickBlockCode('');
                                        }
                                      }}
                                      aria-label={`Quick add Block Mined / Area for ${excavator.name}`}
                                      title="Quick add Block (auto-configures format & BLK code)"
                                      data-testid={`quick-add-block-btn-${excavator.name}`}
                                      className={QUICK_ADD_BTN_CLASS}
                                    >
                                      {isQuickAddOpen ? (
                                        <X className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                                      ) : (
                                        <Plus className="h-3.5 w-3.5 text-accent-amber" />
                                      )}
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="space-y-1">
                            <label className={FIELD_LABEL_CLASS}>
                              {isRegularMachine
                                ? `Activity (${currentMaterial})`
                                : `Material (${currentMaterial})`}
                            </label>
                            <ExcavatorDropdown
                              ariaLabel={
                                isRegularMachine
                                  ? `Select ${currentMaterial} activity for ${excavator.name}`
                                  : `Select ${currentMaterial} material sub-category for ${excavator.name}`
                              }
                              value={currentSubCategory}
                              options={subCategoryOptions}
                              placeholder={subCategoryPlaceholder}
                              disabled={!cardWritable}
                              onChange={(val) => {
                                confirmCarriedOver(excavator.id);
                                handleExcavatorMaterialSubCategoryChange(excavator.id, val || null);
                              }}
                              testId={`material-subcategory-dropdown-${excavator.name}`}
                            />
                          </div>

                          {/* Inline Quick Add Block Drawer with Auto-Formatter */}
                          {isQuickAddOpen && cardWritable && (
                            <div
                              data-testid={`quick-add-block-panel-${excavator.name}`}
                              className="gold-steel-border gold-steel-border-slim space-y-2 rounded-lg border border-accent-amber/35 bg-[var(--bg-primary)] p-2.5 shadow-2xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1 font-semibold text-[11px] text-[var(--text-heading)]">
                                  <Sparkles className="h-3 w-3 text-accent-amber" />
                                  Quick Add Block (Auto-Format)
                                </span>
                                {quickFormatPreview && (
                                  <span className="font-mono text-[10px] text-[var(--accent-blue)]">
                                    {quickFormatPreview.formattedName} (
                                    {quickFormatPreview.formattedCode})
                                  </span>
                                )}
                              </div>
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_110px_auto]">
                                <input
                                  type="text"
                                  value={quickBlockName}
                                  onChange={(e) => setQuickBlockName(e.target.value)}
                                  placeholder="Block / Bench (e.g. Brakfontein Pit Bench D)"
                                  aria-label={`New block name for ${excavator.name}`}
                                  className={GOLD_FIELD_CLASS}
                                />
                                <input
                                  type="text"
                                  value={quickBlockCode}
                                  onChange={(e) => setQuickBlockCode(e.target.value)}
                                  placeholder={quickFormatPreview?.formattedCode || 'Auto BLK-code'}
                                  aria-label={`New block code for ${excavator.name}`}
                                  className={`${GOLD_FIELD_CLASS} font-mono`}
                                />
                                <button
                                  type="button"
                                  disabled={isSavingQuickBlock || !quickBlockName.trim()}
                                  onClick={() => handleQuickAddBlockSubmit(excavator.id)}
                                  aria-label={`Save quick block for ${excavator.name}`}
                                  className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg bg-[var(--accent-blue)] px-3 py-1.5 font-semibold text-white text-xs shadow-2xs transition hover:opacity-90 disabled:opacity-40"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  Add
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </ExcavatorCollapsibleSection>

                      {!isRegularMachine && (
                        <ExcavatorCollapsibleSection
                          id={`section-loads-${excavator.name}`}
                          title="Machines & Loads"
                          summary={
                            loadTable.rows.length > 0
                              ? `${loadTable.rows.map((r) => r.machineName).join(', ')} · ${loadTable.totalLoads} loads · ${loadTable.totalMaterial} BCM`
                              : 'No machines assigned'
                          }
                          badge={
                            <span className="rounded-full border border-accent-gold/50 bg-white px-2 py-0.5 font-semibold text-[10px] text-[var(--text-heading)]">
                              {loadTable.rows.length} trucks · {loadTable.totalLoads} loads
                            </span>
                          }
                          defaultOpen={false}
                          staggerIndex={1}
                          testId={`collapsible-loads-${excavator.name}`}
                        >
                          <ExcavatorLoadsTable
                            excavatorName={excavator.name}
                            table={loadTable}
                            availableDumpers={dumpers}
                            previousCircuitTrucks={previousCircuitTrucks}
                            operators={operators}
                            dumperTelemetry={Object.fromEntries(
                              loadTable.rows.map((r) => {
                                const dKey = buildExcavatorShiftTelemetryKey(
                                  r.machineId,
                                  selectedShift
                                );
                                return [
                                  r.machineId,
                                  dumperTelemetryDrafts[dKey] ?? {
                                    stopSmrInput: '',
                                    operatorId: '',
                                  },
                                ];
                              })
                            )}
                            onUpdateDumperTelemetry={
                              cardWritable
                                ? (machineId, patch) => {
                                    handleUpdateDumperTelemetry(machineId, patch);
                                    setShiftDrafts((prev) => {
                                      const current =
                                        prev[shiftKey] ??
                                        buildDraftFromTelemetry(excavator.id, selectedShift);
                                      if (current.isDirty) return prev;
                                      return {
                                        ...prev,
                                        [shiftKey]: { ...current, isDirty: true },
                                      };
                                    });
                                  }
                                : undefined
                            }
                            onClonePreviousCircuit={
                              cardWritable
                                ? () => handleClonePreviousCircuit(excavator.id, currentMaterial)
                                : undefined
                            }
                            onAssignMachine={
                              cardWritable
                                ? (machineId) =>
                                    handleUpdateSubLedger(
                                      excavator.id,
                                      currentMaterial,
                                      (entries) =>
                                        entries.some((e) => e.machineId === machineId)
                                          ? entries
                                          : [...entries, { machineId, loads: 0 }]
                                    )
                                : undefined
                            }
                            onUpdateTruckLoads={
                              cardWritable
                                ? (machineId, nextLoads) =>
                                    handleUpdateSubLedger(
                                      excavator.id,
                                      currentMaterial,
                                      (entries) =>
                                        entries.map((e) =>
                                          e.machineId === machineId ? { ...e, loads: nextLoads } : e
                                        )
                                    )
                                : undefined
                            }
                            onRemoveTruck={
                              cardWritable
                                ? (machineId) =>
                                    handleUpdateSubLedger(
                                      excavator.id,
                                      currentMaterial,
                                      (entries) => entries.filter((e) => e.machineId !== machineId)
                                    )
                                : undefined
                            }
                          />
                        </ExcavatorCollapsibleSection>
                      )}

                      {/* Steps 2 & 3: Operator, Start/Stop SMR & Shift Comment */}
                      <ExcavatorShiftTelemetryControls
                        excavatorName={excavator.name}
                        operators={operators}
                        suggestedOperatorIds={template?.recentOperatorIds ?? []}
                        previousShiftHandoverNote={template?.previousShiftHandoverNote ?? null}
                        finalizeValidationError={finalizeErrors[shiftKey] ?? null}
                        delayHours={shiftDelayHours[shiftKey] ?? 0}
                        draft={currentDraft}
                        readOnly={!cardWritable}
                        onUpdateDraft={(patch) => handleUpdateTelemetryDraft(excavator.id, patch)}
                        onSaveDraft={() => handleSaveShiftTelemetry(excavator, 'draft')}
                        onFinalize={() => handleSaveShiftTelemetry(excavator, 'finalize')}
                      />
                    </div>
                  </Fragment>
                );
              })}
              {excavators.length === 0 && (
                <p className="col-span-full text-[var(--text-muted)] text-xs">
                  No active excavators found. Please add excavators in Machine DB.
                </p>
              )}
              {excavators.length > 0 && tabExcavators.length === 0 && (
                <div
                  data-testid="empty-site-tab-state"
                  className="col-span-full rounded-lg border border-accent-gold/40 bg-[var(--bg-secondary)]/50 p-3 font-medium text-[var(--text-secondary)] text-xs"
                >
                  No excavators are currently assigned to {activeSiteTabLabel}. Reassign one from
                  its site dropdown to move its full machine log here.
                </div>
              )}
            </div>
          </GlassCard>
        </div>
        <PlantRelocationReportModal
          isOpen={relocationTargets.length > 0}
          departmentId={departmentId}
          loadDate={today ?? ''}
          shiftType={selectedShift}
          siteLabel={activeSiteTabLabel}
          machines={relocationTargets}
          onClose={() => setRelocationTargets([])}
          onSuccess={(ids) => {
            setRelocatedMachineIds((prev) => {
              const next = { ...prev };
              for (const id of ids) next[id] = true;
              return next;
            });
          }}
        />
      </MotionConfig>
    </LazyMotion>
  );
}
