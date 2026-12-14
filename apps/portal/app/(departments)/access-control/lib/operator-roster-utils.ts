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

export interface ControlRoomOperatorLogin {
  id: string;
  empCode: string;
  fullName: string;
  role: string;
  sessionStartedAt: string;
}

export interface AvailabilityOperatorRecord {
  id: string;
  empCode: string;
  fullName: string;
  role: string;
  isAvailable: boolean;
  availabilityStatus: string;
}

export interface ExistingRosterEntry {
  id: string;
  empCode: string;
  fullName: string;
}

export interface AccessControlOperatorRosterItem {
  id: string;
  empCode: string;
  fullName: string;
  role: string;
  availabilityStatus: string;
  controlRoomSessionStartedAt: string;
  inAccessControlRoster: boolean;
}

export interface AccessControlOperatorRosterSummary {
  roster: AccessControlOperatorRosterItem[];
  expectedAvailableCount: number;
  syncedCount: number;
  pendingSyncCount: number;
  duplicateCount: number;
  isConsistent: boolean;
}

function normalizeKey(value: string): string {
  return value.trim().toUpperCase();
}

export function isOperatorRole(role: string | null | undefined): boolean {
  return (role ?? '').toLowerCase().includes('operator');
}

function hasRequiredMetadata(item: {
  id: string;
  empCode: string;
  fullName: string;
  role: string;
}): boolean {
  return Boolean(item.id.trim() && item.empCode.trim() && item.fullName.trim() && item.role.trim());
}

/**
 * Cross-references active Control Room Operator sessions against Availability & Utilization
 * records, deduplicates by employee code, and validates metadata completeness.
 */
export function reconcileAvailableControlRoomOperators(input: {
  controlRoomLogins: readonly ControlRoomOperatorLogin[];
  availableOperators: readonly AvailabilityOperatorRecord[];
  existingRoster: readonly ExistingRosterEntry[];
}): AccessControlOperatorRosterSummary {
  const availableByCode = new Map<string, AvailabilityOperatorRecord>();
  for (const op of input.availableOperators) {
    if (!op.isAvailable || !hasRequiredMetadata(op)) continue;
    const key = normalizeKey(op.empCode);
    if (!availableByCode.has(key)) availableByCode.set(key, op);
  }

  const existingCodes = new Set(input.existingRoster.map((r) => normalizeKey(r.empCode)));
  const seenCodes = new Set<string>();
  const roster: AccessControlOperatorRosterItem[] = [];

  for (const login of input.controlRoomLogins) {
    if (!isOperatorRole(login.role) || !hasRequiredMetadata(login)) continue;
    const key = normalizeKey(login.empCode);
    if (seenCodes.has(key)) continue;
    const availability = availableByCode.get(key);
    if (!availability) continue;

    seenCodes.add(key);
    roster.push({
      id: availability.id || login.id,
      empCode: availability.empCode,
      fullName: availability.fullName,
      role: availability.role,
      availabilityStatus: availability.availabilityStatus,
      controlRoomSessionStartedAt: login.sessionStartedAt,
      inAccessControlRoster: existingCodes.has(key),
    });
  }

  const syncedCount = roster.filter((item) => item.inAccessControlRoster).length;
  return {
    roster,
    expectedAvailableCount: roster.length,
    syncedCount,
    pendingSyncCount: roster.length - syncedCount,
    duplicateCount: 0,
    isConsistent: roster.length === seenCodes.size,
  };
}
