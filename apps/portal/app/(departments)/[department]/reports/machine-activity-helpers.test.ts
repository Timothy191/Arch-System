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

import type { BreakdownHoursAllocation } from './breakdown-allocation';
import {
  buildArchivedMonthSnapshot,
  buildMachineMonth30DayRows,
  computeFleetMonthlySummaryRows,
  mapOperationsToMachineDailyRecords,
} from './machine-activity-helpers';
import type { RawMachineOperationRow } from './reports-server-queries';
import type { FleetMachineItem } from './reports-types';

const MACHINE: FleetMachineItem = {
  id: 'm-1',
  name: 'ADT-79',
  machineType: 'ADT',
  serialNumber: 'SN-79',
  siteId: 's-1',
  siteName: 'Brakfontein Pit',
  baselineSmr: 1000,
};

function operation(overrides: Partial<RawMachineOperationRow> = {}): RawMachineOperationRow {
  return {
    id: 'op-1',
    machine_id: 'm-1',
    shift_date: '2026-12-02',
    shift_type: 'day',
    start_smu: 1000,
    end_smu: 1008,
    hours_worked: 8,
    machine: {
      name: 'ADT-79',
      machine_type: 'ADT',
      bin_factor: null,
      serial_number: 'SN-79',
      sites: { name: 'Brakfontein Pit' },
    },
    delay_entries: [],
    ...overrides,
  };
}

const DAY_TICKET: BreakdownHoursAllocation = {
  machineId: 'm-1',
  date: '2026-12-02',
  shift: 'day',
  hours: 12,
};

describe('mapOperationsToMachineDailyRecords breakdown fallback', () => {
  it('adds ticket hours when the operation has no Breakdown delay entry', () => {
    const [record] = mapOperationsToMachineDailyRecords({
      operations: [operation()],
      fleetMachines: [MACHINE],
      breakdownAllocations: [DAY_TICKET],
    });

    expect(record?.delays.breakdown).toBe(12);
    expect(record?.endsOnBreakdown).toBe(true);
  });

  it('does not double count when a Breakdown delay entry already exists', () => {
    const [record] = mapOperationsToMachineDailyRecords({
      operations: [
        operation({
          delay_entries: [
            { duration_hours: 2, deleted_at: null, delay_category: { name: 'Breakdown' } },
          ],
        }),
      ],
      fleetMachines: [MACHINE],
      breakdownAllocations: [DAY_TICKET],
    });

    expect(record?.delays.breakdown).toBe(2);
  });

  it('keeps ticket hours on the ticketed shift only', () => {
    const records = mapOperationsToMachineDailyRecords({
      operations: [
        operation(),
        operation({ id: 'op-night', shift_type: 'night', start_smu: 1008, end_smu: 1016 }),
      ],
      fleetMachines: [MACHINE],
      breakdownAllocations: [DAY_TICKET],
    });

    const day = records.find((rec) => rec.shiftType === 'day');
    const night = records.find((rec) => rec.shiftType === 'night');
    expect(day?.delays.breakdown).toBe(12);
    expect(night?.delays.breakdown).toBe(0);
  });
});

describe('buildMachineMonth30DayRows breakdown fallback', () => {
  it('synthesizes a ticket day with the breakdown budget and no standard allowances', () => {
    const rows = buildMachineMonth30DayRows({
      machine: MACHINE,
      monthPrefix: '2026-12',
      shiftType: 'day',
      records: [],
      breakdownAllocations: [DAY_TICKET],
    });

    const ticketDay = rows.find((row) => row.date === '2026-12-02');
    expect(ticketDay?.delays.breakdown).toBe(12);
    expect(ticketDay?.delays.gesMaintenance).toBe(0);
    expect(ticketDay?.endsOnBreakdown).toBe(true);
    expect(ticketDay?.hasExistingOperation).toBe(false);

    const ordinaryDay = rows.find((row) => row.date === '2026-12-03');
    expect(ordinaryDay?.delays.breakdown).toBe(0);
    expect(ordinaryDay?.delays.gesMaintenance).toBe(0.5);
  });
});

describe('fleet monthly summary breakdown fallback', () => {
  it('lowers availability by the ticketed downtime and propagates to archived snapshots', () => {
    const withoutTickets = computeFleetMonthlySummaryRows({
      fleetMachines: [MACHINE],
      monthPrefix: '2026-12',
      shiftType: 'day',
      records: [],
    });
    const withTickets = computeFleetMonthlySummaryRows({
      fleetMachines: [MACHINE],
      monthPrefix: '2026-12',
      shiftType: 'day',
      records: [],
      breakdownAllocations: [DAY_TICKET],
    });

    expect(withoutTickets[0]?.availabilityPercent).toBe(90);
    expect(withoutTickets[0]?.breakdownDays).toBe(0);
    expect(withTickets[0]?.delays.breakdown).toBe(12);
    expect(withTickets[0]?.engineeringDelayHours).toBe(48);
    expect(withTickets[0]?.availabilityPercent).toBe(87.1);
    expect(withTickets[0]?.breakdownDays).toBe(1);
    expect(withTickets[0]?.hoursSinceLastBreakdown).toBe(0);

    const snapshot = buildArchivedMonthSnapshot({
      monthPrefix: '2026-12',
      fleetMachines: [MACHINE],
      shiftType: 'day',
      records: [],
      isSealed: true,
      breakdownAllocations: [DAY_TICKET],
    });
    expect(snapshot.fleetAvailabilityPercent).toBe(87.1);
  });
});
