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

import { Download, Minus, Plus, RotateCcw } from 'lucide-react';
import { memo, useCallback, useId, useMemo, useRef, useState } from 'react';
import { cn } from '../lib/utils';
import type { Panel } from './hero-types';

const TELEMETRY_MIN_POINTS = 2;
const GRAPH_VIEWBOX_WIDTH = 420;
const GRAPH_VIEWBOX_HEIGHT = 116;
const GRAPH_PAD_LEFT = 42;
const GRAPH_PAD_RIGHT = 14;
const GRAPH_PAD_TOP = 14;
const GRAPH_PAD_BOTTOM = 26;
const GRAPH_NODE_SIZE = 8;
const GRAPH_LAST_NODE_SIZE = 11;
const GRAPH_GRID_STEPS = 4;
const GRAPH_MAX_POINT_NODES = 16;
const GRAPH_MAX_VERTICAL_MARKERS = 10;
const ZOOM_LEVELS = [1, 1.5, 2, 3] as const;

const ARCH_GRAPH_NODE_VIEWBOX_SIZE = 172.61;
const ARCH_GRAPH_NODE_PATH =
  'M86.31 0 55.25 31.05 0 86.31l55.25 55.25L86.31 172.61l31.05-31.05L172.61 86.31 117.36 31.05 86.31 0Zm0 31.05 25.19 25.2-25.19 25.19L61.12 56.25 86.31 31.05ZM31.05 86.31l25.2-25.19 25.19 25.19-25.19 25.2-25.2-25.2Zm55.26 55.26-25.19-25.2 25.19-25.19 25.19 25.19-25.19 25.2Z';

const CONTROL_BTN_CLASS = cn(
  'inline-flex h-5 w-5 items-center justify-center rounded border border-black/[0.08] bg-white/80',
  'hover:border-accent-gold/50 text-[var(--text-secondary)] transition-colors hover:bg-white hover:text-[var(--text-heading)]',
  'focus-visible:ring-accent-gold focus-visible:ring-1 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-40'
);

const GRAPH_WRAPPER_CLASS = cn(
  'gold-steel-border gold-steel-border-slim border-accent-amber/40 relative overflow-hidden rounded-xl border',
  'bg-white/95 px-3 py-2 shadow-2xs backdrop-blur-md transition-shadow duration-300',
  'hover:shadow-diffusion-sm focus-visible:ring-accent-gold/50 focus-visible:ring-2 focus-visible:outline-none'
);

export interface HeroTelemetryGraphProps {
  panel: Panel;
  isLoading?: boolean;
  error?: string | null;
}

interface GraphPoint {
  x: number;
  y: number;
  value: number;
  originalIndex: number;
}

function formatGraphValue(value: number): string {
  const absolute = Math.abs(value);
  if (absolute >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (absolute >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  if (absolute >= 10) return value.toFixed(0);
  return value.toFixed(1);
}

// Keeps marker/node counts bounded so very long windows stay cheap and legible.
function sampleIndexes(length: number, maxCount: number): number[] {
  if (length <= maxCount) return Array.from({ length }, (_, index) => index);
  const step = Math.ceil(length / maxCount);
  const indexes: number[] = [];
  for (let index = 0; index < length; index += step) indexes.push(index);
  const lastIndex = length - 1;
  if (indexes[indexes.length - 1] !== lastIndex) indexes.push(lastIndex);
  return indexes;
}

// Smooth cubic Bezier spline for professional telemetry curves.
function buildSmoothPath(points: GraphPoint[]): string {
  const first = points[0];
  if (!first) return '';
  const second = points[1];
  if (!second) return `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  if (points.length === 2) {
    return `M ${first.x.toFixed(1)} ${first.y.toFixed(1)} L ${second.x.toFixed(1)} ${second.y.toFixed(1)}`;
  }

  let path = `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(i - 1, 0)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(i + 2, points.length - 1)];
    if (!p0 || !p1 || !p2 || !p3) continue;

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    path += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return path;
}

export const HeroTelemetryGraph = memo(function HeroTelemetryGraph({
  panel,
  isLoading = false,
  error = null,
}: HeroTelemetryGraphProps) {
  const nodeSymbolId = useId();
  const areaGradientId = useId();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const panStartXRef = useRef<number | null>(null);
  const panStartRatioRef = useRef<number>(0);

  const [zoomIndex, setZoomIndex] = useState(0);
  const [panRatio, setPanRatio] = useState(0);
  const [activePointIndex, setActivePointIndex] = useState<number | null>(null);

  const zoom = ZOOM_LEVELS[zoomIndex] ?? 1;
  const plotLeft = GRAPH_PAD_LEFT;
  const plotRight = GRAPH_VIEWBOX_WIDTH - GRAPH_PAD_RIGHT;
  const plotTop = GRAPH_PAD_TOP;
  const plotBottom = GRAPH_VIEWBOX_HEIGHT - GRAPH_PAD_BOTTOM;
  const plotWidth = plotRight - plotLeft;
  const plotHeight = plotBottom - plotTop;

  const fullTrend = useMemo(
    () => panel.trend?.filter((value) => typeof value === 'number' && Number.isFinite(value)) ?? [],
    [panel.trend]
  );

  // Slice visible window when zoomed in, clamping safely to at least 2 points.
  const { visibleTrend, windowStartIndex } = useMemo(() => {
    if (fullTrend.length < TELEMETRY_MIN_POINTS || zoom <= 1) {
      return { visibleTrend: fullTrend, windowStartIndex: 0 };
    }
    const visibleCount = Math.max(TELEMETRY_MIN_POINTS, Math.round(fullTrend.length / zoom));
    const maxStart = Math.max(0, fullTrend.length - visibleCount);
    const startIdx = Math.min(maxStart, Math.max(0, Math.round(panRatio * fullTrend.length)));
    return {
      visibleTrend: fullTrend.slice(startIdx, startIdx + visibleCount),
      windowStartIndex: startIdx,
    };
  }, [fullTrend, zoom, panRatio]);

  // Single-pass extents plus downsampled marker indexes keep long windows cheap to draw.
  const graph = useMemo(() => {
    if (visibleTrend.length < TELEMETRY_MIN_POINTS) return null;
    let minValue = Number.POSITIVE_INFINITY;
    let maxValue = Number.NEGATIVE_INFINITY;
    for (const value of visibleTrend) {
      if (value < minValue) minValue = value;
      if (value > maxValue) maxValue = value;
    }
    const rawRange = maxValue - minValue;
    const range = rawRange > 0 ? rawRange : 1;
    const coordinates: GraphPoint[] = visibleTrend.map((value, index) => ({
      x: plotLeft + (index / Math.max(visibleTrend.length - 1, 1)) * plotWidth,
      y:
        rawRange > 0
          ? plotBottom - ((value - minValue) / range) * plotHeight
          : plotTop + plotHeight / 2,
      value,
      originalIndex: windowStartIndex + index,
    }));
    return {
      minValue,
      maxValue,
      range,
      coordinates,
      nodeIndices: sampleIndexes(coordinates.length, GRAPH_MAX_POINT_NODES),
      markerIndices: sampleIndexes(coordinates.length, GRAPH_MAX_VERTICAL_MARKERS),
    };
  }, [visibleTrend, windowStartIndex, plotLeft, plotWidth, plotTop, plotBottom, plotHeight]);

  const hasTrend = graph !== null && !isLoading && !error;
  const coordinates = graph?.coordinates ?? [];
  const maxValue = graph?.maxValue ?? 0;
  const range = graph?.range ?? 1;

  const linePath = useMemo(() => buildSmoothPath(coordinates), [coordinates]);
  const areaPath =
    coordinates.length > 0
      ? `${linePath} L ${plotRight.toFixed(1)} ${plotBottom.toFixed(1)} L ${plotLeft.toFixed(1)} ${plotBottom.toFixed(1)} Z`
      : '';

  const firstValue = visibleTrend[0] ?? 0;
  const lastValue = visibleTrend[visibleTrend.length - 1] ?? 0;
  const deltaPct =
    hasTrend && firstValue !== 0 ? ((lastValue - firstValue) / Math.abs(firstValue)) * 100 : 0;
  const deltaDirection = deltaPct > 0.5 ? 'up' : deltaPct < -0.5 ? 'down' : 'flat';
  const deltaTone =
    deltaDirection === 'up'
      ? 'text-accent-green'
      : deltaDirection === 'down'
        ? 'text-accent-red'
        : 'text-[var(--text-muted)]';
  const deltaArrow = deltaDirection === 'up' ? '▲' : deltaDirection === 'down' ? '▼' : '■';

  const gridLines = Array.from(
    { length: GRAPH_GRID_STEPS + 1 },
    (_, index) => index / GRAPH_GRID_STEPS
  );
  const gridTicks = Array.from(
    { length: GRAPH_GRID_STEPS + 1 },
    (_, index) => maxValue - (index / GRAPH_GRID_STEPS) * range
  );
  const latestPoint = coordinates[coordinates.length - 1];
  const nodeIndices = graph?.nodeIndices ?? [];
  const markerIndices = graph?.markerIndices ?? [];

  const clampedActiveIdx =
    activePointIndex !== null && coordinates.length > 0
      ? Math.min(Math.max(activePointIndex, 0), coordinates.length - 1)
      : null;
  const activePoint = clampedActiveIdx !== null ? coordinates[clampedActiveIdx] : null;
  const prevActivePoint =
    clampedActiveIdx !== null && clampedActiveIdx > 0 ? coordinates[clampedActiveIdx - 1] : null;

  const handleZoomIn = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    setZoomIndex((prev) => Math.min(prev + 1, ZOOM_LEVELS.length - 1));
  }, []);

  const handleZoomOut = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    setZoomIndex((prev) => {
      const next = Math.max(prev - 1, 0);
      if (next === 0) setPanRatio(0);
      return next;
    });
  }, []);

  const handleReset = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    setZoomIndex(0);
    setPanRatio(0);
    setActivePointIndex(null);
  }, []);

  const handleExportCsv = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      if (fullTrend.length === 0 || typeof URL === 'undefined' || !URL.createObjectURL) return;
      const rows = ['index,value', ...fullTrend.map((val, idx) => `${idx + 1},${val}`)];
      const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${panel.name}-trend.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    },
    [fullTrend, panel.name]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (zoom <= 1) return;
      e.stopPropagation();
      panStartXRef.current = e.clientX;
      panStartRatioRef.current = panRatio;
    },
    [zoom, panRatio]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      const svgEl = svgRef.current;
      if (!svgEl || coordinates.length === 0) return;

      if (panStartXRef.current !== null && zoom > 1) {
        e.stopPropagation();
        const rect = svgEl.getBoundingClientRect();
        const deltaPx = e.clientX - panStartXRef.current;
        const ratioDelta = deltaPx / Math.max(rect.width, 1);
        const maxPan = Math.max(0, 1 - 1 / zoom);
        setPanRatio(Math.min(maxPan, Math.max(0, panStartRatioRef.current - ratioDelta)));
        return;
      }

      const rect = svgEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      const relX = ((e.clientX - rect.left) / rect.width) * GRAPH_VIEWBOX_WIDTH;
      const clampedPlotX = Math.min(plotRight, Math.max(plotLeft, relX));
      const ratio = (clampedPlotX - plotLeft) / Math.max(plotWidth, 1);
      const nearestIdx = Math.round(ratio * (coordinates.length - 1));
      setActivePointIndex(nearestIdx);
    },
    [coordinates.length, zoom, plotLeft, plotRight, plotWidth]
  );

  const handlePointerUpOrLeave = useCallback(() => {
    panStartXRef.current = null;
    setActivePointIndex(null);
  }, []);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (!hasTrend || coordinates.length === 0) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        setActivePointIndex((prev) =>
          prev === null ? 0 : Math.min(prev + 1, coordinates.length - 1)
        );
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        setActivePointIndex((prev) =>
          prev === null ? coordinates.length - 1 : Math.max(prev - 1, 0)
        );
      } else if (e.key === 'Home') {
        e.preventDefault();
        e.stopPropagation();
        setActivePointIndex(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        e.stopPropagation();
        setActivePointIndex(coordinates.length - 1);
      } else if (e.key === 'Escape') {
        setActivePointIndex(null);
      }
    },
    [hasTrend, coordinates.length]
  );

  const label = panel.stats?.label ?? panel.title;

  return (
    <div
      className="mt-auto border-slate-200/70 border-t pt-2.5"
      data-testid={`hero-telemetry-graph-${panel.name}`}
    >
      <div
        className={GRAPH_WRAPPER_CLASS}
        data-testid={`hero-telemetry-box-${panel.name}`}
        tabIndex={hasTrend ? 0 : -1}
        onKeyDown={handleKeyDown}
        aria-label={
          hasTrend
            ? `${label} interactive trend chart. Use left and right arrow keys to inspect data points.`
            : undefined
        }
      >
        <div className="mb-1 flex items-center justify-between gap-2 pb-0.5">
          <h3 className="truncate font-anurati font-bold text-[var(--text-heading)] text-xs leading-snug tracking-wider sm:text-sm">
            {label} Trend
          </h3>
          <div className="flex shrink-0 items-center gap-1.5">
            {panel.stats && (
              <span className="font-bold font-mono text-[11px] text-[var(--text-heading)] tabular-nums">
                {panel.stats.value}
              </span>
            )}
            {hasTrend && (
              <span
                data-testid={`hero-graph-delta-${panel.name}`}
                className={cn(
                  'rounded-full border border-black/[0.06] bg-black/[0.03] px-1.5 py-px font-bold font-mono text-[9.5px] tabular-nums',
                  deltaTone
                )}
                aria-label={`Change over window ${deltaPct >= 0 ? 'up' : 'down'} ${Math.abs(deltaPct).toFixed(1)} percent`}
              >
                {deltaArrow} {Math.abs(deltaPct).toFixed(1)}%
              </span>
            )}
            {hasTrend && (
              <div
                className="hidden items-center gap-0.5 sm:flex"
                data-testid="hero-graph-controls"
                onPointerDown={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={handleZoomIn}
                  disabled={zoomIndex >= ZOOM_LEVELS.length - 1}
                  aria-label="Zoom in trend graph"
                  title="Zoom in"
                  data-testid="hero-graph-zoom-in"
                  className={CONTROL_BTN_CLASS}
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={handleZoomOut}
                  disabled={zoomIndex <= 0}
                  aria-label="Zoom out trend graph"
                  title="Zoom out"
                  data-testid="hero-graph-zoom-out"
                  className={CONTROL_BTN_CLASS}
                >
                  <Minus className="h-3 w-3" aria-hidden="true" />
                </button>
                {(zoomIndex > 0 || activePointIndex !== null) && (
                  <button
                    type="button"
                    onClick={handleReset}
                    aria-label="Reset trend graph zoom"
                    title="Reset view"
                    data-testid="hero-graph-reset"
                    className={CONTROL_BTN_CLASS}
                  >
                    <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleExportCsv}
                  aria-label="Export trend data as CSV"
                  title="Export CSV"
                  data-testid="hero-graph-export"
                  className={CONTROL_BTN_CLASS}
                >
                  <Download className="h-2.5 w-2.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </div>

        {isLoading ? (
          <div
            role="status"
            aria-label="Loading trend graph"
            data-testid="hero-telemetry-loading"
            className="flex h-[92px] items-center justify-center rounded-lg bg-black/[0.02] sm:h-[100px] lg:h-[108px]"
          >
            <div className="h-2 w-2/3 animate-pulse rounded-full bg-accent-gold/25" />
          </div>
        ) : error ? (
          <div
            role="alert"
            data-testid="hero-telemetry-error"
            className="flex h-[92px] items-center justify-center rounded-lg border border-accent-red/20 bg-accent-red/5 px-3 font-mono text-[10px] text-accent-red sm:h-[100px] lg:h-[108px]"
          >
            {error}
          </div>
        ) : hasTrend ? (
          <div className="relative">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${GRAPH_VIEWBOX_WIDTH} ${GRAPH_VIEWBOX_HEIGHT}`}
              preserveAspectRatio="xMidYMid meet"
              className={cn(
                'h-[92px] w-full select-none sm:h-[100px] lg:h-[108px]',
                zoom > 1 ? 'cursor-ew-resize' : 'cursor-crosshair'
              )}
              role="img"
              aria-label={`${label} recorded trend, latest ${formatGraphValue(lastValue)}, ${deltaDirection} ${Math.abs(deltaPct).toFixed(1)} percent`}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={() => {
                panStartXRef.current = null;
              }}
              onPointerLeave={handlePointerUpOrLeave}
            >
              <title>{`${label} recorded trend, latest ${formatGraphValue(lastValue)}, ${deltaDirection} ${Math.abs(deltaPct).toFixed(1)} percent`}</title>
              <defs>
                <path
                  id={nodeSymbolId}
                  d={ARCH_GRAPH_NODE_PATH}
                  fill="var(--accent-gold)"
                  fillRule="evenodd"
                />
                <linearGradient id={areaGradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent-gold)" stopOpacity="0.28" />
                  <stop offset="100%" stopColor="var(--accent-gold)" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              <g
                data-testid="hero-graph-grid"
                stroke="var(--border-default)"
                strokeWidth="1"
                strokeOpacity="0.5"
              >
                {gridLines.map((ratio, index) => {
                  const y = plotTop + ratio * plotHeight;
                  return (
                    <g key={`grid-${ratio}`}>
                      <line
                        x1={plotLeft}
                        y1={y.toFixed(1)}
                        x2={plotRight}
                        y2={y.toFixed(1)}
                        strokeDasharray={index === GRAPH_GRID_STEPS ? undefined : '2 4'}
                        strokeOpacity={index === GRAPH_GRID_STEPS ? 0.7 : 0.4}
                      />
                      <text
                        x={plotLeft - 6}
                        y={y + 2.5}
                        textAnchor="end"
                        fontSize="7"
                        fill="var(--text-secondary)"
                        stroke="none"
                        className="font-mono tabular-nums"
                      >
                        {formatGraphValue(gridTicks[index] ?? 0)}
                      </text>
                    </g>
                  );
                })}
              </g>

              <g
                data-testid="hero-graph-vertical-markers"
                stroke="var(--border-default)"
                strokeWidth="1"
                strokeOpacity="0.6"
              >
                {markerIndices.map((index) => {
                  const point = coordinates[index];
                  if (!point) return null;
                  const isLatest = index === coordinates.length - 1;
                  return (
                    <line
                      key={`v-${index}-${point.x.toFixed(1)}`}
                      x1={point.x.toFixed(1)}
                      y1={plotTop}
                      x2={point.x.toFixed(1)}
                      y2={plotBottom}
                      stroke={isLatest ? 'var(--accent-gold)' : undefined}
                      strokeDasharray={isLatest ? undefined : '2 4'}
                      strokeOpacity={isLatest ? 0.9 : 0.55}
                    />
                  );
                })}
              </g>

              <g data-testid="hero-graph-y-axis">
                <line
                  x1={plotLeft}
                  y1={plotTop}
                  x2={plotLeft}
                  y2={plotBottom}
                  stroke="var(--text-secondary)"
                  strokeWidth="1.2"
                />
              </g>

              <g data-testid="hero-graph-x-axis">
                <line
                  x1={plotLeft}
                  y1={plotBottom}
                  x2={plotRight}
                  y2={plotBottom}
                  stroke="var(--text-secondary)"
                  strokeWidth="1.2"
                />
                <text
                  x={plotLeft}
                  y={GRAPH_VIEWBOX_HEIGHT - 8}
                  fontSize="7"
                  fill="var(--text-secondary)"
                  stroke="none"
                  className="font-mono"
                >
                  {zoom > 1 ? `PT ${windowStartIndex + 1}` : 'START'}
                </text>
                {zoom > 1 && (
                  <text
                    x={(plotLeft + plotRight) / 2}
                    y={GRAPH_VIEWBOX_HEIGHT - 8}
                    textAnchor="middle"
                    fontSize="7"
                    fill="var(--accent-gold)"
                    stroke="none"
                    className="font-mono"
                  >
                    {zoom}x ZOOM
                  </text>
                )}
                <text
                  x={plotRight}
                  y={GRAPH_VIEWBOX_HEIGHT - 8}
                  textAnchor="end"
                  fontSize="7"
                  fill="var(--text-secondary)"
                  stroke="none"
                  className="font-mono"
                >
                  {zoom > 1 ? `PT ${windowStartIndex + visibleTrend.length}` : 'NOW'}
                </text>
              </g>

              <path d={areaPath} fill={`url(#${areaGradientId})`} data-testid="hero-graph-area" />

              <path
                d={linePath}
                fill="none"
                stroke="var(--accent-gold)"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {activePoint && (
                <line
                  x1={activePoint.x.toFixed(1)}
                  y1={plotTop}
                  x2={activePoint.x.toFixed(1)}
                  y2={plotBottom}
                  stroke="var(--accent-gold)"
                  strokeWidth="1.2"
                  strokeDasharray="3 2"
                  data-testid="hero-graph-crosshair"
                />
              )}

              {latestPoint && (
                <text
                  x={latestPoint.x - 4}
                  y={Math.max(latestPoint.y - 9, 11)}
                  textAnchor="end"
                  fontSize="8"
                  fontWeight="700"
                  fill="var(--text-heading)"
                  stroke="none"
                  className="font-mono tabular-nums"
                  data-testid="hero-graph-annotation"
                >
                  Now {formatGraphValue(lastValue)}
                </text>
              )}

              {nodeIndices.map((index) => {
                const point = coordinates[index];
                if (!point) return null;
                const isLatest = index === coordinates.length - 1;
                const isHovered = clampedActiveIdx === index;
                const size = isHovered
                  ? GRAPH_LAST_NODE_SIZE + 2
                  : isLatest
                    ? GRAPH_LAST_NODE_SIZE
                    : GRAPH_NODE_SIZE;
                const scale = size / ARCH_GRAPH_NODE_VIEWBOX_SIZE;
                const tx = point.x - size / 2;
                const ty = point.y - size / 2;
                return (
                  <g
                    key={`${index}-${point.x.toFixed(1)}`}
                    transform={`translate(${tx.toFixed(1)}, ${ty.toFixed(1)}) scale(${scale.toFixed(4)})`}
                    data-testid="hero-graph-arch-node"
                    className={isLatest ? 'motion-safe:animate-pulse' : undefined}
                  >
                    <title>{`${label}: ${formatGraphValue(point.value)}`}</title>
                    <use href={`#${nodeSymbolId}`} />
                  </g>
                );
              })}
            </svg>

            {activePoint && (
              <div
                data-testid="hero-graph-tooltip"
                className="pointer-events-none absolute top-1 z-30 rounded-md border border-accent-gold/40 bg-white/95 px-2 py-1 font-mono text-[10px] text-[var(--text-heading)] shadow-sm backdrop-blur-sm"
                style={{
                  left: `${Math.min(Math.max((activePoint.x / GRAPH_VIEWBOX_WIDTH) * 100, 14), 72)}%`,
                  transform: 'translateX(-50%)',
                }}
              >
                <div className="flex items-center gap-1.5 font-bold tabular-nums">
                  <span>Pt {activePoint.originalIndex + 1}</span>
                  <span className="text-accent-gold">{formatGraphValue(activePoint.value)}</span>
                </div>
                {prevActivePoint && (
                  <div className="text-[9px] text-[var(--text-muted)] tabular-nums">
                    Step: {activePoint.value - prevActivePoint.value >= 0 ? '+' : ''}
                    {formatGraphValue(activePoint.value - prevActivePoint.value)}
                  </div>
                )}
              </div>
            )}

            <div className="sr-only" aria-live="polite">
              {activePoint
                ? `Point ${activePoint.originalIndex + 1} of ${fullTrend.length}: ${formatGraphValue(activePoint.value)}`
                : ''}
            </div>
          </div>
        ) : (
          <p
            className="flex h-[92px] items-center justify-center font-mono text-[10px] text-[var(--text-muted)] sm:h-[100px] lg:h-[108px]"
            data-testid="hero-telemetry-unavailable"
          >
            Trend data unavailable
          </p>
        )}
      </div>
    </div>
  );
});
