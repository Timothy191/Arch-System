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

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@repo/ui/components/ui/dropdown-menu';
import { Logo } from '@repo/ui/Logo';
import { cn } from '@repo/ui/lib/utils';
import {
  BarChart3,
  CheckSquare,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Compass,
  Cpu,
  FileText,
  Pickaxe,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import type { ElementType } from 'react';
import { withShiftQuery } from '~/lib/shift-query';

interface TabItem {
  name: string;
  label: string;
  href: string;
  description: string;
  icon: ElementType;
}

const CONTROL_ROOM_QUICK_TABS: readonly TabItem[] = [
  {
    name: 'dashboard',
    label: 'Dashboard',
    href: '/control-room',
    description: 'Live SCADA monitoring & site overview',
    icon: BarChart3,
  },
  {
    name: 'shift-compilation',
    label: 'Shift Operations',
    href: '/control-room/shift-compilation',
    description: 'Shift compilation, active roster & dispatch',
    icon: ClipboardCheck,
  },
  {
    name: 'excavator-activity',
    label: 'Excavator Activity',
    href: '/control-room/excavator-activity',
    description: 'Dig face tracking & bucket cycles',
    icon: Pickaxe,
  },
  {
    name: 'hourly-loads',
    label: 'Hourly Loads',
    href: '/control-room/hourly-loads',
    description: 'Real-time haulage & hourly load logging',
    icon: Clock,
  },
  {
    name: 'machine-operations',
    label: 'Machine Operations',
    href: '/control-room/machine-operations',
    description: 'Fleet machinery status, delays & SMR',
    icon: Cpu,
  },
  {
    name: 'engineering-notes',
    label: 'Delays',
    href: '/control-room/engineering-notes',
    description: 'Full-fleet shift SMR, delays, breakdowns & maintenance notes',
    icon: ClipboardList,
  },
  {
    name: 'reports',
    label: 'Reports',
    href: '/control-room/reports',
    description: 'Live KPIs, shift closeout summaries & archives',
    icon: FileText,
  },
  {
    name: 'shift-closeout',
    label: 'Shift Closeout',
    href: '/control-room/shift-closeout',
    description: 'End-of-shift reconciliation & supervisor signoff',
    icon: CheckSquare,
  },
] as const;

const QUICK_NAV_TRIGGER_CLASS = cn(
  'liquid-glass-light gold-steel-border gold-steel-border-slim relative overflow-hidden',
  'inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)]',
  'bg-gradient-to-r from-white via-[oklch(0.97_0.02_240)] to-[oklch(0.96_0.03_85)] px-3 py-1.5',
  'shadow-diffusion-sm shadow-window text-xs font-medium text-[var(--text-heading)] transition-all duration-200 sm:text-sm',
  'hover:-translate-y-0.5 hover:border-[var(--accent-blue)]/50 hover:shadow-md',
  'focus:ring-2 focus:ring-[var(--accent-blue)]/30 focus:outline-none active:translate-y-0 active:scale-[0.98]'
);

const QUICK_NAV_SHINE_CLASS =
  'pointer-events-none absolute inset-0 -translate-x-full animate-[shimmer_3.5s_infinite] bg-gradient-to-r from-transparent via-white/40 to-transparent';

const SHIFT_COMPILATION_PATHS = new Set([
  '/control-room/shift-compilation',
  '/control-room/shift-coverage',
]);

function isQuickTabActive(tab: TabItem, pathname: string | null): boolean {
  if (pathname === tab.href) return true;
  return tab.name === 'shift-compilation' && SHIFT_COMPILATION_PATHS.has(pathname ?? '');
}

function QuickNavTabItem({
  tab,
  isActive,
  href,
}: {
  tab: TabItem;
  isActive: boolean;
  href: string;
}) {
  const Icon = tab.icon;
  return (
    <DropdownMenuItem
      asChild
      className={cn(
        'cursor-pointer select-none rounded-lg px-2.5 py-2 outline-none transition-colors duration-150',
        isActive
          ? 'bg-[var(--accent-blue)]/10 font-medium text-[var(--accent-blue)]'
          : 'text-[var(--text-secondary)] hover:bg-black/[0.04] hover:text-[var(--text-heading)]'
      )}
    >
      <Link href={href} className="flex w-full items-start gap-3">
        <div
          className={cn(
            'mt-0.5 shrink-0 rounded-md p-1.5',
            isActive
              ? 'bg-[var(--accent-blue)]/20 text-[var(--accent-blue)]'
              : 'bg-black/[0.04] text-[var(--text-secondary)] group-hover:text-[var(--text-heading)]'
          )}
        >
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <span className="truncate font-medium text-[var(--text-heading)] text-xs">
              {tab.label}
            </span>
            {isActive && (
              <span className="rounded bg-[var(--accent-blue)]/15 px-1.5 py-0.5 font-semibold text-[9px] text-[var(--accent-blue)] uppercase tracking-wider">
                Active
              </span>
            )}
          </div>
          <p className="mt-0.5 line-clamp-1 text-[11px] text-[var(--text-muted)]">
            {tab.description}
          </p>
        </div>
      </Link>
    </DropdownMenuItem>
  );
}

function QuickNavMenuLabel() {
  return (
    <DropdownMenuLabel className="px-2.5 py-2 font-semibold text-[var(--text-heading)] text-xs">
      <div className="flex items-center justify-between">
        <span>Control Room Tabs</span>
        <span className="font-normal text-[10px] text-[var(--text-muted)] uppercase tracking-wider">
          Navigation
        </span>
      </div>
      <p className="mt-0.5 font-normal text-[11px] text-[var(--text-secondary)]">
        Quick jump to operational modules
      </p>
    </DropdownMenuLabel>
  );
}

export function ControlRoomQuickNav() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeDate = searchParams.get('date');
  const activeShift = searchParams.get('shift');

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-testid="control-room-quick-nav-trigger"
          className={QUICK_NAV_TRIGGER_CLASS}
          aria-label="Quick navigation to other Control Room tabs"
        >
          <span className={QUICK_NAV_SHINE_CLASS} aria-hidden="true" />
          <Compass className="h-4 w-4 shrink-0 text-[var(--accent-blue)]" />
          <span>Quick Navigation</span>
          <Logo
            variant="gold"
            className="h-3.5 w-3.5 shrink-0 rotate-180 transition-transform duration-200 ease-out [[data-state=open]_&]:rotate-0"
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={6}
        className="liquid-glass-light gold-steel-border gold-steel-border-slim fade-in-0 zoom-in-95 z-50 w-72 animate-in rounded-xl border border-white/20 bg-[var(--surface-elevated)]/95 p-1.5 shadow-window backdrop-blur-xl sm:w-80"
      >
        <QuickNavMenuLabel />
        <DropdownMenuSeparator className="my-1 bg-[var(--border-subtle)]/60" />
        <div className="space-y-0.5">
          {CONTROL_ROOM_QUICK_TABS.map((tab) => (
            <QuickNavTabItem
              key={tab.name}
              tab={tab}
              isActive={isQuickTabActive(tab, pathname)}
              href={withShiftQuery(tab.href, activeDate, activeShift)}
            />
          ))}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
