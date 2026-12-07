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

import { Clock } from '@repo/ui/Clock';
import { act, render, screen } from '@testing-library/react';

describe('Clock', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-07T08:05:09.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('renders a timer element with default testId and formatted time after mount', () => {
    render(<Clock />);
    const el = screen.getByTestId('clock');
    expect(el).toHaveAttribute('role', 'timer');
    expect(el.textContent?.trim().length).toBeGreaterThan(0);
    expect(el.getAttribute('aria-label')).toBeTruthy();
  });

  it('supports custom testId, date format, datetime format, showSeconds, and hour12=false', () => {
    render(
      <>
        <Clock format="date" locale="en-US" testId="footer-date" />
        <Clock format="datetime" locale="en-US" testId="dt-clock" />
        <Clock hour12={false} locale="en-GB" showSeconds testId="sec-clock" />
      </>
    );

    expect(screen.getByTestId('footer-date').textContent?.trim().length).toBeGreaterThan(0);
    expect(screen.getByTestId('dt-clock').textContent?.trim().length).toBeGreaterThan(0);
    expect(screen.getByTestId('sec-clock').textContent).toMatch(/\d{2}:\d{2}:\d{2}/);
  });

  it('updates on timer ticks and cleans up timeout on unmount without warnings', () => {
    const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const { unmount } = render(<Clock hour12={false} locale="en-GB" showSeconds testId="tick" />);

    const initial = screen.getByTestId('tick').textContent;
    act(() => {
      jest.advanceTimersByTime(1000);
    });
    const next = screen.getByTestId('tick').textContent;
    expect(next).not.toEqual(initial);

    unmount();
    act(() => {
      jest.advanceTimersByTime(5000);
    });
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
