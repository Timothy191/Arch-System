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

import {
  buildBreakdownAllocationIndex,
  buildBreakdownHoursAllocations,
  consumeBreakdownMinutes,
  createBreakdownHoursLookup,
  resolveBreakdownShift,
} from './breakdown-allocation';

const MACHINES = [
  { id: 'm-1', name: 'ADT-79', serialNumber: 'SN-79' },
  { id: 'm-2', name: 'EX-10', serialNumber: null },
];

function breakdown(overrides: Record<string, unknown> = {}) {
  return {
    fleet_id: 'ADT-79',
    machine_name: 'ADT-79',
    date_in: '2026-12-02',
    time_in: '09:00',
    duration_minutes: 720,
    ...overrides,
  };
}

describe('resolveBreakdownShift', () => {
  it.each([
    ['05:59', 'night'],
    ['06:00', 'day'],
    ['17:59', 'day'],
    ['18:00', 'night'],
    ['23:30', 'night'],
    [null, 'day'],
    ['', 'day'],
  ])('maps %s to the %s shift', (timeIn, expected) => {
    expect(resolveBreakdownShift(timeIn as string | null)).toBe(expected);
  });
});

describe('buildBreakdownHoursAllocations', () => {
  it('allocates ticket minutes to the shift containing time_in and resolves fleet ids that are machine names', () => {
    const allocations = buildBreakdownHoursAllocations({
      breakdowns: [
        breakdown(),
        breakdown({ time_in: '20:15', duration_minutes: 300 }),
        breakdown({
          time_in: null,
          duration_minutes: 60,
          machine_name: 'EX-10',
          fleet_id: 'EX-10',
        }),
      ],
      machines: MACHINES,
    });

    expect(allocations).toEqual(
      expect.arrayContaining([
        { machineId: 'm-1', date: '2026-12-02', shift: 'day', hours: 12 },
        { machineId: 'm-1', date: '2026-12-02', shift: 'night', hours: 5 },
        { machineId: 'm-2', date: '2026-12-02', shift: 'day', hours: 1 },
      ])
    );
  });

  it('resolves machines by serial number and caps a shift at 12h', () => {
    const allocations = buildBreakdownHoursAllocations({
      breakdowns: [
        breakdown({ fleet_id: 'SN-79', machine_name: null, duration_minutes: 600 }),
        breakdown({ fleet_id: 'SN-79', machine_name: 'ADT-79', duration_minutes: 600 }),
      ],
      machines: MACHINES,
    });

    expect(allocations).toHaveLength(1);
    expect(allocations[0]).toMatchObject({ machineId: 'm-1', shift: 'day', hours: 12 });
  });

  it('skips zero-duration and unmatched tickets', () => {
    const allocations = buildBreakdownHoursAllocations({
      breakdowns: [
        breakdown({ duration_minutes: 0 }),
        breakdown({ fleet_id: 'UNKNOWN', machine_name: 'UNKNOWN' }),
      ],
      machines: MACHINES,
    });

    expect(allocations).toEqual([]);
  });

  it('builds a lookup keyed by machine/date/shift', () => {
    const lookup = createBreakdownHoursLookup([
      { machineId: 'm-1', date: '2026-12-02', shift: 'day', hours: 12 },
    ]);

    expect(lookup('m-1', '2026-12-02', 'day')).toBe(12);
    expect(lookup('m-1', '2026-12-02', 'night')).toBe(0);
    expect(createBreakdownHoursLookup(undefined)('m-1', '2026-12-02', 'day')).toBe(0);
  });
});

describe('breakdown allocation index', () => {
  const tokens = (bd: { machine_name?: string | null; fleet_id?: string | null }) => [
    bd.machine_name,
    bd.fleet_id,
  ];

  it('consumes each ticket exactly once even through alias tokens', () => {
    const index = buildBreakdownAllocationIndex([breakdown()], tokens);

    expect(consumeBreakdownMinutes(index, ['ADT-79', 'SN-79'], '2026-12-02', 'day')).toBe(720);
    expect(consumeBreakdownMinutes(index, ['ADT-79', 'SN-79'], '2026-12-02', 'day')).toBe(0);
    expect(consumeBreakdownMinutes(index, ['SN-79'], '2026-12-02', 'day')).toBe(0);
  });

  it('does not leak a ticket into the other shift', () => {
    const index = buildBreakdownAllocationIndex([breakdown()], tokens);

    expect(consumeBreakdownMinutes(index, ['ADT-79'], '2026-12-02', 'night')).toBe(0);
    expect(consumeBreakdownMinutes(index, ['ADT-79'], '2026-12-02', 'day')).toBe(720);
  });

  it('sums multiple tickets in the same shift on the first consumption', () => {
    const index = buildBreakdownAllocationIndex(
      [breakdown(), breakdown({ time_in: '14:00', duration_minutes: 120 })],
      tokens
    );

    expect(consumeBreakdownMinutes(index, ['ADT-79'], '2026-12-02', 'day')).toBe(840);
    expect(consumeBreakdownMinutes(index, ['ADT-79'], '2026-12-02', 'day')).toBe(0);
  });

  it('ignores tickets with no duration', () => {
    const index = buildBreakdownAllocationIndex([breakdown({ duration_minutes: 0 })], tokens);

    expect(consumeBreakdownMinutes(index, ['ADT-79'], '2026-12-02', 'day')).toBe(0);
  });
});
