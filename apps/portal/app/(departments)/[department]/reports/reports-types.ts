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

import type { OverviewDelayHours } from '@/lib/shift-sheet-buckets';
import type { BreakdownHoursAllocation } from './breakdown-allocation';

export interface MachineOperationLogItem {
  id: string;
  date: string;
  shift: 'day' | 'night';
  machineName: string;
  machineType: string;
  operatorName: string;
  siteName: string;
  startSmu: number | null;
  endSmu: number | null;
  hoursWorked: number;
  bcmMoved: number;
  isDozer: boolean;
  delayMinutes: number;
  productionDelayMinutes?: number;
  engineeringDelayMinutes?: number;
  naturalDelayMinutes?: number;
  nonSiteDelayMinutes?: number;
  excavatorActivity?: string;
  siteGroupRole?: 'excavator' | 'rollover' | 'site_machine';
  loadsCount?: number;
  bladePasses?: number;
  status: 'completed' | 'active';
  material?: string;
  blockMined?: string;
  binFactor?: number;
  assignedExcavatorName?: string;
  delayReason?: string;
}

export interface PdfSiteGroup {
  site: string;
  excavators: MachineOperationLogItem[];
  rollovers: MachineOperationLogItem[];
  siteMachines: MachineOperationLogItem[];
  orderedMachines: MachineOperationLogItem[];
  totalHours: number;
  totalBcm: number;
  excavatorBcm: number;
  rolloverBcm: number;
  productionDelayMin: number;
  engineeringDelayMin: number;
  naturalDelayMin: number;
  nonSiteDelayMin: number;
}

export interface ShiftReportRow {
  id: string;
  site: string;
  date: string;
  shift: 'day' | 'night';
  hours: number;
  loads: number;
  haulBcm: number;
  dozerRolloverBcm: number;
  totalBcm: number;
  delayMin: number;
  dozerPasses: number;
  fuelLitres: number;
  coalTonnes: number;
  wasteTonnes: number;
  notes: string;
}

export interface EngineeringLogItem {
  id: string;
  date: string;
  shift: 'day' | 'night';
  source: 'breakdown' | 'engineering_note' | 'daily_log';
  machineName: string;
  category: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: 'open' | 'resolved';
  description: string;
  actionTaken: string;
}

export interface ShiftCoverageMissingItem {
  machineId: string;
  machineName: string;
  machineType: string;
  formPath: string;
  formLabel: string;
}

export type ReportSubtab =
  | 'shift'
  | 'day'
  | 'machine-30d'
  | 'monthly-summary'
  | 'archived'
  | 'pdf-report';

export interface FleetMachineItem {
  id: string;
  name: string;
  machineType: string;
  serialNumber: string | null;
  siteId: string | null;
  siteName: string;
  baselineSmr: number;
}

export interface FleetOperatorItem {
  id: string;
  fullName: string;
  employeeCode: string;
}

export interface MachineDailyOverviewRecord {
  machineId: string;
  machineName: string;
  machineType: string;
  serialNumber: string | null;
  siteId: string | null;
  siteName: string;
  date: string;
  dayOfMonth: number;
  shiftType: 'day' | 'night';
  startSmr: number;
  stopSmr: number;
  operatorId: string | null;
  operatorName: string | null;
  delays: OverviewDelayHours;
  comment: string;
  endsOnBreakdown: boolean;
  hasExistingOperation: boolean;
}

export interface MachineMonthlySummaryRow {
  machineId: string;
  machineName: string;
  machineType: string;
  serialNumber: string | null;
  siteName: string;
  month: string;
  daysInMonth: number;
  activeDaysLogged: number;
  openingSmr: number;
  closingSmr: number;
  totalSmrWorked: number;
  delays: OverviewDelayHours;
  productionDelayHours: number;
  nonProductionDelayHours: number;
  engineeringDelayHours: number;
  totalDelayHours: number;
  scheduledHours: number;
  availableHours: number;
  availabilityPercent: number;
  utilizationPercent: number;
  breakdownDays: number;
  hoursSinceLastBreakdown: number;
}

export interface ArchivedMachineMonthSnapshot {
  month: string;
  archivedAt: string;
  isSealed: boolean;
  machineCount: number;
  totalSmrWorked: number;
  fleetAvailabilityPercent: number;
  fleetUtilizationPercent: number;
  records: MachineDailyOverviewRecord[];
  summaries: MachineMonthlySummaryRow[];
}

export interface PdfReportDataPayload {
  title: string;
  subtitle: string;
  kpis: Array<{ label: string; value: string }>;
  tableHeaders: string[];
  tableRows: string[][];
}

export interface ReportsDashboardClientProps {
  departmentId: string;
  departmentSlug: string;
  departmentName: string;
  isControlRoom: boolean;
  initialTab?: ReportSubtab;
  todayStr: string;
  currentShift: 'day' | 'night';
  fromDateStr: string;
  toDateStr: string;
  totalFleetCount: number;
  coveredFleetCount: number;
  missingCoverage: ShiftCoverageMissingItem[];
  shiftRows: ShiftReportRow[];
  machineOperationLogs: MachineOperationLogItem[];
  engineeringLogs: EngineeringLogItem[];
  csvContent: string;
  exportRows: Record<string, string | number>[];
  pdfReportData: PdfReportDataPayload;
  queryWarnings?: string[];
  fleetMachines?: FleetMachineItem[];
  fleetOperators?: FleetOperatorItem[];
  machineDailyRecords?: MachineDailyOverviewRecord[];
  breakdownAllocations?: BreakdownHoursAllocation[];
}

export interface ReportsKpiStats {
  totalHours: number;
  totalLoads: number;
  totalHaulBcm: number;
  totalDozerBcm: number;
  totalBcm: number;
  totalDelayMin: number;
  totalPasses: number;
  todayBcm: number;
  todayLoads: number;
  todayHours: number;
  openIssues: number;
  resolvedIssues: number;
  coveragePct: number;
  bcmPerHour: number;
}

export interface ShiftComparisonMetrics {
  dayBcm: number;
  nightBcm: number;
  dayLoads: number;
  nightLoads: number;
  dayHours: number;
  nightHours: number;
  dayDelays: number;
  nightDelays: number;
  dayPct: number;
  nightPct: number;
}

export interface SiteBreakdownItem {
  site: string;
  bcm: number;
  loads: number;
  hours: number;
  delays: number;
  pct: number;
  bcmPerHour: number;
}

export interface DailyAggregatedRow {
  date: string;
  sites: Set<string>;
  shiftsLogged: Set<string>;
  hours: number;
  loads: number;
  haulBcm: number;
  dozerRolloverBcm: number;
  totalBcm: number;
  delayMin: number;
  dozerPasses: number;
  fuelLitres: number;
  coalTonnes: number;
  wasteTonnes: number;
  notes: string[];
  siteList: string[];
  shiftCount: number;
  bcmPct: number;
  bcmPerHour: number;
}

export interface MonthlyRollupItem {
  month: string;
  shiftCount: number;
  hours: number;
  loads: number;
  haulBcm: number;
  dozerRolloverBcm: number;
  totalBcm: number;
  delayMin: number;
}

export interface ArchivedReportData {
  historicalRows: ShiftReportRow[];
  monthlyRollups: MonthlyRollupItem[];
  priorDaysRows: ShiftReportRow[];
}
