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

import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ProductionMonthReportData } from './actions';

export interface MonthlyProductionPoint {
  day: number;
  date: string;
  actualDailyBcm: number | null;
  estimatedDailyBcm: number | null;
  actualCumulativeBcm: number | null;
  estimatedCumulativeBcm: number | null;
  coalTonnes: number;
  wasteTonnes: number;
  haulTruckLoads: number;
  isActual: boolean;
  isTransition: boolean;
}

export interface MonthlyProductionSeriesResult {
  points: MonthlyProductionPoint[];
  transitionDay: number;
  transitionDateLabel: string | null;
  dailyProjectedBcm: number;
  isCurrentMonth: boolean;
}

type ChartMode = 'daily' | 'cumulative';

const SOURCE_TILE_CLASS =
  'rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3';
const MODE_BTN_BASE = 'rounded-md px-2.5 py-1 font-medium text-xs transition-colors';
const MODE_BTN_ACTIVE = `${MODE_BTN_BASE} bg-[var(--accent-blue)] text-white`;
const MODE_BTN_INACTIVE = `${MODE_BTN_BASE} text-[var(--text-secondary)] hover:bg-[var(--bg-primary)]`;
const TOOLTIP_CARD_CLASS =
  'rounded-xl border border-[var(--border-default)] bg-[var(--bg-primary)] p-3 text-xs shadow-window';

function formatCompactBcm(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}k`;
  return String(value);
}

function resolveTransitionState(selectedMonth: string, totalDays: number, referenceDate: Date) {
  const [yearStr, monthStr] = selectedMonth.split('-');
  const selectedYear = Number(yearStr) || referenceDate.getFullYear();
  const selectedMonthNum = Number(monthStr) || referenceDate.getMonth() + 1;
  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth() + 1;

  const isPastMonth =
    selectedYear < refYear || (selectedYear === refYear && selectedMonthNum < refMonth);
  const isFutureMonth =
    selectedYear > refYear || (selectedYear === refYear && selectedMonthNum > refMonth);
  const isCurrentMonth = !isPastMonth && !isFutureMonth;

  const transitionDay = isPastMonth
    ? totalDays
    : isFutureMonth
      ? 0
      : Math.min(referenceDate.getDate(), totalDays);

  return { transitionDay, isCurrentMonth };
}

function resolveDailyProjectedBcm(report: ProductionMonthReportData, totalDays: number): number {
  if (report.totals.daysLogged > 0 && report.totals.totalBcm > 0) {
    return Math.round(report.totals.totalBcm / report.totals.daysLogged);
  }
  if (report.target.bcm_target > 0) {
    return Math.round(report.target.bcm_target / totalDays);
  }
  return 0;
}

function buildSeriesPoint(
  day: number,
  selectedMonth: string,
  transitionDay: number,
  totalDays: number,
  dailyProjectedBcm: number,
  row: ProductionMonthReportData['dailyRows'][number] | undefined,
  runningActual: number,
  runningEstimated: number
): MonthlyProductionPoint {
  const date = `${selectedMonth}-${String(day).padStart(2, '0')}`;
  const isActual = day <= transitionDay;
  const isTransition = day === transitionDay && transitionDay > 0 && transitionDay < totalDays;
  const recordedBcm = row?.totalBcm ?? 0;
  const showEstimated = transitionDay < totalDays && day >= transitionDay;

  return {
    day,
    date,
    actualDailyBcm: isActual ? recordedBcm : null,
    estimatedDailyBcm: showEstimated ? (isActual ? recordedBcm : dailyProjectedBcm) : null,
    actualCumulativeBcm: isActual ? runningActual : null,
    estimatedCumulativeBcm: showEstimated ? runningEstimated : null,
    coalTonnes: row?.totalCoalTonnes ?? 0,
    wasteTonnes: row?.totalWasteTonnes ?? 0,
    haulTruckLoads: row?.haulTruckLoads ?? 0,
    isActual,
    isTransition,
  };
}

/**
 * Builds a full-calendar-month series splitting actual recorded days (solid line)
 * from projected remaining days (dotted line) with a shared anchor at the transition day.
 */
export function buildMonthlyProductionSeries(
  report: ProductionMonthReportData,
  referenceDate: Date = new Date()
): MonthlyProductionSeriesResult {
  const totalDays = Math.max(1, report.totals.totalDaysInMonth || 30);
  const { transitionDay, isCurrentMonth } = resolveTransitionState(
    report.selectedMonth,
    totalDays,
    referenceDate
  );
  const dailyProjectedBcm = resolveDailyProjectedBcm(report, totalDays);
  const rowByDate = new Map(report.dailyRows.map((row) => [row.date, row]));
  const points: MonthlyProductionPoint[] = [];

  let runningActual = 0;
  let runningEstimated = 0;

  for (let day = 1; day <= totalDays; day++) {
    const date = `${report.selectedMonth}-${String(day).padStart(2, '0')}`;
    const row = rowByDate.get(date);
    const isActual = day <= transitionDay;
    const recordedBcm = row?.totalBcm ?? 0;

    runningActual = isActual ? runningActual + recordedBcm : runningActual;
    runningEstimated = isActual ? runningActual : runningEstimated + dailyProjectedBcm;

    points.push(
      buildSeriesPoint(
        day,
        report.selectedMonth,
        transitionDay,
        totalDays,
        dailyProjectedBcm,
        row,
        runningActual,
        runningEstimated
      )
    );
  }

  const transitionDateLabel =
    transitionDay > 0 && transitionDay < totalDays
      ? `${report.selectedMonth}-${String(transitionDay).padStart(2, '0')}`
      : null;

  return { points, transitionDay, transitionDateLabel, dailyProjectedBcm, isCurrentMonth };
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: MonthlyProductionPoint }>;
  mode: ChartMode;
}

function ProductionChartTooltip({ active, payload, mode }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const value =
    mode === 'daily'
      ? (point.actualDailyBcm ?? point.estimatedDailyBcm ?? 0)
      : (point.actualCumulativeBcm ?? point.estimatedCumulativeBcm ?? 0);

  return (
    <div className={TOOLTIP_CARD_CLASS}>
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono font-semibold text-[var(--text-heading)]">{point.date}</span>
        <span
          className={
            point.isActual
              ? 'rounded-full bg-[var(--accent-blue)]/10 px-2 py-0.5 font-medium text-[10px] text-[var(--accent-blue)]'
              : 'rounded-full bg-[var(--accent-amber)]/15 px-2 py-0.5 font-medium text-[10px] text-[var(--accent-amber)]'
          }
        >
          {point.isTransition
            ? 'Transition (Actual → Est.)'
            : point.isActual
              ? 'Actual Recorded'
              : 'Estimated Projection'}
        </span>
      </div>
      <p className="mt-1.5 font-bold font-mono text-[var(--text-heading)] text-sm">
        {value.toLocaleString('en-US')} BCM
      </p>
      {point.isActual && (
        <div className="mt-1.5 space-y-0.5 border-[var(--border-subtle)] border-t pt-1.5 text-[11px] text-[var(--text-secondary)]">
          <p>Coal: {point.coalTonnes.toLocaleString('en-US')} t</p>
          <p>Waste: {point.wasteTonnes.toLocaleString('en-US')} t</p>
          <p>Haul Loads: {point.haulTruckLoads.toLocaleString('en-US')}</p>
        </div>
      )}
    </div>
  );
}

interface ProductionMonthlyTrendChartProps {
  report: ProductionMonthReportData;
}

export function ProductionMonthlyTrendChart({ report }: ProductionMonthlyTrendChartProps) {
  const [mode, setMode] = useState<ChartMode>('daily');

  const series = useMemo(() => buildMonthlyProductionSeries(report), [report]);
  const { totals } = report;

  const actualKey = mode === 'daily' ? 'actualDailyBcm' : 'actualCumulativeBcm';
  const estimatedKey = mode === 'daily' ? 'estimatedDailyBcm' : 'estimatedCumulativeBcm';

  const transitionPoint = series.points.find((p) => p.isTransition);
  const transitionY = transitionPoint
    ? mode === 'daily'
      ? transitionPoint.actualDailyBcm
      : transitionPoint.actualCumulativeBcm
    : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <span className="inline-flex items-center gap-2 font-medium text-[var(--text-heading)]">
            <span className="inline-block h-0.5 w-5 bg-[var(--accent-blue)]" aria-hidden="true" />
            Actual Production (Recorded)
          </span>
          <span className="inline-flex items-center gap-2 font-medium text-[var(--text-heading)]">
            <span
              className="inline-block h-0.5 w-5 border-[var(--accent-amber)] border-t-2 border-dashed"
              aria-hidden="true"
            />
            Estimated Projection
          </span>
          {series.transitionDay > 0 && series.transitionDay < totals.totalDaysInMonth && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/10 px-2.5 py-0.5 font-mono text-[11px] text-[var(--text-heading)]">
              <span
                className="inline-block h-2 w-2 rounded-full bg-[var(--accent-gold)]"
                aria-hidden="true"
              />
              Transition: Day {series.transitionDay}
            </span>
          )}
        </div>

        <div
          role="group"
          aria-label="Chart volume mode"
          className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-0.5"
        >
          <button
            type="button"
            onClick={() => setMode('daily')}
            aria-pressed={mode === 'daily'}
            className={mode === 'daily' ? MODE_BTN_ACTIVE : MODE_BTN_INACTIVE}
          >
            Daily Pit BCM
          </button>
          <button
            type="button"
            onClick={() => setMode('cumulative')}
            aria-pressed={mode === 'cumulative'}
            className={mode === 'cumulative' ? MODE_BTN_ACTIVE : MODE_BTN_INACTIVE}
          >
            Cumulative MTD
          </button>
        </div>
      </div>

      <div className="h-[280px] w-full min-w-0 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={series.points} margin={{ top: 18, right: 16, left: 8, bottom: 20 }}>
            <CartesianGrid stroke="var(--border-subtle)" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="day"
              tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: 'var(--border-default)' }}
              label={{
                value: 'Day of Month',
                position: 'insideBottom',
                offset: -12,
                fill: 'var(--text-secondary)',
                fontSize: 11,
              }}
            />
            <YAxis
              tickFormatter={formatCompactBcm}
              tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
              tickLine={false}
              axisLine={{ stroke: 'var(--border-default)' }}
              width={54}
              label={{
                value: 'Production Volume (BCM)',
                angle: -90,
                position: 'insideLeft',
                fill: 'var(--text-secondary)',
                fontSize: 11,
              }}
            />
            <Tooltip content={<ProductionChartTooltip mode={mode} />} />
            <Line
              type="monotone"
              dataKey={actualKey}
              name="Actual Production"
              stroke="var(--accent-blue)"
              strokeWidth={2.5}
              dot={{ r: 2.5, fill: 'var(--accent-blue)' }}
              activeDot={{ r: 5 }}
              connectNulls={false}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey={estimatedKey}
              name="Estimated Projection"
              stroke="var(--accent-amber)"
              strokeWidth={2.5}
              strokeDasharray="4 4"
              dot={{ r: 2, fill: 'var(--accent-amber)' }}
              activeDot={{ r: 5 }}
              connectNulls={false}
              isAnimationActive={false}
            />
            {series.transitionDay > 0 && series.transitionDay < totals.totalDaysInMonth && (
              <ReferenceLine
                x={series.transitionDay}
                stroke="var(--accent-gold)"
                strokeDasharray="3 3"
                label={{
                  value: 'Actual → Est.',
                  position: 'top',
                  fill: 'var(--text-heading)',
                  fontSize: 10,
                }}
              />
            )}
            {transitionPoint && transitionY !== null && (
              <ReferenceDot
                x={transitionPoint.day}
                y={transitionY}
                r={5}
                fill="var(--accent-gold)"
                stroke="var(--bg-primary)"
                strokeWidth={2}
              />
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
        <div className={SOURCE_TILE_CLASS}>
          <p className="font-mono text-[10px] text-[var(--text-muted)] uppercase">
            1. Haul Truck Pit BCM
          </p>
          <p className="mt-0.5 font-bold font-mono text-[var(--text-heading)] text-sm">
            {totals.haulTruckBcm.toLocaleString('en-US')} BCM
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
            {totals.haulTruckLoads.toLocaleString('en-US')} loads moved
          </p>
        </div>
        <div className={SOURCE_TILE_CLASS}>
          <p className="font-mono text-[10px] text-[var(--text-muted)] uppercase">
            2. Excavator Pit BCM
          </p>
          <p className="mt-0.5 font-bold font-mono text-[var(--text-heading)] text-sm">
            {totals.excavatorBcm.toLocaleString('en-US')} BCM
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">Direct bench excavation</p>
        </div>
        <div className={SOURCE_TILE_CLASS}>
          <p className="font-mono text-[10px] text-[var(--text-muted)] uppercase">
            3. Dozer Rollover Pit BCM
          </p>
          <p className="mt-0.5 font-bold font-mono text-[var(--text-heading)] text-sm">
            {totals.dozerPushBcm.toLocaleString('en-US')} BCM
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">Overburden push rollover</p>
        </div>
        <div className={SOURCE_TILE_CLASS}>
          <p className="font-mono text-[10px] text-[var(--text-muted)] uppercase">
            4. Fleet SMR Ops
          </p>
          <p className="mt-0.5 font-bold font-mono text-[var(--text-heading)] text-sm">
            {totals.fleetOperatingHours.toLocaleString('en-US')} hrs
          </p>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">Verified machine hours</p>
        </div>
      </div>
    </div>
  );
}
