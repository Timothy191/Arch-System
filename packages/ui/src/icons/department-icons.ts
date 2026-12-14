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

import type { LucideIcon } from 'lucide-react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowDownUp,
  Bell,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Compass,
  CreditCard,
  Database,
  Download,
  Drill,
  Eye,
  Factory,
  Filter,
  GraduationCap,
  HardHat,
  HelpCircle,
  History,
  Layers,
  Lock,
  LogOut,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  MoreVertical,
  Orbit,
  Package,
  Pencil,
  Play,
  Plus,
  Power,
  Presentation,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Square,
  TowerControl,
  Truck,
  Upload,
  User,
  Users,
  Wifi,
  WifiOff,
  Wrench,
  XCircle,
} from 'lucide-react';

/**
 * Single Source of Truth (SSoT) Department Lucide Icon Registry.
 * Maps every operational department to its canonical, standardized Lucide icon.
 */
export const DEPARTMENT_ICON_REGISTRY: Record<string, LucideIcon> = {
  admin: Wrench,
  'access-control': ShieldCheck,
  production: Factory,
  drilling: Drill,
  'plant-processing': Factory,
  'plant-inventory': Package,
  engineering: Wrench,
  'control-room': TowerControl,
  fleet: Truck,
  database: Database,
  office: Briefcase,
  presentation: Presentation,
  'audit-equipment': ClipboardCheck,
  finance: CreditCard,
  safety: HardHat,
  hr: GraduationCap,
  analytics: Orbit,
  exploration: Compass,
  energy: Orbit,
};

/**
 * Standard Operational Actions & Status Icon Registry.
 * Guarantees visual consistency across action buttons, toolbars, and status badges.
 */
export const ACTION_ICON_REGISTRY = {
  search: Search,
  add: Plus,
  edit: Pencil,
  view: Eye,
  export: Download,
  import: Upload,
  history: History,
  settings: Settings,
  notifications: Bell,
  filter: Filter,
  sort: ArrowDownUp,
  refresh: RefreshCw,
  print: Printer,
  user: User,
  users: Users,
  logout: LogOut,
  moreHorizontal: MoreHorizontal,
  moreVertical: MoreVertical,
  chevronDown: ChevronDown,
  chevronUp: ChevronUp,
  chevronLeft: ChevronLeft,
  chevronRight: ChevronRight,
  maximize: Maximize2,
  minimize: Minimize2,
} as const;

/**
 * Standard Status & Feedback Icon Registry.
 */
export const STATUS_ICON_REGISTRY = {
  success: CheckCircle2,
  confirmed: CheckCircle2,
  warning: AlertTriangle,
  error: XCircle,
  critical: AlertOctagon,
  info: HelpCircle,
  online: Wifi,
  offline: WifiOff,
  active: Play,
  standby: Clock,
  stopped: Square,
  maintenance: Wrench,
  reset: RotateCcw,
  power: Power,
  shield: Shield,
  lock: Lock,
} as const;

/**
 * Get canonical department icon with fallback to Layers icon.
 */
export function getDepartmentIcon(deptName: string): LucideIcon {
  const normalized = deptName.toLowerCase().trim();
  return DEPARTMENT_ICON_REGISTRY[normalized] ?? Layers;
}

/**
 * Get canonical action icon.
 */
export function getActionIcon(action: keyof typeof ACTION_ICON_REGISTRY): LucideIcon {
  return ACTION_ICON_REGISTRY[action];
}

/**
 * Get canonical status icon.
 */
export function getStatusIcon(status: keyof typeof STATUS_ICON_REGISTRY): LucideIcon {
  return STATUS_ICON_REGISTRY[status];
}
