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
import { getMineralRegistry } from '~/features/admin/actions/minerals';
import { getDepartmentContext, requireDepartment } from '~/lib/dept-context';
import HourlyLoadsPage from './page';

const mockFrom = jest.fn();

jest.mock('next/server', () => ({
  connection: jest.fn(async () => undefined),
}));

jest.mock('@repo/utils', () => ({
  getCurrentShift: jest.fn(() => 'night'),
  getOperationalToday: jest.fn(() => '2026-12-07'),
}));

jest.mock('@/lib/observability/tracing', () => ({
  withAsyncSpan: jest.fn(async (_name: string, _attrs: unknown, fn: (span?: unknown) => unknown) =>
    fn({ setAttributes: jest.fn() })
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

jest.mock('~/features/admin/actions/minerals', () => ({
  getMineralRegistry: jest.fn(),
}));

jest.mock('~/lib/dept-context', () => ({
  getDepartmentContext: jest.fn(),
  requireDepartment: jest.fn(),
  resolveOperationalShiftType: jest.fn((rawShift: string | undefined, fallback: 'day' | 'night') =>
    rawShift === 'day' || rawShift === 'night' ? rawShift : fallback
  ),
}));

jest.mock('./HourlyLoadsGrid', () => ({
  HourlyLoadsGrid: ({
    today,
    initialShift,
    latestSmrByMachine,
  }: {
    today: string;
    initialShift: string;
    latestSmrByMachine: Record<string, number>;
  }) => (
    <div
      data-testid="hourly-loads-grid"
      data-today={today}
      data-shift={initialShift}
      data-smr={JSON.stringify(latestSmrByMachine)}
    />
  ),
}));

function makeChain(data: unknown[]) {
  const chain: Record<string, jest.Mock | ((r: (v: unknown) => unknown) => Promise<unknown>)> = {};
  for (const m of ['select', 'eq', 'in', 'is', 'not', 'lte', 'order', 'limit']) {
    chain[m] = jest.fn(() => chain);
  }
  chain.then = (resolve: (v: unknown) => unknown) =>
    Promise.resolve({ data, error: null }).then(resolve);
  return chain;
}

describe('/[department]/hourly-loads Page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getMineralRegistry as jest.Mock).mockResolvedValue({ waste: ['IB'], coal: ['2#Upper'] });
    (getDepartmentContext as jest.Mock).mockResolvedValue({
      deptId: 'dept-cr',
      today: '2026-12-06',
      supabase: { from: (...args: unknown[]) => mockFrom(...args) },
    });
  });

  it('loads hourly loads for requested ?date and ?shift and computes latestSmrByMachine', async () => {
    let machineCalls = 0;
    let opCalls = 0;
    mockFrom.mockImplementation((table: string) => {
      if (table === 'machines') {
        machineCalls += 1;
        return machineCalls === 1
          ? makeChain([{ id: 'dt-46', name: 'DT-46', machine_type: 'Dump Truck', bin_factor: 14 }])
          : makeChain([{ id: 'ex-48', name: 'EX-48', machine_type: 'Excavator' }]);
      }
      if (table === 'machine_operations') {
        opCalls += 1;
        return opCalls === 1
          ? makeChain([])
          : makeChain([
              { machine_id: 'dt-46', end_smu: 36062 },
              { machine_id: 'dt-46', end_smu: 36050 },
            ]);
      }
      return makeChain([]);
    });

    const jsx = await HourlyLoadsPage({
      params: Promise.resolve({ department: 'control-room' }),
      searchParams: Promise.resolve({ date: '2026-12-06', shift: 'night' }),
    });
    render(jsx);

    expect(requireDepartment).toHaveBeenCalledWith('control-room', 'control-room');
    expect(getDepartmentContext).toHaveBeenCalledWith({
      department: 'control-room',
      date: '2026-12-06',
    });
    expect(screen.getByTestId('shift-date-bar')).toHaveAttribute('data-date', '2026-12-06');
    const grid = screen.getByTestId('hourly-loads-grid');
    expect(grid).toHaveAttribute('data-today', '2026-12-06');
    expect(grid).toHaveAttribute('data-shift', 'night');
    expect(grid).toHaveAttribute('data-smr', JSON.stringify({ 'dt-46': 36062 }));
  });
});
