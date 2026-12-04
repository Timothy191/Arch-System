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

import { Activity, AlertTriangle, Power, Wrench } from 'lucide-react';
import Link from 'next/link';
import { memo } from 'react';
import { cn } from '../lib/utils';
import { HeroTelemetryGraph } from './HeroTelemetryGraph';
import type { Panel } from './hero-types';
import { ARCH_LOGO_VIEWBOX, ArchLogoBadge } from './Logo';

const ARCH_GRAPH_NODE_PATH =
  'M86.31 0 55.25 31.05 0 86.31l55.25 55.25L86.31 172.61l31.05-31.05L172.61 86.31 117.36 31.05 86.31 0Zm0 31.05 25.19 25.2-25.19 25.19L61.12 56.25 86.31 31.05ZM31.05 86.31l25.2-25.19 25.19 25.19-25.19 25.2-25.2-25.2Zm55.26 55.26-25.19-25.2 25.19-25.19 25.19 25.19-25.19 25.2Z';

export const SystemGoldenSeparator = memo(function SystemGoldenSeparator({
  testId,
  className,
}: {
  testId?: string;
  className?: string;
}) {
  return (
    <div
      data-testid={testId}
      aria-hidden="true"
      className={cn('flex w-full items-center justify-center gap-2', className)}
    >
      <span className="h-[1.5px] flex-1 rounded-full bg-gradient-to-r from-transparent via-accent-gold/55 to-accent-gold motion-safe:animate-pulse" />
      <span className="h-1.5 w-1.5 rotate-45 rounded-[1px] border border-accent-gold/80 bg-accent-gold/35" />
      <span className="gold-steel-border gold-steel-border-slim flex h-5 w-5 items-center justify-center rounded-full border border-accent-gold/45 bg-white/90 text-accent-gold shadow-2xs">
        <svg viewBox={ARCH_LOGO_VIEWBOX} className="h-3 w-3 fill-current motion-safe:animate-pulse">
          <path d={ARCH_GRAPH_NODE_PATH} />
        </svg>
      </span>
      <span className="h-1.5 w-1.5 rotate-45 rounded-[1px] border border-accent-gold/80 bg-accent-gold/35" />
      <span className="h-[1.5px] flex-1 rounded-full bg-gradient-to-l from-transparent via-accent-gold/55 to-accent-gold motion-safe:animate-pulse" />
    </div>
  );
});

export interface HeroCardContentProps {
  panel: Panel;
  idx: number;
  isActive: boolean;
  isNext?: boolean;
  failedImages: Set<string>;
  onImageError: (src: string) => void;
  incidentCount: number;
  breakdownCount: number;
  offlineMachineCount: number;
}

const HERO_CTA_BASE_CLASS = cn(
  'gold-steel-border gold-steel-border-slim inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs',
  'hover:shadow-diffusion-sm transition-all duration-200 hover:-translate-y-0.5',
  'focus-visible:ring-accent-gold focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:outline-none',
  'active:translate-y-0 active:scale-95'
);

const HERO_LEFT_COLUMN_CLASS = cn(
  'liquid-glass-light relative z-20 order-2 flex min-h-0 w-full flex-1 flex-col justify-between gap-2.5',
  'shadow-window rounded-b-2xl border border-white/20 p-4 sm:p-5',
  'md:order-1 md:h-full md:w-[45%] md:rounded-l-2xl md:rounded-r-none lg:w-[42%] lg:p-6'
);

const HERO_MEDIA_COLUMN_CLASS = cn(
  'group/img relative z-10 order-1 aspect-video max-h-[210px] w-full shrink-0 overflow-hidden rounded-t-2xl',
  'sm:max-h-[235px] md:order-2 md:aspect-auto md:h-full md:max-h-none md:w-[55%]',
  'md:rounded-t-none md:rounded-r-2xl lg:w-[58%]'
);

export const HeroCardContent = memo(function HeroCardContent({
  panel,
  idx,
  isActive,
  isNext = false,
  failedImages,
  onImageError,
  incidentCount,
  breakdownCount,
  offlineMachineCount,
}: HeroCardContentProps) {
  const hasUrgentTelemetry = incidentCount > 0 || breakdownCount > 0 || offlineMachineCount > 0;
  const isViewLogs = panel.primary.label.toLowerCase().includes('log');
  const primaryBtnClass = isViewLogs
    ? 'border-amber-500/30 bg-amber-400 font-semibold text-stone-950 shadow-xs hover:bg-amber-300'
    : 'border-black/[0.08] bg-[var(--accent-gold)] font-semibold text-stone-950 shadow-xs hover:bg-[var(--accent-gold-hover)]';

  return (
    <div className="relative z-10 flex h-full w-full flex-col md:flex-row">
      <div className={HERO_LEFT_COLUMN_CLASS}>
        <div>
          {hasUrgentTelemetry && (
            <div
              role="status"
              aria-label="Operational alerts"
              className="mb-3 flex flex-wrap items-center gap-1.5 font-mono text-[11px] tabular-nums"
            >
              {incidentCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md border border-accent-red/20 bg-accent-red/10 px-2 py-0.5 font-semibold text-accent-red">
                  <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {incidentCount} Open
                </span>
              )}
              {breakdownCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md border border-accent-amber/30 bg-accent-amber/15 px-2 py-0.5 font-semibold text-amber-900">
                  <Wrench className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {breakdownCount} Breakdown
                </span>
              )}
              {offlineMachineCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md border border-black/[0.08] bg-black/[0.04] px-2 py-0.5 font-semibold text-[var(--text-secondary)]">
                  <Power className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {offlineMachineCount} Offline
                </span>
              )}
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <ArchLogoBadge
                size="sm"
                testId={`hero-dept-icon-${panel.name}`}
                className="border-accent-gold/40 bg-accent-gold/10 shadow-2xs"
              />
              <h2 className="pr-4 font-anurati font-bold text-[var(--text-heading)] text-lg leading-tight tracking-[0.04em] sm:text-xl lg:text-2xl">
                {panel.title}
              </h2>
            </div>
            <div className="relative space-y-2">
              <p
                className="line-clamp-2 min-h-[2.5rem] max-w-[95%] font-medium text-[var(--text-body)] text-xs leading-relaxed tracking-[0.01em] sm:text-sm"
                data-testid={`hero-subtitle-${panel.name}`}
              >
                {panel.description}
              </p>
              <SystemGoldenSeparator
                testId={`hero-header-separator-${panel.name}`}
                className="relative z-10"
              />
            </div>
          </div>

          <div
            className={cn(
              'mt-4 flex flex-wrap items-center gap-2',
              !isActive && 'pointer-events-none opacity-60'
            )}
          >
            <Link
              href={panel.primary.href}
              data-cta="primary-hero"
              className={cn(HERO_CTA_BASE_CLASS, primaryBtnClass)}
              tabIndex={isActive ? 0 : -1}
              aria-disabled={!isActive || undefined}
            >
              {panel.primary.icon}
              {panel.primary.label}
            </Link>
            {panel.secondary && (
              <Link
                href={panel.secondary.href}
                data-cta="secondary-hero"
                className={cn(
                  HERO_CTA_BASE_CLASS,
                  'border-black/10 bg-white/80 font-medium text-[var(--text-heading)] hover:border-accent-gold/45 hover:bg-white'
                )}
                tabIndex={isActive ? 0 : -1}
                aria-disabled={!isActive || undefined}
              >
                {panel.secondary.icon}
                {panel.secondary.label}
              </Link>
            )}
          </div>
        </div>

        <HeroTelemetryGraph panel={panel} />
      </div>

      <div className={HERO_MEDIA_COLUMN_CLASS}>
        <div className="pointer-events-none absolute inset-y-0 left-0 z-10 hidden w-16 bg-gradient-to-r from-white/20 to-transparent md:block" />
        {(() => {
          const posterSrc = failedImages.has(panel.image)
            ? '/images/departments/overview.webp'
            : panel.image || '/images/departments/overview.webp';
          const rawVideoSrc =
            panel.video ||
            (panel.image
              ? panel.image.replace(/\.(jpg|jpeg|png|webp)$/i, '.mp4')
              : '/images/departments/overview.mp4');
          const resolvedVideoSrc = failedImages.has(rawVideoSrc)
            ? '/images/departments/overview.mp4'
            : rawVideoSrc;

          return (
            <>
              {isActive && <link rel="preload" as="image" href={posterSrc} fetchPriority="high" />}
              {!isActive && isNext && (
                <link rel="preload" as="image" href={posterSrc} fetchPriority="low" />
              )}
              {isActive ? (
                <video
                  key={resolvedVideoSrc}
                  src={resolvedVideoSrc}
                  poster={posterSrc}
                  aria-label={`${panel.title} visual`}
                  data-testid={`hero-video-${panel.name}`}
                  autoPlay
                  loop
                  muted
                  playsInline
                  preload="metadata"
                  className="h-full w-full object-cover object-center transition-transform duration-700 ease-out group-hover/img:scale-105"
                  onError={() => {
                    if (!failedImages.has(rawVideoSrc)) {
                      onImageError(rawVideoSrc);
                    }
                  }}
                />
              ) : (
                <img
                  src={posterSrc}
                  alt={`${panel.title} visual`}
                  data-testid={`hero-poster-${panel.name}`}
                  width={640}
                  height={360}
                  loading="lazy"
                  decoding="async"
                  fetchPriority={isNext ? 'low' : 'auto'}
                  className="h-full w-full object-cover object-center"
                  onError={() => {
                    if (panel.image && !failedImages.has(panel.image)) {
                      onImageError(panel.image);
                    }
                  }}
                />
              )}
            </>
          );
        })()}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-black/25" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-3 z-20 rounded-xl border border-white/20 ring-1 ring-white/10 ring-inset"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 z-20 h-px bg-gradient-to-r from-transparent via-white/70 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 z-20 w-1/3 -translate-x-[220%] skew-x-[-12deg] bg-gradient-to-r from-transparent via-white/25 to-transparent transition-transform duration-700 ease-out group-hover/img:translate-x-[360%]"
        />

        {isActive && (
          <div className="pointer-events-none absolute top-4 left-4 z-20 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/60 px-2.5 py-1 font-mono text-[10px] text-white shadow-sm backdrop-blur-md">
            <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
            </span>
            <span className="font-bold tracking-wider">LIVE FEED</span>
          </div>
        )}

        <div className="pointer-events-none absolute top-4 right-4 z-20 flex flex-col items-end gap-1.5">
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/60 px-2.5 py-1 text-xs shadow-sm backdrop-blur-md">
            <Activity className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span className="font-medium font-mono text-[10px] text-white/70 uppercase tracking-wider">
              {panel.stats?.label ?? 'Metric'}:
            </span>
            <span className="font-bold font-mono text-white tabular-nums">
              {panel.stats?.value ?? 'Unavailable'}
            </span>
          </div>
        </div>

        <div className="pointer-events-none absolute right-4 bottom-4 z-20 flex items-center gap-1.5">
          <span className="inline-flex items-center rounded-full border border-white/15 bg-black/60 px-2.5 py-1 font-mono font-semibold text-[10px] text-white/95 shadow-sm backdrop-blur-md">
            {panel.name.toUpperCase()}
          </span>
          <span className="rounded border border-white/10 bg-black/50 px-1.5 py-0.5 font-mono text-[9px] text-white/70 tabular-nums backdrop-blur-sm">
            SLIDE {String(idx + 1).padStart(2, '0')}
          </span>
        </div>
      </div>
    </div>
  );
});
