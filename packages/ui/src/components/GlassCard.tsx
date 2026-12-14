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

import { type GlassVariant, glassVariants } from '@repo/theme';
import { type HTMLMotionProps, m, useReducedMotion } from 'framer-motion';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '../lib/utils';

export interface GlassCardProps extends HTMLMotionProps<'div'> {
  children: React.ReactNode;
  className?: string;
  hover?: boolean;
  onClick?: () => void;
  accent?: 'green' | 'blue' | 'red' | 'cyan' | 'indigo' | 'violet' | 'alert' | 'charcoal' | 'none';
  variant?: 'default' | 'window' | 'spotlight' | 'glowborder' | 'liquid';
  glassIntensity?: GlassVariant;
  title?: string;
  padding?: boolean;

  // Spotlight variant props
  spotlightColor?: string;

  // GlowBorder variant props
  animationDuration?: number;
  gradientColors?: string[];
  colorPreset?: 'nature' | 'ocean' | 'sunset' | 'aurora' | 'custom';
  paused?: boolean;
  blur?: boolean;
  backgroundOpacity?: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// Liquid Glass Refraction Math Helpers (adapted from vaso & liquid-glass-react)
// ─────────────────────────────────────────────────────────────────────────────

function smoothStep(a: number, b: number, t: number): number {
  t = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function getLength(x: number, y: number): number {
  return Math.sqrt(x * x + y * y);
}

function roundedRectSDF(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): number {
  const absWidth = Math.abs(width);
  const absHeight = Math.abs(height);
  const absRadius = Math.abs(radius);

  const qx = Math.abs(x) - absWidth + absRadius;
  const qy = Math.abs(y) - absHeight + absRadius;
  return Math.min(Math.max(qx, qy), 0) + getLength(Math.max(qx, 0), Math.max(qy, 0)) - absRadius;
}

function createDisplacementFragment(
  uv: { x: number; y: number },
  intensity: number,
  depth: number,
  shapeWidth: number,
  shapeHeight: number,
  roundness: number
) {
  const ix = uv.x - 0.5;
  const iy = uv.y - 0.5;

  const distanceToEdge = roundedRectSDF(ix, iy, shapeWidth, shapeHeight, roundness);
  const displacement = smoothStep(0.8, 0, distanceToEdge - Math.abs(intensity));
  const scaled = smoothStep(0, 1, displacement);

  const depthReverse = depth < 0;
  const intensityReverse = intensity < 0;
  const widthReverse = shapeWidth < 0;
  const heightReverse = shapeHeight < 0;

  let effectMultiplier = scaled;

  if (depthReverse || intensityReverse) {
    effectMultiplier = 1 - scaled * 0.7;
  }

  const finalX = widthReverse ? ix * (2 - effectMultiplier) + 0.5 : ix * effectMultiplier + 0.5;
  const finalY = heightReverse ? iy * (2 - effectMultiplier) + 0.5 : iy * effectMultiplier + 0.5;

  return {
    x: finalX,
    y: finalY,
  };
}

const generateDisplacementData = (
  width: number,
  height: number,
  intensity = 0.15,
  shapeWidth = 0.35,
  shapeHeight = 0.35,
  depth = 1.2,
  roundness = 0.1
) => {
  const w = Math.floor(width);
  const h = Math.floor(height);
  const data = new Uint8ClampedArray(w * h * 4);
  const rawValues: number[] = [];

  let maxScale = 0;

  for (let i = 0; i < data.length; i += 4) {
    const x = (i / 4) % w;
    const y = Math.floor(i / 4 / w);
    const uv = { x: x / w, y: y / h };

    const pos = createDisplacementFragment(
      uv,
      intensity,
      depth,
      shapeWidth,
      shapeHeight,
      roundness
    );
    const dx = pos.x * w - x;
    const dy = pos.y * h - y;

    maxScale = Math.max(maxScale, Math.abs(dx), Math.abs(dy));
    rawValues.push(dx, dy);
  }

  maxScale *= 0.5; // Normalize factor
  if (maxScale === 0) maxScale = 1;

  let index = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = (rawValues[index++] ?? 0) / maxScale + 0.5;
    const g = (rawValues[index++] ?? 0) / maxScale + 0.5;
    data[i] = r * 255;
    data[i + 1] = g * 255;
    data[i + 2] = 0;
    data[i + 3] = 255;
  }

  return { data, maxScale };
};

const ACCENT_COLORS = {
  green: 'hover:border-[var(--accent-green)]/40 hover:shadow-panel-hover',
  blue: 'hover:border-[var(--accent-blue)]/40 hover:shadow-panel-hover',
  red: 'hover:border-[var(--accent-red)]/40 hover:shadow-panel-hover',
  cyan: 'hover:border-[var(--accent-blue)]/40 hover:shadow-panel-hover',
  indigo: 'hover:border-[var(--accent-blue)]/40 hover:shadow-panel-hover',
  violet: 'hover:border-[var(--accent-blue)]/40 hover:shadow-panel-hover',
  alert: 'hover:border-[var(--accent-red)]/40 hover:shadow-panel-hover',
  charcoal: 'hover:border-accent-charcoal/40 hover:shadow-panel-hover',
  none: 'hover:border-black/[0.12] hover:shadow-panel-hover',
};

const colorPresets: Record<string, string[]> = {
  nature: [
    '#669900',
    '#88bb22',
    '#99cc33',
    '#aaddaa',
    '#ccee66',
    '#006699',
    '#228888',
    '#3399cc',
    '#55aacc',
    '#669900',
  ],
  ocean: [
    '#006699',
    '#1177aa',
    '#2288bb',
    '#3399cc',
    '#44aadd',
    '#55bbee',
    '#66ccff',
    '#44bbee',
    '#2299cc',
    '#006699',
  ],
  sunset: [
    '#ff6600',
    '#ff7711',
    '#ff8822',
    '#ff9900',
    '#ffaa22',
    '#ffbb44',
    '#ffcc00',
    '#ff9933',
    '#ff7722',
    '#ff6600',
  ],
  aurora: [
    '#00ff87',
    '#22ffaa',
    '#44ffcc',
    '#60efff',
    '#88ddff',
    '#10b981',
    '#34d399',
    '#06b6d4',
    '#d4af37',
    '#00ff87',
  ],
  custom: [
    'var(--accent-blue)',
    'var(--accent-blue)',
    'var(--accent-blue)',
    'var(--accent-blue)',
    'var(--accent-blue)',
    'var(--accent-blue)',
    'var(--accent-blue)',
    'var(--accent-blue)',
    'var(--accent-blue)',
    'var(--accent-blue)',
  ],
};

function MacTrafficLights() {
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <span className="h-3 w-3 rounded-full border border-black/[0.06] bg-[var(--mac-close)] opacity-70 transition-opacity group-hover/window:opacity-100" />
      <span className="h-3 w-3 rounded-full border border-black/[0.06] bg-[var(--mac-minimize)] opacity-70 transition-opacity group-hover/window:opacity-100" />
      <span className="h-3 w-3 rounded-full border border-black/[0.06] bg-[var(--mac-zoom)] opacity-70 transition-opacity group-hover/window:opacity-100" />
    </div>
  );
}

const NEUTRAL_SURFACE_OVERRIDES = new Set([
  'bg-[var(--bg-primary)]',
  'bg-[var(--vibrancy-surface)]',
  'bg-[var(--bg-secondary)]',
  'bg-[var(--bg-secondary)]/40',
  'bg-white',
  'bg-white/95',
  'bg-white/90',
  'bg-white/85',
  'bg-white/80',
  'bg-white/75',
  'bg-white/70',
  'bg-white/60',
  'bg-arch-surface-base/95',
  'border-[var(--border-default)]',
  'border-[var(--border-subtle)]',
  'border-black/[0.06]',
  'border-black/[0.08]',
  'border-black/10',
  'border-arch-border-subtle',
  'border-slate-200/90',
]);

function normalizeGlassPanelClassName(rawClassName?: string): string | undefined {
  if (!rawClassName) return rawClassName;
  if (rawClassName.includes('!bg-none') || rawClassName.includes('!bg-white')) {
    return rawClassName;
  }
  const filteredTokens = rawClassName
    .split(/\s+/)
    .filter((token) => token.length > 0 && !NEUTRAL_SURFACE_OVERRIDES.has(token));
  return filteredTokens.join(' ');
}

export function GlassCard({
  ref,
  children,
  className,
  hover = true,
  onClick,
  accent = 'blue',
  variant = 'default',
  glassIntensity,
  title,
  padding = true,

  // Spotlight
  spotlightColor = 'rgba(62, 207, 142, 0.1)',

  // GlowBorder
  animationDuration = 4,
  gradientColors,
  colorPreset = 'custom',
  paused = false,
  blur = true,
  backgroundOpacity,

  // Accessibility overrides (extracted so defaults apply when not provided by caller)
  tabIndex: tabIndexProp,
  role: roleProp,
  onKeyDown: onKeyDownProp,

  ...props
}: GlassCardProps) {
  const isWindow = variant === 'window';
  const isSpotlight = variant === 'spotlight';
  const isGlowBorder = variant === 'glowborder';
  const isLiquid = variant === 'liquid';

  // Standardize transparency globally
  const globalBackgroundOpacity = backgroundOpacity ?? 0.08;

  const intensityTokens = glassIntensity ? glassVariants[glassIntensity] : null;

  const prefersReduced = useReducedMotion();
  const [isTouch, setIsTouch] = useState(false);
  const [hoverCount, setHoverCount] = useState(0);

  useEffect(() => {
    setIsTouch(
      typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0)
    );
  }, []);

  // Spotlight mouse tracking using native CSS vars to avoid heavy react/framer updates
  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!isSpotlight || prefersReduced || isTouch) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      e.currentTarget.style.setProperty('--mouse-x', `${x}px`);
      e.currentTarget.style.setProperty('--mouse-y', `${y}px`);
    },
    [isSpotlight, prefersReduced, isTouch]
  );

  // GlowBorder colors setup
  const glowColors =
    gradientColors ?? (colorPresets[colorPreset] as string[]) ?? colorPresets.custom;

  // Let's determine if glow animation should be paused
  const isGlowPaused = paused || prefersReduced;

  // ─────────────────────────────────────────────────────────────────────────
  // Liquid Glass Refraction Engine setup
  // ─────────────────────────────────────────────────────────────────────────
  const filterId = React.useId();
  const localRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const feImageRef = useRef<SVGFEImageElement>(null);
  const feDisplacementMapRef = useRef<SVGFEDisplacementMapElement>(null);

  const [size, setSize] = useState({ width: 0, height: 0 });

  useEffect(() => {
    if (!isLiquid) return;
    const target = localRef.current;
    if (!target) return;

    if (typeof ResizeObserver === 'undefined') {
      // Safely fallback for JSDOM/Node test environments
      setSize({ width: 300, height: 200 });
      return;
    }

    // AGENT-TRACE: coalesce ResizeObserver bursts with a rAF so the displacement
    // map regenerates at most once per frame (a drag-resize fires dozens of
    // callbacks per second). The change-guard also skips re-renders when the
    // size is unchanged, which would otherwise re-run the displacement effect.
    let rafId = 0;
    let pending: { width: number; height: number } | null = null;

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const width = entry.borderBoxSize?.[0]?.inlineSize ?? entry.contentRect.width;
        const height = entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
        pending = { width, height };
      }
      if (!rafId) {
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          if (pending) {
            const next = pending;
            setSize((prev) =>
              prev.width === next.width && prev.height === next.height ? prev : next
            );
            pending = null;
          }
        });
      }
    });

    observer.observe(target);
    return () => {
      observer.disconnect();
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [isLiquid]);

  useEffect(() => {
    if (!isLiquid || size.width === 0 || size.height === 0) return;

    const canvas = canvasRef.current;
    const feImage = feImageRef.current;
    const feDisplacementMap = feDisplacementMapRef.current;
    if (!canvas || !feImage || !feDisplacementMap) return;

    const finalWidth = size.width;
    const finalHeight = size.height;
    // AGENT-TRACE: cap the displacement canvas so per-pixel SDF generation is
    // bounded regardless of card size — a full-width hero would otherwise
    // build a ~900px canvas. 512px is plenty for the soft refraction border.
    const MAX_CANVAS_DIM = 512;
    const canvasDPI = Math.min(0.75, MAX_CANVAS_DIM / Math.max(finalWidth, finalHeight));
    const canvasWidth = Math.max(1, Math.floor(finalWidth * canvasDPI));
    const canvasHeight = Math.max(1, Math.floor(finalHeight * canvasDPI));

    canvas.width = canvasWidth;
    canvas.height = canvasHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    try {
      // Calculate normalized SDF shape dimensions to position the refraction border precisely at the edges
      const borderWidth = 12; // width of the edge refraction band in pixels
      const sw = Math.max(0.01, 0.5 - borderWidth / finalWidth);
      const sh = Math.max(0.01, 0.5 - borderWidth / finalHeight);

      // Compute roundness relative to sizes (matching border-radius: 16px)
      const roundness = Math.min(sw, sh, 16 / Math.min(finalWidth, finalHeight));

      const { data, maxScale } = generateDisplacementData(
        canvasWidth,
        canvasHeight,
        0.15, // intensity
        sw,
        sh,
        1.2, // depth
        roundness
      );

      if (data.length >= 4 && typeof ImageData !== 'undefined') {
        const imageData = new ImageData(data, canvasWidth, canvasHeight);
        ctx.putImageData(imageData, 0, 0);

        canvas.toBlob((blob) => {
          if (!blob) return;
          const url = URL.createObjectURL(blob);
          const prevUrl = feImage.getAttributeNS('http://www.w3.org/1999/xlink', 'href');
          if (prevUrl?.startsWith('blob:')) {
            URL.revokeObjectURL(prevUrl);
          }
          feImage.setAttributeNS('http://www.w3.org/1999/xlink', 'href', url);
        }, 'image/png');

        feImage.setAttribute('width', `${finalWidth}`);
        feImage.setAttribute('height', `${finalHeight}`);

        const finalScale = Math.max(0, (maxScale * 1.2) / canvasDPI);
        feDisplacementMap.setAttribute('scale', finalScale.toString());
        feDisplacementMap.parentElement?.setAttribute('width', `${finalWidth}`);
        feDisplacementMap.parentElement?.setAttribute('height', `${finalHeight}`);
      }
    } catch (err) {
      console.error('Error generating liquid glass displacement:', err);
    }
  }, [isLiquid, size]);

  const backdropStyle = isLiquid
    ? {
        WebkitBackdropFilter: `url(#${filterId})${blur ? ' blur(24px)' : ''} saturate(160%) contrast(110%)`,
        backdropFilter: `url(#${filterId})${blur ? ' blur(24px)' : ''} saturate(160%) contrast(110%)`,
      }
    : undefined;

  return (
    <m.div
      ref={(node) => {
        localRef.current = node;
        if (typeof ref === 'function') {
          ref(node);
        } else if (ref) {
          (ref as React.MutableRefObject<HTMLDivElement | null>).current = node;
        }
      }}
      tabIndex={tabIndexProp ?? (hover && onClick ? 0 : undefined)}
      role={roleProp ?? (onClick ? 'button' : undefined)}
      onClick={onClick}
      onKeyDown={(e: React.KeyboardEvent<HTMLDivElement>) => {
        if (onClick && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onClick();
        }
        onKeyDownProp?.(e);
      }}
      onMouseMove={isSpotlight ? handleMouseMove : undefined}
      onMouseEnter={(e) => {
        if (hover && isLiquid && !prefersReduced) {
          setHoverCount((prev) => prev + 1);
        }
        if (props.onMouseEnter) {
          props.onMouseEnter(e);
        }
      }}
      className={cn(
        // Base classes
        'relative isolate overflow-hidden',
        'liquid-glass-light border border-white/20 shadow-panel',
        'group gold-steel-border gold-steel-border-slim rounded-card',
        hover && 'liquid-glass-interactive',

        // CSS based animations to unblock main thread
        hover &&
          !prefersReduced &&
          !isLiquid &&
          'transition-[transform,box-shadow,border-color] duration-200 ease-out hover:-translate-y-0.5 active:scale-[0.985]',

        // Accent colors for hover
        hover && ACCENT_COLORS[accent],

        // Hover focus rings
        hover &&
          onClick &&
          'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-blue)]',
        padding && 'p-6',
        normalizeGlassPanelClassName(className)
      )}
      style={
        {
          ...(intensityTokens
            ? {
                backdropFilter: `blur(${intensityTokens.blur})`,
                WebkitBackdropFilter: `blur(${intensityTokens.blur})`,
                backgroundColor: `rgba(255, 255, 255, ${intensityTokens.opacity})`,
              }
            : {}),
          ...(variant === 'glowborder'
            ? {
                '--glow-animation-duration': `${animationDuration}s`,
              }
            : {}),
          ...props.style,
        } as React.CSSProperties
      }
      {...props}
    >
      {/* GlowBorder outer background spinner */}
      {isGlowBorder && (
        <div
          className={cn(
            'absolute inset-[-2px] -z-10 rounded-[inherit]',
            !isGlowPaused && 'animate-[glow-spin_var(--glow-animation-duration)_linear_infinite]'
          )}
          style={{
            background: `conic-gradient(from 0deg, ${glowColors.join(', ')})`,
            filter: 'blur(8px)',
            opacity: 0.7,
          }}
        />
      )}

      {/* GlowBorder inner mask to simulate border */}
      {isGlowBorder && (
        <div className="absolute inset-[1px] -z-[5] rounded-[inherit] bg-white/75 backdrop-blur-2xl" />
      )}

      {/* macOS window title bar */}
      {isWindow && (
        <div className="flex items-center gap-3 border-white/20 border-b bg-white/10 px-4 py-2.5 backdrop-blur-md">
          <MacTrafficLights />
          {title && (
            <span className="flex-1 select-none pr-14 text-center font-medium text-[13px] text-[var(--text-secondary)]">
              {title}
            </span>
          )}
        </div>
      )}

      {/* Spotlight dynamic mouse overlay */}
      {isSpotlight && !prefersReduced && !isTouch && (
        <div
          className="pointer-events-none absolute -inset-px rounded-[inherit] opacity-0 transition duration-300 group-hover:opacity-100"
          style={{
            background: `radial-gradient(400px circle at var(--mouse-x, 0px) var(--mouse-y, 0px), ${spotlightColor}, transparent 80%)`,
          }}
        />
      )}

      {/* Dynamic border highlight facing light source on hover */}
      {hover && (variant === 'default' || variant === 'window') && (
        <div className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-500 group-hover/window:opacity-100">
          <div
            className="absolute inset-0 rounded-[inherit]"
            style={{
              background:
                'linear-gradient(135deg, rgba(255,255,255,0.5) 0%, transparent 40%, transparent 60%, rgba(210,210,215,0.2) 100%)',
            }}
          />
        </div>
      )}

      {/* Liquid Glass Background Layer (separate from content wrapper to prevent font blurring issues) */}
      {isLiquid && (
        <>
          <div
            className="liquid-glass-pane-rounded pointer-events-none absolute inset-0 -z-10 rounded-[inherit]"
            style={{
              ...backdropStyle,
              backgroundImage: `linear-gradient(135deg, rgba(255, 255, 255, ${globalBackgroundOpacity * 1.5}) 0%, rgba(255, 255, 255, ${globalBackgroundOpacity}) 100%), linear-gradient(135deg, rgba(255, 255, 255, 0.45) 0%, rgba(240, 240, 240, 0.1) 50%, rgba(255, 255, 255, 0.2) 100%)`,
            }}
          />
          <svg
            width="0"
            height="0"
            className="pointer-events-none absolute overflow-hidden"
            aria-hidden="true"
          >
            <defs>
              <filter
                id={filterId}
                filterUnits="userSpaceOnUse"
                colorInterpolationFilters="sRGB"
                x="-10%"
                y="-10%"
                width="120%"
                height="120%"
              >
                <feImage ref={feImageRef} id={`${filterId}_map`} />
                <feDisplacementMap
                  ref={feDisplacementMapRef}
                  in="SourceGraphic"
                  in2={`${filterId}_map`}
                  xChannelSelector="R"
                  yChannelSelector="G"
                  result="displaced"
                />

                {/* Chromatic aberration / dispersion (using offset-isolation-recombine additive blending) */}
                <feOffset dx="1.5" dy="1.5" in="displaced" result="redShift" />
                <feOffset dx="0" dy="0" in="displaced" result="greenCenter" />
                <feOffset dx="-1.5" dy="-1.5" in="displaced" result="blueShift" />
                <feColorMatrix
                  in="redShift"
                  type="matrix"
                  values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
                  result="redOnly"
                />
                <feColorMatrix
                  in="greenCenter"
                  type="matrix"
                  values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
                  result="greenOnly"
                />
                <feColorMatrix
                  in="blueShift"
                  type="matrix"
                  values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
                  result="blueOnly"
                />
                <feComposite in="redOnly" in2="greenOnly" operator="lighter" result="redGreen" />
                <feComposite in="redGreen" in2="blueOnly" operator="lighter" />
              </filter>
            </defs>
          </svg>
          <canvas ref={canvasRef} className="pointer-events-none hidden" />
        </>
      )}

      {/* Liquid Glass Specular Sheen Sweep Layer */}
      {isLiquid && (
        <div
          className="pointer-events-none absolute inset-0 z-[5] overflow-hidden rounded-[inherit]"
          aria-hidden="true"
        >
          <div
            key={hoverCount}
            className="liquid-sheen-sweep absolute inset-0 will-change-transform"
            style={{
              background:
                'linear-gradient(110deg, transparent 35%, rgba(255, 255, 255, 0.4) 45%, rgba(255, 255, 255, 0.7) 50%, rgba(255, 255, 255, 0.4) 55%, transparent 65%)',
              mixBlendMode: 'screen',
              pointerEvents: 'none',
              animationName: 'liquid-sheen-sweep-mount',
              animationDuration: hoverCount > 0 ? '1.4s' : '1.6s',
              animationDelay: hoverCount > 0 ? '0s' : '0.2s',
              animationTimingFunction: 'cubic-bezier(0.25, 1, 0.5, 1)',
              animationFillMode: 'forwards',
            }}
          />
        </div>
      )}

      {/* Content wrapper */}
      <div
        className={cn('relative z-10 h-full w-full', (isWindow || isLiquid) && padding && 'p-6')}
      >
        {children}
      </div>
    </m.div>
  );
}
