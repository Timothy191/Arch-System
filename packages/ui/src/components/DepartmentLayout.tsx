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

import { m } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  BookOpen,
  Briefcase,
  Car,
  CheckSquare,
  ChevronRight,
  Circle,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Cloud,
  Cpu,
  CreditCard,
  Database,
  Factory,
  FileText,
  GitCommit,
  Layers,
  LifeBuoy,
  MessageSquare,
  Monitor,
  Pickaxe,
  Pin,
  Presentation,
  Printer,
  QrCode,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  ShieldOff,
  Target,
  TrendingUp,
  Truck,
  Undo2,
  Users,
  Workflow,
  Wrench,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ADMIN_SUBTAB_ICONS } from '../icons/AdminIcons';
import { getDepartmentIcon } from '../icons/department-icons';
import { cn } from '../lib/utils';
import { Logo } from './Logo';
import { MacTitleBar } from './MacTitleBar';

const ICON_MAP: Record<string, React.ComponentType<React.SVGProps<SVGSVGElement>>> = {
  BarChart2: BarChart3,
  Clock,
  Cpu,
  AlertTriangle,
  Wrench,
  Pickaxe,
  GitCommit,
  Database,
  FileText,
  ClipboardCheck,
  ClipboardList,
  History: Undo2,
  Radio,
  Layers,
  ScanSearch: Search,
  CheckSquare,
  Drill: Pickaxe,
  Activity,
  ShieldCheck,
  Users,
  CreditCard,
  Factory,
  Settings,
  CircleDot: Circle,
  Monitor,
  Printer,
  QrCode,
  LifeBuoy,
  Briefcase,
  BookOpen,
  Presentation,
  Workflow,
  Cloud,
  Target,
  TrendingUp,
  ShieldOff,
};

interface Tab {
  name: string;
  label: string;
  icon: string;
}

interface DepartmentLayoutProps {
  department: {
    name: string;
    displayName: string;
    icon: string;
    color: string;
  };
  tabs: readonly Tab[];
  children: React.ReactNode;
  readonly defaultPinned?: boolean;
}

const TAB_LINK_BASE =
  'group relative flex flex-1 items-center gap-2.5 rounded-xl border px-2.5 py-2 text-[13px] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-gold)]/60';
const TAB_LINK_ACTIVE =
  'gold-steel-border gold-steel-border-slim border-accent-gold/65 bg-[var(--accent-blue)]/10 font-semibold text-[var(--accent-blue)] shadow-xs ring-1 ring-accent-gold/30 ring-inset';
const TAB_LINK_INACTIVE =
  'border-black/[0.08] bg-white/65 font-medium text-[var(--text-heading)] shadow-2xs hover:border-accent-gold/45 hover:bg-white/90 hover:text-[var(--accent-blue)]';

const SUBTAB_LINK_BASE =
  'group relative flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[12px] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-gold)]/60';
const SUBTAB_LINK_ACTIVE =
  'gold-steel-border gold-steel-border-slim border-accent-gold/60 bg-[var(--accent-blue)]/10 font-semibold text-[var(--accent-blue)] shadow-2xs ring-1 ring-accent-gold/30 ring-inset';
const SUBTAB_LINK_INACTIVE =
  'border-black/[0.07] bg-white/50 font-medium text-[var(--text-heading)] hover:border-accent-gold/40 hover:bg-white/90 hover:text-[var(--accent-blue)]';

const ADMIN_GENERAL_SUBTABS = [
  { key: 'users', label: 'Users' },
  { key: 'departments', label: 'Departments' },
  { key: 'fleet', label: 'Fleet' },
  { key: 'sites', label: 'Sites & Blocks' },
  { key: 'minerals', label: 'Minerals' },
  { key: 'targets', label: 'Targets' },
  { key: 'integrations', label: 'Integrations' },
  { key: 'webhooks', label: 'Webhooks' },
  { key: 'audit-logs', label: 'Audit Logs' },
  { key: 'system-logs', label: 'System Logs' },
  { key: 'settings', label: 'Settings' },
  { key: 'external-content', label: 'External Content' },
] as const;

const ACCESS_LOGS_SUBTABS = [
  { key: 'employees', label: 'Employees' },
  { key: 'contractors', label: 'Contractors' },
  { key: 'fleet-machines', label: 'Fleet (Machines on site)' },
  { key: 'fleet-ldv', label: 'Fleet (Company LDV)' },
  { key: 'fleet-personal', label: 'Fleet (Personal Vehicles of employees)' },
  { key: 'fleet-coal-trucks', label: 'Fleet (Coal trucks)' },
] as const;

const ACCESS_LOGS_SUBTAB_ICONS: Record<
  (typeof ACCESS_LOGS_SUBTABS)[number]['key'],
  React.ComponentType<React.SVGProps<SVGSVGElement>>
> = {
  employees: Users,
  contractors: Briefcase,
  'fleet-machines': Pickaxe,
  'fleet-ldv': Truck,
  'fleet-personal': Car,
  'fleet-coal-trucks': Factory,
};

const ENGINEERING_SIDEBAR_LOCAL_MP4 = '/images/departments/engineering.mp4';

function EngineeringSidebarGridDefs() {
  return (
    <defs>
      <pattern id="eng-sidebar-grid" width="24" height="24" patternUnits="userSpaceOnUse">
        <path
          d="M 24 0 L 0 0 0 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="0.6"
          className="text-[var(--text-muted)]/35"
        />
      </pattern>
    </defs>
  );
}

function EngineeringSidebarFallbackSvg() {
  return (
    <svg
      data-testid="engineering-sidebar-fallback-svg"
      viewBox="0 0 240 600"
      className="h-full w-full opacity-35"
      preserveAspectRatio="xMidYMid slice"
    >
      <EngineeringSidebarGridDefs />
      <rect width="240" height="600" fill="url(#eng-sidebar-grid)" />
      <g fill="none" className="stroke-[var(--accent-blue)]/40" strokeWidth="1.2">
        <path d="M 16 40 H 110 L 140 70 H 224" />
        <path d="M 16 140 H 80 L 110 110 H 224" />
        <path d="M 16 260 H 150 L 180 290 H 224" />
        <path d="M 16 360 H 90 L 120 330 H 224" />
        <path d="M 16 500 H 130 L 160 530 H 224" />
      </g>
      <g fill="none" className="stroke-[var(--accent-gold)]/50" strokeWidth="1.4">
        <circle cx="140" cy="70" r="3" />
        <circle cx="110" cy="110" r="3" />
        <circle cx="180" cy="290" r="3" />
        <circle cx="120" cy="330" r="3" />
        <circle cx="160" cy="530" r="3" />
      </g>
      <g fill="none">
        <circle
          cx="60"
          cy="430"
          r="64"
          strokeWidth="1.5"
          strokeDasharray="10 8"
          className="stroke-[var(--accent-gold)]/40"
        />
        <circle
          cx="60"
          cy="430"
          r="40"
          strokeWidth="1"
          strokeDasharray="4 4"
          className="stroke-[var(--text-muted)]/30"
        />
      </g>
    </svg>
  );
}

function EngineeringSidebarBackground() {
  const streamUrl = process.env.NEXT_PUBLIC_ENGINEERING_SIDEBAR_VIDEO_URL?.trim() || null;
  const [activeSrc, setActiveSrc] = useState<string | null>(
    () => streamUrl ?? ENGINEERING_SIDEBAR_LOCAL_MP4
  );
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChange = (event: MediaQueryListEvent) => setPrefersReducedMotion(event.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const handleVideoError = () => {
    if (activeSrc && streamUrl && activeSrc === streamUrl) {
      setActiveSrc(ENGINEERING_SIDEBAR_LOCAL_MP4);
      return;
    }
    setActiveSrc(null);
  };

  return (
    <div
      data-testid="engineering-sidebar-bg"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
    >
      {activeSrc && !prefersReducedMotion ? (
        <>
          <video
            data-testid="engineering-sidebar-video"
            src={activeSrc}
            autoPlay
            loop
            muted
            playsInline
            preload="metadata"
            onError={handleVideoError}
            className="h-full w-full object-cover opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-white/80 via-slate-100/75 to-white/85" />
        </>
      ) : (
        <EngineeringSidebarFallbackSvg />
      )}
    </div>
  );
}

export function DepartmentLayout({
  department,
  tabs,
  children,
  defaultPinned = false,
}: DepartmentLayoutProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams?.() ?? null;
  const activeTabParam = searchParams?.get?.('tab') ?? null;
  const activeCategoryParam = searchParams?.get?.('category') ?? null;
  const basePath = `/${department.name}`;
  const [isOpen, setIsOpen] = useState(defaultPinned);
  const [isPinned, setIsPinned] = useState(defaultPinned);
  const [isDashboardExpanded, setIsDashboardExpanded] = useState(true);
  const [isReportsExpanded, setIsReportsExpanded] = useState(true);
  const [isAccessLogsExpanded, setIsAccessLogsExpanded] = useState(true);
  const sidebarRef = useRef<HTMLElement>(null);
  const collapseTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('arch:sidebar:pinned');
      if (saved === 'true') {
        setIsPinned(true);
        setIsOpen(true);
      } else if (saved === 'false') {
        setIsPinned(false);
        setIsOpen(false);
      }
    }
  }, []);

  const togglePin = useCallback(() => {
    setIsPinned((prev) => {
      const next = !prev;
      if (typeof window !== 'undefined') {
        localStorage.setItem('arch:sidebar:pinned', String(next));
      }
      if (next) {
        setIsOpen(true);
      }
      return next;
    });
  }, []);

  const openSidebar = useCallback(() => {
    if (collapseTimerRef.current) {
      clearTimeout(collapseTimerRef.current);
      collapseTimerRef.current = null;
    }
    setIsOpen((prev) => (prev ? prev : true));
  }, []);

  const closeSidebarWithDelay = useCallback(
    (delayMs = 450) => {
      if (isPinned) return;
      if (collapseTimerRef.current) {
        clearTimeout(collapseTimerRef.current);
      }
      collapseTimerRef.current = setTimeout(() => {
        // Keep open if user currently has focus inside sidebar
        if (!sidebarRef.current?.contains(document.activeElement)) {
          setIsOpen(false);
        }
      }, delayMs);
    },
    [isPinned]
  );

  useEffect(() => {
    return () => {
      if (collapseTimerRef.current) {
        clearTimeout(collapseTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen || isPinned || typeof window === 'undefined') return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isPinned]);

  const isSidebarExpanded = isPinned || isOpen;

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.sidebarExpanded = String(isSidebarExpanded);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('arch:sidebar-state-change', {
          detail: { expanded: isSidebarExpanded },
        })
      );
    }
    return () => {
      if (typeof document !== 'undefined') {
        document.documentElement.dataset.sidebarExpanded = 'false';
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('arch:sidebar-state-change', {
            detail: { expanded: false },
          })
        );
      }
    };
  }, [isSidebarExpanded]);

  // Global mousemove proximity detection near left edge
  const handleContainerMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (isPinned || isOpen) return;
      // If cursor is close enough to the left edge (within 36px), auto-reveal
      if (e.clientX <= 36) {
        openSidebar();
      }
    },
    [isPinned, isOpen, openSidebar]
  );

  return (
    <div
      className="relative flex min-h-[calc(100vh-8rem)] w-full"
      onMouseMove={handleContainerMouseMove}
    >
      {/* Hover / proximity trigger zone at the far left (disabled when pinned) */}
      <div
        className={cn(
          'fixed top-14 bottom-12 left-0 z-40 w-12',
          isPinned ? 'pointer-events-none' : 'cursor-pointer'
        )}
        onMouseEnter={openSidebar}
        onMouseMove={openSidebar}
        onClick={openSidebar}
        aria-hidden="true"
        data-testid="edge-trigger"
      />

      {/* Mobile backdrop overlay */}
      {isOpen && !isPinned && (
        <div
          className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[2px] md:hidden"
          onClick={() => setIsOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Static full-viewport sidebar that stays pinned in place while scrolling */}
      <aside
        ref={sidebarRef}
        aria-label={`${department.displayName} navigation sidebar`}
        className={cn(
          'group/sidebar liquid-glass-light gold-steel-border fixed top-14 bottom-12 left-0 z-navigation flex w-60 flex-col overflow-hidden rounded-r-3xl border-accent-gold/40 bg-white/90 shadow-panel-lg transition-transform duration-300 motion-reduce:transition-none',
          isPinned || isOpen ? 'translate-x-0' : '-translate-x-[calc(100%-12px)]'
        )}
        style={{ borderRight: '1px solid var(--accent-gold-border)' }}
        onMouseEnter={openSidebar}
        onMouseLeave={() => closeSidebarWithDelay(450)}
        onFocus={openSidebar}
        onBlur={(e) => {
          if (!sidebarRef.current?.contains(e.relatedTarget as Node)) {
            closeSidebarWithDelay(250);
          }
        }}
      >
        {department.name === 'engineering' && <EngineeringSidebarBackground />}
        {/* Subtle hint when collapsed */}
        <div
          className={cn(
            'pointer-events-none absolute top-1/2 right-0 flex h-12 w-4 translate-x-full -translate-y-1/2 items-center justify-center transition-opacity',
            isPinned || isOpen ? 'opacity-0' : 'opacity-50'
          )}
        >
          <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" />
        </div>

        {/* MacTitleBar with department name */}
        <MacTitleBar
          title={department.displayName}
          className="border-accent-gold/30 border-b bg-white/60"
        />

        {/* Back to Hub link & Pin toggle */}
        <div
          className={cn(
            'flex items-center justify-between px-3 pt-3 pb-1 transition-opacity duration-200',
            isPinned || isOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
          )}
        >
          <Link
            href="/"
            className="gold-steel-border gold-steel-border-slim group flex items-center gap-1.5 rounded-full bg-white/80 px-2.5 py-1 font-semibold text-[11px] text-[var(--text-heading)] shadow-2xs transition-colors hover:bg-white hover:text-[var(--accent-blue)]"
          >
            <span className="text-sm transition-transform group-hover:-translate-x-0.5">‹</span>
            <span>Back to Hub</span>
          </Link>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={togglePin}
              aria-pressed={isPinned}
              aria-label={isPinned ? 'Unpin sidebar' : 'Pin sidebar'}
              className="gold-steel-border gold-steel-border-slim cursor-pointer rounded-full bg-white/80 p-1.5 text-[var(--text-heading)] shadow-2xs transition-colors hover:bg-white hover:text-[var(--accent-blue)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-gold)]/60"
              title={isPinned ? 'Unpin sidebar (auto-collapse)' : 'Pin sidebar (always open)'}
            >
              <Pin
                className={cn(
                  'h-3.5 w-3.5 transition-transform',
                  isPinned ? 'rotate-45 text-[var(--accent-blue)]' : ''
                )}
              />
            </button>
          </div>
        </div>

        {/* Department Workspace Header (aligned flush with nav items, distinct from selectable page cards) */}
        <div
          data-testid="sidebar-command-header"
          className={cn(
            'mx-2.5 mt-2 mb-1.5 rounded-xl border-slate-900/20 border-b bg-slate-900/[0.06] px-2.5 py-2.5 transition-opacity duration-200',
            isPinned || isOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
          )}
        >
          <div className="mb-1 flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-800" aria-hidden="true" />
            <span className="font-bold font-mono text-[10px] text-amber-950 uppercase tracking-[0.18em]">
              Active Command
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-amber-900/10 text-amber-900"
              aria-hidden="true"
            >
              {(() => {
                const DeptIcon =
                  ICON_MAP[department.icon] || getDepartmentIcon(department.name) || BarChart3;
                return <DeptIcon className="h-4 w-4" />;
              })()}
            </span>
            <span className="block min-w-0 flex-1 truncate font-bold text-[15px] text-slate-950 leading-tight tracking-tight">
              {department.displayName}
            </span>
          </div>
        </div>

        {/* Navigation items */}
        <nav
          aria-label={`${department.displayName} navigation`}
          className={cn(
            'flex-1 space-y-1 overflow-y-auto px-2.5 py-1 transition-opacity duration-200',
            isPinned || isOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
          )}
        >
          {tabs.map((tab) => {
            const href = tab.name === 'dashboard' ? basePath : `${basePath}/${tab.name}`;
            const hasDashboardSubtabs =
              tab.name === 'dashboard' && department.name === 'control-room';
            const hasAdminGeneralSubtabs = tab.name === 'dashboard' && department.name === 'admin';
            const hasAccessLogsSubtabs =
              tab.name === 'access-logs' && department.name === 'access-control';
            const hasAnyDashboardSubtabs = hasDashboardSubtabs || hasAdminGeneralSubtabs;
            const isShiftCloseoutSubtabActive =
              hasDashboardSubtabs && pathname === `${basePath}/shift-closeout`;
            const isShiftOperationsSubtabActive =
              hasDashboardSubtabs &&
              (pathname === `${basePath}/shift-compilation` ||
                pathname === `${basePath}/shift-coverage`);
            const isScadaDashboardSubtabActive =
              hasDashboardSubtabs &&
              pathname === basePath &&
              !isShiftOperationsSubtabActive &&
              !isShiftCloseoutSubtabActive;
            const isShiftOperationsActive =
              tab.name === 'shift-compilation' &&
              (pathname === `${basePath}/shift-compilation` ||
                pathname === `${basePath}/shift-coverage` ||
                pathname === `${basePath}/shift-closeout`);
            const isReportsRouteMatch =
              tab.name === 'reports' &&
              (pathname === href || pathname.startsWith(`${basePath}/reports/`));
            const isRouteMatch =
              pathname === href ||
              isReportsRouteMatch ||
              (department.name === 'audit-equipment' &&
                tab.name === 'scanner-audit' &&
                pathname === basePath) ||
              (tab.name === 'dashboard' &&
                (pathname === basePath ||
                  isShiftOperationsSubtabActive ||
                  isShiftCloseoutSubtabActive)) ||
              isShiftOperationsActive;
            const isPdfReportActive =
              tab.name === 'reports' &&
              isRouteMatch &&
              (pathname === `${basePath}/reports/pdf` || activeTabParam === 'pdf-report');
            const isWhatsappReportActive =
              tab.name === 'reports' &&
              isRouteMatch &&
              (pathname === `${basePath}/reports/whatsapp` || activeTabParam === 'whatsapp-report');
            const isReportsDashboardActive =
              tab.name === 'reports' &&
              isRouteMatch &&
              pathname === `${basePath}/reports` &&
              !isPdfReportActive &&
              !isWhatsappReportActive;
            const isAccessLogsSubtabSelected =
              hasAccessLogsSubtabs && isRouteMatch && Boolean(activeCategoryParam);
            const isActive =
              isRouteMatch &&
              !isPdfReportActive &&
              !isWhatsappReportActive &&
              !isShiftOperationsSubtabActive &&
              !isShiftCloseoutSubtabActive &&
              !isAccessLogsSubtabSelected;
            const Icon = ICON_MAP[tab.icon];
            const pdfReportHref =
              department.name === 'engineering'
                ? `${basePath}/reports/pdf`
                : `${basePath}/reports?tab=pdf-report`;
            const whatsappReportHref =
              department.name === 'engineering'
                ? `${basePath}/reports/whatsapp`
                : `${basePath}/reports?tab=whatsapp-report`;
            return (
              <div key={tab.name} className="space-y-0.5">
                <div className="flex items-center gap-0.5">
                  <Link
                    href={href}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => {
                      if (hasAnyDashboardSubtabs) {
                        setIsDashboardExpanded(true);
                      }
                      if (tab.name === 'reports') {
                        setIsReportsExpanded(true);
                      }
                      if (hasAccessLogsSubtabs) {
                        setIsAccessLogsExpanded(true);
                      }
                    }}
                    className={cn(TAB_LINK_BASE, isActive ? TAB_LINK_ACTIVE : TAB_LINK_INACTIVE)}
                  >
                    {Icon && (
                      <span
                        className={cn(
                          'flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-colors',
                          isActive
                            ? 'gold-steel-border gold-steel-border-slim border-accent-gold/55 bg-[var(--accent-blue)]/15 text-accent-gold shadow-2xs'
                            : 'border-black/[0.08] bg-white/85 text-[var(--text-heading)] group-hover:border-accent-gold/45 group-hover:text-accent-gold'
                        )}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                      </span>
                    )}
                    <span className="flex-1 truncate">{tab.label}</span>
                  </Link>
                  {hasAnyDashboardSubtabs && (
                    <button
                      type="button"
                      data-testid="dashboard-subtabs-toggle"
                      aria-label={
                        isDashboardExpanded
                          ? 'Collapse Dashboard sub-tabs'
                          : 'Expand Dashboard sub-tabs'
                      }
                      aria-expanded={isDashboardExpanded}
                      onClick={() => setIsDashboardExpanded((prev) => !prev)}
                      className={cn(
                        'shrink-0 cursor-pointer rounded-md p-1.5 transition-colors',
                        isRouteMatch
                          ? 'text-[var(--accent-blue)] hover:bg-[var(--accent-blue)]/10'
                          : 'text-[var(--text-heading)] hover:bg-black/[0.04] hover:text-[var(--accent-blue)]'
                      )}
                    >
                      <Logo
                        variant="gold"
                        className={cn(
                          'h-3.5 w-3.5 transition-transform duration-200',
                          isDashboardExpanded && 'rotate-90'
                        )}
                      />
                    </button>
                  )}
                  {tab.name === 'reports' && (
                    <button
                      type="button"
                      data-testid="reports-subtabs-toggle"
                      aria-label={
                        isReportsExpanded ? 'Collapse Reports sub-tabs' : 'Expand Reports sub-tabs'
                      }
                      aria-expanded={isReportsExpanded}
                      onClick={() => setIsReportsExpanded((prev) => !prev)}
                      className={cn(
                        'shrink-0 cursor-pointer rounded-md p-1.5 transition-colors',
                        isRouteMatch
                          ? 'text-[var(--accent-blue)] hover:bg-[var(--accent-blue)]/10'
                          : 'text-[var(--text-heading)] hover:bg-black/[0.04] hover:text-[var(--accent-blue)]'
                      )}
                    >
                      <Logo
                        variant="gold"
                        className={cn(
                          'h-3.5 w-3.5 transition-transform duration-200',
                          isReportsExpanded && 'rotate-90'
                        )}
                      />
                    </button>
                  )}
                  {hasAccessLogsSubtabs && (
                    <button
                      type="button"
                      data-testid="access-logs-subtabs-toggle"
                      aria-label={
                        isAccessLogsExpanded
                          ? 'Collapse Access Logs sub-tabs'
                          : 'Expand Access Logs sub-tabs'
                      }
                      aria-expanded={isAccessLogsExpanded}
                      onClick={() => setIsAccessLogsExpanded((prev) => !prev)}
                      className={cn(
                        'shrink-0 cursor-pointer rounded-md p-1.5 transition-colors',
                        isRouteMatch
                          ? 'text-[var(--accent-blue)] hover:bg-[var(--accent-blue)]/10'
                          : 'text-[var(--text-heading)] hover:bg-black/[0.04] hover:text-[var(--accent-blue)]'
                      )}
                    >
                      <Logo
                        variant="gold"
                        className={cn(
                          'h-3.5 w-3.5 transition-transform duration-200',
                          isAccessLogsExpanded && 'rotate-90'
                        )}
                      />
                    </button>
                  )}
                </div>
                {hasDashboardSubtabs && isDashboardExpanded && (
                  <div
                    data-testid="dashboard-subtabs"
                    className="mt-0.5 ml-4 space-y-0.5 border-[var(--accent-blue)]/25 border-l-2 pl-4"
                  >
                    <Link
                      href={basePath}
                      data-testid="dashboard-subtab-scada"
                      className={cn(
                        SUBTAB_LINK_BASE,
                        isScadaDashboardSubtabActive ? SUBTAB_LINK_ACTIVE : SUBTAB_LINK_INACTIVE
                      )}
                    >
                      <Activity
                        className={cn(
                          'h-3 w-3 shrink-0 transition-colors',
                          isScadaDashboardSubtabActive
                            ? 'text-[var(--accent-blue)]'
                            : 'text-[var(--text-heading)] group-hover:text-[var(--accent-blue)]'
                        )}
                      />
                      <span>SCADA Dashboard</span>
                    </Link>
                    <Link
                      href={`${basePath}/shift-compilation`}
                      data-testid="dashboard-subtab-shift-operations"
                      className={cn(
                        SUBTAB_LINK_BASE,
                        isShiftOperationsSubtabActive ? SUBTAB_LINK_ACTIVE : SUBTAB_LINK_INACTIVE
                      )}
                    >
                      <ClipboardCheck
                        className={cn(
                          'h-3 w-3 shrink-0 transition-colors',
                          isShiftOperationsSubtabActive
                            ? 'text-[var(--accent-blue)]'
                            : 'text-[var(--text-heading)] group-hover:text-[var(--accent-blue)]'
                        )}
                      />
                      <span>Shift Operations</span>
                    </Link>
                    <Link
                      href={`${basePath}/shift-closeout`}
                      data-testid="dashboard-subtab-shift-closeout"
                      className={cn(
                        SUBTAB_LINK_BASE,
                        isShiftCloseoutSubtabActive ? SUBTAB_LINK_ACTIVE : SUBTAB_LINK_INACTIVE
                      )}
                    >
                      <CheckSquare
                        className={cn(
                          'h-3 w-3 shrink-0 transition-colors',
                          isShiftCloseoutSubtabActive
                            ? 'text-[var(--accent-blue)]'
                            : 'text-[var(--text-heading)] group-hover:text-[var(--accent-blue)]'
                        )}
                      />
                      <span>Shift Closeout</span>
                    </Link>
                  </div>
                )}
                {hasAdminGeneralSubtabs && isDashboardExpanded && (
                  <div
                    data-testid="admin-general-subtabs"
                    className="mt-1.5 ml-3.5 flex flex-col gap-1 border-accent-gold/35 border-l-2 pl-3"
                  >
                    {ADMIN_GENERAL_SUBTABS.map((subtab) => {
                      const isSubtabActive =
                        pathname === basePath &&
                        (activeTabParam === subtab.key ||
                          (!activeTabParam && subtab.key === 'users'));
                      const SubIcon = ADMIN_SUBTAB_ICONS[subtab.key];
                      return (
                        <Link
                          key={subtab.key}
                          href={`${basePath}?tab=${subtab.key}`}
                          data-testid={`admin-subtab-${subtab.key}`}
                          className={cn(
                            SUBTAB_LINK_BASE,
                            isSubtabActive ? SUBTAB_LINK_ACTIVE : SUBTAB_LINK_INACTIVE
                          )}
                        >
                          {SubIcon && (
                            <SubIcon
                              className={cn(
                                'h-3.5 w-3.5 shrink-0 transition-colors',
                                isSubtabActive
                                  ? 'text-[var(--accent-blue)]'
                                  : 'text-[var(--text-heading)] group-hover:text-[var(--accent-blue)]'
                              )}
                            />
                          )}
                          <span className="truncate">{subtab.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
                {tab.name === 'reports' && isReportsExpanded && (
                  <div
                    data-testid="reports-subtabs"
                    className="mt-0.5 ml-4 space-y-0.5 border-[var(--accent-blue)]/25 border-l-2 pl-4"
                  >
                    <Link
                      href={`${basePath}/reports`}
                      data-testid="reports-subtab-dashboard"
                      aria-current={isReportsDashboardActive ? 'page' : undefined}
                      className={cn(
                        SUBTAB_LINK_BASE,
                        isReportsDashboardActive ? SUBTAB_LINK_ACTIVE : SUBTAB_LINK_INACTIVE
                      )}
                    >
                      <BarChart3
                        className={cn(
                          'h-3 w-3 shrink-0 transition-colors',
                          isReportsDashboardActive
                            ? 'text-[var(--accent-blue)]'
                            : 'text-[var(--text-heading)] group-hover:text-[var(--accent-blue)]'
                        )}
                      />
                      <span>Dashboard</span>
                    </Link>
                    <Link
                      href={pdfReportHref}
                      data-testid="reports-subtab-pdf-report"
                      aria-current={isPdfReportActive ? 'page' : undefined}
                      className={cn(
                        SUBTAB_LINK_BASE,
                        isPdfReportActive ? SUBTAB_LINK_ACTIVE : SUBTAB_LINK_INACTIVE
                      )}
                    >
                      <FileText
                        className={cn(
                          'h-3 w-3 shrink-0 transition-colors',
                          isPdfReportActive
                            ? 'text-[var(--accent-blue)]'
                            : 'text-[var(--text-heading)] group-hover:text-[var(--accent-blue)]'
                        )}
                      />
                      <span>PDF Report</span>
                    </Link>
                    <Link
                      href={whatsappReportHref}
                      data-testid="reports-subtab-whatsapp-report"
                      aria-current={isWhatsappReportActive ? 'page' : undefined}
                      className={cn(
                        SUBTAB_LINK_BASE,
                        isWhatsappReportActive ? SUBTAB_LINK_ACTIVE : SUBTAB_LINK_INACTIVE
                      )}
                    >
                      <MessageSquare
                        className={cn(
                          'h-3 w-3 shrink-0 transition-colors',
                          isWhatsappReportActive
                            ? 'text-[var(--accent-blue)]'
                            : 'text-[var(--text-heading)] group-hover:text-[var(--accent-blue)]'
                        )}
                      />
                      <span>WhatsApp Report</span>
                    </Link>
                  </div>
                )}
                {hasAccessLogsSubtabs && isAccessLogsExpanded && (
                  <div
                    data-testid="access-logs-subtabs"
                    className="mt-1 ml-3.5 flex flex-col gap-1 border-accent-gold/35 border-l-2 pl-3"
                  >
                    {ACCESS_LOGS_SUBTABS.map((subtab) => {
                      const isSubtabActive =
                        pathname === `${basePath}/access-logs` &&
                        activeCategoryParam === subtab.key;
                      const SubIcon = ACCESS_LOGS_SUBTAB_ICONS[subtab.key];
                      return (
                        <Link
                          key={subtab.key}
                          href={`${basePath}/access-logs?category=${subtab.key}`}
                          data-testid={`access-logs-subtab-${subtab.key}`}
                          title={subtab.label}
                          className={cn(
                            SUBTAB_LINK_BASE,
                            isSubtabActive ? SUBTAB_LINK_ACTIVE : SUBTAB_LINK_INACTIVE
                          )}
                        >
                          <SubIcon
                            className={cn(
                              'h-3 w-3 shrink-0 transition-colors',
                              isSubtabActive
                                ? 'text-[var(--accent-blue)]'
                                : 'text-[var(--text-heading)] group-hover:text-[var(--accent-blue)]'
                            )}
                          />
                          <span className="truncate">{subtab.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Profile panel (connection status lives here) */}
        <div
          data-testid="sidebar-profile-panel"
          className={cn(
            'border-black/[0.06] border-t p-3 transition-opacity duration-200',
            isPinned || isOpen ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
          )}
        >
          <div className="gold-steel-border gold-steel-border-slim flex items-center gap-2.5 rounded-xl bg-white/80 px-3 py-2 shadow-2xs">
            <div className="relative shrink-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent-blue)]/12 font-semibold text-[11px] text-[var(--accent-blue)]">
                AO
              </div>
              <span className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 animate-pulse rounded-full border-2 border-white bg-[var(--accent-green)]" />
            </div>
            <div className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-[12px] text-[var(--text-heading)]">
                Arch Operator
              </span>
              <span className="block font-mono text-[9.5px] text-[var(--accent-green)] uppercase tracking-wider">
                Connection Secure · Live
              </span>
            </div>
          </div>
        </div>
      </aside>

      {/* Department workspace content area (preserves single <main> landmark in RootLayout) */}
      <div
        role="region"
        aria-label="Department workspace"
        className={cn(
          'min-h-[calc(100vh-8rem)] min-w-0 flex-1 p-lg transition-all duration-300',
          isPinned ? 'pl-64' : 'pl-12',
          'max-md:pl-4'
        )}
      >
        <m.div
          initial={false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        >
          {children}
        </m.div>
      </div>
    </div>
  );
}
