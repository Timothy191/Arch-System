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
import { getAuthenticatedEmployee } from '@repo/supabase';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { render, screen } from '@testing-library/react';
import { getFleetOpeningSmrSnapshot } from '~/lib/control-room-fleet-smr';
import { getShiftReport } from '~/lib/control-room-shift-report';
import { getDepartmentContext } from '~/lib/dept-context';
import ShiftCloseoutPage from './page';

jest.mock('next/server', () => ({
  connection: jest.fn(async () => undefined),
}));

jest.mock('@repo/utils', () => ({
  getCurrentShift: jest.fn(() => 'night'),
  getOperationalToday: jest.fn(() => '2026-12-07'),
}));

jest.mock('@repo/supabase', () => ({
  getAuthenticatedEmployee: jest.fn(),
}));

jest.mock('@repo/supabase/server', () => ({
  createServerSupabaseClient: jest.fn(),
}));

jest.mock('@repo/departments/ui', () => ({
  ControlRoomChecklistWidget: ({ date, shift }: { date: string; shift: string }) => (
    <div data-testid="closeout-checklist-widget" data-date={date} data-shift={shift} />
  ),
}));

jest.mock('~/components/control-room/ControlRoomShiftDateBar', () => ({
  ControlRoomShiftDateBar: ({
    shiftDate,
    shiftType,
  }: {
    shiftDate: string;
    shiftType?: string;
  }) => <div data-testid="shift-date-bar" data-date={shiftDate} data-shift={shiftType ?? ''} />,
}));

jest.mock('~/lib/control-room-fleet-smr', () => ({
  getFleetOpeningSmrSnapshot: jest.fn(),
}));

jest.mock('~/lib/control-room-shift-report', () => ({
  getShiftReport: jest.fn(),
  persistChecklistReport: jest.fn(),
}));

jest.mock('~/lib/dept-context', () => ({
  getDepartmentContext: jest.fn(),
  resolveOperationalShiftType: jest.fn((rawShift: string | undefined, fallback: 'day' | 'night') =>
    rawShift === 'day' || rawShift === 'night' ? rawShift : fallback
  ),
}));

jest.mock('../components/ControlRoomQuickNav', () => ({
  ControlRoomQuickNav: () => <div data-testid="quick-nav" />,
}));

jest.mock('../components/ControlRoomSubtabs', () => ({
  ControlRoomSubtabs: () => <div data-testid="subtabs" />,
}));

jest.mock('../components/SupervisorApprovalPanel', () => ({
  SupervisorApprovalPanel: () => <div data-testid="supervisor-approval-panel" />,
}));

jest.mock('../components/ShiftCloseoutForm', () => ({
  ShiftCloseoutForm: ({
    shiftDate,
    initialShiftType,
  }: {
    shiftDate: string;
    initialShiftType?: string;
  }) => (
    <div
      data-testid="shift-closeout-form"
      data-date={shiftDate}
      data-shift={initialShiftType ?? ''}
    />
  ),
}));

describe('/control-room/shift-closeout Page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getDepartmentContext as jest.Mock).mockResolvedValue({
      deptId: 'dept-cr',
      today: '2026-12-06',
    });
    (getAuthenticatedEmployee as jest.Mock).mockResolvedValue({
      user: { email: 'admin@plantcormining.co.za', user_metadata: { full_name: 'Shane' } },
      employee: { id: 'emp-1', role: 'admin' },
    });
    (getFleetOpeningSmrSnapshot as jest.Mock).mockResolvedValue({
      closeoutFleet: [],
    });
    (getShiftReport as jest.Mock).mockResolvedValue(null);
    (createServerSupabaseClient as jest.Mock).mockResolvedValue({
      from: jest.fn(() => ({
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            order: jest.fn(() => ({
              limit: jest.fn(async () => ({
                data: [
                  {
                    id: 'rep-1',
                    report_date: '2026-12-06',
                    shift_type: 'night',
                    operator_name: 'Shane',
                    status: 'submitted',
                    submitter_id: 'emp-1',
                    created_at: '2026-12-06T18:00:00Z',
                  },
                ],
              })),
            })),
          })),
        })),
      })),
    });
  });

  it('renders Shift Closeout page and resolves ?date and ?shift across form and checklist', async () => {
    const pageJsx = await ShiftCloseoutPage({
      searchParams: Promise.resolve({ date: '2026-12-06', shift: 'night' }),
    });
    render(pageJsx);
    expect(screen.getByText('Shift Closeout Procedures')).toBeInTheDocument();

    expect(getDepartmentContext).toHaveBeenCalledWith({
      department: 'control-room',
      date: '2026-12-06',
    });
    expect(getShiftReport).toHaveBeenCalledWith('dept-cr', '2026-12-06', 'night');
    expect(screen.getByTestId('supervisor-approval-panel')).toBeInTheDocument();
    expect(screen.getByTestId('shift-closeout-form')).toHaveAttribute('data-date', '2026-12-06');
    expect(screen.getByTestId('closeout-checklist-widget')).toHaveAttribute('data-shift', 'night');
  });
});
