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
import { createEngineeringNote } from './actions';
import { EngineeringNotesForm } from './EngineeringNotesForm';

const mockRefresh = jest.fn();
const mockEnqueue = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh }),
}));

jest.mock('@repo/ui/hooks/useAutoSave', () => ({
  useAutoSave: () => ({ clear: jest.fn() }),
}));

jest.mock('@repo/shared/hooks', () => ({
  useOfflineQueue: {
    getState: () => ({ enqueue: mockEnqueue }),
  },
}));

jest.mock('@/app/actions', () => ({
  speculativeEmbedShiftLog: jest.fn(async () => undefined),
}));

jest.mock('./actions', () => ({
  createEngineeringNote: jest.fn(async () => ({ id: 'note-1' })),
}));

jest.mock('sonner', () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn(),
  },
}));

describe('EngineeringNotesForm', () => {
  const machines = [
    { id: 'm-1', name: 'DT-103', machine_type: 'Hydraulic Dump Truck' },
    { id: 'm-2', name: 'DR-02', machine_type: 'Electric Drill Rig' },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
  });

  it('validates required fields, prefills from breakdown draft, and submits with noteDate & initialShiftType', async () => {
    render(
      <EngineeringNotesForm
        departmentId="dept-cr"
        noteDate="2026-12-06"
        initialShiftType="night"
        machines={machines}
        breakdownDrafts={[
          {
            id: 'bd-1',
            fleet_id: 'DT-103',
            machine_name: 'DT-103',
            machine_type: 'Hydraulic Dump Truck',
            reason: 'Suction hose damaged',
            date_in: '2026-12-06',
            time_in: '19:30:00',
            date_out: null,
            status: 'active',
            created_at: '2026-12-06T19:30:00Z',
          },
        ]}
      />
    );

    // Validation block on empty submit
    fireEvent.click(screen.getByRole('button', { name: /Log Issue/i }));
    expect(toast.error).toHaveBeenCalledWith('Please fix the errors in the form.');

    // Prefill from Engineering breakdown draft
    fireEvent.click(screen.getByRole('button', { name: /Log Note/i }));
    expect(screen.getByText('Template from Engineering')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(/What was done to address this issue/i), {
      target: { value: 'Replacement suction hose received, installing.' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Log Issue/i }));

    await waitFor(() => {
      expect(createEngineeringNote).toHaveBeenCalledWith(
        expect.objectContaining({
          department_id: 'dept-cr',
          note_date: '2026-12-06',
          shift_type: 'night',
          issue_type: 'hydraulic',
          severity: 'high',
          machine_id: 'm-1',
          description: '[DT-103] Suction hose damaged',
        })
      );
      expect(toast.success).toHaveBeenCalledWith('Engineering issue logged successfully');
      expect(mockRefresh).toHaveBeenCalled();
    });
  });

  it('queues offline when navigator.onLine is false and supports clearing template', async () => {
    Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
    render(
      <EngineeringNotesForm
        departmentId="dept-cr"
        noteDate="2026-12-06"
        initialShiftType="day"
        machines={machines}
        breakdownDrafts={[
          {
            id: 'bd-2',
            fleet_id: 'DR-02',
            machine_name: 'DR-02',
            machine_type: 'Electric Drill Rig',
            reason: 'Cable torn',
            date_in: '2026-12-06',
            time_in: '08:00:00',
            date_out: '2026-12-06',
            status: 'completed',
            created_at: '2026-12-06T08:00:00Z',
          },
        ]}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Log Note/i }));
    fireEvent.click(screen.getByRole('button', { name: /Clear/i }));
    expect(screen.queryByText('Template from Engineering')).not.toBeInTheDocument();

    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0]!, { target: { value: 'electrical' } });
    fireEvent.change(selects[1]!, { target: { value: 'medium' } });
    fireEvent.change(screen.getByPlaceholderText(/Describe the engineering issue/i), {
      target: { value: 'Cable spliced and tested' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Log Issue/i }));

    await waitFor(() => {
      expect(mockEnqueue).toHaveBeenCalled();
      expect(toast.success).toHaveBeenCalledWith('Note saved offline and will sync automatically.');
    });
  });
});
