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

interface DelayEntry {
  id: string;
  delay_category_id: string;
  delay_start_time: string;
  delay_end_time: string;
  duration_hours: number;
  is_manual_override: boolean;
  status: 'draft' | 'committed';
  delay_category?: {
    name: string;
  };
}

export interface MachineOperation {
  id: string;
  machine_id: string;
  operator_id: string | null;
  site_id: string | null;
  shift_type: 'day' | 'night';
  start_time: string;
  end_time: string | null;
  hours_worked: number | null;
  start_smu?: number | null;
  end_smu?: number | null;
  block_drilled?: string | null;
  meters_drilled?: number | null;
  holes_drilled?: number | null;
  machine?: {
    name: string;
    machine_type?: string;
    bin_factor?: number;
    serial_number?: string | null;
  } | null;
  operator?: { full_name: string } | null;
  site?: { name: string } | null;
  delay_entries?: DelayEntry[];
}

export interface HourlyLoadSummary {
  machine_id: string;
  shift_type: string;
  total_loads: number;
}

export interface Breakdown {
  id: string;
  fleet_id: string;
  reason: string;
  repair_notes: string | null;
  status: string;
  date_in: string;
  date_out: string | null;
}

export interface MachineItem {
  id: string;
  name: string;
  machine_type: string;
  serial_number: string | null;
  site_id?: string | null;
  latest_smu?: number | null;
  previous_stop_smu?: number | null;
  bin_factor?: number | null;
  site?: { name: string; site_code?: string } | null;
  active?: boolean;
}

export interface MachineOperationsListProps {
  operations: MachineOperation[];
  todayLoads?: HourlyLoadSummary[];
  activeBreakdowns?: Breakdown[];
  machines?: MachineItem[];
  engineeringDelaysByMachine?: Record<string, { hours: number; reasons: string[]; status: string }>;
}

export type FilterStatus = 'all' | 'operating' | 'standby' | 'breakdown' | 'inactive';

export type MachineCategory = 'all' | 'adt' | 'excavator' | 'drill' | 'dozer' | 'ancillary';

export function getMachineCategory(machineType: string): MachineCategory {
  const normalized = (machineType || '').toLowerCase();
  if (normalized.includes('drill')) return 'drill';
  if (normalized.includes('dozer')) return 'dozer';
  if (normalized.includes('excavator') || normalized === 'ex') return 'excavator';
  if (
    normalized.includes('dump') ||
    normalized.includes('adt') ||
    normalized.includes('truck') ||
    normalized.includes('haul')
  ) {
    return 'adt';
  }
  return 'ancillary';
}

export const MACHINE_CATEGORY_LABELS: Record<MachineCategory, string> = {
  all: 'All Categories',
  adt: 'Dump Trucks (ADT)',
  excavator: 'Excavators',
  drill: 'Drill Rigs',
  dozer: 'Dozers',
  ancillary: 'Ancillary / Other',
} as const;

export interface MachineWithMeta {
  machine: MachineItem;
  breakdown: Breakdown | undefined;
  operations: MachineOperation[];
  status: 'breakdown' | 'in-progress' | 'operating' | 'standby' | 'inactive';
  category: MachineCategory;
  totalHours: number;
}

export interface MachineStatusCounts {
  total: number;
  operating: number;
  standby: number;
  breakdown: number;
  inactive: number;
  // Category counts
  allCategories: number;
  adt: number;
  excavator: number;
  drill: number;
  dozer: number;
  ancillary: number;
}

export function formatTime(timeStr: string): string {
  return timeStr.slice(0, 5);
}

export function buildLoadsByMachineMap(todayLoads: HourlyLoadSummary[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const load of todayLoads || []) {
    if (!load.machine_id) continue;
    const current = map.get(load.machine_id) || 0;
    map.set(load.machine_id, current + (load.total_loads || 0));
  }
  return map;
}

export function buildBreakdownsByFleetIdMap(activeBreakdowns: Breakdown[]): Map<string, Breakdown> {
  const map = new Map<string, Breakdown>();
  for (const breakdown of activeBreakdowns || []) {
    if (breakdown.fleet_id) {
      map.set(breakdown.fleet_id, breakdown);
    }
  }
  return map;
}

export function buildOperationsByMachineMap(
  operations: MachineOperation[]
): Map<string, MachineOperation[]> {
  const map = new Map<string, MachineOperation[]>();
  for (const op of operations) {
    if (!op.machine_id) continue;
    const list = map.get(op.machine_id) || [];
    list.push(op);
    map.set(op.machine_id, list);
  }
  return map;
}

export function buildLegacySiteEntries(
  operations: MachineOperation[],
  machines: MachineItem[] | undefined
): Array<[string, { siteName: string; operations: MachineOperation[] }]> | null {
  if (machines !== undefined) return null;

  const siteMap = new Map<string, { siteName: string; operations: MachineOperation[] }>();

  for (const op of operations) {
    const siteKey = op.site_id ?? '__none__';
    const siteName = op.site?.name ?? 'No Site Assigned';
    if (!siteMap.has(siteKey)) {
      siteMap.set(siteKey, { siteName, operations: [] });
    }
    siteMap.get(siteKey)!.operations.push(op);
  }

  return Array.from(siteMap.entries()).sort(([a], [b]) => {
    if (a === '__none__') return 1;
    if (b === '__none__') return -1;
    return 0;
  });
}

export function buildFleetMachinesList(
  machines: MachineItem[] | undefined,
  operations: MachineOperation[]
): MachineItem[] {
  if (!machines) return [];
  const list: MachineItem[] = [...machines];
  const knownIds = new Set(machines.map((m) => m.id));

  for (const op of operations) {
    if (op.machine_id && !knownIds.has(op.machine_id)) {
      knownIds.add(op.machine_id);
      list.push({
        id: op.machine_id,
        name: op.machine?.name || 'Unknown Machine',
        machine_type: op.machine?.machine_type || 'Unknown Type',
        serial_number: op.machine?.serial_number || null,
        bin_factor: op.machine?.bin_factor,
        site_id: op.site_id,
        site: op.site ? { name: op.site.name } : null,
        latest_smu: op.end_smu ?? op.start_smu ?? null,
      });
    }
  }

  return list;
}

export function computeMachinesWithMeta(
  fleetMachines: MachineItem[],
  breakdownsByFleetId: Map<string, Breakdown>,
  operationsByMachine: Map<string, MachineOperation[]>
): MachineWithMeta[] {
  return fleetMachines.map((machine) => {
    const breakdown =
      breakdownsByFleetId.get(machine.id) ||
      breakdownsByFleetId.get(machine.name) ||
      (machine.serial_number ? breakdownsByFleetId.get(machine.serial_number) : undefined);
    const isBreakdown = breakdown?.status === 'active';

    const machineOps = operationsByMachine.get(machine.id) || [];
    const hasOps = machineOps.length > 0;

    // Single-pass computation for machine operation metrics (total hours and in-progress status)
    // to eliminate multiple array iterations (.some() and .reduce()) per fleet machine.
    let isInProgress = false;
    let totalHours = 0;
    for (const op of machineOps) {
      if (op.end_smu == null && op.end_time === null) {
        isInProgress = true;
      }
      if (op.hours_worked) {
        totalHours += op.hours_worked;
      }
    }

    let status: 'breakdown' | 'in-progress' | 'operating' | 'standby' | 'inactive';
    if (machine.active === false) {
      status = 'inactive';
    } else if (isBreakdown) {
      status = 'breakdown';
    } else if (isInProgress) {
      status = 'in-progress';
    } else if (hasOps) {
      status = 'operating';
    } else {
      status = 'standby';
    }

    return {
      machine,
      breakdown,
      operations: machineOps,
      status,
      category: getMachineCategory(machine.machine_type),
      totalHours,
    };
  });
}

export function computeMachineStatusCounts(
  machinesWithMeta: MachineWithMeta[]
): MachineStatusCounts {
  let operating = 0;
  let standby = 0;
  let breakdown = 0;
  let inactive = 0;

  let adt = 0;
  let excavator = 0;
  let drill = 0;
  let dozer = 0;
  let ancillary = 0;

  for (const item of machinesWithMeta) {
    if (item.status === 'breakdown') {
      breakdown++;
    } else if (item.status === 'operating' || item.status === 'in-progress') {
      operating++;
    } else if (item.status === 'inactive') {
      inactive++;
    } else {
      standby++;
    }

    switch (item.category) {
      case 'adt':
        adt++;
        break;
      case 'excavator':
        excavator++;
        break;
      case 'drill':
        drill++;
        break;
      case 'dozer':
        dozer++;
        break;
      default:
        ancillary++;
        break;
    }
  }

  return {
    total: machinesWithMeta.length,
    operating,
    standby,
    breakdown,
    inactive,
    allCategories: machinesWithMeta.length,
    adt,
    excavator,
    drill,
    dozer,
    ancillary,
  };
}

export function filterMachinesWithMeta(
  machinesWithMeta: MachineWithMeta[],
  filterStatus: FilterStatus,
  searchQuery: string,
  categoryFilter?: MachineCategory
): MachineWithMeta[] {
  return machinesWithMeta.filter((item) => {
    if (categoryFilter && categoryFilter !== 'all' && item.category !== categoryFilter) {
      return false;
    }

    if (
      filterStatus === 'operating' &&
      item.status !== 'operating' &&
      item.status !== 'in-progress'
    ) {
      return false;
    }
    if (filterStatus === 'standby' && item.status !== 'standby') {
      return false;
    }
    if (filterStatus === 'breakdown' && item.status !== 'breakdown') {
      return false;
    }
    if (filterStatus === 'inactive' && item.status !== 'inactive') {
      return false;
    }

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase().trim();
      const nameMatch = item.machine.name.toLowerCase().includes(query);
      const typeMatch = item.machine.machine_type.toLowerCase().includes(query);
      const snMatch = item.machine.serial_number?.toLowerCase().includes(query) ?? false;
      const siteMatch = item.machine.site?.name?.toLowerCase().includes(query) ?? false;
      return nameMatch || typeMatch || snMatch || siteMatch;
    }

    return true;
  });
}

export function groupMachinesBySite(
  filteredMachines: MachineWithMeta[]
): Array<[string, { siteName: string; siteCode?: string; items: MachineWithMeta[] }]> {
  const map = new Map<string, { siteName: string; siteCode?: string; items: MachineWithMeta[] }>();

  for (const item of filteredMachines) {
    const siteKey = item.machine.site_id || item.machine.site?.name || '__unassigned__';
    const siteName = item.machine.site?.name || 'Unassigned Site';
    const siteCode = item.machine.site?.site_code;

    if (!map.has(siteKey)) {
      map.set(siteKey, { siteName, siteCode, items: [] });
    }
    map.get(siteKey)!.items.push(item);
  }

  return Array.from(map.entries()).sort(([a], [b]) => {
    if (a === '__unassigned__') return 1;
    if (b === '__unassigned__') return -1;
    return 0;
  });
}

// DelayEntriesForm constants & helpers
export interface DelayCategoryItem {
  id: string;
  name: string;
  description: string | null;
}

export interface DelayFormEntry {
  id?: string;
  delay_category_id: string;
  delay_start_time: string;
  delay_end_time: string;
  is_manual_override: boolean;
  manual_duration_hours: number | null;
  description: string | null;
  status: 'draft' | 'committed';
}

export interface DelayEntriesFormProps {
  machineOperationId: string;
  departmentId: string;
  onDelayChange?: (_delays: DelayFormEntry[]) => void;
  existingDelays?: DelayFormEntry[];
  readOnly?: boolean;
  engineeringDelayHours?: number;
  engineeringDelayReasons?: string[];
}

const toLocalTime = (utcString: string): string => {
  const date = new Date(utcString);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export const toUTC = (localString: string): string => {
  const date = new Date(localString);
  return new Date(date.getTime() + date.getTimezoneOffset() * 60000).toISOString();
};

export function calculateDelayDurationHours(startTime: string, endTime: string): number {
  const start = new Date(startTime);
  const end = new Date(endTime);
  const diffMs = end.getTime() - start.getTime();
  return diffMs / (1000 * 60 * 60);
}

export function formatDelayEntriesFromDb(
  rows: Array<{
    id: string;
    delay_category_id: string;
    delay_start_time: string;
    delay_end_time: string;
    is_manual_override: boolean;
    manual_duration_hours: number | null;
    description: string | null;
    status: string;
  }>
): DelayFormEntry[] {
  return rows.map((d) => ({
    id: d.id,
    delay_category_id: d.delay_category_id,
    delay_start_time: toLocalTime(d.delay_start_time),
    delay_end_time: toLocalTime(d.delay_end_time),
    is_manual_override: d.is_manual_override,
    manual_duration_hours: d.manual_duration_hours,
    description: d.description,
    status: d.status as 'draft' | 'committed',
  }));
}

export function validateDelayFormEntry(
  entry: DelayFormEntry,
  index: number,
  allEntries: DelayFormEntry[],
  engineeringDelayHours: number
): string | null {
  if (!entry.delay_category_id) {
    return 'Category is required';
  }

  if (!entry.delay_start_time) {
    return 'Start time is required';
  }

  if (!entry.is_manual_override && !entry.delay_end_time) {
    return 'End time is required (unless using manual override)';
  }

  if (entry.delay_end_time) {
    const start = new Date(entry.delay_start_time);
    const end = new Date(entry.delay_end_time);

    if (end <= start) {
      return 'End time must be after start time';
    }
  }

  let duration: number;
  if (entry.is_manual_override) {
    duration = entry.manual_duration_hours || 0;
  } else if (entry.delay_end_time) {
    duration = calculateDelayDurationHours(entry.delay_start_time, entry.delay_end_time);
  } else {
    return 'Duration cannot be calculated without end time';
  }

  if (duration <= 0) {
    return 'Duration must be greater than 0';
  }

  const otherEntries = allEntries.filter((_, i) => i !== index);
  const totalDuration = otherEntries.reduce((sum, e) => {
    const d = e.is_manual_override
      ? e.manual_duration_hours || 0
      : calculateDelayDurationHours(e.delay_start_time, e.delay_end_time);
    return sum + d;
  }, 0);

  const maxRemainingHours = Math.max(0, Number((12 - engineeringDelayHours).toFixed(2)));
  if (engineeringDelayHours + totalDuration + duration > 12) {
    if (engineeringDelayHours > 0) {
      return `Total delay hours cannot exceed 12h shift limit (Engineering logged ${engineeringDelayHours.toFixed(2)}h; Control Room remaining cap is ${maxRemainingHours.toFixed(2)}h). Current CR: ${totalDuration.toFixed(2)}h, This entry: ${duration.toFixed(2)}h`;
    }
    return `Total delay hours cannot exceed 12 hours. Current: ${totalDuration.toFixed(2)}h, This entry: ${duration.toFixed(2)}h`;
  }

  return null;
}

export function getMachineFleetImage(machineName?: string, machineType?: string): string {
  const name = (machineName || '').toUpperCase();
  const type = (machineType || '').toLowerCase();

  if (type.includes('drill') || name.startsWith('DR-') || name.startsWith('DR')) {
    return '/images/fleet/atlas-copco-drill.webp';
  }
  if (
    type.includes('dozer') ||
    name.startsWith('BD-') ||
    name.startsWith('DZ-') ||
    name.startsWith('BD')
  ) {
    return '/images/fleet/caterpillar-dozer.webp';
  }
  if (type.includes('excavator') || name.startsWith('EX-') || name.startsWith('EX')) {
    return '/images/fleet/hitachi-excavator.webp';
  }
  if (type.includes('dump') || name.startsWith('DT-') || name.startsWith('ADT')) {
    return '/images/fleet/volvo-adt.webp';
  }
  if (type.includes('rdt') || name.startsWith('RDT')) {
    return '/images/fleet/caterpillar-rdt.webp';
  }
  if (type.includes('grader') || name.startsWith('G-') || name.startsWith('GR')) {
    return '/images/fleet/caterpillar-grader.webp';
  }
  if (type.includes('loader') || name.startsWith('L-') || name.startsWith('LD')) {
    return '/images/fleet/volvo-loader.webp';
  }
  if (type.includes('crusher') || name.startsWith('CR-')) {
    return '/images/fleet/mobile-crusher.webp';
  }
  if (
    type.includes('compactor') ||
    type.includes('roller') ||
    name.startsWith('CKN') ||
    name.startsWith('RL-')
  ) {
    return '/images/fleet/roller-compactor.webp';
  }
  return '/images/fleet/volvo-adt.webp';
}
