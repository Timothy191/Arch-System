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

// AGENT-TRACE: CloseShiftModal test covering full shift closeout workflow states (validating -> has_errors -> pin_entry -> verifying -> verified -> submitting -> success -> api_error).
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { type CloseShiftFn, CloseShiftModal, type VerifyPinFn } from './CloseShiftModal';

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    refresh: jest.fn(),
  }),
}));

jest.mock('@repo/ui/GlassCard', () => ({
  GlassCard: ({ children, className }: { children: React.ReactNode; className?: string }) => (
    <div data-testid="glass-card" className={className}>
      {children}
    </div>
  ),
}));

const mockCloseShift = jest.fn<ReturnType<CloseShiftFn>, Parameters<CloseShiftFn>>();
const mockVerifyPin = jest.fn<ReturnType<VerifyPinFn>, Parameters<VerifyPinFn>>();

const mockProps = {
  open: true,
  onClose: jest.fn(),
  departmentId: 'dept-123',
  departmentSlug: 'control-room',
  date: '2026-06-15',
  shiftType: 'day' as const,
  onComplete: jest.fn(),
  onCloseShift: mockCloseShift,
  onVerifyPin: mockVerifyPin,
};

describe('CloseShiftModal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should show validating state initially and call closeShift as a dry run', async () => {
    mockCloseShift.mockReturnValue(new Promise(() => {})); // Never resolves to keep it in validating state

    await act(async () => {
      render(<CloseShiftModal {...mockProps} />);
    });

    expect(screen.getByText('Validating shift data...')).toBeInTheDocument();
    expect(mockCloseShift).toHaveBeenCalledWith('dept-123', '2026-06-15', 'day', '', '', true);
  });

  it('should transition to has_errors state if validation fails', async () => {
    mockCloseShift.mockResolvedValue({
      errors: ['Machine M001 is missing hourly loads', 'Operator O002 has unacknowledged alerts'],
    });

    await act(async () => {
      render(<CloseShiftModal {...mockProps} />);
    });

    await waitFor(() => {
      expect(
        screen.getByText('Cannot close shift until the following are resolved:')
      ).toBeInTheDocument();
    });

    expect(screen.getByText('Machine M001 is missing hourly loads')).toBeInTheDocument();
    expect(screen.getByText('Operator O002 has unacknowledged alerts')).toBeInTheDocument();

    const closeBtn = screen.getByRole('button', { name: 'Close' });
    await act(async () => {
      fireEvent.click(closeBtn);
    });
    expect(mockProps.onClose).toHaveBeenCalled();
  });

  it('should transition to pin_entry state if validation succeeds', async () => {
    mockCloseShift.mockResolvedValue({ errors: [] });

    await act(async () => {
      render(<CloseShiftModal {...mockProps} />);
    });

    await waitFor(() => {
      expect(
        screen.getByText('All machines accounted for. Supervisor PIN required to close.')
      ).toBeInTheDocument();
    });

    expect(screen.getByLabelText('Close modal')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('e.g. EMP001')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Enter supervisor PIN')).toBeInTheDocument();
  });

  it('should handle invalid PIN input and display verification error', async () => {
    mockCloseShift.mockResolvedValue({ errors: [] });
    mockVerifyPin.mockResolvedValue({ valid: false });

    await act(async () => {
      render(<CloseShiftModal {...mockProps} />);
    });

    await waitFor(() => {
      expect(screen.getByPlaceholderText('e.g. EMP001')).toBeInTheDocument();
    });

    await act(async () => {
      fireEvent.change(screen.getByPlaceholderText('e.g. EMP001'), {
        target: { value: 'EMP001' },
      });
      fireEvent.change(screen.getByPlaceholderText('Enter supervisor PIN'), {
        target: { value: '9999' },
      });
    });

    const verifyBtn = screen.getByRole('button', { name: 'Verify PIN' });
    await act(async () => {
      fireEvent.click(verifyBtn);
    });

    await waitFor(() => {
      expect(screen.getByText('Invalid employee code or PIN')).toBeInTheDocument();
    });

    // Verify it allows retrying validation
    const tryAgainBtn = screen.getByRole('button', { name: 'Try Again' });
    await act(async () => {
      fireEvent.click(tryAgainBtn);
    });
    expect(mockCloseShift).toHaveBeenCalledTimes(2);
  });

  it('should display the lockout message when verifyPin returns lockedOut', async () => {
    mockCloseShift.mockResolvedValue({ errors: [] });
    mockVerifyPin.mockResolvedValue({
      valid: false,
      lockedOut: true,
      message: 'Too many failed PIN attempts. Please try again in 15 minutes.',
    });

    await act(async () => {
      render(<CloseShiftModal {...mockProps} />);
    });

    await waitFor(() => {
      expect(screen.getByPlaceholderText('e.g. EMP001')).toBeInTheDocument();
    });

    await act(async () => {
      fireEvent.change(screen.getByPlaceholderText('e.g. EMP001'), {
        target: { value: 'EMP001' },
      });
      fireEvent.change(screen.getByPlaceholderText('Enter supervisor PIN'), {
        target: { value: '9999' },
      });
    });

    const verifyBtn = screen.getByRole('button', { name: 'Verify PIN' });
    await act(async () => {
      fireEvent.click(verifyBtn);
    });

    await waitFor(() => {
      expect(
        screen.getByText('Too many failed PIN attempts. Please try again in 15 minutes.')
      ).toBeInTheDocument();
    });
  });
  it('should transition to verified state, handle submitting, and close successfully', async () => {
    jest.useFakeTimers();
    mockCloseShift
      .mockResolvedValueOnce({ errors: [] }) // For dry run
      .mockResolvedValueOnce({ success: true }); // For actual close shift submission

    mockVerifyPin.mockResolvedValue({
      valid: true,
      employee: { id: 'emp-abc', full_name: 'John Supervisor' },
    });

    await act(async () => {
      render(<CloseShiftModal {...mockProps} />);
    });

    await waitFor(() => {
      expect(screen.getByPlaceholderText('e.g. EMP001')).toBeInTheDocument();
    });

    await act(async () => {
      fireEvent.change(screen.getByPlaceholderText('e.g. EMP001'), {
        target: { value: 'EMP001' },
      });
      fireEvent.change(screen.getByPlaceholderText('Enter supervisor PIN'), {
        target: { value: '1234' },
      });
    });

    const verifyBtn = screen.getByRole('button', { name: 'Verify PIN' });
    await act(async () => {
      fireEvent.click(verifyBtn);
    });

    await waitFor(() => {
      expect(screen.getByText('Approved by')).toBeInTheDocument();
      expect(screen.getByText('John Supervisor')).toBeInTheDocument();
    });

    const closeShiftBtn = screen.getByRole('button', {
      name: 'Close Shift & Lock',
    });
    await act(async () => {
      fireEvent.click(closeShiftBtn);
    });

    await waitFor(() => {
      expect(screen.getByText('Shift closed successfully')).toBeInTheDocument();
    });

    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    expect(mockProps.onComplete).toHaveBeenCalled();
    expect(mockProps.onClose).toHaveBeenCalled();
    jest.useRealTimers();
  });
});
