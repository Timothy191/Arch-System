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

import { cn } from '@repo/ui/lib/utils';
import { useCallback, useEffect, useRef, useState } from 'react';
import { GlassCard } from '../GlassCard';
import { FreezeToggle } from './freeze-toggle';

export interface FastTelemetryPoint {
  timestamp: string | number;
  value: number;
}

export interface FastTelemetryChartProps {
  data: readonly FastTelemetryPoint[];
  title: string;
  unit?: string;
  color?: string;
  className?: string;
  height?: number;
  allowFreeze?: boolean;
}

const DEFAULT_HEIGHT = 240;
const PADDING_TOP = 16;
const PADDING_BOTTOM = 28;
const PADDING_LEFT = 36;
const PADDING_RIGHT = 16;

const FALLBACK_GRID_STROKE = 'oklch(0% 0 0deg / 0.06)';
const FALLBACK_LABEL_FILL = 'oklch(40% 0.01 260deg)';
const FALLBACK_SERIES_STROKE = 'oklch(58% 0.14 235deg)';

function extractCssVarName(value: string): string | null {
  const match = value.trim().match(/^var\(\s*(--[a-zA-Z0-9-_]+)/);
  return match?.[1] ?? null;
}

function resolveCssToken(tokenName: string, fallback: string): string {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return fallback;
  }
  const resolved = getComputedStyle(document.documentElement).getPropertyValue(tokenName).trim();
  return resolved.length > 0 ? resolved : fallback;
}

function resolveCanvasColor(rawColor: string, fallback: string): string {
  const varName = extractCssVarName(rawColor);
  if (!varName) return rawColor;
  return resolveCssToken(varName, fallback);
}

function withCanvasAlpha(baseColor: string, alpha: number): string {
  const clampedAlpha = Math.max(0, Math.min(1, alpha));
  const oklchMatch = baseColor.trim().match(/^oklch\(\s*([^/)]+?)(?:\s*\/\s*[^)]+)?\s*\)$/i);
  if (oklchMatch?.[1]) {
    return `oklch(${oklchMatch[1].trim()} / ${clampedAlpha})`;
  }
  return `oklch(58% 0.14 235deg / ${clampedAlpha})`;
}

/**
 * High-performance, zero-DOM-thrash Canvas 2D industrial telemetry chart.
 * Renders up to 100,000 continuous time-series points at 60 FPS without Recharts SVG tree inflation.
 */
export function FastTelemetryChart({
  data,
  title,
  unit = '',
  color = 'var(--accent-green)',
  className,
  height = DEFAULT_HEIGHT,
  allowFreeze = true,
}: FastTelemetryChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isFrozen, setIsFrozen] = useState(false);
  const [frozenData, setFrozenData] = useState<readonly FastTelemetryPoint[]>([]);
  const lastActiveData = useRef<readonly FastTelemetryPoint[]>(data);

  useEffect(() => {
    if (!isFrozen) {
      lastActiveData.current = data;
    }
  }, [data, isFrozen]);

  const toggleFreeze = useCallback((frozen: boolean) => {
    if (frozen) {
      setFrozenData([...lastActiveData.current]);
    }
    setIsFrozen(frozen);
  }, []);

  const activePoints = isFrozen ? frozenData : data;

  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const rect = container.getBoundingClientRect();
    const width = rect.width;
    const currentHeight = height;

    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(currentHeight * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${currentHeight}px`;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, currentHeight);

    const plotWidth = Math.max(10, width - PADDING_LEFT - PADDING_RIGHT);
    const plotHeight = Math.max(10, currentHeight - PADDING_TOP - PADDING_BOTTOM);

    const gridStroke = resolveCssToken('--overlay-medium', FALLBACK_GRID_STROKE);
    const labelFill = resolveCssToken('--text-muted', FALLBACK_LABEL_FILL);
    const seriesStroke = resolveCanvasColor(
      color,
      resolveCssToken('--dept-access-control', FALLBACK_SERIES_STROKE)
    );

    // Draw background subtle grid lines
    ctx.strokeStyle = gridStroke;
    ctx.lineWidth = 1;
    const gridRows = 4;
    for (let i = 0; i <= gridRows; i++) {
      const y = PADDING_TOP + (plotHeight / gridRows) * i;
      ctx.beginPath();
      ctx.moveTo(PADDING_LEFT, y);
      ctx.lineTo(PADDING_LEFT + plotWidth, y);
      ctx.stroke();
    }

    if (activePoints.length === 0) {
      ctx.fillStyle = labelFill;
      ctx.font = '12px "IBM Plex Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('No Telemetry Data', PADDING_LEFT + plotWidth / 2, PADDING_TOP + plotHeight / 2);
      ctx.restore();
      return;
    }

    let minVal = Number.POSITIVE_INFINITY;
    let maxVal = Number.NEGATIVE_INFINITY;

    for (let i = 0; i < activePoints.length; i++) {
      const val = activePoints[i]?.value ?? 0;
      if (val < minVal) minVal = val;
      if (val > maxVal) maxVal = val;
    }

    if (minVal === maxVal) {
      minVal -= 1;
      maxVal += 1;
    }

    const valRange = maxVal - minVal;

    // Draw Y-axis labels
    ctx.fillStyle = labelFill;
    ctx.font = '10px monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= gridRows; i++) {
      const y = PADDING_TOP + (plotHeight / gridRows) * i;
      const labelVal = maxVal - (valRange / gridRows) * i;
      ctx.fillText(labelVal.toFixed(1), PADDING_LEFT - 6, y);
    }

    // Build chart path
    ctx.beginPath();
    const count = activePoints.length;
    for (let i = 0; i < count; i++) {
      const x = PADDING_LEFT + (i / Math.max(1, count - 1)) * plotWidth;
      const pointVal = activePoints[i]?.value ?? minVal;
      const y = PADDING_TOP + (1 - (pointVal - minVal) / valRange) * plotHeight;

      if (i === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }

    // Stroke line
    ctx.strokeStyle = seriesStroke;
    ctx.lineWidth = 1.75;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();

    // Fill under curve
    ctx.lineTo(PADDING_LEFT + plotWidth, PADDING_TOP + plotHeight);
    ctx.lineTo(PADDING_LEFT, PADDING_TOP + plotHeight);
    ctx.closePath();

    const gradient = ctx.createLinearGradient(0, PADDING_TOP, 0, PADDING_TOP + plotHeight);
    gradient.addColorStop(0, withCanvasAlpha(seriesStroke, 0.2));
    gradient.addColorStop(1, withCanvasAlpha(seriesStroke, 0.01));
    ctx.fillStyle = gradient;
    ctx.fill();

    ctx.restore();
  }, [activePoints, color, height]);

  useEffect(() => {
    let animationFrameId: number;

    const handleResize = () => {
      animationFrameId = requestAnimationFrame(renderCanvas);
    };

    renderCanvas();
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
      }
    };
  }, [renderCanvas]);

  return (
    <GlassCard className={cn('flex flex-col gap-3 p-4', className)}>
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-medium text-[var(--text-heading)] text-sm uppercase tracking-wider">
            {title}
          </h3>
          <p className="font-mono text-[10px] text-[var(--text-muted)]">
            {unit && `Unit: ${unit} · `}
            <span className="text-emerald-700">Canvas 2D 60 FPS</span>
          </p>
        </div>
        {allowFreeze && <FreezeToggle isFrozen={isFrozen} onToggle={toggleFreeze} />}
      </div>

      <div ref={containerRef} style={{ height: `${height}px` }} className="relative w-full">
        <canvas ref={canvasRef} className="block w-full" />
      </div>
    </GlassCard>
  );
}
