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

import { reconcileAvailableControlRoomOperators } from './operator-roster-utils';

describe('reconcileAvailableControlRoomOperators', () => {
  it('cross-references active Control Room Operator logins with available Operators and excludes unavailable/non-operator roles', () => {
    const result = reconcileAvailableControlRoomOperators({
      controlRoomLogins: [
        {
          id: 'op-1',
          empCode: 'OP-101',
          fullName: 'Thabo Mokoena',
          role: 'Haul Truck Operator',
          sessionStartedAt: '2026-12-12T06:00:00Z',
        },
        {
          id: 'op-2',
          empCode: 'OP-102',
          fullName: 'Lerato Ndlovu',
          role: 'Excavator Operator',
          sessionStartedAt: '2026-12-12T06:15:00Z',
        },
        {
          id: 'sup-1',
          empCode: 'SUP-01',
          fullName: 'Sipho Khumalo',
          role: 'Shift Supervisor',
          sessionStartedAt: '2026-12-12T06:00:00Z',
        },
      ],
      availableOperators: [
        {
          id: 'op-1',
          empCode: 'OP-101',
          fullName: 'Thabo Mokoena',
          role: 'Haul Truck Operator',
          isAvailable: true,
          availabilityStatus: 'Available',
        },
        {
          id: 'op-2',
          empCode: 'OP-102',
          fullName: 'Lerato Ndlovu',
          role: 'Excavator Operator',
          isAvailable: false,
          availabilityStatus: 'Unavailable',
        },
      ],
      existingRoster: [{ id: 'p-1', empCode: 'OP-101', fullName: 'Thabo Mokoena' }],
    });

    expect(result.expectedAvailableCount).toBe(1);
    expect(result.syncedCount).toBe(1);
    expect(result.pendingSyncCount).toBe(0);
    expect(result.duplicateCount).toBe(0);
    expect(result.isConsistent).toBe(true);
    expect(result.roster).toHaveLength(1);
    expect(result.roster[0]).toMatchObject({
      empCode: 'OP-101',
      fullName: 'Thabo Mokoena',
      role: 'Haul Truck Operator',
      availabilityStatus: 'Available',
      inAccessControlRoster: true,
    });
  });

  it('deduplicates repeated active logins for the same Operator', () => {
    const result = reconcileAvailableControlRoomOperators({
      controlRoomLogins: [
        {
          id: 'op-1',
          empCode: 'OP-101',
          fullName: 'Thabo Mokoena',
          role: 'Operator',
          sessionStartedAt: '2026-12-12T06:00:00Z',
        },
        {
          id: 'op-1',
          empCode: 'op-101',
          fullName: 'Thabo Mokoena',
          role: 'Operator',
          sessionStartedAt: '2026-12-12T06:30:00Z',
        },
      ],
      availableOperators: [
        {
          id: 'op-1',
          empCode: 'OP-101',
          fullName: 'Thabo Mokoena',
          role: 'Operator',
          isAvailable: true,
          availabilityStatus: 'Available',
        },
      ],
      existingRoster: [],
    });

    expect(result.roster).toHaveLength(1);
    expect(result.pendingSyncCount).toBe(1);
    expect(result.duplicateCount).toBe(0);
    expect(result.isConsistent).toBe(true);
  });
});
