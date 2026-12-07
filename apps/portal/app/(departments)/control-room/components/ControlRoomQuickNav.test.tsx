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

import { fireEvent, render, screen } from '@testing-library/react';
import { ControlRoomQuickNav } from './ControlRoomQuickNav';

let mockSearch = '';

jest.mock('next/navigation', () => ({
  usePathname: jest.fn(() => '/control-room'),
  useSearchParams: jest.fn(() => new URLSearchParams(mockSearch)),
}));

describe('ControlRoomQuickNav', () => {
  it('renders trigger button with correct label and attributes', () => {
    render(<ControlRoomQuickNav />);
    const trigger = screen.getByTestId('control-room-quick-nav-trigger');
    expect(trigger).toBeInTheDocument();
    expect(trigger).toHaveTextContent(/Quick Navigation/i);
    expect(trigger).toHaveAttribute('aria-label', 'Quick navigation to other Control Room tabs');
  });

  it('opens menu and lists all control room tabs when clicked', () => {
    render(<ControlRoomQuickNav />);
    const trigger = screen.getByTestId('control-room-quick-nav-trigger');
    fireEvent.keyDown(trigger, { key: 'Enter', code: 'Enter' });

    expect(screen.getByText('Control Room Tabs')).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /^Dashboard/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /^Shift Operations/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /^Hourly Loads/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /^Machine Operations/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /^Delays/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /^Excavator Activity/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /^Reports/i })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /^Shift Closeout/i })).toBeInTheDocument();
  });

  it('marks active tab correctly based on pathname', () => {
    mockSearch = '';
    render(<ControlRoomQuickNav />);
    const trigger = screen.getByTestId('control-room-quick-nav-trigger');
    fireEvent.keyDown(trigger, { key: 'Enter', code: 'Enter' });

    // /control-room is active
    expect(screen.getByText('Active')).toBeInTheDocument();
  });

  it('preserves active ?date and ?shift query parameters across quick navigation links', () => {
    mockSearch = 'date=2026-12-06&shift=night';
    render(<ControlRoomQuickNav />);
    const trigger = screen.getByTestId('control-room-quick-nav-trigger');
    fireEvent.keyDown(trigger, { key: 'Enter', code: 'Enter' });

    const hourlyLoadsLink = screen.getByRole('menuitem', { name: /^Hourly Loads/i });
    expect(hourlyLoadsLink).toHaveAttribute(
      'href',
      '/control-room/hourly-loads?date=2026-12-06&shift=night'
    );
  });
});
