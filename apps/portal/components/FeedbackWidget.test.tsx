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
import { useRemoteSupportStore } from '@/features/remote-support/hooks/useRemoteSupportStore';
import { FeedbackWidget } from './FeedbackWidget';

const mockCreateRemoteSupportSession = jest.fn();

jest.mock('next/navigation', () => ({
  usePathname: () => '/control-room',
}));

jest.mock('@/features/remote-support/actions', () => ({
  createRemoteSupportSession: (...args: unknown[]) => mockCreateRemoteSupportSession(...args),
}));

jest.mock('@repo/utils/client', () => ({
  fetchClient: { post: jest.fn().mockResolvedValue({ ok: true }) },
}));

jest.mock('sonner', () => ({
  toast: {
    success: jest.fn(),
    error: jest.fn(),
  },
}));

describe('FeedbackWidget', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useRemoteSupportStore.getState().clearActiveSession();
  });

  it('renders header support button with Arch System Logo and opens the liquid-glass feedback dialog', () => {
    render(<FeedbackWidget variant="header" />);

    const triggerBtn = screen.getByTitle('Feedback & Support');
    expect(triggerBtn).toBeInTheDocument();
    expect(triggerBtn.querySelector('svg')).toHaveAttribute(
      'viewBox',
      '22.75 16.625 166.16 166.19'
    );
    expect(triggerBtn.querySelector('svg')).toHaveClass('rotate-180', 'text-accent-gold');

    fireEvent.click(triggerBtn);

    const dialog = screen.getByTestId('feedback-widget-popover');
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveClass('liquid-glass-light');

    const heading = screen.getByRole('heading', { name: /Feedback & Support/i });
    expect(heading).toHaveClass('font-anurati');
    expect(screen.getByText('DESK LIVE')).toBeInTheDocument();
    expect(screen.getByText('ARCH-OS // OPERATOR DISPATCH CHANNEL')).toBeInTheDocument();
  });

  it('switches dispatch categories and submits feedback with a Sonner toast notification', async () => {
    render(<FeedbackWidget variant="header" />);
    fireEvent.click(screen.getByTitle('Feedback & Support'));

    const featureBtn = screen.getByRole('radio', { name: /Feature/i });
    fireEvent.click(featureBtn);
    expect(featureBtn).toHaveAttribute('aria-checked', 'true');
    expect(
      screen.getByText('Request an operational module or workflow enhancement')
    ).toBeInTheDocument();

    const textarea = screen.getByLabelText('Operational Details');
    fireEvent.change(textarea, {
      target: { value: 'Add equipment runtime telemetry export to Stock Control.' },
    });

    const submitBtn = screen.getByRole('button', { name: /Submit/i });
    expect(submitBtn).not.toBeDisabled();
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith('Feedback transmitted to Arch Support Desk');
    });
  });

  it('starts a zero-download remote support session when clicking Remote Assist', async () => {
    mockCreateRemoteSupportSession.mockResolvedValue({
      success: true,
      session: {
        id: '00000000-0000-0000-0000-000000000099',
        session_code: '482917',
        tier: 'tier1_browser',
        status: 'pending',
        issue_summary: 'Live remote assistance requested on /control-room',
        expires_at: new Date(Date.now() + 600_000).toISOString(),
      },
    });

    render(<FeedbackWidget variant="header" />);
    fireEvent.click(screen.getByTitle('Feedback & Support'));

    const assistBtn = screen.getByRole('button', { name: /Remote Assist/i });
    fireEvent.click(assistBtn);

    await waitFor(() => {
      expect(mockCreateRemoteSupportSession).toHaveBeenCalledTimes(1);
      expect(useRemoteSupportStore.getState().activeSession?.sessionCode).toBe('482917');
      expect(toast.success).toHaveBeenCalledWith('Support code 482917 ready');
    });
  });
});
