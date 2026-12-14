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
 * Single-source allocation of `breakdowns` ticket minutes into day/night shifts.
 *
 * Both reporting paths use this module so a ticket contributes once:
 * - A&U monthly rows consume an hours lookup keyed by machine id/date/shift.
 * - The shift report consumes an allocation index at most once per ticket.
 *
 * Tickets are attributed to the shift containing `time_in` (day = 06:00–17:59,
 * night = 18:00–05:59, matching the portal shift definition). A missing or
 * invalid `time_in` falls back to the day shift. A machine-date-shift is capped
 * at 12h, the maximum downtime a single shift can carry.
 *
 * Intentionally dependency-free so it can be imported by pure helpers and
 * standalone audit tooling.
 */

export type BreakdownShift = 'day' | 'night';

export interface BreakdownAllocationSource {
  date_in: string;
  time_in: string | null;
  duration_minutes?: number | null;
}

export interface MachineIdentity {
  id: string;
  name: string;
  serialNumber?: string | null;
}

export interface BreakdownHoursAllocation {
  machineId: string;
  date: string;
  shift: BreakdownShift;
  hours: number;
}

export interface BreakdownAllocationCell {
  minutes: number;
  consumed: boolean;
}

const DAY_SHIFT_START_HOUR = 6;
const DAY_SHIFT_END_HOUR = 18;
const MAX_ALLOCATED_HOURS_PER_SHIFT = 12;
const DECIMAL_PLACES_TWO = 2;

export function resolveBreakdownShift(timeIn: string | null | undefined): BreakdownShift {
  const hour = Number.parseInt(String(timeIn ?? '').slice(0, 2), 10);
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) return 'day';
  return hour >= DAY_SHIFT_START_HOUR && hour < DAY_SHIFT_END_HOUR ? 'day' : 'night';
}

function resolveMachine(
  breakdown: { fleet_id?: string | null; machine_name?: string | null },
  byId: Map<string, MachineIdentity>,
  byName: Map<string, MachineIdentity>,
  bySerial: Map<string, MachineIdentity>
): MachineIdentity | null {
  const fleetId = breakdown.fleet_id?.trim().toLowerCase();
  const machineName = breakdown.machine_name?.trim().toLowerCase();
  return (
    (fleetId ? byId.get(fleetId) : undefined) ??
    (machineName ? (byName.get(machineName) ?? bySerial.get(machineName)) : undefined) ??
    (fleetId ? (byName.get(fleetId) ?? bySerial.get(fleetId)) : undefined) ??
    null
  );
}

export function buildBreakdownHoursAllocations(params: {
  breakdowns: ReadonlyArray<
    BreakdownAllocationSource & { fleet_id?: string | null; machine_name?: string | null }
  >;
  machines: readonly MachineIdentity[];
}): BreakdownHoursAllocation[] {
  const byId = new Map<string, MachineIdentity>();
  const byName = new Map<string, MachineIdentity>();
  const bySerial = new Map<string, MachineIdentity>();
  for (const machine of params.machines) {
    byId.set(machine.id.toLowerCase(), machine);
    byName.set(machine.name.trim().toLowerCase(), machine);
    if (machine.serialNumber) {
      bySerial.set(machine.serialNumber.trim().toLowerCase(), machine);
    }
  }

  const minutesByKey = new Map<
    string,
    { machineId: string; date: string; shift: BreakdownShift; minutes: number }
  >();
  for (const breakdown of params.breakdowns) {
    const minutes = Number(breakdown.duration_minutes ?? 0);
    if (!Number.isFinite(minutes) || minutes <= 0) continue;
    const machine = resolveMachine(breakdown, byId, byName, bySerial);
    if (!machine) continue;
    const shift = resolveBreakdownShift(breakdown.time_in);
    const key = `${machine.id}|${breakdown.date_in}|${shift}`;
    const existing = minutesByKey.get(key);
    if (existing) {
      existing.minutes += minutes;
    } else {
      minutesByKey.set(key, {
        machineId: machine.id,
        date: breakdown.date_in,
        shift,
        minutes,
      });
    }
  }

  return Array.from(minutesByKey.values()).map((entry) => ({
    machineId: entry.machineId,
    date: entry.date,
    shift: entry.shift,
    hours: Number(
      Math.min(MAX_ALLOCATED_HOURS_PER_SHIFT, entry.minutes / 60).toFixed(DECIMAL_PLACES_TWO)
    ),
  }));
}

export function createBreakdownHoursLookup(
  allocations: readonly BreakdownHoursAllocation[] | undefined
): (machineId: string, date: string, shift: BreakdownShift) => number {
  if (!allocations || allocations.length === 0) {
    return () => 0;
  }
  const hoursByKey = new Map<string, number>();
  for (const allocation of allocations) {
    hoursByKey.set(
      `${allocation.machineId}|${allocation.date}|${allocation.shift}`,
      allocation.hours
    );
  }
  return (machineId, date, shift) => hoursByKey.get(`${machineId}|${date}|${shift}`) ?? 0;
}

/**
 * Builds a mutable index of ticket allocations for consumers that must not
 * apply the same ticket twice (e.g. day and night operation rows). Each ticket
 * cell is shared between its alias keys (machine name, fleet id/serial) so
 * consumption through one alias is visible through the others.
 */
function isAllocatable(minutes: number): boolean {
  return Number.isFinite(minutes) && minutes > 0;
}

function normalizeTokens(tokens: ReadonlyArray<string | null | undefined>): Set<string> {
  const normalized = new Set<string>();
  for (const token of tokens) {
    const value = token?.trim().toLowerCase();
    if (value) normalized.add(value);
  }
  return normalized;
}

function appendAllocationCell(
  index: Map<string, BreakdownAllocationCell[]>,
  key: string,
  cell: BreakdownAllocationCell
): void {
  const cells = index.get(key);
  if (cells) {
    cells.push(cell);
    return;
  }
  index.set(key, [cell]);
}

export function buildBreakdownAllocationIndex<T extends BreakdownAllocationSource>(
  breakdowns: readonly T[],
  tokensFor: (breakdown: T) => ReadonlyArray<string | null | undefined>
): Map<string, BreakdownAllocationCell[]> {
  const index = new Map<string, BreakdownAllocationCell[]>();
  for (const breakdown of breakdowns) {
    const minutes = Number(breakdown.duration_minutes ?? 0);
    if (!isAllocatable(minutes)) continue;
    const shift = resolveBreakdownShift(breakdown.time_in);
    const cell: BreakdownAllocationCell = { minutes, consumed: false };
    for (const token of normalizeTokens(tokensFor(breakdown))) {
      appendAllocationCell(index, `${token}|${breakdown.date_in}|${shift}`, cell);
    }
  }
  return index;
}

export function consumeBreakdownMinutes(
  index: Map<string, BreakdownAllocationCell[]>,
  tokens: ReadonlyArray<string | null | undefined>,
  date: string,
  shift: BreakdownShift
): number {
  const normalizedTokens = new Set<string>();
  for (const token of tokens) {
    const normalized = token?.trim().toLowerCase();
    if (normalized) normalizedTokens.add(normalized);
  }

  let total = 0;
  for (const token of normalizedTokens) {
    const cells = index.get(`${token}|${date}|${shift}`);
    if (!cells) continue;
    for (const cell of cells) {
      if (cell.consumed) continue;
      cell.consumed = true;
      total += cell.minutes;
    }
  }
  return total;
}
