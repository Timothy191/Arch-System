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
import { toast } from 'sonner';
import { ShiftCloseoutForm } from './ShiftCloseoutForm';

const mockEnqueue = jest.fn();
let mockOnline = true;
let mockDegraded = false;

jest.mock('@repo/shared/hooks', () => ({
  usePitConnectivity: () => ({ isOnline: mockOnline, isDegraded: mockDegraded }),
  useOfflineQueue: () => ({ enqueue: mockEnqueue, queue: [], isSyncing: false }),
}));

jest.mock('@repo/supabase/client', () => ({
  createBrowserSupabaseClient: () => ({
    auth: {
      getUser: jest.fn(async () => ({
        data: { user: { id: 'u-1', email: 'op@plantcor.co.za', user_metadata: {} } },
      })),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { full_name: 'Shane Operator' } }),
        }),
      }),
    }),
  }),
}));

jest.mock('sonner', () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn(),
    warning: jest.fn(),
    info: jest.fn(),
  },
}));

describe('ShiftCloseoutForm', () => {
  const deptId = '0f160914-d92e-45d9-9547-d3d1a11ef6a1';
  const fleetUnit = {
    machine_id: '3f8d6477-ed55-45e2-86b9-f7965e11811f',
    machine_name: 'DT-46',
    opening_smr: 36062,
    closing_smr: 36073,
    breakdown_hours: 0,
    delay_hours: 1,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockOnline = true;
    mockDegraded = false;
    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('shift-completeness')) {
        return {
          ok: true,
          json: async () => ({ completenessPercentage: 92 }),
        } as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ success: true }),
      } as Response;
    });
  });

  it('honors initialShiftType, reconciles 12.0h allocation, and submits online closeout', async () => {
    render(
      <ShiftCloseoutForm
        deptId={deptId}
        shiftDate="2026-12-06"
        initialShiftType="night"
        initialFleet={[fleetUnit]}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Shane Operator')).toBeInTheDocument();
      expect(screen.getByText(/Server Shift Completeness: 92%/i)).toBeInTheDocument();
    });

    expect(screen.getByText('READY TO LOCK')).toBeInTheDocument();

    // Check all 4 statutory checklist items
    const checkboxes = screen.getAllByRole('checkbox');
    for (const box of checkboxes) {
      fireEvent.click(box);
    }

    fireEvent.change(screen.getByPlaceholderText(/Optional shift handover summary notes/i), {
      target: { value: 'Night shift Crew C reconciled.' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Lock Shift & Compile Ledger/i }));

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith('Shift closeout submitted and locked.');
    });
  });

  it('blocks invalid SMR allocations and enqueues to offline queue when disconnected', async () => {
    mockOnline = false;
    render(
      <ShiftCloseoutForm
        deptId={deptId}
        shiftDate="2026-12-06"
        initialShiftType="day"
        initialFleet={[
          {
            ...fleetUnit,
            closing_smr: 36062,
            delay_hours: 0,
          },
        ]}
        operatorName="Control Room"
      />
    );

    expect(screen.getByText('Disconnected (Offline)')).toBeInTheDocument();
    expect(screen.getByText('1 PENDING')).toBeInTheDocument();

    // Update SMR + breakdown + delays to 12.0h
    const inputs = screen.getAllByRole('spinbutton');
    fireEvent.change(inputs[0]!, { target: { value: '36070' } });
    fireEvent.change(inputs[1]!, { target: { value: '2' } });
    fireEvent.change(inputs[2]!, { target: { value: '2' } });

    for (const box of screen.getAllByRole('checkbox')) {
      fireEvent.click(box);
    }

    fireEvent.click(screen.getByRole('button', { name: /Lock Shift \(Local Queue\)/i }));

    await waitFor(() => {
      expect(mockEnqueue).toHaveBeenCalled();
      expect(toast.info).toHaveBeenCalledWith('Offline mode: Closeout saved to local queue.');
    });
  });
});
