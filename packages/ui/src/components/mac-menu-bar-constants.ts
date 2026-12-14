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
  Activity,
  Bot,
  Calculator,
  CalendarDays,
  CheckSquare,
  ClipboardCheck,
  Database,
  Factory,
  FileSpreadsheet,
  FileText,
  Pickaxe,
  Presentation,
  ScanFace,
  StickyNote,
  TowerControl,
  TrendingUp,
  Wrench,
} from 'lucide-react';
import type * as React from 'react';
import { getServiceUrls } from '../lib/urls';

export const WHATSAPP_WEB_DIRECT_URL = 'https://web.whatsapp.com/';

/**
 * Google Workspace hand-off URLs.
 *
 * Google sends `X-Frame-Options: SAMEORIGIN` on signed-in Docs/Drive/Calendar,
 * so the portal can never embed them. `accounts.google.com/AccountChooser`
 * reuses the browser's existing Google session and lands on the requested app,
 * which is the closest thing to a silent sign-in without Workspace OAuth.
 */
export const GOOGLE_DOCS_CHOOSER_URL =
  'https://accounts.google.com/AccountChooser?continue=https://docs.google.com/document/u/0/';

export const GOOGLE_CALENDAR_CHOOSER_URL =
  'https://accounts.google.com/AccountChooser?continue=https://calendar.google.com/calendar/u/0/r';

export const GOOGLE_SHEETS_CHOOSER_URL =
  'https://accounts.google.com/AccountChooser?continue=https://docs.google.com/spreadsheets/u/0/';

/** Productivity tool name → direct Google Workspace destination (no portal hop). */
export const GOOGLE_CHOOSER_BY_TOOL: Readonly<Record<string, string>> = {
  documents: GOOGLE_DOCS_CHOOSER_URL,
  schedule: GOOGLE_CALENDAR_CHOOSER_URL,
  excel: GOOGLE_SHEETS_CHOOSER_URL,
};

export interface MacMenuBarProps {
  menuItems?: readonly string[];
  centerSlot?: React.ReactNode;
  rightSlot?: React.ReactNode;
  /** Server-rendered identity block rendered at the top of the system menu. */
  userSlot?: React.ReactNode;
  className?: string;
}

export const NAVIGATION_ITEMS: readonly string[] = [];

export const DEPARTMENTS_LIST = [
  {
    name: 'drilling',
    displayName: 'Drilling Operations',
    icon: Pickaxe,
    iconColor: 'text-dept-drilling',
    bgColor: 'bg-dept-drilling/10 hover:bg-dept-drilling/15',
    description: 'Rig operations & depth telemetry',
  },
  {
    name: 'production',
    displayName: 'Production Tracking',
    icon: TrendingUp,
    iconColor: 'text-dept-production',
    bgColor: 'bg-dept-production/10 hover:bg-dept-production/15',
    description: 'Yield & tonnage monitoring',
  },
  {
    name: 'plant-processing',
    displayName: 'Plant & Processing',
    icon: Factory,
    iconColor: 'text-dept-production',
    bgColor: 'bg-dept-production/10 hover:bg-dept-production/15',
    description: 'Wash plant throughput & recovery',
  },
  {
    name: 'plant-inventory',
    displayName: 'Plant Inventory',
    icon: Database,
    iconColor: 'text-dept-production',
    bgColor: 'bg-dept-production/10 hover:bg-dept-production/15',
    description: 'ROM stockpiles, magnetite & reagents',
  },
  {
    name: 'access-control',
    displayName: 'Access Control',
    icon: ScanFace,
    iconColor: 'text-dept-access-control',
    bgColor: 'bg-dept-access-control/10 hover:bg-dept-access-control/15',
    description: 'Personnel badging & visitor logs',
  },
  {
    name: 'engineering',
    displayName: 'Engineering',
    icon: Wrench,
    iconColor: 'text-dept-engineering',
    bgColor: 'bg-dept-engineering/10 hover:bg-dept-engineering/15',
    description: 'CAD, equipment specs & breakdowns',
  },
  {
    name: 'control-room',
    displayName: 'SCADA Control Room',
    icon: TowerControl,
    iconColor: 'text-dept-control-room',
    bgColor: 'bg-dept-control-room/10 hover:bg-dept-control-room/15',
    description: 'Real-time operations monitor',
  },
  {
    name: 'overview',
    displayName: 'System Overview',
    icon: Activity,
    iconColor: 'text-dept-access-control',
    bgColor: 'bg-dept-access-control/10 hover:bg-dept-access-control/15',
    description: 'Architecture, tech stack & telemetry',
  },
  {
    name: 'database',
    displayName: 'Database',
    icon: Database,
    iconColor: 'text-dept-production',
    bgColor: 'bg-dept-production/10 hover:bg-dept-production/15',
    description: 'Supabase PostgreSQL, RLS & schemas',
  },
  {
    name: 'presentation',
    displayName: 'Presentation',
    icon: Presentation,
    iconColor: 'text-accent-gold',
    bgColor: 'bg-accent-gold/10 hover:bg-accent-gold/15',
    description: 'CEO & investor briefing deck & docs',
  },
  {
    name: 'audit-equipment',
    displayName: 'Audit Equipment',
    icon: ClipboardCheck,
    iconColor: 'text-accent-gold',
    bgColor: 'bg-accent-gold/10 hover:bg-accent-gold/15',
    description: 'Scanner audit & site tools audit',
  },
] as const;

export const PRODUCTIVITY_LIST = [
  {
    name: 'tasks',
    displayName: 'Tasks',
    icon: CheckSquare,
    colorClass: 'text-dept-production',
  },
  {
    name: 'documents',
    displayName: 'Documents',
    icon: FileText,
    colorClass: 'text-dept-drilling',
  },
  {
    name: 'schedule',
    displayName: 'Schedule',
    icon: CalendarDays,
    colorClass: 'text-dept-control-room',
  },
  {
    name: 'excel',
    displayName: 'Excel',
    icon: FileSpreadsheet,
    colorClass: 'text-dept-production',
  },
  {
    name: 'calculations',
    displayName: 'Calculations',
    icon: Calculator,
    colorClass: 'text-dept-engineering',
  },
  {
    name: 'notes',
    displayName: 'Notes',
    icon: StickyNote,
    colorClass: 'text-accent-gold',
  },
] as const;

const urls = getServiceUrls();
export const EXTERNAL_LIST = [
  {
    name: 'flowise',
    displayName: 'Flowise AI',
    icon: Bot,
    url: urls.portal,
    colorClass: 'text-[#3ecf8e]',
  },
] as const;

export const NAV_BTN =
  'flex min-h-11 cursor-default select-none items-center rounded-full px-3 font-medium text-[13px] text-[var(--text-heading)] tracking-[0.01em] transition-colors outline-none hover:bg-white/60 data-[state=open]:bg-white/60';

export const DROPDOWN_CONTENT =
  'liquid-glass-light backdrop-blur-2xl shadow-window border border-white/20 rounded-card py-1';
