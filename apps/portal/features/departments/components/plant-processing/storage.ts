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

import type { PlantDelayEntry, PlantHourlySheetRecord } from './types';

const PLANT_HOURLY_SHEETS_STORAGE_KEY = 'arch_plant_processing_hourly_sheets_v1';
const PLANT_DELAYS_STORAGE_KEY = 'arch_plant_processing_delays_v1';
const PLANT_DELAY_OPTIONS_STORAGE_KEY = 'arch_plant_processing_delay_options_v1';

interface StoredPlantDelayOptions {
  circuits: string[];
  categories: string[];
  impacts: string[];
}
export function loadStoredPlantSheets(
  fallback: PlantHourlySheetRecord[]
): PlantHourlySheetRecord[] {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(PLANT_HOURLY_SHEETS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as PlantHourlySheetRecord[];
    if (!Array.isArray(parsed) || parsed.length === 0) return fallback;
    const byId = new Map<string, PlantHourlySheetRecord>();
    for (const item of fallback) {
      byId.set(item.id, item);
    }
    for (const item of parsed) {
      byId.set(item.id, item);
    }
    return Array.from(byId.values()).sort((a, b) => b.date.localeCompare(a.date));
  } catch {
    return fallback;
  }
}

export function saveStoredPlantSheet(
  sheet: PlantHourlySheetRecord,
  existing: PlantHourlySheetRecord[]
): PlantHourlySheetRecord[] {
  const byId = new Map<string, PlantHourlySheetRecord>();
  for (const item of existing) {
    byId.set(item.id, item);
  }
  byId.set(sheet.id, sheet);
  const next = Array.from(byId.values()).sort((a, b) => b.date.localeCompare(a.date));
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PLANT_HOURLY_SHEETS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function loadStoredPlantDelays(fallback: PlantDelayEntry[]): PlantDelayEntry[] {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(PLANT_DELAYS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as PlantDelayEntry[];
    if (!Array.isArray(parsed) || parsed.length === 0) return fallback;
    const byId = new Map<string, PlantDelayEntry>();
    for (const item of fallback) {
      byId.set(item.id, item);
    }
    for (const item of parsed) {
      byId.set(item.id, item);
    }
    return Array.from(byId.values()).sort((a, b) => b.date.localeCompare(a.date));
  } catch {
    return fallback;
  }
}

export function saveStoredPlantDelays(delays: PlantDelayEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PLANT_DELAYS_STORAGE_KEY, JSON.stringify(delays));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadStoredPlantDelayOptions(
  fallback: StoredPlantDelayOptions
): StoredPlantDelayOptions {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(PLANT_DELAY_OPTIONS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredPlantDelayOptions>;
    const mergeUnique = (base: string[], extra?: string[]) =>
      Array.from(
        new Set([
          ...base,
          ...(Array.isArray(extra) ? extra.filter((x) => typeof x === 'string' && x.trim()) : []),
        ])
      );
    return {
      circuits: mergeUnique(fallback.circuits, parsed.circuits),
      categories: mergeUnique(fallback.categories, parsed.categories),
      impacts: mergeUnique(fallback.impacts, parsed.impacts),
    };
  } catch {
    return fallback;
  }
}

export function saveStoredPlantDelayOptions(options: StoredPlantDelayOptions): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PLANT_DELAY_OPTIONS_STORAGE_KEY, JSON.stringify(options));
  } catch {
    // Ignore storage quota errors
  }
}
