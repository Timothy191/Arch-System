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

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TaskbarNotificationBell } from './SystemTrayRows';

const mockGetSession = jest.fn();
const mockLimit = jest.fn();
const mockOrder = jest.fn(() => ({ limit: mockLimit }));
const mockIs = jest.fn(() => ({ order: mockOrder }));
const mockIn = jest.fn(() => ({ is: mockIs }));
const mockSelect = jest.fn(() => ({ in: mockIn }));
const mockFrom = jest.fn(() => ({ select: mockSelect }));

jest.mock('@repo/supabase/client', () => ({
  createBrowserSupabaseClient: () => ({
    auth: {
      getSession: mockGetSession,
    },
    from: mockFrom,
  }),
}));

describe('TaskbarNotificationBell', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('skips querying breakdowns when there is no active Supabase session', async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });

    render(<TaskbarNotificationBell />);

    await waitFor(() => {
      expect(mockGetSession).toHaveBeenCalledTimes(1);
    });
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('loads breakdown notifications when an active Supabase session exists', async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { user: { id: 'user-1' } } },
    });
    mockLimit.mockResolvedValue({
      data: [
        {
          id: 'bd-1',
          reason: 'Conveyor belt sensor fault',
          status: 'open',
          created_at: '2026-12-17T06:00:00Z',
        },
      ],
      error: null,
    });

    render(<TaskbarNotificationBell />);

    await waitFor(() => {
      expect(mockFrom).toHaveBeenCalledWith('breakdowns');
    });

    const bellButton = screen.getByRole('button', { name: /notifications/i });
    fireEvent.click(bellButton);

    expect(await screen.findByText('Open Breakdown Alert')).toBeInTheDocument();
    expect(screen.getByText('Conveyor belt sensor fault')).toBeInTheDocument();
  });
});
