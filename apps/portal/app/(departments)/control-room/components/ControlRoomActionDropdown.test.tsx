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
import { fireEvent, render, screen } from '@testing-library/react';
import { ControlRoomActionDropdown } from './ControlRoomActionDropdown';

let mockSearch = '';

jest.mock('next/navigation', () => ({
  useSearchParams: jest.fn(() => new URLSearchParams(mockSearch)),
}));

describe('ControlRoomActionDropdown', () => {
  beforeEach(() => {
    mockSearch = '';
  });

  it('renders Quick Actions trigger and lists operational links preserving ?date and ?shift', () => {
    mockSearch = 'date=2026-12-06&shift=night';
    render(<ControlRoomActionDropdown />);

    const trigger = screen.getByTestId('control-room-action-dropdown-trigger');
    expect(trigger).toHaveTextContent('Quick Actions');
    fireEvent.keyDown(trigger, { key: 'Enter', code: 'Enter' });

    expect(screen.getByText('Operational Actions')).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Update Loads/i })).toHaveAttribute(
      'href',
      '/control-room/hourly-loads?date=2026-12-06&shift=night'
    );
    expect(screen.getByRole('menuitem', { name: /Shift Closeout/i })).toHaveAttribute(
      'href',
      '/control-room/shift-compilation?tab=closeout&date=2026-12-06&shift=night'
    );
  });

  it('uses clean base hrefs when no searchParams are active', () => {
    render(<ControlRoomActionDropdown />);
    const trigger = screen.getByTestId('control-room-action-dropdown-trigger');
    fireEvent.keyDown(trigger, { key: 'Enter', code: 'Enter' });

    expect(screen.getByRole('menuitem', { name: /Machine Operations/i })).toHaveAttribute(
      'href',
      '/control-room/machine-operations'
    );
  });
});
