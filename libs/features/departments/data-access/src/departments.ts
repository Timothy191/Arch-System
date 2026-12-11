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

export interface QuickAction {
  label: string;
  href: string;
}

export interface Department {
  name: string;
  displayName: string;
  /** Root URL path segment for this department (e.g. `/drilling`) */
  route: string;
  icon: string;
  description: string;
  color: string;
  type: 'standard' | 'control_room';
  status?: 'active' | 'maintenance' | 'alert';
  gridSpan?: string;
  stats?: {
    label: string;
    value: string;
  };
  trend?: number[];
  actions?: QuickAction[];
}

export const DEPARTMENTS: Department[] = [
  {
    name: 'admin',
    displayName: 'Administration',
    route: '/admin',
    icon: 'Wrench',
    description:
      'Sites, machinery fleet, operational targets (Shift, Daily, Monthly), users & roles, settings & integrations',
    color: 'violet',
    type: 'standard',
    status: 'active',
    gridSpan: 'md:col-span-1 xl:col-span-1',
    stats: { label: 'Active Users', value: '—' },
    actions: [
      { label: 'Sites', href: '/admin?tab=sites' },
      { label: 'Fleet', href: '/admin?tab=fleet' },
      { label: 'Targets', href: '/admin?tab=targets' },
      { label: 'Users', href: '/admin?tab=users' },
      { label: 'Departments', href: '/admin?tab=departments' },
      { label: 'Audit Logs', href: '/admin?tab=audit-logs' },
      { label: 'System Logs', href: '/admin?tab=system-logs' },
      { label: 'Settings', href: '/admin?tab=settings' },
      { label: 'Integrations', href: '/admin?tab=integrations' },
    ],
  },
  {
    name: 'access-control',
    displayName: 'Access Control',
    route: '/access-control',
    icon: 'ShieldCheck',
    description: 'Site access, badging & security',
    color: 'blue',
    type: 'standard',
    status: 'active',
    gridSpan: 'md:col-span-1 xl:col-span-1',
    actions: [
      { label: 'Print Cards', href: '/access-control/print-cards' },
      { label: 'QR & RFID Codes', href: '/access-control/qr-codes' },
      { label: 'Access Logs', href: '/access-control/access-logs' },
      { label: 'Badges', href: '/access-control/badges' },
    ],
  },
  {
    name: 'production',
    displayName: 'Production',
    route: '/production',
    icon: 'Factory',
    description: 'Coal yield, tonnage & extraction tracking',
    color: 'emerald',
    type: 'standard',
    status: 'active',
    gridSpan: 'md:col-span-1 xl:col-span-1',
    stats: { label: 'Yield', value: '85%' },
    trend: [78, 80, 79, 82, 83, 84, 85, 86],
    actions: [
      { label: 'Targets', href: '/production/daily-log' },
      { label: 'Reports', href: '/production/reports' },
    ],
  },
  {
    name: 'drilling',
    displayName: 'Drilling',
    route: '/drilling',
    icon: 'Drill',
    description: 'Drill rig operations & bit depth telemetry',
    color: 'blue',
    type: 'standard',
    status: 'active',
    gridSpan: 'md:col-span-1 xl:col-span-1',
    stats: { label: 'Depth', value: '1,240m' },
    trend: [1180, 1195, 1205, 1210, 1220, 1235, 1240, 1245],
    actions: [
      { label: 'View Logs', href: '/drilling/drilling-operations' },
      { label: 'Reports', href: '/drilling/reports' },
    ],
  },
  {
    name: 'plant-processing',
    displayName: 'Plant Processing',
    route: '/plant-processing',
    icon: 'Factory',
    description:
      'Coal wash plant operations, dense media separation, crusher throughput & yield telemetry',
    color: 'amber',
    type: 'standard',
    status: 'active',
    gridSpan: 'md:col-span-1 xl:col-span-1',
    stats: { label: 'Plant Yield', value: '91.4%' },
    trend: [87, 88, 89, 90, 89, 91, 91, 92],
    actions: [
      { label: 'Hourly Sheet', href: '/plant-processing/hourly-sheet' },
      { label: 'Log Delays', href: '/plant-processing/delays' },
    ],
  },
  {
    name: 'plant-inventory',
    displayName: 'Plant Inventory',
    route: '/plant-inventory',
    icon: 'Package',
    description:
      'Track stock at plant equipment level — consumables, reagents, and wear spares allocated to crushers, screens, pumps, cyclones, and other CHPP equipment (not mobile mining machines).',
    color: 'emerald',
    type: 'standard',
    status: 'active',
    gridSpan: 'md:col-span-1 xl:col-span-1',
    stats: { label: 'Equipment Stock Lines', value: '0' },
    trend: [42500, 43800, 44600, 45200, 46100, 46900, 47500, 48200],
    actions: [
      { label: 'Inventory List', href: '/plant-inventory/daily-log' },
      { label: 'Stock Required', href: '/plant-inventory/history' },
    ],
  },
  {
    name: 'engineering',
    displayName: 'Engineering',
    route: '/engineering',
    icon: 'Wrench',
    description: 'Equipment specs, maintenance & CAD',
    color: 'violet',
    type: 'standard',
    status: 'active',
    gridSpan: 'md:col-span-1 xl:col-span-1',
    stats: { label: 'Pending', value: '12' },
    trend: [8, 10, 9, 11, 12, 11, 12, 13],
    actions: [
      { label: 'Breakdowns', href: '/engineering/breakdowns' },
      { label: 'Tires', href: '/engineering/tire-management' },
    ],
  },
  {
    name: 'control-room',
    displayName: 'Control Room',
    route: '/control-room',
    icon: 'Monitor',
    description: 'SCADA systems & real-time monitoring',
    color: 'red',
    type: 'control_room',
    status: 'active',
    gridSpan: 'md:col-span-1 xl:col-span-1',
    stats: { label: 'Alerts', value: '0' },
    trend: [2, 1, 1, 0, 0, 0, 0, 0],
    actions: [
      { label: 'Hourly Loads', href: '/control-room/hourly-loads' },
      { label: 'Machine Operations', href: '/control-room/machine-operations' },
    ],
  },
  {
    name: 'availability-utilization',
    displayName: 'Availability & Utilization',
    route: '/availability-utilization',
    icon: 'Activity',
    description:
      'Fleet mechanical availability, equipment utilization, 30-day activity ledgers & monthly SMR summaries',
    color: 'blue',
    type: 'standard',
    status: 'active',
    gridSpan: 'md:col-span-1 xl:col-span-1',
    stats: { label: 'Availability', value: '94.6%' },
    trend: [91, 92, 93, 92, 94, 95, 94, 96],
    actions: [
      { label: 'Activity Ledger', href: '/availability-utilization?tab=machine-30d' },
      { label: 'Monthly Summary', href: '/availability-utilization?tab=monthly-summary' },
      { label: 'Shift View', href: '/availability-utilization?tab=shift' },
      { label: 'PDF Report', href: '/availability-utilization?tab=pdf-report' },
    ],
  },
  {
    name: 'overview',
    displayName: 'System Overview',
    route: '/overview',
    icon: 'Activity',
    description: 'System topology, architectural maps & live audit compliance',
    color: 'blue',
    type: 'standard',
    status: 'active',
    gridSpan: 'md:col-span-1 xl:col-span-1',
    stats: { label: 'Score', value: '100%' },
    trend: [98, 98, 99, 99, 100, 100, 100, 100],
    actions: [
      { label: 'Overview', href: '/overview' },
      { label: 'Audit Reports', href: '/overview?tab=audit' },
    ],
  },
  {
    name: 'database',
    displayName: 'Database',
    route: '/database',
    icon: 'Database',
    description:
      'Cross-department PostgreSQL 17 registry, visual ER schemas, master data panels & readiness reports',
    color: 'emerald',
    type: 'standard',
    status: 'active',
    gridSpan: 'md:col-span-1 xl:col-span-1',
    stats: { label: 'Queries/s', value: '342' },
    trend: [300, 310, 315, 320, 330, 342, 340, 345],
    actions: [
      { label: 'Schemas', href: '/database/schemas' },
      { label: 'Panels', href: '/database/panels' },
      { label: 'Reports', href: '/database/reports' },
    ],
  },
  {
    name: 'office',
    displayName: 'Office',
    route: '/office',
    icon: 'Briefcase',
    description:
      'Enterprise AI Office suite (GenOffice), metallurgical cost modeling, executive reporting & multi-format document export',
    color: 'amber',
    type: 'standard',
    status: 'active',
    gridSpan: 'md:col-span-1 xl:col-span-1',
    stats: { label: 'Workspace', value: 'GenOffice AI' },
    trend: [92, 94, 95, 96, 97, 98, 99, 100],
    actions: [
      { label: 'Office Workspace', href: '/office' },
      { label: 'Artifact Studio', href: '/office/panels' },
      { label: 'Documents', href: '/office/documents' },
    ],
  },
  {
    name: 'executive',
    displayName: 'Executive Dashboard',
    route: '/hub/executive',
    icon: 'BarChart3',
    description:
      'Cross-departmental production reconciliation, MTD coal & waste tonnage, fleet availability & executive KPI analytics',
    color: 'amber',
    type: 'standard',
    status: 'active',
    gridSpan: 'md:col-span-1 xl:col-span-1',
    stats: { label: 'Reconciliation', value: '99.4%' },
    trend: [96, 97, 98, 98, 99, 99, 99, 100],
    actions: [
      { label: 'Executive Dashboard', href: '/hub/executive' },
      { label: 'Shift Reports', href: '/control-room/reports' },
    ],
  },
  {
    name: 'presentation',
    displayName: 'Presentation',
    route: '/presentation',
    icon: 'Presentation',
    description:
      'Prebuilt executive & investor briefing deck, live platform telemetry, architecture walkthroughs & system documentation',
    color: 'amber',
    type: 'standard',
    status: 'active',
    gridSpan: 'md:col-span-1 xl:col-span-1',
    stats: { label: 'Briefing', value: '12 Slides' },
    trend: [94, 95, 96, 97, 98, 99, 100, 100],
    actions: [
      { label: 'Launch Presentation', href: '/presentation' },
      { label: 'System Docs', href: '/presentation/documentation' },
      { label: 'Investor Pack PDF', href: '/presentation/investor-pack' },
    ],
  },
  {
    name: 'audit-equipment',
    displayName: 'Audit Equipment',
    route: '/audit-equipment',
    icon: 'ClipboardCheck',
    description:
      'Handheld C66 scanner verification, calibration readiness, and site tools audit logs & compliance sign-off',
    color: 'amber',
    type: 'standard',
    status: 'active',
    gridSpan: 'md:col-span-1 xl:col-span-1',
    stats: { label: 'Audits', value: '2 Modules' },
    trend: [95, 96, 97, 97, 98, 99, 100, 100],
    actions: [
      { label: 'Scanner Audit', href: '/audit-equipment/scanner-audit' },
      { label: 'Tools Audit', href: '/audit-equipment/tools-audit' },
    ],
  },
];

export const PRODUCTIVITY_TOOLS = [
  {
    name: 'tasks',
    displayName: 'Tasks',
    icon: 'CheckSquare',
    description: 'Manage your daily to-do list',
    color: 'emerald',
  },
  {
    name: 'documents',
    displayName: 'Documents',
    icon: 'FileText',
    description: 'Access shared files & templates',
    color: 'blue',
  },
  {
    name: 'schedule',
    displayName: 'Schedule',
    icon: 'Calendar',
    description: 'View site-wide shift calendar',
    color: 'blue',
  },
  {
    name: 'calculations',
    displayName: 'Calculations',
    icon: 'Calculator',
    description: 'Quick operational formulas',
    color: 'violet',
  },
  {
    name: 'notes',
    displayName: 'Notes',
    icon: 'StickyNote',
    description: 'Personal and shared site notes',
    color: 'cyan',
  },
];

export const PRODUCTION_TABS = [
  { name: 'dashboard', label: 'Dashboard', icon: 'BarChart2' },
  { name: 'daily-log', label: 'Targets', icon: 'Target' },
  { name: 'machines', label: 'Machines', icon: 'Cpu' },
  { name: 'history', label: 'Performance', icon: 'TrendingUp' },
  { name: 'reports', label: 'Reports', icon: 'FileText' },
] as const;

export const DEPARTMENT_TABS = [
  { name: 'dashboard', label: 'Dashboard', icon: 'BarChart2' },
  { name: 'daily-log', label: 'Daily Log', icon: 'ClipboardList' },
  { name: 'machines', label: 'Machines', icon: 'Cpu' },
  { name: 'history', label: 'History', icon: 'History' },
  { name: 'reports', label: 'Reports', icon: 'FileText' },
  { name: 'tools', label: 'Tools', icon: 'Wrench' },
] as const;

/**
 * Control Room specific tabs - optimized for mining operations monitoring
 * with automation-focused design for operators
 * AGENT-TRACE: Removed 'operational-delays' tab as delay tracking is now integrated
 * into machine-operations page. The old operational_delays table was deprecated
 * in favor of delay_entries, which are managed within the Machine Ops interface.
 */
export const CONTROL_ROOM_TABS = [
  { name: 'dashboard', label: 'Dashboard', icon: 'BarChart2' },
  { name: 'excavator-activity', label: 'Excavator Activity', icon: 'Pickaxe' },
  { name: 'hourly-loads', label: 'Hourly Loads', icon: 'Clock' },
  { name: 'machine-operations', label: 'Machine Operations', icon: 'Cpu' },
  { name: 'engineering-notes', label: 'Delays', icon: 'ClipboardList' },
  { name: 'reports', label: 'Reports', icon: 'FileText' },
] as const;

export const ENGINEERING_TABS = [
  { name: 'dashboard', label: 'Dashboard', icon: 'BarChart2' },
  { name: 'breakdowns', label: 'Breakdowns', icon: 'AlertTriangle' },
  { name: 'tire-management', label: 'Tire Management', icon: 'CircleDot' },
  { name: 'daily-log', label: 'Daily Log', icon: 'ClipboardList' },
  { name: 'machines', label: 'Machines', icon: 'Cpu' },
  { name: 'history', label: 'History', icon: 'History' },
  { name: 'reports', label: 'Reports', icon: 'FileText' },
] as const;

/**
 * Drilling specific tabs — rig operations lead, followed by core operational pages
 * (Daily Log, History, Reports). Tools are excluded from Drilling.
 * AGENT-TRACE: 'machines' tab removed per design feedback iteration.
 */
export const DRILLING_TABS = [
  { name: 'dashboard', label: 'Dashboard', icon: 'BarChart2' },
  { name: 'drilling-operations', label: 'Drilling Operations', icon: 'Drill' },
  { name: 'daily-log', label: 'Daily Log', icon: 'ClipboardList' },
  { name: 'history', label: 'History', icon: 'History' },
  { name: 'reports', label: 'Reports', icon: 'FileText' },
] as const;

/**
 * Access Control specific tabs - focused on security, badging, and site personnel
 */
export const ACCESS_CONTROL_TABS = [
  { name: 'dashboard', label: 'Dashboard', icon: 'BarChart2' },
  { name: 'muster', label: 'On-Site', icon: 'LifeBuoy' },
  { name: 'print-cards', label: 'Print Cards', icon: 'Printer' },
  { name: 'qr-codes', label: 'QR & RFID Codes', icon: 'QrCode' },
  { name: 'access-logs', label: 'Access Logs', icon: 'ShieldCheck' },
  { name: 'visitors', label: 'Visitors', icon: 'Users' },
  { name: 'badges', label: 'Badges', icon: 'CreditCard' },
  { name: 'expired', label: 'Expired', icon: 'ShieldOff' },
  { name: 'reports', label: 'Reports', icon: 'FileText' },
] as const;

/**
 * Database specific tabs - focused on schema definitions and telemetry
 */
export const DATABASE_TABS = [
  { name: 'dashboard', label: 'Dashboard', icon: 'BarChart2' },
  { name: 'schemas', label: 'Schemas', icon: 'Database' },
  { name: 'panels', label: 'Panels', icon: 'Activity' },
  { name: 'reports', label: 'Reports', icon: 'FileText' },
] as const;

/**
 * Plant & Processing specific tabs - Dashboard, Hourly Sheet, and Delays
 */
export const PLANT_PROCESSING_TABS = [
  { name: 'dashboard', label: 'Dashboard', icon: 'BarChart2' },
  { name: 'hourly-sheet', label: 'Hourly Sheet', icon: 'Clock' },
  { name: 'delays', label: 'Delays', icon: 'AlertTriangle' },
  { name: 'reports', label: 'Reports', icon: 'FileText' },
] as const;

/**
 * Plant Inventory specific tabs - Stock Control Department tracking stock at plant equipment
 */
export const PLANT_INVENTORY_TABS = [
  { name: 'dashboard', label: 'Dashboard', icon: 'BarChart3' },
  { name: 'daily-log', label: 'Inventory List', icon: 'ClipboardList' },
  { name: 'machines', label: 'Item List', icon: 'Package' },
  { name: 'history', label: 'Stock Required', icon: 'AlertTriangle' },
  { name: 'reports', label: 'Reports', icon: 'FileText' },
  { name: 'tools', label: 'History of Used', icon: 'History' },
] as const;

/**
 * Availability & Utilization specific tabs - 30-Day Activity Ledger, Monthly Summary, Shift View, PDF Report & Archives
 */
export const AVAILABILITY_UTILIZATION_TABS = [
  { name: 'reports?tab=machine-30d', label: '30-Day Activity', icon: 'BarChart2' },
  { name: 'reports?tab=monthly-summary', label: 'Monthly Summary', icon: 'BarChart3' },
  { name: 'reports?tab=shift', label: 'Shift View', icon: 'Clock' },
  { name: 'reports?tab=pdf-report', label: 'PDF Report', icon: 'FileText' },
  { name: 'reports?tab=archived', label: 'Archived', icon: 'History' },
] as const;

export const OFFICE_TABS = [
  { name: 'dashboard', label: 'Office Workspace', icon: 'Briefcase' },
  { name: 'panels', label: 'Office Panels', icon: 'Layers' },
  { name: 'documents', label: 'Documents', icon: 'FileText' },
] as const;

export const PRESENTATION_TABS = [
  { name: 'dashboard', label: 'Presentation Deck', icon: 'Presentation' },
  { name: 'documentation', label: 'System Documentation', icon: 'BookOpen' },
  { name: 'architecture', label: 'Architecture & Modules', icon: 'Layers' },
  { name: 'investor-pack', label: 'Investor Pack & PDF', icon: 'FileText' },
] as const;

export const AUDIT_EQUIPMENT_TABS = [
  { name: 'scanner-audit', label: 'Scanner Audit', icon: 'QrCode' },
  { name: 'tools-audit', label: 'Tools Audit', icon: 'Wrench' },
] as const;

/**
 * Administration console sidebar — mirrors the canonical department layout
 * instead of the legacy horizontal header navigation.
 */
export const ADMIN_DEPARTMENT = DEPARTMENTS.find((department) => department.name === 'admin')!;

export const ADMIN_TABS = [
  { name: 'dashboard', label: 'General', icon: 'Settings' },
  { name: 'support', label: 'Remote Support', icon: 'LifeBuoy' },
  { name: 'workflows', label: 'n8n Workflows', icon: 'Workflow' },
  { name: 'redis', label: 'RedisInsight', icon: 'Database' },
  { name: 'ai-metrics', label: 'AI Metrics', icon: 'Activity' },
  { name: 'observability', label: 'Observability & CI', icon: 'Monitor' },
  { name: 'cloudflare', label: 'Cloudflare Edge', icon: 'Cloud' },
] as const;

const DEPARTMENT_TABS_MAP: Record<
  string,
  readonly { name: string; label: string; icon: string }[]
> = {
  production: PRODUCTION_TABS,
  'control-room': CONTROL_ROOM_TABS,
  'access-control': ACCESS_CONTROL_TABS,
  engineering: ENGINEERING_TABS,
  drilling: DRILLING_TABS,
  database: DATABASE_TABS,
  'plant-processing': PLANT_PROCESSING_TABS,
  'plant-inventory': PLANT_INVENTORY_TABS,
  'availability-utilization': AVAILABILITY_UTILIZATION_TABS,
  office: OFFICE_TABS,
  presentation: PRESENTATION_TABS,
  'audit-equipment': AUDIT_EQUIPMENT_TABS,
  admin: ADMIN_TABS,
};

/**
 * Get tabs for a specific department
 * AGENT-TRACE: Constant-time O(1) tab map lookup replacing 8-branch conditional ladder
 */
export function getDepartmentTabs(departmentName: string) {
  return DEPARTMENT_TABS_MAP[departmentName] ?? DEPARTMENT_TABS;
}

/**
 * Resolve the root route for a department by name or throw if unknown.
 */
export function getDepartmentRoute(departmentName: string): string {
  const dept = DEPARTMENTS.find((d) => d.name === departmentName);
  if (!dept) throw new Error(`Unknown department: ${departmentName}`);
  return dept.route;
}

/**
 * Build a department sub-route path. e.g. getDepartmentSubRoute("drilling", "machines") -> "/drilling/machines"
 */
export function getDepartmentSubRoute(departmentName: string, tab: string): string {
  return `${getDepartmentRoute(departmentName)}/${tab}`;
}

/**
 * Type-safe list of all valid department slugs for route validation.
 */
export const DEPARTMENT_SLUGS = DEPARTMENTS.map((d) => d.name) as readonly string[];

// ============================================================================
// AGENT-TRACE: Department Operational Domain Models & Telemetry Contracts
// ============================================================================

export interface DrillOperationRecord {
  id: string;
  machineId: string;
  departmentId: string;
  operationDate: string;
  openHours: number | null;
  closeHours: number | null;
  totalHours: number | null;
  holes: number;
  metersDrilled: number;
  blockDrilled: string | null;
  productionDelays: number;
  nonProductionalDelays: number;
  engineeringDelays: number;
  status: 'active' | 'completed' | 'cancelled' | 'maintenance';
}

export interface ProductionYieldRecord {
  id: string;
  dailyLogId: string;
  departmentId: string;
  logDate: string;
  shift: 'day' | 'night';
  coalTonnes: number;
  wasteTonnes: number;
  totalYieldPercentage?: number;
}
