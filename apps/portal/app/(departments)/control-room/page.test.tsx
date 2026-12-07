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
import { render, screen } from '@testing-library/react';
import { getDepartmentContext } from '~/lib/dept-context';
import ControlRoomPage from './page';

jest.mock('next/server', () => ({
  connection: jest.fn(async () => undefined),
}));

jest.mock('next/dynamic', () => () => {
  const DynamicStub = () => <div data-testid="control-room-dynamic-island" />;
  return DynamicStub;
});

jest.mock('@repo/utils', () => ({
  getOperationalToday: jest.fn(() => '2026-12-07'),
}));

jest.mock('~/lib/dept-context', () => ({
  getDepartmentContext: jest.fn(),
}));

jest.mock('~/components/control-room/ControlRoomShiftDateBar', () => ({
  ControlRoomShiftDateBar: ({ shiftDate }: { shiftDate: string }) => (
    <div data-testid="shift-date-bar" data-date={shiftDate} />
  ),
}));

jest.mock('../[department]/ControlRoomSummaryGridClient', () => ({
  ControlRoomSummaryGridClient: ({ today }: { today: string }) => (
    <div data-testid="summary-grid" data-today={today} />
  ),
}));

jest.mock('./components/ControlRoomQuickNav', () => ({
  ControlRoomQuickNav: () => <div data-testid="quick-nav" />,
}));

jest.mock('./components/ControlRoomSubtabs', () => ({
  ControlRoomSubtabs: () => <div data-testid="subtabs" />,
}));

jest.mock('./components/ControlRoomActionDropdown', () => ({
  ControlRoomActionDropdown: () => <div data-testid="action-dropdown" />,
}));

describe('/control-room Page', () => {
  it('renders Control Room dashboard and passes ?date override to summary grid and date bar', async () => {
    (getDepartmentContext as jest.Mock).mockResolvedValue({
      deptId: 'dept-cr',
      today: '2026-12-06',
    });

    const jsx = await ControlRoomPage({
      searchParams: Promise.resolve({ date: '2026-12-06' }),
    });
    render(jsx);

    expect(getDepartmentContext).toHaveBeenCalledWith({
      department: 'control-room',
      date: '2026-12-06',
    });
    expect(screen.getByText('Control Room Dashboard')).toBeInTheDocument();
    expect(screen.getByTestId('shift-date-bar')).toHaveAttribute('data-date', '2026-12-06');
    expect(screen.getByTestId('summary-grid')).toHaveAttribute('data-today', '2026-12-06');
  });
});
