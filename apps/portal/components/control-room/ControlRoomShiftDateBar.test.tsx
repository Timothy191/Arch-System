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
import { ControlRoomShiftDateBar } from './ControlRoomShiftDateBar';

const mockPush = jest.fn();
let mockPathname = '/control-room/hourly-loads';
let mockSearchString = '';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
  usePathname: () => mockPathname,
  useSearchParams: () => new URLSearchParams(mockSearchString),
}));

describe('ControlRoomShiftDateBar', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPathname = '/control-room/hourly-loads';
    mockSearchString = '';
  });

  it('renders current shift date and pushes ?date=YYYY-MM-DD when historical date is selected', () => {
    render(
      <ControlRoomShiftDateBar
        shiftDate="2026-12-07"
        shiftType="night"
        operationalToday="2026-12-07"
      />
    );

    const input = screen.getByTestId('control-room-shift-date-input') as HTMLInputElement;
    expect(input.value).toBe('2026-12-07');
    expect(screen.queryByTestId('control-room-shift-today-reset')).not.toBeInTheDocument();

    fireEvent.change(input, { target: { value: '2026-12-06' } });
    expect(mockPush).toHaveBeenCalledWith('/control-room/hourly-loads?date=2026-12-06');
  });

  it('renders Today reset button for historical dates and clears ?date when clicked', () => {
    mockSearchString = 'date=2026-12-06&shift=night';
    mockPathname = '/control-room/engineering-notes';

    render(
      <ControlRoomShiftDateBar
        shiftDate="2026-12-06"
        shiftType="night"
        operationalToday="2026-12-07"
        showShiftSelector
      />
    );

    const resetBtn = screen.getByTestId('control-room-shift-today-reset');
    expect(resetBtn).toBeInTheDocument();

    fireEvent.click(resetBtn);
    expect(mockPush).toHaveBeenCalledWith('/control-room/engineering-notes?shift=night');
  });

  it('toggles day and night shift URL params when showShiftSelector is enabled', () => {
    mockSearchString = 'date=2026-12-06';
    mockPathname = '/control-room/shift-closeout';

    render(
      <ControlRoomShiftDateBar
        shiftDate="2026-12-06"
        shiftType="night"
        operationalToday="2026-12-07"
        showShiftSelector
      />
    );

    expect(screen.getByTestId('control-room-shift-night-btn')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    fireEvent.click(screen.getByTestId('control-room-shift-day-btn'));
    expect(mockPush).toHaveBeenCalledWith('/control-room/shift-closeout?date=2026-12-06&shift=day');
  });
});
