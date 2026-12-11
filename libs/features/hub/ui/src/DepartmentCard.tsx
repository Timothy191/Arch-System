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

import type { Department } from '@repo/departments/data-access';
import { ARCH_LOGO_PATH, ARCH_LOGO_VIEWBOX, Logo } from '@repo/ui/Logo';
import { cn } from '@repo/ui/lib/utils';
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  Briefcase,
  ClipboardCheck,
  Database,
  Drill,
  Factory,
  Loader2,
  type LucideIcon,
  Monitor,
  Package,
  Presentation,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
// eslint-disable-next-line no-redeclare
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { memo, useEffect, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Sparkline } from './Sparkline';
import { buildTrendSummary, isTimeSeriesTrend, type TrendDirection } from './trend-format';

/**
 * Normalise a department display name to Title Case for panel headers.
 *
 * Data sources (static seed + Supabase `display_name`) are inconsistent: some
 * arrive as `ADMINISTRATION`, some as `administration`, some already as
 * `Administration`. The feedback asks for "capital letter when starting, then
 * lowercase" (e.g. `ADMINISTRATOR` -> `Administration`). Names that already
 * contain a lowercase letter are left untouched so mixed-case acronyms such as
 * `SCADA Control Room` and `Plant & Processing` keep their intended casing.
 */
export function toTitleCase(value: string): string {
  if (!value || /[a-z]/.test(value)) return value;
  return value.toLowerCase().replace(/\b\w/g, (char) => char.toUpperCase());
}

const TELEMETRY_PANEL_CLASS =
  'rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 shadow-2xs';
const TELEMETRY_CAPTION_CLASS =
  'font-bold font-mono text-[10.5px] text-slate-700 uppercase leading-4 tracking-wider';
const TELEMETRY_FOOTER_CLASS =
  'mt-1 flex items-center justify-between gap-2 font-mono text-[10.5px] text-slate-600 tabular-nums leading-4';

const DELTA_BADGE_TONE: Record<TrendDirection, string> = {
  up: 'border-accent-green/25 bg-accent-green/10 text-accent-green',
  down: 'border-accent-red/25 bg-accent-red/10 text-accent-red',
  flat: 'border-slate-300/70 bg-slate-100/80 text-slate-600',
};

// AGENT-TRACE: Telemetry panel shows a real time series as an area sparkline with a
// dashed start baseline, high/low markers and an explicit Low/High/Now scale. Short
// heterogeneous counter arrays (live overlays) render as an honest "live snapshot" note
// instead of a fabricated trend line with a meaningless percentage.
function DepartmentTelemetryPanel({
  departmentName,
  displayName,
  trend,
}: {
  readonly departmentName: string;
  readonly displayName: string;
  readonly trend: number[];
}) {
  if (!isTimeSeriesTrend(trend)) {
    return (
      <div
        data-testid={`dept-telemetry-snapshot-${departmentName}`}
        className={cn(TELEMETRY_PANEL_CLASS, 'flex items-center gap-1.5')}
      >
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent-gold" aria-hidden="true" />
        <span className={TELEMETRY_CAPTION_CLASS}>Live snapshot</span>
        <span className="ml-auto text-[11px] text-slate-600 leading-4">24H history pending</span>
      </div>
    );
  }

  const summary = buildTrendSummary(trend, toTitleCase(displayName));
  return (
    <div data-testid={`dept-telemetry-graph-${departmentName}`} className={TELEMETRY_PANEL_CLASS}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent-green" aria-hidden="true" />
          <span className={TELEMETRY_CAPTION_CLASS}>24H Trend</span>
        </div>
        <span
          data-testid={`dept-trend-delta-${departmentName}`}
          aria-hidden="true"
          className={cn(
            'rounded-full border px-1.5 py-px font-bold font-mono text-[10.5px] tabular-nums leading-4',
            DELTA_BADGE_TONE[summary.direction]
          )}
        >
          {summary.deltaLabel}
        </span>
      </div>
      <Sparkline
        data={trend}
        width={220}
        height={40}
        strokeWidth={2}
        className="text-accent-gold"
        ariaLabel={summary.ariaLabel}
        isFluidWidth
      />
      <div className={TELEMETRY_FOOTER_CLASS} aria-hidden="true">
        <span>
          Low <span className="font-semibold text-slate-800">{summary.lowLabel}</span>
          {' · '}High <span className="font-semibold text-slate-800">{summary.highLabel}</span>
        </span>
        <span>
          Now <span className="font-bold text-slate-900">{summary.latestLabel}</span>
        </span>
      </div>
    </div>
  );
}

const DEPARTMENT_ICON_MAP: Record<string, LucideIcon> = {
  Wrench,
  ShieldCheck,
  Factory,
  Drill,
  Package,
  Monitor,
  Activity,
  Database,
  Briefcase,
  BarChart3,
  Presentation,
  ClipboardCheck,
};

function ArchBookmarkIcon({ isPinned, className }: { isPinned: boolean; className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={ARCH_LOGO_VIEWBOX}
      className={cn(
        'h-4 w-4 transition-all duration-200',
        isPinned
          ? 'scale-110 fill-current text-arch-accent-blue drop-shadow-[0_1px_4px_rgba(212,175,55,0.45)]'
          : 'fill-none text-arch-text-secondary group-hover/pin:text-arch-accent-blue',
        className
      )}
      aria-hidden="true"
      data-testid="arch-bookmark-icon"
    >
      <path
        d={ARCH_LOGO_PATH}
        fillRule="evenodd"
        stroke="currentColor"
        strokeWidth={isPinned ? 4 : 12}
        strokeLinejoin="round"
      />
    </svg>
  );
}

const GOLD_BADGE_CONFIG = {
  bg: 'border-accent-gold/45 bg-white/95 text-accent-gold shadow-sm',
  text: 'text-accent-gold',
  iconColor: 'text-accent-gold',
  ringColor: 'ring-accent-gold/35',
} as const;

const COLOR_MAP: Record<
  string,
  { bg: string; text: string; iconColor: string; ringColor: string }
> = {
  amber: GOLD_BADGE_CONFIG,
  emerald: GOLD_BADGE_CONFIG,
  blue: GOLD_BADGE_CONFIG,
  violet: GOLD_BADGE_CONFIG,
  red: GOLD_BADGE_CONFIG,
  orange: GOLD_BADGE_CONFIG,
  cyan: GOLD_BADGE_CONFIG,
  indigo: GOLD_BADGE_CONFIG,
};

export type CardBannerVariant = 'card-webp' | 'webp' | 'jpg' | 'fallback';

const DEPARTMENT_BANNER_BASE_PATH = '/images/departments';
const FALLBACK_BANNER_SRC = '/images/departments/overview.jpg';

const DEPARTMENT_BANNER_ALIASES: Record<string, string> = {
  executive: 'overview',
  office: 'overview',
  presentation: 'overview',
  'audit-equipment': 'overview',
  reports: 'control-room',
};

const BANNER_SUFFIX_BY_VARIANT: Record<Exclude<CardBannerVariant, 'fallback'>, string> = {
  'card-webp': '-card.webp',
  webp: '.webp',
  jpg: '.jpg',
};

const NEXT_BANNER_VARIANT: Record<CardBannerVariant, CardBannerVariant> = {
  'card-webp': 'webp',
  webp: 'jpg',
  jpg: 'fallback',
  fallback: 'fallback',
};

function resolveDepartmentBannerSrc(departmentName: string, variant: CardBannerVariant): string {
  if (variant === 'fallback') return FALLBACK_BANNER_SRC;
  const bannerSlug = DEPARTMENT_BANNER_ALIASES[departmentName] ?? departmentName;
  return `${DEPARTMENT_BANNER_BASE_PATH}/${bannerSlug}${BANNER_SUFFIX_BY_VARIANT[variant]}`;
}

interface DepartmentCardProps {
  department: Department;
  index: number;
  onPinnedChange?: (departmentName: string, pinned: boolean) => void;
  isPinned?: boolean;
}

function DepartmentCard({
  department,
  index: _index,
  onPinnedChange,
  isPinned: controlledIsPinned,
}: DepartmentCardProps) {
  const router = useRouter();
  const [isNavigating, startTransition] = useTransition();
  const [uncontrolledIsPinned, setUncontrolledIsPinned] = useState(false);
  const [bannerVariant, setBannerVariant] = useState<CardBannerVariant>('card-webp');

  const isPinned = controlledIsPinned ?? uncontrolledIsPinned;

  useEffect(() => {
    if (controlledIsPinned !== undefined || typeof window === 'undefined') return;
    const pinned = localStorage.getItem(`pinned_dept_${department.name}`);
    setUncontrolledIsPinned(pinned === 'true');
  }, [controlledIsPinned, department.name]);

  const togglePin = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const nextState = !isPinned;
    if (typeof window !== 'undefined') {
      localStorage.setItem(`pinned_dept_${department.name}`, String(nextState));
    }
    if (controlledIsPinned === undefined) {
      setUncontrolledIsPinned(nextState);
    }
    onPinnedChange?.(department.name, nextState);
    if (nextState) {
      toast.success(`Pinned ${department.displayName} to dashboard`);
    } else {
      toast.success(`Unpinned ${department.displayName}`);
    }
  };

  const config = COLOR_MAP[department.color] || GOLD_BADGE_CONFIG;
  const TitleDomainIcon = DEPARTMENT_ICON_MAP[department.icon];

  const route = department.route || `/${department.name}`;

  return (
    <div className={cn('h-full', department.gridSpan)}>
      <div
        className="uiverse-card gold-steel-border group interactive-element relative h-full w-full shadow-[0_12px_24px_-6px_rgba(0,0,0,0.08),0_8px_16px_-4px_rgba(0,0,0,0.04),0_0_0_1px_rgba(255,255,255,0.7)_inset,0_1px_2px_rgba(0,0,0,0.04)_inset] outline-none ring-1 ring-black/[0.06] hover:shadow-[0_20px_40px_-8px_rgba(0,0,0,0.16),0_12px_24px_-4px_rgba(0,0,0,0.08),0_0_0_1px_rgba(255,255,255,0.85)_inset,0_2px_4px_rgba(0,0,0,0.08)_inset] hover:ring-arch-accent-blue/35 motion-safe:transition-[transform,box-shadow] motion-safe:duration-200 motion-safe:ease-out motion-safe:hover:-translate-y-0.5"
        data-testid={`dept-card-${department.name}`}
      >
        {/* Navigation Loading Overlay */}
        {isNavigating && (
          <div
            className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 rounded-[20px] bg-arch-surface-primary/75 backdrop-blur-sm transition-all"
            data-testid={`dept-loading-${department.name}`}
            aria-live="polite"
            role="status"
          >
            <Loader2 className="h-6 w-6 animate-spin text-arch-accent-blue" aria-hidden="true" />
            <span className="font-medium text-[13px] text-arch-text-secondary leading-[18px]">
              Loading...
            </span>
          </div>
        )}

        {/* Stretched client-side Link with hover/focus prefetch + useTransition */}
        <Link
          href={route}
          prefetch={false}
          onMouseEnter={() => {
            router.prefetch(route);
          }}
          onFocus={() => {
            router.prefetch(route);
          }}
          onClick={(e) => {
            e.preventDefault();
            // Use useTransition for smoother navigation with loading state.
            startTransition(() => {
              router.push(route);
            });
          }}
          className="absolute inset-0 z-20 rounded-[20px] focus:outline-none focus-visible:ring-2 focus-visible:ring-arch-accent-blue"
          aria-label={`Open ${department.displayName} department`}
          data-testid={`dept-link-${department.name}`}
        />

        {/* Liquid glass overlay for 3D depth effect */}
        <div
          className="pointer-events-none absolute inset-0 z-0 rounded-[20px] bg-white/[0.03] opacity-0 backdrop-blur-sm motion-safe:transition-opacity motion-safe:duration-300 motion-safe:group-hover:opacity-100"
          aria-hidden="true"
          inert
        />

        {/* Banner area with photographic / terrain visual background */}
        <div
          className={cn(
            'uiverse-card-banner pointer-events-none relative z-10',
            `uiverse-card-banner-${department.name}`
          )}
        >
          {/* Real industrial terrain visual background with liquid glass gradient overlay */}
          <div className="absolute inset-0 z-0 overflow-hidden rounded-t-[18px]">
            <Image
              src={resolveDepartmentBannerSrc(department.name, bannerVariant)}
              alt=""
              aria-hidden="true"
              fill
              sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
              className="object-cover object-center opacity-90 transition-transform duration-500 ease-out group-hover:scale-[1.03]"
              onError={() => {
                setBannerVariant((previousVariant) => NEXT_BANNER_VARIANT[previousVariant]);
              }}
            />
            {/* Glass gradient overlay to ensure icon bubble contrast */}
            <div
              className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-b from-black/25 via-transparent to-black/35"
              aria-hidden="true"
            />
          </div>

          {/* Save/Pin Button */}
          <button
            type="button"
            onClick={togglePin}
            aria-pressed={isPinned}
            className={cn(
              'uiverse-card-pin gold-steel-border gold-steel-border-slim group/pin pointer-events-auto absolute top-2.5 right-2.5 z-30 border border-transparent hover:scale-110 active:scale-95',
              isPinned
                ? 'bg-white text-arch-accent-blue shadow-sm'
                : 'text-arch-text-secondary hover:bg-white/95 hover:text-arch-accent-blue'
            )}
            title={isPinned ? 'Unpin department' : 'Pin department'}
            aria-label={
              isPinned ? `Unpin ${department.displayName}` : `Pin ${department.displayName}`
            }
          >
            <ArchBookmarkIcon isPinned={isPinned} />
          </button>

          {/* Department Icon Bubble with high-contrast gold badge */}
          <div
            className={cn(
              'uiverse-card-icon-bubble gold-steel-border gold-steel-border-slim absolute -bottom-4 left-4 z-20 flex items-center justify-center rounded-full shadow-md ring-2 backdrop-blur-md',
              config.bg,
              config.ringColor
            )}
            style={{ width: '2rem', height: '2rem' }}
            aria-hidden="true"
          >
            <Logo
              variant="gold"
              className={cn(
                'h-5 w-5 shrink-0 drop-shadow-[0_1px_3px_rgba(212,175,55,0.4)]',
                config.iconColor
              )}
            />
          </div>
        </div>

        {/* Card Body */}
        <div className="uiverse-card-body pointer-events-none relative z-10">
          <div className="space-y-1">
            <div className="uiverse-card-title-row">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={cn(
                    'gold-steel-border gold-steel-border-slim inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-semibold text-xs shadow-2xs',
                    config.bg
                  )}
                  aria-hidden="true"
                >
                  {TitleDomainIcon ? (
                    <TitleDomainIcon className={cn('h-3.5 w-3.5 shrink-0', config.iconColor)} />
                  ) : (
                    <Logo variant="gold" className={cn('h-3.5 w-3.5 shrink-0', config.iconColor)} />
                  )}
                </span>
                <h3 className="uiverse-card-title truncate font-anurati font-bold tracking-[0.055em]">
                  {toTitleCase(department.displayName)}
                </h3>
              </div>
              {department.status && (
                <span
                  className={cn(
                    'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-medium text-[13px] capitalize leading-[18px]',
                    department.status === 'active' &&
                      'border-accent-green/25 bg-accent-green/10 text-accent-green',
                    department.status === 'maintenance' &&
                      'border-accent-amber/30 bg-accent-amber/12 text-accent-amber',
                    department.status === 'alert' &&
                      'border-accent-red/30 bg-accent-red/12 text-accent-red'
                  )}
                >
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      department.status === 'active' && 'bg-accent-green',
                      department.status === 'maintenance' && 'bg-accent-amber',
                      department.status === 'alert' && 'bg-accent-red'
                    )}
                    aria-hidden="true"
                  />
                  <span>{department.status}</span>
                </span>
              )}
            </div>
            <div
              data-testid={`dept-header-separator-${department.name}`}
              aria-hidden="true"
              className="my-1.5 flex w-full items-center justify-center gap-2"
            >
              <span className="h-[1.5px] flex-1 rounded-full bg-gradient-to-r from-transparent via-accent-gold/55 to-accent-gold" />
              <span className="h-1.5 w-1.5 rotate-45 rounded-[1px] border border-accent-gold/80 bg-accent-gold/35" />
              <span className="gold-steel-border gold-steel-border-slim flex h-4.5 w-4.5 items-center justify-center rounded-full border border-accent-gold/45 bg-white/90 text-accent-gold shadow-2xs">
                <Logo variant="gold" className="h-2.5 w-2.5 text-accent-gold" />
              </span>
              <span className="h-1.5 w-1.5 rotate-45 rounded-[1px] border border-accent-gold/80 bg-accent-gold/35" />
              <span className="h-[1.5px] flex-1 rounded-full bg-gradient-to-l from-transparent via-accent-gold/55 to-accent-gold" />
            </div>
            <p className="uiverse-card-subtitle">{department.description}</p>
          </div>

          {/* Dedicated 24H Telemetry Graph Panel */}
          {department.trend && department.trend.length >= 2 && (
            <DepartmentTelemetryPanel
              departmentName={department.name}
              displayName={department.displayName}
              trend={department.trend}
            />
          )}

          {/* Tag / Stats row */}
          {department.stats && (
            <div className="uiverse-card-tag-row group-hover:border-arch-accent-blue/25 group-hover:bg-white/95">
              <div className="flex items-center gap-2">
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent-gold/80"
                  aria-hidden="true"
                />
                <span className="uiverse-card-tag-row-text">{department.stats.label}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="uiverse-card-tag-row-value tabular-nums">
                  {department.stats.value}
                </span>
                <ArrowUpRight
                  aria-hidden="true"
                  className="h-3.5 w-3.5 text-arch-text-tertiary transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-arch-accent-blue"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// AGENT-TRACE: Memoize DepartmentCard to prevent re-renders when sibling cards
// or parent hub state changes. Props (department, index) are stable across renders.
const MemoizedDepartmentCard = memo(DepartmentCard);

export { MemoizedDepartmentCard as DepartmentCard };
export default MemoizedDepartmentCard;
