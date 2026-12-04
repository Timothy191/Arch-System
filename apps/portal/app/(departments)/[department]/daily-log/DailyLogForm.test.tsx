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
import { DailyLogForm } from './DailyLogForm';

// Mock next/navigation (useRouter, useParams)
jest.mock('next/navigation', () => ({
  useRouter: jest.fn(() => ({
    push: jest.fn(),
    replace: jest.fn(),
    refresh: jest.fn(),
    prefetch: jest.fn(),
    back: jest.fn(),
  })),
  useParams: jest.fn(() => ({ department: 'test-dept' })),
}));

// Mock the Supabase client
jest.mock('@repo/supabase/client', () => ({
  createBrowserSupabaseClient: jest.fn(),
}));

// Mock actions
const mockCreateDailyLog = jest.fn();
jest.mock('./actions', () => ({
  createDailyLog: (...args: any[]) => mockCreateDailyLog(...args),
}));

// Mock sonner
jest.mock('sonner', () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn(),
  },
}));

import { toast } from 'sonner';

const { createBrowserSupabaseClient } = jest.requireMock('@repo/supabase/client');

describe('DailyLogForm', () => {
  const mockSingle = jest.fn().mockResolvedValue({ data: { id: 'log-1' }, error: null });
  const mockSelect = jest.fn().mockReturnValue({ single: mockSingle });
  const mockInsert = jest.fn().mockReturnValue({ select: mockSelect });

  const mockSupabase = {
    from: jest.fn().mockReturnValue({
      insert: mockInsert,
    }),
    auth: {
      getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'test-user-id' } } }),
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockCreateDailyLog.mockResolvedValue({ success: true, id: 'log-1' });
    mockSingle.mockResolvedValue({ data: { id: 'log-1' }, error: null });
    mockSelect.mockReturnValue({ single: mockSingle });
    mockInsert.mockReturnValue({ select: mockSelect });
    mockSupabase.from.mockReturnValue({ insert: mockInsert });
    createBrowserSupabaseClient.mockReturnValue(mockSupabase);
  });

  const props = {
    departmentId: 'test-dept-id',
    departmentSlug: 'mining',
    machines: [
      { id: 'machine-1', name: 'Excavator 1', machine_type: 'excavator' },
      { id: 'machine-2', name: 'Truck 1', machine_type: 'dump_truck' },
    ],
  };

  it('renders the form correctly', () => {
    render(<DailyLogForm {...props} />);

    // Check that the form renders
    expect(screen.getByText(/Save Daily Log/i)).toBeInTheDocument();

    // Check shift toggle text (buttons)
    expect(screen.getByText(/Day/i)).toBeInTheDocument();
    expect(screen.getByText(/Night/i)).toBeInTheDocument();

    // Check machines list
    expect(screen.getByText(/Excavator 1/i)).toBeInTheDocument();
    expect(screen.getByText(/Truck 1/i)).toBeInTheDocument();

    // Check notes textarea
    expect(screen.getByLabelText(/Notes/i)).toBeInTheDocument();
  });

  it('submits the form successfully', async () => {
    render(<DailyLogForm {...props} />);

    const submitButton = screen.getByRole('button', {
      name: /save daily log/i,
    });
    expect(submitButton).toBeEnabled();

    // Click submit
    fireEvent.click(submitButton);

    // Should show saving state
    expect(submitButton).toHaveTextContent(/saving/i);
    expect(submitButton).toBeDisabled();

    // Wait for success
    await waitFor(() => {
      expect(mockCreateDailyLog).toHaveBeenCalled();
    });

    // Should show success message via toast
    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(
        'Daily log saved successfully',
        expect.any(Object)
      );
    });

    // Button should be enabled again
    expect(submitButton).toHaveTextContent(/save daily log/i);
    expect(submitButton).toBeEnabled();
  });

  it('handles submission errors', async () => {
    // Mock an error
    mockCreateDailyLog.mockRejectedValueOnce(new Error('Database error'));

    render(<DailyLogForm {...props} />);

    const submitButton = screen.getByRole('button', {
      name: /save daily log/i,
    });
    fireEvent.click(submitButton);

    // Should show saving state
    expect(submitButton).toHaveTextContent(/saving/i);
    expect(submitButton).toBeDisabled();

    // Wait for error
    await waitFor(() => {
      expect(mockCreateDailyLog).toHaveBeenCalled();
    });

    // Should show error message via toast
    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Failed to save daily log', expect.anything());
    });

    // Button should be enabled again
    expect(submitButton).toHaveTextContent(/save daily log/i);
    expect(submitButton).toBeEnabled();
  });
});
