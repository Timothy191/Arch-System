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
import { getDeptId } from '~/lib/dept-registry';
import EngineeringNotesPage from './page';

const mockFrom = jest.fn();

jest.mock('next/server', () => ({
  connection: jest.fn(async () => undefined),
}));

jest.mock('@repo/utils', () => ({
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

jest.mock('~/lib/dept-context', () => ({
  getDepartmentContext: jest.fn(),
  requireDepartment: jest.fn(),
  resolveOperationalShiftType: jest.fn((rawShift: string | undefined, fallback: 'day' | 'night') =>
    rawShift === 'day' || rawShift === 'night' ? rawShift : fallback
  ),
}));

jest.mock('~/lib/dept-registry', () => ({
  getDeptId: jest.fn(),
}));

jest.mock('./EngineeringNotesTabsClient', () => ({
  EngineeringNotesTabsClient: ({
    overviewContent,
    notesContent,
    machineCount,
    notesCount,
  }: {
    overviewContent: React.ReactNode;
    notesContent: React.ReactNode;
    machineCount: number;
    notesCount: number;
  }) => (
    <div data-testid="eng-tabs" data-machines={machineCount} data-notes={notesCount}>
      {overviewContent}
      {notesContent}
    </div>
  ),
}));

jest.mock('./EngineeringOverviewTable', () => ({
  EngineeringOverviewTable: ({
    shiftDate,
    initialShiftType,
    initialRows,
  }: {
    shiftDate: string;
    initialShiftType: string;
    initialRows: unknown[];
  }) => (
    <div
      data-testid="eng-overview-table"
      data-date={shiftDate}
      data-shift={initialShiftType}
      data-rows={initialRows.length}
    />
  ),
}));

jest.mock('./EngineeringNotesForm', () => ({
  EngineeringNotesForm: ({ noteDate }: { noteDate?: string }) => (
    <div data-testid="eng-notes-form-stub" data-date={noteDate ?? ''} />
  ),
}));

jest.mock('./EngineeringNotesList', () => ({
  EngineeringNotesList: ({ notes }: { notes: unknown[] }) => (
    <div data-testid="eng-notes-list-stub" data-count={notes.length} />
  ),
}));

jest.mock('./PredictiveAlertsWidget', () => ({
  PredictiveAlertsWidget: () => <div data-testid="predictive-alerts-stub" />,
}));

function makeChain(data: unknown[]) {
  const chain: Record<string, jest.Mock | ((r: (v: unknown) => unknown) => Promise<unknown>)> = {};
  for (const m of ['select', 'eq', 'or', 'is', 'not', 'lte', 'order', 'limit']) {
    chain[m] = jest.fn(() => chain);
  }
  chain.then = (resolve: (v: unknown) => unknown) =>
    Promise.resolve({ data, error: null }).then(resolve);
  return chain;
}

describe('/[department]/engineering-notes Page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getDeptId as jest.Mock).mockResolvedValue('dept-eng');
    (getDepartmentContext as jest.Mock).mockResolvedValue({
      deptId: 'dept-cr',
      today: '2026-12-06',
      supabase: { from: (...args: unknown[]) => mockFrom(...args) },
    });
  });

  it('builds overview rows, carry-over breakdowns, daily logs, and tire inspections for ?date and ?shift', async () => {
    let opCalls = 0;
    mockFrom.mockImplementation((table: string) => {
      if (table === 'machines') {
        return makeChain([
          {
            id: 'm-1',
            name: 'DT-103',
            machine_type: 'Dump Truck',
            serial_number: 'Volvo A45G',
            site_id: 'site-1',
            sites: { name: 'Brakfontein Pit' },
          },
          {
            id: 'm-2',
            name: 'DT-91',
            machine_type: 'Dump Truck',
            serial_number: 'Volvo A45G',
            site_id: 'site-1',
            sites: [{ name: 'Brakfontein Pit' }],
          },
        ]);
      }
      if (table === 'operators') {
        return makeChain([{ id: 'op-1', full_name: 'Thabo', employee_code: 'OP-CRW-THABO' }]);
      }
      if (table === 'machine_operations') {
        opCalls += 1;
        if (opCalls === 1) {
          return makeChain([
            {
              id: 'mop-1',
              machine_id: 'm-1',
              operator_id: 'op-1',
              shift_type: 'night',
              start_smu: 15649,
              end_smu: 15654,
              hours_worked: 5,
              operator: { full_name: 'Thabo' },
              delay_entries: [
                {
                  id: 'de-1',
                  status: 'committed',
                  duration_hours: 4.4,
                  manual_duration_hours: null,
                  is_manual_override: false,
                  description: 'Suction hose damaged',
                  deleted_at: null,
                  delay_category: { name: 'Breakdown' },
                },
              ],
            },
          ]);
        }
        return makeChain([
          {
            id: 'prev-1',
            machine_id: 'm-2',
            end_smu: 27797,
            operational_status: 'BREAKDOWN',
            shift_date: '2026-12-05',
            shift_type: 'night',
          },
        ]);
      }
      if (table === 'smr_readings') {
        return makeChain([{ meter_id: 'm-1', reading: 15649 }]);
      }
      if (table === 'daily_logs') {
        return makeChain([
          {
            id: 'dl-1',
            log_date: '2026-12-06',
            shift: 'night',
            notes: 'Night shift workshop handover',
            created_at: '2026-12-06T20:00:00Z',
          },
        ]);
      }
      if (table === 'engineering_notes') {
        return makeChain([
          {
            id: 'en-1',
            shift_type: 'night',
            issue_type: 'hydraulic',
            severity: 'critical',
            machine_id: 'm-1',
            description: 'Hydraulic pressure check',
            action_taken: 'Inspected pump',
            requires_follow_up: true,
            status: 'open',
            created_at: '2026-12-06T21:00:00Z',
            machine: { name: 'DT-103', sites: { name: 'Brakfontein Pit' } },
          },
        ]);
      }
      if (table === 'breakdowns') {
        return makeChain([
          {
            id: 'bd-1',
            fleet_id: 'DT-91',
            machine_name: 'DT-91',
            machine_type: 'Dump Truck',
            reason: 'Middle axle failure',
            repair_notes: null,
            date_in: '2026-12-05',
            time_in: '20:00:00',
            date_out: null,
            time_out: null,
            status: 'active',
            created_at: '2026-12-05T20:00:00Z',
          },
        ]);
      }
      if (table === 'breakdowns_control_room_view') {
        return makeChain([
          {
            id: 'bd-2',
            fleet_id: 'DT-103',
            machine_name: 'DT-103',
            machine_type: 'Dump Truck',
            reason: 'Alternator sensor wiring',
            date_in: '2026-12-06',
            time_in: '08:00:00',
            date_out: '2026-12-06',
            status: 'completed',
            created_at: '2026-12-06T12:00:00Z',
          },
        ]);
      }
      if (table === 'tire_inspections') {
        return makeChain([
          {
            id: 'ti-1',
            inspection_date: '2026-12-06',
            tread_depth_mm: 18,
            pressure_psi: 95,
            condition_status: 'warning',
            notes: 'Monitor front left',
            created_at: '2026-12-06T19:00:00Z',
            tire: {
              serial_number: 'TIRE-01',
              position: 'FL',
              machine: { name: 'DT-103', sites: { name: 'Brakfontein Pit' } },
            },
          },
        ]);
      }
      return makeChain([]);
    });

    const jsx = await EngineeringNotesPage({
      params: Promise.resolve({ department: 'control-room' }),
      searchParams: Promise.resolve({ date: '2026-12-06', shift: 'night', tab: 'notes' }),
    });
    render(jsx);

    expect(requireDepartment).toHaveBeenCalledWith('control-room', ['control-room', 'engineering']);
    expect(getDepartmentContext).toHaveBeenCalledWith({
      department: 'control-room',
      date: '2026-12-06',
    });
    expect(screen.getByTestId('shift-date-bar')).toHaveAttribute('data-date', '2026-12-06');
    expect(screen.getByTestId('eng-overview-table')).toHaveAttribute('data-rows', '2');
    expect(screen.getByTestId('eng-notes-form-stub')).toHaveAttribute('data-date', '2026-12-06');
    expect(screen.getByTestId('eng-notes-list-stub')).toHaveAttribute('data-count', '5');
  });
});
