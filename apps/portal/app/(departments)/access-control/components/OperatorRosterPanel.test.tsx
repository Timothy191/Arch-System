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

import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { syncAvailableOperatorsToAccessControlRoster } from '../actions/operator-roster';
import { OperatorRosterPanel } from './OperatorRosterPanel';

jest.mock('../actions/operator-roster', () => ({
  syncAvailableOperatorsToAccessControlRoster: jest.fn(),
}));

describe('OperatorRosterPanel', () => {
  it('renders verified available Operators and triggers sync action', async () => {
    const initialSummary = {
      roster: [
        {
          id: 'op-1',
          empCode: 'OP-101',
          fullName: 'Thabo Mokoena',
          role: 'Haul Truck Operator',
          availabilityStatus: 'Available',
          controlRoomSessionStartedAt: '2026-12-12T06:00:00Z',
          inAccessControlRoster: false,
        },
      ],
      expectedAvailableCount: 1,
      syncedCount: 0,
      pendingSyncCount: 1,
      duplicateCount: 0,
      isConsistent: true,
    };

    (syncAvailableOperatorsToAccessControlRoster as jest.Mock).mockResolvedValueOnce({
      ...initialSummary,
      roster: [{ ...initialSummary.roster[0], inAccessControlRoster: true }],
      syncedCount: 1,
      pendingSyncCount: 0,
    });

    render(<OperatorRosterPanel deptId="dept-ac-01" initialSummary={initialSummary} />);

    expect(screen.getByText('Control Room Available Operator Roster')).toBeInTheDocument();
    expect(screen.getByText('0 / 1 Available Operators')).toBeInTheDocument();
    expect(screen.getByText('Thabo Mokoena')).toBeInTheDocument();
    expect(screen.getByText('Pending Sync')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Sync Available Operators/i }));

    await waitFor(() => {
      expect(syncAvailableOperatorsToAccessControlRoster).toHaveBeenCalledWith('dept-ac-01');
      expect(screen.getByText('1 / 1 Available Operators')).toBeInTheDocument();
      expect(screen.getByText('Synced')).toBeInTheDocument();
    });
  });
});
