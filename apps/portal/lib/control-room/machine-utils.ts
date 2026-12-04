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

function normalizeMachineType(type: string): { normalized: string; words: string[] } {
  const normalized = type
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return { normalized, words: normalized.split(/\s+/) };
}

export interface HaulTruckClassificationOptions {
  /**
   * The server scan route excludes water trucks from ADT/haulage classification,
   * while the C66 client scanner historically includes them. Behaviour is preserved
   * per-caller until the business rule is confirmed (see consolidation walkthrough).
   */
  readonly includeWaterTrucks?: boolean;
}

export function isAdtOrDumpTruck(type: string, options?: HaulTruckClassificationOptions): boolean {
  const { normalized, words } = normalizeMachineType(type);
  if (!options?.includeWaterTrucks && normalized.includes('water')) return false;
  return (
    words.includes('adt') ||
    normalized.includes('dump') ||
    normalized.includes('truck') ||
    normalized.includes('articulated')
  );
}

export function isExcavator(type: string): boolean {
  const { normalized, words } = normalizeMachineType(type);
  return words.includes('ex') || normalized.includes('excavator');
}

export function isDozer(type: string): boolean {
  const { normalized, words } = normalizeMachineType(type);
  return words.includes('dz') || normalized.includes('dozer');
}

export function isDrill(type: string): boolean {
  const { normalized, words } = normalizeMachineType(type);
  return words.includes('dr') || normalized.includes('drill');
}
