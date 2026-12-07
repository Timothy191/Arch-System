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
import { getDepartmentContext, requireDepartment } from '~/lib/dept-context';
import MachineOperationsPage from './page';

const mockFrom = jest.fn();

jest.mock('next/server', () => ({
  connection: jest.fn(async () => undefined),
}));

jest.mock('next/dynamic', () => () => {
  const DynamicStub = (props: Record<string, unknown>) => (
    <div
      data-testid="dynamic-machine-ops-child"
      data-shift-date={String(props.shiftDate ?? '')}
      data-shift={String(props.initialShift ?? '')}
    />
  );
  return DynamicStub;
});

jest.mock('@repo/utils', () => ({
  formatDate: jest.fn((d: string) => `Formatted ${d}`),
  getCurrentShift: jest.fn(() => 'night'),
  getOperationalToday: jest.fn(() => '2026-12-07'),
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

jest.mock('~/components/visualization/Interactive3DMachineStage', () => ({
  Interactive3DMachineStage: () => <div data-testid="3d-stage" />,
}));

jest.mock('~/lib/dept-context', () => ({
  getDepartmentContext: jest.fn(),
  requireDepartment: jest.fn(),
  resolveOperationalShiftType: jest.fn((rawShift: string | undefined, fallback: 'day' | 'night') =>
    rawShift === 'day' || rawShift === 'night' ? rawShift : fallback
  ),
}));

function makeChain(data: unknown[]) {
  const chain: Record<string, jest.Mock | ((r: (v: unknown) => unknown) => Promise<unknown>)> = {};
  for (const m of ['select', 'eq', 'or', 'not', 'lte', 'order', 'limit']) {
    chain[m] = jest.fn(() => chain);
  }
  chain.then = (resolve: (v: unknown) => unknown) =>
    Promise.resolve({ data, error: null }).then(resolve);
  return chain;
}

describe('/[department]/machine-operations Page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getDepartmentContext as jest.Mock).mockResolvedValue({
      deptId: 'dept-cr',
      today: '2026-12-06',
      supabase: { from: (...args: unknown[]) => mockFrom(...args) },
    });
  });

  it('aggregates SMU, dozer rollover BCM, truck BCM, and breakdown delays for ?date and ?shift', async () => {
    let opCalls = 0;
    mockFrom.mockImplementation((table: string) => {
      if (table === 'machines') {
        return makeChain([
          {
            id: 'dt-46',
            name: 'DT-46',
            machine_type: 'Dump Truck',
            serial_number: 'Volvo A45G',
            active: true,
            bin_factor: 14,
            site_id: 'site-1',
          },
          {
            id: 'bd-29',
            name: 'BD-29',
            machine_type: 'Dozer',
            serial_number: 'Cat D10T',
            active: true,
            bin_factor: null,
            site_id: 'site-1',
          },
        ]);
      }
      if (table === 'machine_operations') {
        opCalls += 1;
        if (opCalls === 1) {
          return makeChain([
            { machine_id: 'dt-46', end_smu: 36062, shift_date: '2026-12-05', shift_type: 'night' },
          ]);
        }
        return makeChain([
          {
            id: 'op-1',
            machine_id: 'dt-46',
            hours_worked: 11,
            machine: { name: 'DT-46', machine_type: 'Dump Truck', bin_factor: 14 },
            delay_entries: [{ duration_hours: 1 }],
          },
          {
            id: 'op-2',
            machine_id: 'bd-29',
            hours_worked: 9,
            block_drilled: 'Roll Over',
            machine: { name: 'BD-29', machine_type: 'Dozer', bin_factor: null },
            delay_entries: [],
          },
          {
            id: 'op-3',
            machine_id: 'bd-29',
            hours_worked: 2,
            block_drilled: 'Other: Tipping area',
            machine: { name: 'BD-29', machine_type: 'Dozer', bin_factor: null },
            delay_entries: [],
          },
        ]);
      }
      if (table === 'smr_readings') {
        return makeChain([{ meter_id: 'bd-29', reading: 34078 }]);
      }
      if (table === 'sites') {
        return makeChain([{ id: 'site-1', name: 'Brakfontein Pit', site_code: 'BRAK-PIT' }]);
      }
      if (table === 'hourly_loads') {
        return makeChain([{ machine_id: 'dt-46', shift_type: 'night', total_loads: 40 }]);
      }
      if (table === 'breakdowns') {
        return makeChain([
          {
            id: 'bd-1',
            fleet_id: 'DT-46',
            reason: 'Hose leak [Shift Delay: 2.0h]',
            status: 'active',
            delay_hours: 2,
            date_in: '2026-12-06',
          },
        ]);
      }
      return makeChain([]);
    });

    const jsx = await MachineOperationsPage({
      params: Promise.resolve({ department: 'control-room' }),
      searchParams: Promise.resolve({ date: '2026-12-06', shift: 'night' }),
    });
    render(jsx);

    expect(requireDepartment).toHaveBeenCalledWith('control-room', 'control-room');
    expect(getDepartmentContext).toHaveBeenCalledWith({
      department: 'control-room',
      date: '2026-12-06',
    });
    expect(screen.getByText('Formatted 2026-12-06')).toBeInTheDocument();
    expect(screen.getByTestId('shift-date-bar')).toHaveAttribute('data-date', '2026-12-06');
    expect(screen.getByTestId('todays-operations-fleet-count')).toHaveTextContent(
      '2 fleet machines'
    );
  });
});
