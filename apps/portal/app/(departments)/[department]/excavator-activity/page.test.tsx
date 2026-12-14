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

// cspell:ignore Xhakaza XHAKAZA
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { getMineralRegistry } from '~/features/admin/actions/minerals';
import { getOperationalTargets } from '~/features/admin/actions/targets';
import { getDepartmentContext, requireDepartment } from '~/lib/dept-context';
import ExcavatorActivityPage from './page';

const mockFrom = jest.fn();

jest.mock('next/server', () => ({
  connection: jest.fn(async () => undefined),
}));

jest.mock('@repo/utils', () => ({
  getCurrentShift: jest.fn(() => 'night'),
  getOperationalToday: jest.fn(() => '2026-11-24'),
}));

jest.mock('~/components/control-room/ControlRoomShiftDateBar', () => ({
  ControlRoomShiftDateBar: ({
    shiftDate,
    shiftType,
  }: {
    shiftDate: string;
    shiftType?: string;
  }) => (
    <div
      data-testid="control-room-shift-date-bar"
      data-date={shiftDate}
      data-shift={shiftType ?? ''}
    />
  ),
}));

jest.mock('~/features/admin/actions/minerals', () => ({
  getMineralRegistry: jest.fn(),
}));

jest.mock('~/features/admin/actions/targets', () => ({
  getOperationalTargets: jest.fn(),
}));

jest.mock('~/lib/dept-context', () => ({
  getDepartmentContext: jest.fn(),
  requireDepartment: jest.fn(),
  resolveOperationalShiftType: jest.fn((rawShift: string | undefined, fallback: 'day' | 'night') =>
    rawShift === 'day' || rawShift === 'night' ? rawShift : fallback
  ),
}));

const mockGetAuthenticatedEmployee = jest.fn();

jest.mock('@repo/supabase', () => ({
  getAuthenticatedEmployee: (...args: unknown[]) => mockGetAuthenticatedEmployee(...args),
}));

jest.mock('@repo/supabase/service-role', () => ({
  createServiceRoleClient: jest.fn(() => ({
    from: (...args: unknown[]) => mockFrom(...args),
  })),
}));

jest.mock('~/lib/site-access', () => ({
  loadSiteAccessContext: jest.fn(async () => ({
    canWriteAllSites: true,
    writableSiteIds: new Set<string>(),
    grantsConfigured: true,
  })),
}));

jest.mock('./ExcavatorActivityTelemetryOverview', () => ({
  ExcavatorActivityTelemetryOverview: ({
    fleetExcavatorsCount,
  }: {
    fleetExcavatorsCount: number;
  }) => <div data-testid="excavator-telemetry-overview" data-fleet={fleetExcavatorsCount} />,
}));

jest.mock('./ExcavatorActivityForm', () => ({
  ExcavatorActivityForm: ({
    initialShiftTelemetry,
    operators,
  }: {
    initialShiftTelemetry?: Record<string, { startSmr: number | null; startSmrSource: string }>;
    operators?: Array<{ employee_code: string; job_title?: string | null }>;
  }) => (
    <div
      data-testid="excavator-activity-form"
      data-night-start={initialShiftTelemetry?.['ex-10|night']?.startSmr ?? 'none'}
      data-night-source={initialShiftTelemetry?.['ex-10|night']?.startSmrSource ?? 'none'}
      data-day-start={initialShiftTelemetry?.['ex-10|day']?.startSmr ?? 'none'}
      data-op-titles={(operators ?? [])
        .map((o) => `${o.employee_code}:${o.job_title ?? ''}`)
        .join(',')}
    />
  ),
}));

jest.mock('./ExcavatorActivityList', () => ({
  ExcavatorActivityList: () => <div data-testid="excavator-activity-list" />,
}));

function makeSelectChain(data: unknown[]) {
  const chain: Record<string, jest.Mock | ((r: (v: unknown) => unknown) => Promise<unknown>)> = {};
  for (const m of ['select', 'eq', 'in', 'lte', 'order', 'limit']) {
    chain[m] = jest.fn(() => chain);
  }
  chain.then = (resolve: (v: unknown) => unknown) =>
    Promise.resolve({ data, error: null }).then(resolve);
  return chain;
}

describe('/[department]/excavator-activity Page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetAuthenticatedEmployee.mockResolvedValue({
      user: { id: 'auth-1' },
      employee: {
        id: 'emp-1',
        role: 'admin',
        department_id: 'dept-ctrl',
        accessible_departments: [],
      },
    });
    (getDepartmentContext as jest.Mock).mockResolvedValue({
      deptId: 'dept-ctrl',
      today: '2026-11-24',
      supabase: { from: (...args: unknown[]) => mockFrom(...args) },
    });
    (getMineralRegistry as jest.Mock).mockResolvedValue({
      waste: ['Overburden'],
      coal: ['ROM Coal'],
    });
    (getOperationalTargets as jest.Mock).mockResolvedValue({
      shift: { volumeBcmTarget: 4000, loadsTarget: 150 },
    });
  });

  it('pulls previous shift end_smu and machine starting_smr to seed initialShiftTelemetry', async () => {
    let machinesCall = 0;
    mockFrom.mockImplementation((table: string) => {
      if (table === 'machines') {
        machinesCall += 1;
        return machinesCall === 1
          ? makeSelectChain([
              {
                id: 'ex-10',
                name: 'EX-10',
                machine_type: 'Excavator',
                serial_number: 'HIT-400',
                active: true,
                site_id: 'site-1',
                starting_smr: 12000,
              },
            ])
          : makeSelectChain([]);
      }
      if (table === 'operators') {
        return makeSelectChain([
          {
            id: 'op-crw-1',
            full_name: 'Xhakaza',
            employee_code: 'OP-CRW-XHAKAZA',
            role: 'operator',
          },
        ]);
      }
      if (table === 'personnel') {
        return makeSelectChain([
          {
            emp_code: 'OP-CRW-XHAKAZA',
            job_title: 'Excavator Operator',
          },
        ]);
      }
      if (table === 'machine_operations') {
        return makeSelectChain([
          {
            id: 'op-day',
            machine_id: 'ex-10',
            shift_date: '2026-11-24',
            shift_type: 'day',
            start_smu: 14500,
            end_smu: 14512.5,
            hours_worked: 12.5,
            operator_id: 'op-1',
            operator_name: 'Thabo',
          },
        ]);
      }
      return makeSelectChain([]);
    });

    const jsx = await ExcavatorActivityPage({
      params: Promise.resolve({ department: 'control-room' }),
    });
    render(jsx);

    expect(requireDepartment).toHaveBeenCalledWith('control-room', 'control-room');
    const form = screen.getByTestId('excavator-activity-form');
    expect(form).toHaveAttribute('data-day-start', '14500');
    expect(form).toHaveAttribute('data-night-start', '14512.5');
    expect(form).toHaveAttribute('data-night-source', 'previous_shift');
    expect(form).toHaveAttribute('data-op-titles', 'OP-CRW-XHAKAZA:Excavator Operator');
  });

  it('forwards ?date and ?shift searchParams to getDepartmentContext and date bar', async () => {
    (getDepartmentContext as jest.Mock).mockResolvedValueOnce({
      deptId: 'dept-ctrl',
      today: '2026-12-06',
      supabase: { from: () => makeSelectChain([]) },
    });

    const jsx = await ExcavatorActivityPage({
      params: Promise.resolve({ department: 'control-room' }),
      searchParams: Promise.resolve({ date: '2026-12-06', shift: 'day' }),
    });
    render(jsx);

    expect(getDepartmentContext).toHaveBeenCalledWith({
      department: 'control-room',
      date: '2026-12-06',
    });
    const bar = screen.getByTestId('control-room-shift-date-bar');
    expect(bar).toHaveAttribute('data-date', '2026-12-06');
    expect(bar).toHaveAttribute('data-shift', 'day');
  });
});
