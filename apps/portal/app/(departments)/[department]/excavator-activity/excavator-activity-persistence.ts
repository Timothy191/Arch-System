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

import type { ExcavatorActivityMaterial, HourlyShift } from '../hourly-loads/loads-utils';
import type { ExcavatorShiftTelemetryDraft } from './ExcavatorShiftTelemetryControls';
import type { ExcavatorCategorySubLedger } from './excavator-shift-hydration';

export interface PersistedExcavatorUiState {
  selectedShift?: HourlyShift;
  activeSiteTabId?: string;
}

export interface PersistedExcavatorConfig {
  siteId?: string;
  blockId?: string;
  material?: ExcavatorActivityMaterial;
  materialSubCategory?: string;
  updatedAt: number;
}

export interface PersistedExcavatorShiftDraft {
  operatorId: string;
  startSmrInput: string;
  stopSmrInput: string;
  comment: string;
  isDirty: boolean;
  updatedAt: number;
}

export interface PersistedExcavatorSubLedger {
  ledger: ExcavatorCategorySubLedger;
  isDirty: boolean;
  updatedAt: number;
}

export interface PersistedQuickBlockDraft {
  excavatorId: string | null;
  name: string;
  code: string;
}

export interface PersistedExcavatorDataState {
  configs: Record<string, PersistedExcavatorConfig>;
  shiftDrafts: Record<string, PersistedExcavatorShiftDraft>;
  subLedgers: Record<string, PersistedExcavatorSubLedger>;
  quickBlockDraft?: PersistedQuickBlockDraft;
}

const EMPTY_DATA_STATE: PersistedExcavatorDataState = {
  configs: {},
  shiftDrafts: {},
  subLedgers: {},
};

export function getExcavatorActivityUiStorageKey(departmentId: string): string {
  return `arch:excavator-activity:ui:v1:${departmentId}`;
}

export function getExcavatorActivityDataStorageKey(departmentId: string, loadDate: string): string {
  return `arch:excavator-activity:data:v1:${departmentId}:${loadDate}`;
}

function readStorageJson<T>(key: string): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeStorageJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function loadExcavatorUiState(departmentId: string): PersistedExcavatorUiState {
  if (!departmentId) return {};
  const parsed = readStorageJson<PersistedExcavatorUiState>(
    getExcavatorActivityUiStorageKey(departmentId)
  );
  if (!parsed || typeof parsed !== 'object') return {};
  return parsed;
}

export function saveExcavatorUiState(departmentId: string, state: PersistedExcavatorUiState): void {
  if (!departmentId) return;
  writeStorageJson(getExcavatorActivityUiStorageKey(departmentId), state);
}

function asRecord<T>(val: unknown): Record<string, T> {
  return val && typeof val === 'object' ? (val as Record<string, T>) : {};
}

export function loadExcavatorDataState(
  departmentId: string,
  loadDate: string
): PersistedExcavatorDataState {
  if (!departmentId || !loadDate) return { ...EMPTY_DATA_STATE };
  const parsed = readStorageJson<Partial<PersistedExcavatorDataState>>(
    getExcavatorActivityDataStorageKey(departmentId, loadDate)
  );
  if (!parsed || typeof parsed !== 'object') return { ...EMPTY_DATA_STATE };
  return {
    configs: asRecord<PersistedExcavatorConfig>(parsed.configs),
    shiftDrafts: asRecord<PersistedExcavatorShiftDraft>(parsed.shiftDrafts),
    subLedgers: asRecord<PersistedExcavatorSubLedger>(parsed.subLedgers),
    quickBlockDraft: parsed.quickBlockDraft,
  };
}

export function saveExcavatorDataState(
  departmentId: string,
  loadDate: string,
  state: PersistedExcavatorDataState
): void {
  if (!departmentId || !loadDate) return;
  writeStorageJson(getExcavatorActivityDataStorageKey(departmentId, loadDate), state);
}

export function mergePersistedConfigs(
  current: {
    sites: Record<string, string>;
    blocks: Record<string, string>;
    materials: Record<string, ExcavatorActivityMaterial>;
    subCategories: Record<string, string>;
  },
  persistedConfigs: Record<string, PersistedExcavatorConfig>,
  activeShift: HourlyShift
) {
  const nextSites = { ...current.sites };
  const nextBlocks = { ...current.blocks };
  const nextMaterials = { ...current.materials };
  const nextSubCategories = { ...current.subCategories };

  for (const [key, cfg] of Object.entries(persistedConfigs)) {
    const [excavatorId, shift] = key.split('|');
    if (!excavatorId || shift !== activeShift) continue;
    if (cfg.siteId !== undefined) nextSites[excavatorId] = cfg.siteId;
    if (cfg.blockId !== undefined) nextBlocks[excavatorId] = cfg.blockId;
    if (cfg.material !== undefined) nextMaterials[excavatorId] = cfg.material;
    if (cfg.materialSubCategory !== undefined) {
      nextSubCategories[excavatorId] = cfg.materialSubCategory;
    }
  }

  return {
    sites: nextSites,
    blocks: nextBlocks,
    materials: nextMaterials,
    subCategories: nextSubCategories,
  };
}

function isDraftServerEmpty(base: ExcavatorShiftTelemetryDraft): boolean {
  return (
    !base.status && !base.operatorId && !base.startSmrInput && !base.stopSmrInput && !base.comment
  );
}

export function mergePersistedShiftDrafts(
  current: Record<string, ExcavatorShiftTelemetryDraft>,
  persistedDrafts: Record<string, PersistedExcavatorShiftDraft>
): Record<string, ExcavatorShiftTelemetryDraft> {
  const next = { ...current };
  for (const [key, saved] of Object.entries(persistedDrafts)) {
    const base = next[key];
    if (!base) continue;
    if (!saved.isDirty && !isDraftServerEmpty(base)) continue;
    next[key] = {
      ...base,
      operatorId: saved.operatorId,
      startSmrInput: saved.startSmrInput,
      stopSmrInput: saved.stopSmrInput,
      comment: saved.comment,
      isDirty: saved.isDirty,
    };
  }
  return next;
}

export function mergePersistedSubLedgers(
  current: Record<string, ExcavatorCategorySubLedger>,
  persistedSubLedgers: Record<string, PersistedExcavatorSubLedger>
): { nextSubLedgers: Record<string, ExcavatorCategorySubLedger>; dirtyKeys: string[] } {
  const nextSubLedgers = { ...current };
  const dirtyKeys: string[] = [];

  for (const [key, saved] of Object.entries(persistedSubLedgers)) {
    const existing = nextSubLedgers[key];
    const hasExistingRows =
      existing != null &&
      Object.values(existing).some((entries) => Array.isArray(entries) && entries.length > 0);
    const hasSavedRows =
      saved.ledger != null &&
      Object.values(saved.ledger).some((entries) => Array.isArray(entries) && entries.length > 0);
    if (saved.isDirty || (!hasExistingRows && hasSavedRows)) {
      nextSubLedgers[key] = saved.ledger;
      if (saved.isDirty) {
        dirtyKeys.push(key);
      }
    }
  }

  return { nextSubLedgers, dirtyKeys };
}
