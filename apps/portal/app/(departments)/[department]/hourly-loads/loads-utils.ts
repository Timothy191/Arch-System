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

/**
 * Framework-free helpers shared by HourlyLoadsGrid and its Jest tests.
 * No React/RevoGrid imports here so the regression tests never mount the grid.
 */

export type HourlyShift = 'day' | 'night';
export type HourlyMaterial = 'Waste' | 'Coal';
export type ExcavatorActivityMaterial = 'Waste' | 'Coal' | 'Plant' | 'Other';

export const EXCAVATOR_ACTIVITY_MATERIALS: readonly ExcavatorActivityMaterial[] = [
  'Waste',
  'Coal',
  'Plant',
  'Other',
] as const;

export function isRegularMachineExcavatorActivity(material: string | null | undefined): boolean {
  if (!material) return false;
  const trimmed = material.trim().toLowerCase();
  return (
    trimmed === 'plant' ||
    trimmed.startsWith('plant -') ||
    trimmed.startsWith('plant:') ||
    trimmed === 'other' ||
    trimmed.startsWith('other -') ||
    trimmed.startsWith('other:')
  );
}

export interface HourlyLoad {
  id: string;
  machine_id: string;
  shift_type: HourlyShift;
  start_hour?: number;
  end_hour?: number;
  is_locked?: boolean;
  hour_01: number;
  hour_02: number;
  hour_03: number;
  hour_04: number;
  hour_05: number;
  hour_06: number;
  hour_07: number;
  hour_08: number;
  hour_09: number;
  hour_10: number;
  hour_11: number;
  hour_12: number;
  total_loads: number;
  material_type?: HourlyMaterial;
  excavator_id?: string | null;
}

export const HOURS_12 = Array.from({ length: 12 }, (_, i) => i + 1);

/** Maps a 0-based hour index to its DB column name, e.g. 0 -> "hour_01", 11 -> "hour_12". */
export function HOUR_PROP(hourIndex: number): string {
  return `hour_${(hourIndex + 1).toString().padStart(2, '0')}`;
}

/** Composite key for one machine+shift row. */
export function loadKey(machineId: string, shiftType: HourlyShift): string {
  return `${machineId}:${shiftType}`;
}

/**
 * Builds a lookup map keyed by `${machine_id}:${shift_type}` returning the primary/last load.
 */
export function buildHourlyLoadsMap(loads: HourlyLoad[]): Map<string, HourlyLoad> {
  const map = new Map<string, HourlyLoad>();
  loads.forEach((load) => map.set(loadKey(load.machine_id, load.shift_type), load));
  return map;
}

/**
 * Groups all hourly load segments by `${machine_id}:${shift_type}`, sorted by start_hour ascending.
 */
export function buildHourlyLoadsGroupedMap(loads: HourlyLoad[]): Map<string, HourlyLoad[]> {
  const map = new Map<string, HourlyLoad[]>();
  loads.forEach((load) => {
    const key = loadKey(load.machine_id, load.shift_type);
    const existing = map.get(key) || [];
    existing.push(load);
    map.set(key, existing);
  });

  // Sort each group by start_hour ascending
  for (const [_key, group] of map.entries()) {
    group.sort((a, b) => (a.start_hour ?? 1) - (b.start_hour ?? 1));
  }

  return map;
}

/**
 * Checks whether a specific 1-based hour (1..12) is editable for a given HourlyLoad segment.
 */
export function isHourEditable(
  load: Partial<HourlyLoad> | Record<string, unknown> | undefined | null,
  hourNumber: number
): boolean {
  if (!load) return true;
  const record = load as Record<string, unknown>;
  if (record.is_locked || record.isLocked) return false;
  const start =
    typeof record.start_hour === 'number'
      ? record.start_hour
      : typeof record.startHour === 'number'
        ? record.startHour
        : 1;
  const end =
    typeof record.end_hour === 'number'
      ? record.end_hour
      : typeof record.endHour === 'number'
        ? record.endHour
        : 12;
  return hourNumber >= start && hourNumber <= end;
}

export const HAUL_TRUCK_MACHINE_TYPES = [
  'Dump Truck',
  'ADT',
  'Articulated Dump Truck',
  'RDT',
  'Rigid Dump Truck',
] as const;

export interface DerivedDumperAssignment {
  key: string;
  dumperMachineId: string;
  materialType: string;
  totalLoads: number;
  totalBcm: number;
  autoPlaced: boolean;
  segmentCount: number;
}

export interface HourlyLoadSegmentSummary {
  id?: string;
  machine_id: string;
  excavator_id?: string | null;
  material_type?: string | null;
  shift_type: string;
  total_loads?: number | null;
  start_hour?: number | null;
  end_hour?: number | null;
  is_locked?: boolean | null;
}

export interface DumperBinFactorRef {
  id: string;
  name?: string;
  bin_factor?: number | null;
}

/**
 * Derives auto-placed dumper assignments for a selected Excavator + Shift from hourly_loads.
 * Aggregates multiple mid-shift segments by (machine_id, material_type) so a haul truck that
 * hauled Waste in segment 1 and Coal in segment 2 produces two distinct rows with exact load & BCM totals.
 */
export function deriveExcavatorDumperAssignments(
  hourlyLoads: readonly HourlyLoadSegmentSummary[],
  dumpers: readonly DumperBinFactorRef[],
  excavatorId: string,
  shiftType: HourlyShift
): DerivedDumperAssignment[] {
  if (!excavatorId) return [];

  const dumperMap = new Map<string, DumperBinFactorRef>();
  for (const d of dumpers) {
    dumperMap.set(d.id, d);
  }

  const grouped = new Map<
    string,
    {
      dumperMachineId: string;
      materialType: string;
      totalLoads: number;
      segmentCount: number;
    }
  >();

  for (const load of hourlyLoads) {
    if (load.excavator_id !== excavatorId || load.shift_type !== shiftType) {
      continue;
    }
    const materialType = load.material_type || 'Waste';
    const groupKey = `${load.machine_id}|${materialType}`;
    const loads = typeof load.total_loads === 'number' ? load.total_loads : 0;

    const existing = grouped.get(groupKey);
    if (existing) {
      existing.totalLoads += loads;
      existing.segmentCount += 1;
    } else {
      grouped.set(groupKey, {
        dumperMachineId: load.machine_id,
        materialType,
        totalLoads: loads,
        segmentCount: 1,
      });
    }
  }

  const machinesWithPositiveLoads = new Set<string>();
  for (const entry of grouped.values()) {
    if (entry.totalLoads > 0) {
      machinesWithPositiveLoads.add(entry.dumperMachineId);
    }
  }

  const seenZeroLoadMachines = new Set<string>();
  const result: DerivedDumperAssignment[] = [];
  for (const [groupKey, entry] of grouped.entries()) {
    if (entry.totalLoads === 0) {
      if (
        machinesWithPositiveLoads.has(entry.dumperMachineId) ||
        seenZeroLoadMachines.has(entry.dumperMachineId)
      ) {
        continue;
      }
      seenZeroLoadMachines.add(entry.dumperMachineId);
    }

    const dumper = dumperMap.get(entry.dumperMachineId);
    const binFactor = dumper?.bin_factor ?? 0;
    const totalBcm = Math.round(entry.totalLoads * binFactor * 100) / 100;

    result.push({
      key: `auto-${excavatorId}-${shiftType}-${groupKey}`,
      dumperMachineId: entry.dumperMachineId,
      materialType: entry.materialType,
      totalLoads: entry.totalLoads,
      totalBcm,
      autoPlaced: true,
      segmentCount: entry.segmentCount,
    });
  }

  return result;
}

/**
 * Computes total loads and BCM for a specific dumper + shift (+ optional excavator and material)
 * across all matching hourly_loads segments.
 */
export function computeDumperLoadsAndBcm(
  hourlyLoads: readonly HourlyLoadSegmentSummary[],
  dumperId: string,
  shiftType: HourlyShift,
  binFactor: number,
  options?: { excavatorId?: string; materialType?: string }
): { totalLoads: number; totalBcm: number } {
  if (!dumperId) return { totalLoads: 0, totalBcm: 0 };

  const matching = hourlyLoads.filter((l) => {
    if (l.machine_id !== dumperId || l.shift_type !== shiftType) return false;
    if (options?.excavatorId && l.excavator_id && l.excavator_id !== options.excavatorId) {
      return false;
    }
    if (
      options?.materialType &&
      l.material_type &&
      l.material_type.toLowerCase() !== options.materialType.toLowerCase()
    ) {
      return false;
    }
    return true;
  });

  // Fallback to all segments for that dumper+shift if material/excavator filter had no direct match
  const sourceRows =
    matching.length > 0
      ? matching
      : hourlyLoads.filter((l) => l.machine_id === dumperId && l.shift_type === shiftType);

  const totalLoads = sourceRows.reduce(
    (sum, row) => sum + (typeof row.total_loads === 'number' ? row.total_loads : 0),
    0
  );
  const totalBcm = Math.round(totalLoads * (binFactor || 0) * 100) / 100;
  return { totalLoads, totalBcm };
}

export const COAL_MATERIAL_SUBCATEGORIES = [
  '2#Lower',
  '2#Upper',
  '4#Lower',
  '4#Upper',
  'Other',
] as const;

export const WASTE_MATERIAL_SUBCATEGORIES = ['Dyke', 'Overburden', 'Interburden', 'Other'] as const;

export const PLANT_MATERIAL_SUBCATEGORIES = [
  'ROM Feed',
  'Crusher Feed',
  'Stockpile Reclaim',
  'Plant Rejects',
  'Other',
] as const;

export const OTHER_MATERIAL_SUBCATEGORIES = [
  'Trenching',
  'Bench Preparation',
  'Rehabilitation',
  'Dewatering Sump',
  'General Earthworks',
  'Other',
] as const;

type _CoalMaterialSubCategory = (typeof COAL_MATERIAL_SUBCATEGORIES)[number];
type _WasteMaterialSubCategory = (typeof WASTE_MATERIAL_SUBCATEGORIES)[number];
type _MaterialSubCategory = string;

export function getMaterialSubCategories(
  category: ExcavatorActivityMaterial,
  customRegistry?: { waste?: readonly string[]; coal?: readonly string[] }
): readonly string[] {
  if (category === 'Plant') {
    return PLANT_MATERIAL_SUBCATEGORIES;
  }
  if (category === 'Other') {
    return OTHER_MATERIAL_SUBCATEGORIES;
  }
  if (customRegistry) {
    if (category === 'Coal' && customRegistry.coal && customRegistry.coal.length > 0) {
      return customRegistry.coal;
    }
    if (category === 'Waste' && customRegistry.waste && customRegistry.waste.length > 0) {
      return customRegistry.waste;
    }
  }
  return category === 'Coal' ? COAL_MATERIAL_SUBCATEGORIES : WASTE_MATERIAL_SUBCATEGORIES;
}

export function isValidSubCategoryForMaterial(
  category: ExcavatorActivityMaterial,
  subCategory: string | null | undefined,
  customRegistry?: { waste?: readonly string[]; coal?: readonly string[] }
): boolean {
  if (!subCategory || typeof subCategory !== 'string' || !subCategory.trim()) return false;
  const options = getMaterialSubCategories(category, customRegistry);
  const trimmed = subCategory.trim().toLowerCase();
  return options.some((opt) => opt.toLowerCase() === trimmed);
}

/**
 * Parses a stored excavator_activity.material_type value (e.g. "Coal - 2#Lower",
 * "Waste - Overburden", "Plant - ROM Feed", "Other - Trenching", "Coal", "Waste", "Plant", "Other")
 * into its primary category ('Waste' | 'Coal' | 'Plant' | 'Other') and optional sub-category.
 */
export function parseExcavatorMaterial(
  raw: string | null | undefined,
  customRegistry?: { waste?: readonly string[]; coal?: readonly string[] }
): {
  category: ExcavatorActivityMaterial;
  subCategory: string;
} {
  if (!raw || typeof raw !== 'string') {
    return { category: 'Waste', subCategory: '' };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return { category: 'Waste', subCategory: '' };
  }

  // Handle "Coal - 2#Lower", "Waste - Overburden", "Plant - ROM Feed", "Other - Trenching"
  const prefixMatch = /^(Coal|Waste|Plant|Other)\s*(?:[-:/]|\()\s*([^)]+)\)?$/i.exec(trimmed);
  if (prefixMatch) {
    const rawCatLower = prefixMatch[1]?.toLowerCase() ?? 'waste';
    const rawCat: ExcavatorActivityMaterial =
      rawCatLower === 'coal'
        ? 'Coal'
        : rawCatLower === 'plant'
          ? 'Plant'
          : rawCatLower === 'other'
            ? 'Other'
            : 'Waste';
    const rawSub = (prefixMatch[2] ?? '').trim();
    const normalizedSub = rawSub.toLowerCase() === 'interburdern' ? 'Interburden' : rawSub;
    const options = getMaterialSubCategories(rawCat, customRegistry);
    const matchedSub = options.find((opt) => opt.toLowerCase() === normalizedSub.toLowerCase());
    return {
      category: rawCat,
      subCategory: matchedSub ?? normalizedSub,
    };
  }

  const lower = trimmed.toLowerCase();
  if (lower === 'coal') {
    return { category: 'Coal', subCategory: '' };
  }
  if (lower === 'waste') {
    return { category: 'Waste', subCategory: '' };
  }
  if (lower === 'plant') {
    return { category: 'Plant', subCategory: '' };
  }
  if (lower === 'other') {
    return { category: 'Other', subCategory: '' };
  }

  // Check Plant options
  const plantOptions = getMaterialSubCategories('Plant', customRegistry);
  const plantMatch = plantOptions.find((s) => s.toLowerCase() === lower);
  if (plantMatch && plantMatch !== 'Other') {
    return { category: 'Plant', subCategory: plantMatch };
  }

  // Check Other activity options
  const otherOptions = getMaterialSubCategories('Other', customRegistry);
  const otherMatch = otherOptions.find((s) => s.toLowerCase() === lower);
  if (otherMatch && otherMatch !== 'Other') {
    return { category: 'Other', subCategory: otherMatch };
  }

  // Check Coal options
  const coalOptions = getMaterialSubCategories('Coal', customRegistry);
  const coalMatch = coalOptions.find((s) => s.toLowerCase() === lower);
  if (coalMatch) {
    return { category: 'Coal', subCategory: coalMatch };
  }

  // Check Waste options
  const normalizedTrimmed = lower === 'interburdern' ? 'Interburden' : trimmed;
  const wasteOptions = getMaterialSubCategories('Waste', customRegistry);
  const wasteMatch = wasteOptions.find((s) => s.toLowerCase() === normalizedTrimmed.toLowerCase());
  if (wasteMatch) {
    return { category: 'Waste', subCategory: wasteMatch };
  }

  return { category: 'Waste', subCategory: '' };
}

/**
 * Formats a primary material category ('Waste' | 'Coal' | 'Plant' | 'Other') and optional sub-category
 * for persistence in excavator_activity.material_type while keeping lossless category info.
 */
export function formatExcavatorMaterial(
  category: ExcavatorActivityMaterial,
  subCategory?: string | null
): string {
  const validCat: ExcavatorActivityMaterial =
    category === 'Coal'
      ? 'Coal'
      : category === 'Plant'
        ? 'Plant'
        : category === 'Other'
          ? 'Other'
          : 'Waste';
  const trimmed = subCategory?.trim();
  if (trimmed) {
    return `${validCat} - ${trimmed}`;
  }
  return validCat;
}

/**
 * Normalizes a quick-add Mine Block name & code so operators can type shorthand
 * (e.g. "brakfontein bench d", "bench c", "pit 2 area a") and get a properly formatted
 * display name and standardized `BLK-...` code.
 */
export function normalizeQuickBlockFormat(
  rawName: string,
  rawCode?: string | null,
  siteName?: string | null
): {
  formattedName: string;
  formattedCode: string;
} {
  const cleanedName = rawName.trim().replace(/\s+/g, ' ');
  const formattedName = cleanedName
    .split(' ')
    .filter(Boolean)
    .map((word) => {
      if (/^[A-Z0-9#-]{1,4}$/i.test(word) && /\d/.test(word)) {
        return word.toUpperCase();
      }
      if (word.length === 1) {
        return word.toUpperCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');

  const cleanedCode = (rawCode ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  if (cleanedCode) {
    const formattedCode = cleanedCode.startsWith('BLK-')
      ? cleanedCode.slice(0, 24)
      : `BLK-${cleanedCode}`.slice(0, 24);
    return { formattedName: formattedName || 'Pit Block 1', formattedCode };
  }

  const baseWords = `${siteName ? `${siteName} ` : ''}${formattedName}`
    .toUpperCase()
    .replace(/[^A-Z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w && w !== 'PIT' && w !== 'BLOCK' && w !== 'BENCH' && w !== 'AREA');

  const sourceWords =
    baseWords.length > 0
      ? baseWords
      : formattedName
          .toUpperCase()
          .replace(/[^A-Z0-9\s]+/g, ' ')
          .split(/\s+/)
          .filter(Boolean);

  const tokenParts =
    sourceWords.length >= 2
      ? sourceWords.slice(0, 3).map((w) => w.slice(0, 4))
      : [(sourceWords[0] || 'PIT').slice(0, 6)];

  const formattedCode = `BLK-${tokenParts.join('-')}`.slice(0, 24);
  return {
    formattedName: formattedName || 'Pit Block 1',
    formattedCode,
  };
}

/**
 * Mirrors the DB's GENERATED ALWAYS AS (hour_01 + ... + hour_12) STORED column
 * for optimistic updates that happen before the write round-trips.
 */
export function sumHourlyTotal(load: HourlyLoad | Record<string, unknown>): number {
  const record = load as Record<string, unknown>;
  // HOURS_12 is 1-based; HOUR_PROP expects a 0-based hour index.
  return HOURS_12.reduce((acc, i) => {
    const value = record[HOUR_PROP(i - 1)];
    return acc + (typeof value === 'number' ? value : 0);
  }, 0);
}
