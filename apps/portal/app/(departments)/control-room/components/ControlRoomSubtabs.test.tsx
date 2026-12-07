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
import { ControlRoomSubtabs } from './ControlRoomSubtabs';

let mockSearch = '';

jest.mock('next/navigation', () => ({
  useSearchParams: jest.fn(() => new URLSearchParams(mockSearch)),
}));

describe('ControlRoomSubtabs', () => {
  it('renders active tab trigger and lists all sub-tab destinations', () => {
    mockSearch = '';
    render(<ControlRoomSubtabs activeTab="scada" />);

    const trigger = screen.getByTestId('control-room-subtabs-trigger');
    expect(trigger).toHaveAttribute('href', '/control-room');
    fireEvent.keyDown(trigger, { key: 'Enter', code: 'Enter' });

    expect(screen.getByText('Control Room Modules')).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Shift Operations/i })).toHaveAttribute(
      'href',
      '/control-room/shift-compilation'
    );
  });

  it('preserves active ?date and ?shift query params across subtab links', () => {
    mockSearch = 'date=2026-12-06&shift=night';
    render(<ControlRoomSubtabs activeTab="shift-operations" borderTop={false} />);

    const trigger = screen.getByTestId('control-room-subtabs-trigger');
    expect(trigger).toHaveAttribute(
      'href',
      '/control-room/shift-compilation?date=2026-12-06&shift=night'
    );
    fireEvent.keyDown(trigger, { key: 'Enter', code: 'Enter' });

    expect(screen.getByRole('menuitem', { name: /Shift Closeout/i })).toHaveAttribute(
      'href',
      '/control-room/shift-closeout?date=2026-12-06&shift=night'
    );
  });
});
