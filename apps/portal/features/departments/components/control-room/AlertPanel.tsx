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

import { SpanStatusCode, trace } from '@opentelemetry/api';
import type {
  AdminOperationalTargets,
  OperationalTargetWindow,
} from '@repo/contract/schemas/admin.schema';
import { createBrowserSupabaseClient } from '@repo/supabase/client';
import { GlassCard } from '@repo/ui/GlassCard';
import { ARCH_LOGO_PATH, ARCH_LOGO_VIEWBOX } from '@repo/ui/Logo';
import { getCurrentShift, getOperationalToday } from '@repo/utils';
import { ArrowUpRight, BarChart3, Calendar, Clock, Target, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { getActivePortalSettings } from '@/features/admin/actions/card-templates';
import { getOperationalTargets } from '~/features/admin/actions/targets';
import {
  DEFAULT_OPERATIONAL_TARGETS_CLIENT,
  OPERATIONAL_TARGETS_STORAGE_KEY,
} from '~/features/admin/tabs/TargetsTab';

const tracer = trace.getTracer('arch-portal');

type TargetHorizon = 'shift' | 'daily' | 'monthly';

interface ActualMetrics {
  loads: number;
  coalTonnes: number;
  wasteTonnes: number;
  volumeBcm: number;
  smrHours: number;
}

const ZERO_ACTUALS: Record<TargetHorizon, ActualMetrics> = {
  shift: { loads: 0, coalTonnes: 0, wasteTonnes: 0, volumeBcm: 0, smrHours: 0 },
  daily: { loads: 0, coalTonnes: 0, wasteTonnes: 0, volumeBcm: 0, smrHours: 0 },
  monthly: { loads: 0, coalTonnes: 0, wasteTonnes: 0, volumeBcm: 0, smrHours: 0 },
};

const COAL_DENSITY_TONNES_PER_BCM = 1.45;
const WASTE_DENSITY_TONNES_PER_BCM = 2.1;
const DEFAULT_BIN_FACTOR_BCM = 25;
const SMR_DECIMAL_FACTOR = 10;

interface RawAccumulator {
  loads: number;
  coalBcm: number;
  wasteBcm: number;
  smrHours: number;
}

function finalizeMetrics(acc: RawAccumulator): ActualMetrics {
  return {
    loads: acc.loads,
    coalTonnes: Math.round(acc.coalBcm * COAL_DENSITY_TONNES_PER_BCM),
    wasteTonnes: Math.round(acc.wasteBcm * WASTE_DENSITY_TONNES_PER_BCM),
    volumeBcm: Math.round(acc.coalBcm + acc.wasteBcm),
    smrHours: Math.round(acc.smrHours * SMR_DECIMAL_FACTOR) / SMR_DECIMAL_FACTOR,
  };
}

function accumulateLoad(
  acc: RawAccumulator,
  payload: { count: number; bcm: number; isCoal: boolean }
) {
  acc.loads += payload.count;
  if (payload.isCoal) {
    acc.coalBcm += payload.bcm;
    return;
  }
  acc.wasteBcm += payload.bcm;
}

// Single-pass metric comparison counter without temporary array allocations
function countUnderperformingMetrics(
  actual: ActualMetrics,
  target: OperationalTargetWindow
): number {
  let count = 0;
  if (actual.loads < target.loadsTarget) count++;
  if (actual.coalTonnes < target.coalTonnesTarget) count++;
  if (actual.wasteTonnes < target.wasteTonnesTarget) count++;
  if (actual.volumeBcm < target.volumeBcmTarget) count++;
  if (actual.smrHours < target.smrHoursTarget) count++;
  return count;
}

export function AlertPanel({ departmentId }: { departmentId: string }) {
  const [horizon, setHorizon] = useState<TargetHorizon>('shift');
  const [targets, setTargets] = useState<AdminOperationalTargets>(
    DEFAULT_OPERATIONAL_TARGETS_CLIENT
  );
  const [actuals, setActuals] = useState<Record<TargetHorizon, ActualMetrics>>(ZERO_ACTUALS);

  const loadTargetsAndActuals = useCallback(async () => {
    const activeTracer = trace.getTracer?.('arch-portal') ?? tracer;
    const statusSpan = activeTracer?.startSpan?.('alert_status_check', {
      attributes: {
        department_id: departmentId,
        alert_count: 0,
      },
    });
    let resolvedTargets = DEFAULT_OPERATIONAL_TARGETS_CLIENT;
    let resolvedActuals = ZERO_ACTUALS;

    try {
      if (typeof window !== 'undefined') {
        const localRaw = window.localStorage.getItem(OPERATIONAL_TARGETS_STORAGE_KEY);
        if (localRaw) {
          try {
            const parsedLocal = JSON.parse(localRaw) as AdminOperationalTargets;
            if (parsedLocal?.shift && parsedLocal?.daily && parsedLocal?.monthly) {
              resolvedTargets = parsedLocal;
              setTargets(parsedLocal);
            }
          } catch {
            // ignore malformed local storage
          }
        }
      }

      const [remoteTargets, portalSettings] = await Promise.all([
        getOperationalTargets(),
        getActivePortalSettings().catch(() => null),
      ]);
      if (remoteTargets) {
        resolvedTargets = remoteTargets;
        setTargets(remoteTargets);
      }

      try {
        const supabase = createBrowserSupabaseClient();
        const activeTimezone = portalSettings?.siteTimezone || 'Africa/Johannesburg';
        const today = getOperationalToday(activeTimezone);
        const currentShift = getCurrentShift(new Date(), activeTimezone);
        const monthStart = `${today.slice(0, 7)}-01`;

        const [machinesRes, monthLoadsRes, monthOpsRes] = await Promise.all([
          supabase.from('machines').select('id, bin_factor').eq('active', true),
          supabase
            .from('hourly_loads')
            .select('total_loads, material_type, shift_type, load_date, machine_id')
            .eq('department_id', departmentId)
            .gte('load_date', monthStart)
            .lte('load_date', today),
          supabase
            .from('machine_operations')
            .select('hours_worked, shift_type, shift_date')
            .eq('department_id', departmentId)
            .gte('shift_date', monthStart)
            .lte('shift_date', today),
        ]);

        const binFactorByMachine = new Map<string, number>();
        for (const m of machinesRes.data ?? []) {
          if (m.id && typeof m.bin_factor === 'number' && m.bin_factor > 0) {
            binFactorByMachine.set(m.id, m.bin_factor);
          }
        }

        const monthLoads = (monthLoadsRes.data ?? []) as Array<{
          total_loads: number | null;
          material_type: string | null;
          shift_type?: string | null;
          shift?: string | null;
          load_date?: string | null;
          machine_id?: string | null;
        }>;
        const monthOps = (monthOpsRes.data ?? []) as Array<{
          hours_worked: number | null;
          shift_type?: string | null;
          shift?: string | null;
          shift_date?: string | null;
        }>;

        // Single-pass O(N) aggregation across shift, daily, and monthly horizons
        // to avoid multiple intermediate .filter() allocations and redundant iterations.
        const shiftAcc: RawAccumulator = { loads: 0, coalBcm: 0, wasteBcm: 0, smrHours: 0 };
        const dailyAcc: RawAccumulator = { loads: 0, coalBcm: 0, wasteBcm: 0, smrHours: 0 };
        const monthlyAcc: RawAccumulator = { loads: 0, coalBcm: 0, wasteBcm: 0, smrHours: 0 };

        for (const r of monthLoads) {
          const count = r.total_loads || 0;
          if (count <= 0) continue;

          const bf =
            (r.machine_id && binFactorByMachine.get(r.machine_id)) || DEFAULT_BIN_FACTOR_BCM;
          const bcm = count * bf;
          const isCoal = (r.material_type || '').toLowerCase().includes('coal');
          const loadEntry = { count, bcm, isCoal };

          accumulateLoad(monthlyAcc, loadEntry);
          const isDaily = !r.load_date || r.load_date === today;
          if (!isDaily) continue;
          accumulateLoad(dailyAcc, loadEntry);
          const rowShift = r.shift_type || r.shift;
          const isShift = !rowShift || rowShift === currentShift;
          if (isShift) {
            accumulateLoad(shiftAcc, loadEntry);
          }
        }

        for (const op of monthOps) {
          const hours = op.hours_worked || 0;
          if (hours <= 0) continue;

          monthlyAcc.smrHours += hours;
          const isDaily = !op.shift_date || op.shift_date === today;
          if (!isDaily) continue;
          dailyAcc.smrHours += hours;
          const opShift = op.shift_type || op.shift;
          const isShift = !opShift || opShift === currentShift;
          if (isShift) {
            shiftAcc.smrHours += hours;
          }
        }

        resolvedActuals = {
          shift: finalizeMetrics(shiftAcc),
          daily: finalizeMetrics(dailyAcc),
          monthly: finalizeMetrics(monthlyAcc),
        };
        setActuals(resolvedActuals);
      } catch {
        // Preserve fallback actuals when Supabase client is offline or unconfigured
      }

      const alertCount = countUnderperformingMetrics(resolvedActuals.shift, resolvedTargets.shift);
      statusSpan?.setAttributes?.({
        department_id: departmentId,
        alert_count: alertCount,
      });
      statusSpan?.addEvent?.('alert_status_evaluated', {
        department_id: departmentId,
        alert_count: alertCount,
      });
      statusSpan?.setStatus?.({ code: SpanStatusCode.OK });

      const genSpan = activeTracer?.startSpan?.('alert_generation', {
        attributes: {
          department_id: departmentId,
          alert_count: alertCount,
        },
      });
      genSpan?.setAttributes?.({
        department_id: departmentId,
        alert_count: alertCount,
      });
      genSpan?.addEvent?.('alert_generated', {
        department_id: departmentId,
        alert_count: alertCount,
      });
      genSpan?.setStatus?.({ code: SpanStatusCode.OK });
      genSpan?.end?.();
    } catch (error) {
      statusSpan?.setStatus?.({
        code: SpanStatusCode.ERROR,
        message: error instanceof Error ? error.message : String(error),
      });
      if (error instanceof Error) {
        statusSpan?.recordException?.(error);
      }
      // Preserve last known actuals and targets when offline
    } finally {
      statusSpan?.end?.();
    }
  }, [departmentId]);

  useEffect(() => {
    loadTargetsAndActuals();
  }, [loadTargetsAndActuals]);

  const activeTarget: OperationalTargetWindow = targets[horizon];
  const activeActual: ActualMetrics = actuals[horizon];

  const metrics = [
    {
      id: 'loads',
      label: 'Loaded Loads',
      actual: activeActual.loads,
      target: activeTarget.loadsTarget,
      unit: 'loads',
    },
    {
      id: 'coal',
      label: 'ROM Coal Tonnage',
      actual: activeActual.coalTonnes,
      target: activeTarget.coalTonnesTarget,
      unit: 't',
    },
    {
      id: 'waste',
      label: 'Waste & Overburden',
      actual: activeActual.wasteTonnes,
      target: activeTarget.wasteTonnesTarget,
      unit: 't',
    },
    {
      id: 'bcm',
      label: 'Excavated Volume',
      actual: activeActual.volumeBcm,
      target: activeTarget.volumeBcmTarget,
      unit: 'BCM',
    },
    {
      id: 'smr',
      label: 'Fleet SMR Hours',
      actual: activeActual.smrHours,
      target: activeTarget.smrHoursTarget,
      unit: 'h',
    },
  ];

  const overallAttainment = Math.min(
    100,
    Math.round(
      metrics.reduce((acc, m) => acc + (m.actual / Math.max(m.target, 1)) * 100, 0) / metrics.length
    )
  );

  // Build trajectory curve points (% of target across 8 intervals)
  const curveMultipliers = [0.42, 0.51, 0.59, 0.68, 0.74, 0.81, 0.87, overallAttainment / 100];
  const graphPoints = curveMultipliers.map((m) => Math.round(m * 100));
  const width = 380;
  const height = 74;
  const padX = 8;
  const padY = 10;
  const minVal = 30;
  const maxVal = 110;
  const range = maxVal - minVal;

  const coords = graphPoints.map((pt, i) => {
    const x = padX + (i / (graphPoints.length - 1)) * (width - padX * 2);
    const y = height - padY - ((pt - minVal) / range) * (height - padY * 2);
    return { x, y, val: pt };
  });

  const targetLineY = height - padY - ((100 - minVal) / range) * (height - padY * 2);
  const linePath = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const firstX = (coords[0]?.x ?? padX).toFixed(1);
  const lastX = (coords[coords.length - 1]?.x ?? width - padX).toFixed(1);
  const areaPath = `${linePath} L ${lastX} ${height} L ${firstX} ${height} Z`;

  // Radial gauge parameters
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (overallAttainment / 100) * circumference;

  return (
    <GlassCard
      variant="spotlight"
      className="flex h-full flex-col overflow-hidden p-0"
      data-testid="control-room-targets-visual-panel"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-[var(--border-subtle)] border-b bg-[var(--bg-secondary)]/60 p-4">
        <div className="flex items-center gap-2.5">
          <div className="rounded-lg border border-[var(--accent-blue)]/30 bg-[var(--accent-blue)]/15 p-1.5 text-[var(--accent-blue)]">
            <BarChart3 className="h-4 w-4" />
          </div>
          <div>
            <h3 className="font-bold text-[var(--text-heading)] text-sm">
              Operational Target Graphs &amp; KPI Attainment
            </h3>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Shift, Daily, and Monthly targets configured in Administration
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div
            role="tablist"
            aria-label="Target Horizon Selector"
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-white/80 p-0.5 text-[11px]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={horizon === 'shift'}
              onClick={() => setHorizon('shift')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition-colors ${
                horizon === 'shift'
                  ? 'bg-[var(--accent-blue)]/15 text-[var(--accent-blue)]'
                  : 'text-[var(--text-heading)] hover:bg-black/5'
              }`}
            >
              <Clock className="h-3 w-3" />
              Shift
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={horizon === 'daily'}
              onClick={() => setHorizon('daily')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition-colors ${
                horizon === 'daily'
                  ? 'bg-[var(--accent-blue)]/15 text-[var(--accent-blue)]'
                  : 'text-[var(--text-heading)] hover:bg-black/5'
              }`}
            >
              <Target className="h-3 w-3" />
              Daily
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={horizon === 'monthly'}
              onClick={() => setHorizon('monthly')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition-colors ${
                horizon === 'monthly'
                  ? 'bg-[var(--accent-blue)]/15 text-[var(--accent-blue)]'
                  : 'text-[var(--text-heading)] hover:bg-black/5'
              }`}
            >
              <Calendar className="h-3 w-3" />
              Monthly
            </button>
          </div>

          <Link
            href="/admin?tab=targets"
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--accent-blue)]/30 bg-[var(--accent-blue)]/10 px-2.5 py-1 font-semibold text-[11px] text-[var(--accent-blue)] transition-colors hover:bg-[var(--accent-blue)]/20"
          >
            Admin Targets
            <ArrowUpRight className="h-3 w-3" />
          </Link>
        </div>
      </div>

      {/* Main Visual Content */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {/* Golden Hero Trajectory Graph (Full Width for Maximum Chart Detail & Clarity) */}
        <div className="liquid-glass-light gold-steel-border gold-steel-border-slim relative flex flex-col justify-between overflow-hidden rounded-xl border border-accent-amber/40 bg-white/90 p-3.5 shadow-diffusion-sm backdrop-blur-md">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-bold text-[var(--text-heading)] uppercase tracking-wider">
              {horizon} Cumulative Trajectory vs Admin Target (100%)
            </span>
            <span className="font-bold font-mono text-[var(--accent-blue)]">
              Target: {activeTarget.loadsTarget.toLocaleString('en-US')} loads
            </span>
          </div>

          <div
            data-testid="trajectory-header-separator"
            aria-hidden="true"
            className="mb-2 h-px w-full bg-gradient-to-r from-accent-amber/65 via-slate-200 to-transparent"
          />

          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-24 w-full overflow-visible"
            role="img"
            aria-label={`${horizon} operational target trajectory graph`}
          >
            <defs>
              <linearGradient id="cr-target-gold-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#d4af37" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#d4af37" stopOpacity="0.03" />
              </linearGradient>
            </defs>

            {/* 100% Admin Target Benchmark Line */}
            <line
              x1={padX}
              y1={targetLineY}
              x2={width - padX}
              y2={targetLineY}
              stroke="#10b981"
              strokeDasharray="4 3"
              strokeWidth="1.2"
            />

            {coords.map((c, i) => {
              const barHeight = Math.max(height - padY - c.y, 4);
              return (
                <rect
                  key={i}
                  x={c.x - 5}
                  y={c.y}
                  width={10}
                  height={barHeight}
                  rx={2}
                  fill="#d4af37"
                  fillOpacity={i === coords.length - 1 ? 0.25 : 0.1}
                />
              );
            })}

            <path d={areaPath} fill="url(#cr-target-gold-grad)" />
            <path
              d={linePath}
              fill="none"
              stroke="#d4af37"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {coords.map((c, i) => {
              const isLast = i === coords.length - 1;
              const iconSize = isLast ? 10 : 7;
              return (
                <svg
                  key={i}
                  x={c.x - iconSize / 2}
                  y={c.y - iconSize / 2}
                  width={iconSize}
                  height={iconSize}
                  viewBox={ARCH_LOGO_VIEWBOX}
                  aria-hidden="true"
                >
                  <path
                    d={ARCH_LOGO_PATH}
                    fill="#d4af37"
                    stroke="#ffffff"
                    strokeWidth="6"
                    paintOrder="stroke"
                    fillRule="evenodd"
                  />
                </svg>
              );
            })}
          </svg>

          <div className="mt-2 flex items-center justify-between border-slate-200/80 border-t pt-1.5 font-mono text-[10px] text-[var(--text-secondary)]">
            <span className="font-semibold">START OF {horizon.toUpperCase()}</span>
            <span className="font-semibold text-accent-green">--- 100% ADMIN TARGET</span>
            <span className="font-bold text-[var(--text-heading)]">
              ACTUAL {overallAttainment}%
            </span>
          </div>
        </div>

        {/* Shift Plan Index (Moved Under Trajectory, Fully Visible & Detailed Readable) */}
        <div className="liquid-glass-light gold-steel-border gold-steel-border-slim flex flex-col gap-3 rounded-xl border border-accent-amber/40 bg-white/90 p-4 shadow-diffusion-sm backdrop-blur-md sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
              <svg className="h-16 w-16 -rotate-90" viewBox="0 0 64 64" aria-hidden="true">
                <circle
                  cx="32"
                  cy="32"
                  r={radius}
                  fill="none"
                  stroke="rgba(0,0,0,0.08)"
                  strokeWidth="6"
                />
                <circle
                  cx="32"
                  cy="32"
                  r={radius}
                  fill="none"
                  stroke="#d4af37"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                />
              </svg>
              <span className="absolute font-bold font-mono text-[var(--text-heading)] text-sm">
                {overallAttainment}%
              </span>
            </div>
            <div className="min-w-0">
              <span className="block font-bold text-[var(--text-secondary)] text-xs uppercase tracking-wider">
                {horizon.toUpperCase()} PLAN INDEX
              </span>
              <span className="block truncate font-bold text-[var(--text-heading)] text-base">
                {overallAttainment >= 85 ? 'On Target Pace' : 'Ramp-Up Active'}
              </span>
              <span className="mt-0.5 inline-flex items-center gap-1 font-mono font-semibold text-accent-green text-xs">
                <TrendingUp className="h-3.5 w-3.5" />
                Admin Benchmark ({overallAttainment}% achieved)
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-slate-200/80 border-t pt-2 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4">
            <div className="rounded-lg border border-slate-200/80 bg-white/80 px-3 py-1.5 shadow-2xs">
              <span className="block font-medium text-[10px] text-[var(--text-muted)] uppercase">
                Target
              </span>
              <span className="font-bold font-mono text-[var(--text-heading)] text-xs">
                {activeTarget.loadsTarget.toLocaleString('en-US')} loads
              </span>
            </div>
            <div className="rounded-lg border border-accent-amber/30 bg-accent-amber/10 px-3 py-1.5 shadow-2xs">
              <span className="block font-medium text-[10px] text-amber-800 uppercase">Status</span>
              <span className="font-bold font-mono text-amber-700 text-xs">
                {overallAttainment >= 85 ? 'On Target' : 'Under Pace'}
              </span>
            </div>
          </div>
        </div>

        {/* Multi-Metric Visual Target Progress Bars */}
        <div className="space-y-2.5">
          {metrics.map((metric) => {
            const pct = Math.min(
              100,
              Math.round((metric.actual / Math.max(metric.target, 1)) * 100)
            );
            return (
              <div
                key={metric.id}
                className="space-y-1.5 rounded-xl border border-[var(--border-subtle)] bg-white/80 p-2.5"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[var(--text-heading)]">{metric.label}</span>
                  <div className="flex items-center gap-2 font-mono">
                    <span className="font-bold text-[var(--text-heading)]">
                      {metric.actual.toLocaleString('en-US')} {metric.unit}
                    </span>
                    <span className="text-[var(--text-secondary)]">
                      / {metric.target.toLocaleString('en-US')} {metric.unit}
                    </span>
                    <span className="rounded bg-[var(--accent-blue)]/15 px-1.5 py-0.5 font-bold text-[10px] text-[var(--accent-blue)]">
                      {pct}%
                    </span>
                  </div>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-secondary)]">
                  <div
                    className="h-full origin-left rounded-full transition-transform duration-300"
                    style={{
                      width: `${pct}%`,
                      background: 'linear-gradient(90deg, #d4af37 0%, #10b981 100%)',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </GlassCard>
  );
}
