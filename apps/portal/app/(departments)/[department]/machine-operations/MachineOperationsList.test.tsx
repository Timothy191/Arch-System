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

import { DepartmentLayout } from '@repo/ui/DepartmentLayout';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MachineOperationsFilterableTable } from './MachineOperationsFilterableTable';
import { MachineOperationsForm } from './MachineOperationsForm';
import { MachineOperationsKpiStrip } from './MachineOperationsKpiStrip';
import { MachineOperationsList } from './MachineOperationsList';
import {
  MACHINE_FLEET_FALLBACK_IMAGE,
  MACHINE_FLEET_IMAGE_PATHS,
  resolveMachineFleetImage,
} from './machine-images';
import {
  calculateDelayDurationHours,
  formatDelayEntriesFromDb,
  validateDelayFormEntry,
} from './machine-operations-constants';

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    refresh: jest.fn(),
  }),
  usePathname: () => '/control-room/machine-operations',
  useSearchParams: () => new URLSearchParams(),
}));

jest.mock('@repo/supabase/client', () => {
  const makeSelectChain = () => {
    const chain = {
      eq: () => chain,
      order: () => {
        const res = Promise.resolve({ data: [], error: null });
        Object.assign(res, {
          limit: jest.fn().mockResolvedValue({ data: [], error: null }),
        });
        return res;
      },
      limit: jest.fn().mockResolvedValue({ data: [], error: null }),
    };
    return chain;
  };
  return {
    createBrowserSupabaseClient: () => ({
      from: () => ({
        select: () => makeSelectChain(),
        insert: () => ({
          select: () => ({
            single: jest.fn().mockResolvedValue({ data: { id: 'op-new' }, error: null }),
          }),
        }),
        update: () => ({
          eq: () => ({
            select: () => ({
              single: jest.fn().mockResolvedValue({ data: { id: 'op-upd' }, error: null }),
            }),
          }),
        }),
      }),
    }),
  };
});

jest.mock('@/actions/shift-sheet-cache', () => ({
  invalidateShiftSheetCache: jest.fn().mockResolvedValue(undefined),
}));

describe('MachineOperationsList', () => {
  const mockOperations = [
    {
      id: 'op-1',
      machine_id: 'm-1',
      operator_id: 'op-1',
      site_id: 'site-a',
      shift_type: 'day' as const,
      start_time: '07:00:00',
      end_time: '19:00:00',
      hours_worked: 12.0,
      start_smu: 1000,
      end_smu: 1012,
      block_drilled: 'B-101',
      meters_drilled: 120.5,
      holes_drilled: 24,
      machine: {
        name: 'EX-101 (CAT 6060)',
        machine_type: 'Excavator',
        bin_factor: 25.0,
        serial_number: 'SN-EX101',
      },
      operator: { full_name: 'John Doe' },
      site: { name: 'Pit North' },
      delay_entries: [
        {
          id: 'del-1',
          delay_category_id: 'cat-1',
          delay_start_time: '09:00',
          delay_end_time: '09:30',
          duration_hours: 0.5,
          is_manual_override: false,
          status: 'committed' as const,
          delay_category: { name: 'Refueling' },
        },
      ],
    },
    {
      id: 'op-2',
      machine_id: 'm-2',
      operator_id: 'op-2',
      site_id: 'site-a',
      shift_type: 'night' as const,
      start_time: '19:00:00',
      end_time: null,
      hours_worked: 6.0,
      start_smu: 500,
      end_smu: null,
      machine: {
        name: 'DT-201 (CAT 777)',
        machine_type: 'Dumper',
        bin_factor: 0,
        serial_number: 'SN-DT201',
      },
      operator: { full_name: 'Jane Smith' },
      site: { name: 'Pit North' },
    },
  ];

  const mockTodayLoads = [
    {
      machine_id: 'm-1',
      shift_type: 'day',
      total_loads: 10,
    },
  ];

  const mockActiveBreakdowns = [
    {
      id: 'bd-1',
      fleet_id: 'm-1',
      reason: 'Hydraulic leak',
      repair_notes: 'Replacing O-ring',
      status: 'active',
      date_in: '2025-02-20T10:00:00Z',
      date_out: null,
    },
  ];

  it('renders empty state message when operations array is empty', () => {
    render(<MachineOperationsList operations={[]} todayLoads={[]} />);

    expect(
      screen.getByText(/No operations logged today. Use the form above to add operations./i)
    ).toBeInTheDocument();
  });

  it('renders site headers, shift sections, and machine operation details', () => {
    render(
      <MachineOperationsList
        operations={mockOperations}
        todayLoads={mockTodayLoads}
        activeBreakdowns={mockActiveBreakdowns}
      />
    );

    expect(screen.getAllByText('Pit North').length).toBeGreaterThan(0);
    expect(screen.getByText(/Day Shift \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Night Shift \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText('EX-101 (CAT 6060)')).toBeInTheDocument();
    expect(screen.getByText('DT-201 (CAT 777)')).toBeInTheDocument();
    expect(screen.getByText('John Doe')).toBeInTheDocument();
    expect(screen.getByText('Jane Smith')).toBeInTheDocument();
  });

  it('calculates pre-indexed material BCM metrics correctly', () => {
    render(
      <MachineOperationsList
        operations={mockOperations}
        todayLoads={mockTodayLoads}
        activeBreakdowns={[]}
      />
    );

    // 10 loads * 25.0 bin_factor = 250.0 BCM
    expect(screen.getAllByText('250.0 BCM').length).toBeGreaterThan(0);
    // 250.0 BCM / 12.0 hours = 20.8 BCM/h
    expect(screen.getByText('20.8 BCM/h')).toBeInTheDocument();
  });

  it('matches breakdown by pre-indexed fleet_id and displays active breakdown alert', () => {
    render(
      <MachineOperationsList
        operations={mockOperations}
        todayLoads={mockTodayLoads}
        activeBreakdowns={mockActiveBreakdowns}
      />
    );

    expect(screen.getByText('Active Breakdown')).toBeInTheDocument();
    expect(screen.getByText(/Engineering Breakdown: Hydraulic leak/i)).toBeInTheDocument();
  });

  it('toggles delay summary view on button click', () => {
    render(
      <MachineOperationsList
        operations={mockOperations}
        todayLoads={mockTodayLoads}
        activeBreakdowns={[]}
      />
    );

    const toggleButton = screen.getByRole('button', { name: /1 delay/i });
    expect(toggleButton).toBeInTheDocument();
    expect(screen.queryByText('Refueling')).not.toBeInTheDocument();

    fireEvent.click(toggleButton);

    expect(screen.getByText('Refueling')).toBeInTheDocument();
    expect(screen.getByText('0.50h')).toBeInTheDocument();
  });

  it('displays fixed Dozer Roll-over amount (hours worked * 250 BCM)', () => {
    render(
      <MachineOperationsList
        operations={[
          {
            id: 'op-dozer',
            machine_id: 'dz-1',
            operator_id: 'op-3',
            site_id: 'site-a',
            shift_type: 'day',
            start_time: '06:00:00',
            end_time: '14:00:00',
            hours_worked: 8.0,
            start_smu: 2000,
            end_smu: 2008,
            machine: {
              name: 'DZ-401 (CAT D10T)',
              machine_type: 'Dozer',
              bin_factor: 0,
              serial_number: 'SN-DZ401',
            },
            operator: { full_name: 'Sam Dozer' },
            site: { name: 'Stockpile A' },
          },
        ]}
        todayLoads={[]}
        activeBreakdowns={[]}
      />
    );

    // 8.0 hours * 250 = 2000.0 BCM
    expect(screen.getByText(/Roll-over: 2000\.0 BCM/i)).toBeInTheDocument();
    expect(screen.getByText('250.0 BCM/h')).toBeInTheDocument();
  });

  describe('Fleet Machines Mode (when machines prop is provided)', () => {
    const mockMachines = [
      {
        id: 'm-1',
        name: 'EX-101 (CAT 6060)',
        machine_type: 'Excavator',
        serial_number: 'SN-EX101',
        site_id: 'site-a',
        latest_smu: 1012,
        site: { name: 'Pit North' },
      },
      {
        id: 'm-2',
        name: 'DT-201 (CAT 777)',
        machine_type: 'Dumper',
        serial_number: 'SN-DT201',
        site_id: 'site-a',
        latest_smu: 500,
        site: { name: 'Pit North' },
      },
      {
        id: 'm-3',
        name: 'DR-301 (Sandvik DR410i)',
        machine_type: 'Drill Rig',
        serial_number: 'SN-DR301',
        site_id: 'site-b',
        latest_smu: 1420.5,
        site: { name: 'South Ridge' },
      },
    ];

    it('lists all fleet machines even when operations array is empty', () => {
      render(
        <MachineOperationsList
          machines={mockMachines}
          operations={[]}
          todayLoads={[]}
          activeBreakdowns={[]}
        />
      );

      // Does not show empty message
      expect(
        screen.queryByText(/No operations logged today. Use the form above to add operations./i)
      ).not.toBeInTheDocument();

      // Renders all machines
      expect(screen.getByText('EX-101 (CAT 6060)')).toBeInTheDocument();
      expect(screen.getByText('DT-201 (CAT 777)')).toBeInTheDocument();
      expect(screen.getByText('DR-301 (Sandvik DR410i)')).toBeInTheDocument();

      // Displays latest SMR values
      expect(screen.getByText('SMR 1012.0')).toBeInTheDocument();
      expect(screen.getByText('SMR 500.0')).toBeInTheDocument();
      expect(screen.getByText('SMR 1420.5')).toBeInTheDocument();

      // Shows standby status for all machines
      expect(screen.getAllByText('Standby').length).toBe(3);
      expect(screen.getAllByText(/Standby — No operations logged today/i).length).toBe(3);
    });

    it('displays operating status and shifts when machine has operations logged', () => {
      render(
        <MachineOperationsList
          machines={mockMachines}
          operations={[mockOperations[0]]}
          todayLoads={mockTodayLoads}
          activeBreakdowns={[]}
        />
      );

      // EX-101 should be operating
      expect(screen.getByText('12.0h logged')).toBeInTheDocument();
      expect(screen.getByText('John Doe')).toBeInTheDocument();

      // Other 2 machines should remain in standby
      expect(screen.getAllByText('Standby').length).toBe(2);
    });

    it('filters machines by status tab when clicked', () => {
      render(
        <MachineOperationsList
          machines={mockMachines}
          operations={[mockOperations[0]]}
          todayLoads={mockTodayLoads}
          activeBreakdowns={mockActiveBreakdowns}
        />
      );

      // Click "Standby (2)" filter
      const standbyBtn = screen.getByRole('button', { name: /Standby \(2\)/i });
      fireEvent.click(standbyBtn);

      // Operating machine should be filtered out
      expect(screen.queryByText('EX-101 (CAT 6060)')).not.toBeInTheDocument();
      // Standby machines should remain visible
      expect(screen.getByText('DT-201 (CAT 777)')).toBeInTheDocument();
      expect(screen.getByText('DR-301 (Sandvik DR410i)')).toBeInTheDocument();
    });

    it('searches and filters machines by query string', () => {
      render(
        <MachineOperationsList
          machines={mockMachines}
          operations={[]}
          todayLoads={[]}
          activeBreakdowns={[]}
        />
      );

      const searchInput = screen.getByPlaceholderText(/Search machine, type, or SN.../i);
      fireEvent.change(searchInput, { target: { value: 'Sandvik' } });

      expect(screen.getByText('DR-301 (Sandvik DR410i)')).toBeInTheDocument();
      expect(screen.queryByText('EX-101 (CAT 6060)')).not.toBeInTheDocument();
      expect(screen.queryByText('DT-201 (CAT 777)')).not.toBeInTheDocument();
    });
  });

  describe('MachineOperationsForm Dozer Activity Selection (Roll Over vs Other)', () => {
    const dozerMachines = [
      {
        id: 'dz-22',
        name: 'BD-22',
        machine_type: 'Dozer',
        serial_number: 'SN-BD22',
        site_id: 'site-a',
        latest_smu: 1271,
      },
      {
        id: 'ex-101',
        name: 'EX-101',
        machine_type: 'Excavator',
        serial_number: 'SN-EX101',
        site_id: 'site-a',
        latest_smu: 1000,
      },
    ];

    it('renders the Dozer Activity Type section with Roll Over and Other checkboxes when a Dozer is selected', () => {
      render(
        <MachineOperationsForm
          departmentId="dept-cr"
          machines={dozerMachines}
          operators={[{ id: 'op-1', full_name: 'Sam Dozer', employee_code: 'EMP-01' }]}
          sites={[{ id: 'site-a', name: 'Pit North', site_code: 'BKF' }]}
          todayOperations={[]}
        />
      );

      expect(screen.queryByTestId('dozer-activity-section')).not.toBeInTheDocument();

      const selects = screen.getAllByRole('combobox');
      fireEvent.change(selects[0]!, { target: { value: 'dz-22' } });

      expect(screen.getByTestId('dozer-activity-section')).toBeInTheDocument();
      const rolloverCheckbox = screen.getByTestId('dozer-activity-rollover') as HTMLInputElement;
      const otherCheckbox = screen.getByTestId('dozer-activity-other') as HTMLInputElement;

      expect(rolloverCheckbox.checked).toBe(true);
      expect(otherCheckbox.checked).toBe(false);

      // Switch to Other
      fireEvent.click(otherCheckbox);
      expect(rolloverCheckbox.checked).toBe(false);
      expect(otherCheckbox.checked).toBe(true);
      expect(screen.getByLabelText('Other dozer activity details')).toBeInTheDocument();
      expect(screen.getByTestId('dozer-rollover-summary')).toHaveTextContent('0 BCM');
    });

    it('allows marking a machine as ending shift on breakdown to auto-carry over into the new shift', () => {
      render(
        <MachineOperationsForm
          departmentId="dept-cr"
          machines={dozerMachines}
          operators={[{ id: 'op-1', full_name: 'Sam Dozer', employee_code: 'EMP-01' }]}
          sites={[{ id: 'site-a', name: 'Pit North', site_code: 'BKF' }]}
          todayOperations={[]}
        />
      );

      const endsOnBreakdownCheckbox = screen.getByTestId(
        'machine-ops-ends-on-breakdown'
      ) as HTMLInputElement;
      expect(endsOnBreakdownCheckbox.checked).toBe(false);
      expect(screen.queryByLabelText('Breakdown carry-over reason')).not.toBeInTheDocument();

      fireEvent.click(endsOnBreakdownCheckbox);
      expect(endsOnBreakdownCheckbox.checked).toBe(true);
      const reasonInput = screen.getByLabelText('Breakdown carry-over reason');
      expect(reasonInput).toBeInTheDocument();
      fireEvent.change(reasonInput, { target: { value: 'Final drive oil leak at end of shift' } });
      expect(reasonInput).toHaveValue('Final drive oil leak at end of shift');
    });
  });

  describe('Design Feedback Verification: Search Pill & Sidebar Bordering', () => {
    it('renders visible pill-shaped search inputs with golden bordering in MachineOperationsFilterableTable', () => {
      render(
        <MachineOperationsFilterableTable
          machines={[
            {
              id: 'm-1',
              name: 'BD-22',
              machine_type: 'Dozer',
              serial_number: 'SN-BD22',
              site_id: 'site-a',
              latest_smu: 1200,
              site: { name: 'Pit North' },
            },
          ]}
          operations={[]}
        />
      );

      const searchInputs = screen.getAllByPlaceholderText(/Search machine, type, or SN\.\.\./i);
      expect(searchInputs.length).toBeGreaterThanOrEqual(2);
      for (const input of searchInputs) {
        expect(input.className).toContain('rounded-full');
        expect(input.className).toContain('gold-steel-border');
        expect(input.className).toContain('gold-steel-border-slim');
      }
    });

    it('renders active Machine Operations sidebar tab without left vertical bar and with refined golden bordering', () => {
      render(
        <DepartmentLayout
          department={{
            name: 'control-room',
            displayName: 'Control Room',
            icon: 'Radio',
            color: 'blue',
          }}
          tabs={[
            { name: 'dashboard', label: 'Dashboard', icon: 'BarChart2' },
            { name: 'machine-operations', label: 'Machine Operations', icon: 'Cpu' },
          ]}
        >
          <div>Content</div>
        </DepartmentLayout>
      );

      const machineOpsLink = screen.getByRole('link', { name: /Machine Operations/i });
      expect(machineOpsLink.className).toContain('gold-steel-border');
      expect(machineOpsLink.className).toContain('border-accent-gold/65');
      expect(machineOpsLink.className).toContain('ring-1');
      // Verify the small straight vertical line on the left (w-1 h-5) is removed
      expect(machineOpsLink.querySelector('.h-5.w-1')).toBeNull();
    });
  });

  describe('7 Design Feedback Items Verification', () => {
    // 1. Sites: Head Office & Brakfontein Plant
    it('supports selecting Head Office and Brakfontein Plant in MachineOperationsForm', () => {
      const sites = [
        { id: 'site-ho', name: 'Head Office', site_code: 'HEAD-OFFICE' },
        { id: 'site-bp', name: 'Brakfontein Plant', site_code: 'BRAK-PLANT' },
        { id: 'site-pit', name: 'Brakfontein Pit', site_code: 'BRAK-PIT' },
      ];
      render(
        <MachineOperationsForm
          departmentId="dept-cr"
          machines={[{ id: 'm-1', name: 'BD-22', machine_type: 'Dozer' }]}
          operators={[{ id: 'op-1', full_name: 'John Doe', employee_code: 'OP-BD01' }]}
          sites={sites}
          todayOperations={[]}
        />
      );

      expect(screen.getByRole('option', { name: 'Head Office' })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: 'Brakfontein Plant' })).toBeInTheDocument();
      expect(screen.getByRole('option', { name: 'Brakfontein Pit' })).toBeInTheDocument();
    });

    // 2. Tip Readability (removed per design feedback)
    it('no longer renders the SMR logging guidance callout', () => {
      render(
        <MachineOperationsForm
          departmentId="dept-cr"
          machines={[]}
          operators={[]}
          sites={[]}
          todayOperations={[]}
        />
      );

      expect(screen.queryByRole('note', { name: /SMR logging guidance/i })).not.toBeInTheDocument();
      expect(screen.queryByText(/Operational Tip:/i)).not.toBeInTheDocument();
    });

    // 3. Drill Rig Fields & Penetration Rate
    it('renders Holes, Meters, Block, and auto-calculates Penetration Rate for Drill Rigs', () => {
      const drillMachines = [
        { id: 'dr-1', name: 'DR-02', machine_type: 'Drill Rig', latest_smu: 2000 },
      ];
      render(
        <MachineOperationsForm
          departmentId="dept-cr"
          machines={drillMachines}
          operators={[{ id: 'op-dr', full_name: 'Drill Op', employee_code: 'OP-DR01' }]}
          sites={[{ id: 'site-pit', name: 'Brakfontein Pit', site_code: 'BRAK-PIT' }]}
          mineBlocks={[
            { id: 'blk-1', name: 'North Pit Bench 12', code: 'BLK-A1', site_id: 'site-pit' },
          ]}
          todayOperations={[]}
        />
      );

      // Select drill
      const selects = screen.getAllByRole('combobox');
      fireEvent.change(selects[0]!, { target: { value: 'dr-1' } });

      // Verify drilling fields are visible
      expect(screen.getByText('Drilling Production Metrics')).toBeInTheDocument();
      expect(screen.getByPlaceholderText(/e\.g\. 185\.5/i)).toBeInTheDocument(); // Meters
      expect(screen.getByPlaceholderText(/e\.g\. 24/i)).toBeInTheDocument(); // Holes
      expect(screen.getByPlaceholderText(/e\.g\. BLK-A1/i)).toBeInTheDocument(); // Block
      expect(screen.getByText(/Penetration Rate/i)).toBeInTheDocument();

      // Enter start and stop SMR (4 hours worked: 2000 to 2004) and 100 meters
      const smrInputs = screen.getAllByRole('spinbutton');
      const startSmuInput = smrInputs[0]!;
      const endSmuInput = smrInputs[1]!;
      fireEvent.change(startSmuInput, { target: { value: '2000' } });
      fireEvent.change(endSmuInput, { target: { value: '2004' } });

      // Enter meters
      const metersInput = screen.getByPlaceholderText(/e\.g\. 185\.5/i);
      fireEvent.change(metersInput, { target: { value: '100' } });

      // 100m / 4h = 25.0 m/h
      expect(screen.getByText('25.0 m/h')).toBeInTheDocument();
    });

    // 4. Breakdown SMR lock
    it('locks Start SMR to latest_smu when machine is on active breakdown', () => {
      const machines = [{ id: 'bd-24', name: 'BD-24', machine_type: 'Dozer', latest_smu: 38003.5 }];
      const engineeringDelays = {
        'bd-24': {
          hours: 6.0,
          reasons: ['Track tensioner failure'],
          status: 'active',
        },
      };

      render(
        <MachineOperationsForm
          departmentId="dept-cr"
          machines={machines}
          operators={[{ id: 'op-1', full_name: 'Sam Dozer', employee_code: 'OP-BD01' }]}
          sites={[{ id: 'site-pit', name: 'Brakfontein Pit', site_code: 'BRAK-PIT' }]}
          todayOperations={[]}
          engineeringDelaysByMachine={engineeringDelays}
        />
      );

      const machineSelect = screen.getAllByRole('combobox')[0]!;
      fireEvent.change(machineSelect, { target: { value: 'bd-24' } });

      // Check that startSmu is locked and read-only
      const startSmuInput = screen.getAllByRole('spinbutton')[0]!;
      expect(startSmuInput).toHaveAttribute('readonly');
      expect(startSmuInput).toHaveValue(38003.5);
      expect(screen.getByText(/Locked on Breakdown/i)).toBeInTheDocument();
      expect(screen.getByText(/Opening SMR is locked to Stop SMR/i)).toBeInTheDocument();
    });

    // 5. KPI Strip with real metrics only
    it('renders all 5 KPI panels without synthetic telemetry sparklines in MachineOperationsKpiStrip', () => {
      render(
        <MachineOperationsKpiStrip
          totalHours={48.5}
          activeMachines={12}
          totalMaterialBCM={3420}
          avgBcmPerHour={70.5}
          totalDelayHours={3.2}
          controlRoomDelayHours={1.2}
          totalEngineeringDelayHours={2.0}
        />
      );

      expect(screen.getByText("Today's Hours")).toBeInTheDocument();
      expect(screen.getAllByText('48.5h').length).toBeGreaterThan(0);
      expect(screen.queryByTestId('kpi-sparkline-today-hours')).not.toBeInTheDocument();

      expect(screen.getByText('Active Machines')).toBeInTheDocument();
      expect(screen.getAllByText('12').length).toBeGreaterThan(0);
      expect(screen.queryByTestId('kpi-sparkline-active-machines')).not.toBeInTheDocument();

      expect(screen.getByText('Material Moved')).toBeInTheDocument();
      expect(screen.getAllByText(/3420/).length).toBeGreaterThan(0);
      expect(screen.queryByTestId('kpi-sparkline-material-moved')).not.toBeInTheDocument();

      expect(screen.getByText('BCM/Hour')).toBeInTheDocument();
      expect(screen.getAllByText('70.5').length).toBeGreaterThan(0);
      expect(screen.queryByTestId('kpi-sparkline-bcm-rate')).not.toBeInTheDocument();

      expect(screen.getByText('Total Delays')).toBeInTheDocument();
      expect(screen.getAllByText('3.2h').length).toBeGreaterThan(0);
      expect(screen.getByText(/CR: 1\.2h \+ Eng: 2\.0h/i)).toBeInTheDocument();
      expect(screen.queryByTestId('kpi-sparkline-total-delays')).not.toBeInTheDocument();
    });

    // 6. Filter Tabs: Breakdown always visible and Inactive
    it('always renders Breakdown and Inactive filter pills with counts', () => {
      render(
        <MachineOperationsFilterableTable
          machines={[
            { id: 'm-1', name: 'BD-22', machine_type: 'Dozer', active: true },
            { id: 'm-2', name: 'DR-02', machine_type: 'Drill Rig', active: false },
          ]}
          operations={[]}
          activeBreakdowns={[]}
        />
      );

      // Breakdowns pill is visible even with 0 breakdowns
      expect(screen.getByRole('button', { name: /Breakdowns \(0\)/i })).toBeInTheDocument();
      // Inactive pill is visible with count 1
      expect(screen.getByRole('button', { name: /Inactive \(1\)/i })).toBeInTheDocument();
    });

    // 7. Grouped Equipment Tables & Column Rationalization
    it('groups machines by category and renders dedicated tailored columns per category', () => {
      const mixedFleet = [
        { id: 'adt-1', name: 'DT-102', machine_type: 'Dump Truck', bin_factor: 28 },
        { id: 'dr-1', name: 'DR-06', machine_type: 'Drill Rig' },
        { id: 'dz-1', name: 'BD-22', machine_type: 'Dozer' },
      ];

      render(
        <MachineOperationsFilterableTable
          machines={mixedFleet}
          operations={[]}
          todayLoads={[{ machine_id: 'adt-1', shift_type: 'day', total_loads: 15 }]}
        />
      );

      // Category section headers are present
      expect(screen.getByTestId('category-section-adt')).toBeInTheDocument();
      expect(screen.getByTestId('category-section-drill')).toBeInTheDocument();
      expect(screen.getByTestId('category-section-dozer')).toBeInTheDocument();

      // ADT section has Loads, Bin Factor, and Total BCM
      const adtSection = screen.getByTestId('category-section-adt');
      expect(adtSection).toHaveTextContent('Loads');
      expect(adtSection).toHaveTextContent('Bin Factor');
      expect(adtSection).toHaveTextContent('Total BCM');
      // ADT does NOT have Holes or Meters
      expect(adtSection).not.toHaveTextContent('Holes');
      expect(adtSection).not.toHaveTextContent('Meters');

      // Drill section has Holes, Meters, and Penetration Rate
      const drillSection = screen.getByTestId('category-section-drill');
      expect(drillSection).toHaveTextContent('Holes');
      expect(drillSection).toHaveTextContent('Meters');
      expect(drillSection).toHaveTextContent('Penetration Rate');
      // Drill does NOT have Loads or Bin Factor
      expect(drillSection).not.toHaveTextContent('Loads');
      expect(drillSection).not.toHaveTextContent('Bin Factor');

      // Dozer section has Activity and Rollover (BCM)
      const dozerSection = screen.getByTestId('category-section-dozer');
      expect(dozerSection).toHaveTextContent('Activity');
      expect(dozerSection).toHaveTextContent('Rollover (BCM)');
      // Dozer does NOT have Holes or Meters
      expect(dozerSection).not.toHaveTextContent('Holes');
      expect(dozerSection).not.toHaveTextContent('Meters');
    });

    it('displays carried-over Start SMR from previous shift Stop SMR and allows adding new hours inline when absent', async () => {
      const onQuickLogHours = jest.fn().mockResolvedValue(undefined);

      render(
        <MachineOperationsFilterableTable
          departmentId="dept-cr"
          machines={[
            {
              id: 'adt-carried',
              name: 'DT-305',
              machine_type: 'Dump Truck',
              serial_number: 'SN-305',
              bin_factor: 28,
              previous_stop_smu: 2450.5,
              latest_smu: 2450.5,
            },
            {
              id: 'adt-no-smr',
              name: 'DT-306',
              machine_type: 'Dump Truck',
              serial_number: 'SN-306',
              bin_factor: 28,
              previous_stop_smu: null,
              latest_smu: null,
            },
          ]}
          operations={[]}
          onQuickLogHours={onQuickLogHours}
        />
      );

      // Carried-over Start SMR is visible with Carried Over badge instead of —
      expect(screen.getByText('2450.5')).toBeInTheDocument();
      expect(screen.getByTestId('carried-over-badge-adt-carried')).toHaveTextContent(
        'Carried Over'
      );

      // Add new hours inline for machine with carried-over Start SMR
      const hoursInputCarried = screen.getByTestId('inline-add-hours-adt-carried');
      fireEvent.change(hoursInputCarried, { target: { value: '8.5' } });
      expect(screen.getByText('2459.0')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('inline-save-hours-adt-carried'));
      await waitFor(() => {
        expect(onQuickLogHours).toHaveBeenCalledWith({
          machineId: 'adt-carried',
          startSmr: 2450.5,
          stopSmr: 2459.0,
          hoursWorked: 8.5,
        });
      });

      // Machine without previous Stop SMR renders inline Start SMR + Add hours inputs
      const inlineStartInput = screen.getByTestId('inline-start-smr-adt-no-smr');
      const hoursInputNoSmr = screen.getByTestId('inline-add-hours-adt-no-smr');
      fireEvent.change(inlineStartInput, { target: { value: '100' } });
      fireEvent.change(hoursInputNoSmr, { target: { value: '6' } });
      fireEvent.click(screen.getByTestId('inline-save-hours-adt-no-smr'));

      await waitFor(() => {
        expect(onQuickLogHours).toHaveBeenCalledWith({
          machineId: 'adt-no-smr',
          startSmr: 100,
          stopSmr: 106,
          hoursWorked: 6,
        });
      });
    });

    it('submits MachineOperationsForm with validation and carried-over Start SMR', async () => {
      render(
        <MachineOperationsForm
          departmentId="dept-cr"
          machines={[
            {
              id: 'dz-22',
              name: 'BD-22',
              machine_type: 'Dozer',
              serial_number: 'SN-BD22',
              site_id: 'site-a',
              latest_smu: 1271,
            },
            {
              id: 'ex-101',
              name: 'EX-101',
              machine_type: 'Excavator',
              serial_number: 'SN-EX101',
              site_id: 'site-a',
            },
          ]}
          operators={[{ id: 'op-1', full_name: 'Sam Dozer', employee_code: 'OP-BD01' }]}
          sites={[{ id: 'site-a', name: 'Pit North', site_code: 'BKF' }]}
          todayOperations={[]}
        />
      );

      // Submit empty form triggers validation errors
      fireEvent.click(screen.getByRole('button', { name: /Save Operation/i }));
      expect(screen.getByText('Select a machine')).toBeInTheDocument();

      // Select Dozer with latest_smu -> carries over Start SMR
      const selects = screen.getAllByRole('combobox');
      fireEvent.change(selects[0]!, { target: { value: 'dz-22' } });
      expect(screen.getByText(/Carried over/i)).toBeInTheDocument();

      // Switch to Excavator without latest_smu -> clears Start SMR instead of leaking 1271
      fireEvent.change(selects[0]!, { target: { value: 'ex-101' } });
      const startInput = screen.getAllByRole('spinbutton')[0] as HTMLInputElement;
      expect(startInput.value).toBe('');

      // Switch back to Dozer, select operator & site, enter Stop SMR and submit
      fireEvent.change(selects[0]!, { target: { value: 'dz-22' } });
      fireEvent.change(selects[1]!, { target: { value: 'op-1' } });
      fireEvent.change(selects[2]!, { target: { value: 'site-a' } });
      const stopInput = screen.getAllByRole('spinbutton')[1]!;
      fireEvent.change(stopInput, { target: { value: '1279' } });
      expect(screen.getByText('8.00h')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: /Save Operation/i }));
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Hide Delay Entries/i })).toBeInTheDocument();
      });

      // Toggle delay entries section + Dozer preset + breakdown carry-over
      fireEvent.click(screen.getByRole('button', { name: /Hide Delay Entries/i }));
      expect(screen.getByRole('button', { name: /Add Delay Entries/i })).toBeInTheDocument();
      fireEvent.change(selects[0]!, { target: { value: 'dz-22' } });
      fireEvent.click(screen.getByTestId('dozer-activity-other'));
      fireEvent.click(screen.getByRole('button', { name: 'Stockpile Push' }));
      fireEvent.click(screen.getByTestId('machine-ops-ends-on-breakdown'));
      fireEvent.change(screen.getByLabelText('Breakdown carry-over reason'), {
        target: { value: 'Coolant hose leak' },
      });
      const stopInput2 = screen.getAllByRole('spinbutton')[1]!;
      fireEvent.change(stopInput2, { target: { value: '1275' } });
      fireEvent.click(screen.getByRole('button', { name: /Save Operation/i }));
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Hide Delay Entries/i })).toBeInTheDocument();
      });
    });

    it('validates and formats delay entries via machine-operations-constants helpers', () => {
      const hours = calculateDelayDurationHours('2026-11-20T08:00', '2026-11-20T09:30');
      expect(hours).toBe(1.5);

      const formatted = formatDelayEntriesFromDb([
        {
          id: 'del-1',
          delay_category_id: 'cat-1',
          delay_start_time: '2026-11-20T08:00:00.000Z',
          delay_end_time: '2026-11-20T09:00:00.000Z',
          is_manual_override: false,
          manual_duration_hours: null,
          description: 'Refueling',
          status: 'draft',
        },
      ]);
      expect(formatted).toHaveLength(1);
      expect(formatted[0]?.status).toBe('draft');

      expect(
        validateDelayFormEntry(
          {
            delay_category_id: '',
            delay_start_time: '2026-11-20T08:00',
            delay_end_time: '2026-11-20T09:00',
            is_manual_override: false,
            manual_duration_hours: null,
            description: null,
            status: 'draft',
          },
          0,
          [],
          0
        )
      ).toBe('Category is required');

      expect(
        validateDelayFormEntry(
          {
            delay_category_id: 'cat-1',
            delay_start_time: '2026-11-20T08:00',
            delay_end_time: '2026-11-20T07:00',
            is_manual_override: false,
            manual_duration_hours: null,
            description: null,
            status: 'draft',
          },
          0,
          [],
          0
        )
      ).toBe('End time must be after start time');

      expect(
        validateDelayFormEntry(
          {
            delay_category_id: 'cat-1',
            delay_start_time: '2026-11-20T08:00',
            delay_end_time: '',
            is_manual_override: true,
            manual_duration_hours: 5,
            description: null,
            status: 'draft',
          },
          0,
          [],
          8
        )
      ).toContain('Total delay hours cannot exceed 12h shift limit');
    });

    it('validates 17 Design Feedback requirements on MachineOperationsForm and FilterableTable', async () => {
      const mockMachine = {
        id: 'dr-01',
        name: 'DR-01',
        machine_type: 'Drill Rig',
        serial_number: 'SN-DR01',
        site_id: 'site-a',
        latest_smu: 21658.0,
      };

      const { container } = render(
        <MachineOperationsForm
          departmentId="dept-cr"
          machines={[mockMachine]}
          operators={[{ id: 'op-dr', full_name: 'Drill Op', employee_code: 'OP-DR01' }]}
          sites={[{ id: 'site-a', name: 'Pit North', site_code: 'BKF' }]}
          todayOperations={[]}
        />
      );

      // Feedback 1: Start SMR and Stop SMR headers aligned
      const startSmuField = container.querySelector('[data-field="startSmu"]');
      const endSmuField = container.querySelector('[data-field="endSmu"]');
      expect(startSmuField).toBeInTheDocument();
      expect(endSmuField).toBeInTheDocument();
      expect(startSmuField?.querySelector('div')?.className).toContain('min-h-[26px]');
      expect(endSmuField?.querySelector('div')?.className).toContain('min-h-[26px]');

      // Feedback 2: Golden bordering on inputs
      const machineSelect = container.querySelector('#machineIdInput');
      expect(machineSelect?.className).toContain('gold-steel-border');
      expect(machineSelect?.className).toContain('gold-steel-border-slim');

      // Feedback 17: Select machine displays preview card with photo and lifetime stats
      fireEvent.change(machineSelect!, { target: { value: 'dr-01' } });
      expect(screen.getByTestId('selected-machine-preview-card')).toBeInTheDocument();
      expect(screen.getByText('Lifetime SMR')).toBeInTheDocument();
      expect(screen.getByText('21658.0h')).toBeInTheDocument();
      expect(screen.getByText('Availability')).toBeInTheDocument();
      expect(screen.getByText('Utilization')).toBeInTheDocument();

      // Feedback 3: Drill rig penetration rate calculation and hole/meter ratio warning
      const holesInput = container.querySelector('#holesDrilledInput')!;
      const metersInput = container.querySelector('#metersDrilledInput')!;
      const stopInput = container.querySelector('#endSmuInput')!;

      // Enter 8 hours of work (Stop SMR = 21666.0)
      fireEvent.change(stopInput, { target: { value: '21666.0' } });

      // Feedback 4 & 5: Shift Hours Worked card (8.00h) with golden bordering and professional styling
      expect(screen.getByTestId('shift-hours-worked-card')).toBeInTheDocument();
      expect(screen.getByText('8.00h')).toBeInTheDocument();
      expect(screen.getByText(/Shift Hours Worked/i)).toBeInTheDocument();

      // Holes > meters triggers warning prompt
      fireEvent.change(holesInput, { target: { value: '50' } });
      fireEvent.change(metersInput, { target: { value: '20' } });
      expect(
        screen.getByText(/Holes count \(50\) exceeds meters drilled \(20\.0m\)/i)
      ).toBeInTheDocument();

      // Valid meters: 160m for 8h = 20.0 m/h penetration rate
      fireEvent.change(holesInput, { target: { value: '10' } });
      fireEvent.change(metersInput, { target: { value: '160' } });
      expect(screen.getByText('20.0 m/h')).toBeInTheDocument();

      // Feedback 6: Save Operation button has golden bordering and 3D shine
      const saveBtn = screen.getByTestId('save-operation-btn');
      expect(saveBtn.className).toContain('shadow-[');
      expect(saveBtn.className).toContain('border-accent-gold');

      // Feedback 7: Breakdown carry-over checkbox UI is hidden and handled automatically
      const breakdownCheckbox = screen.getByTestId('machine-ops-ends-on-breakdown');
      expect(breakdownCheckbox.closest('.hidden')).toBeInTheDocument();
    });

    it('renders Stop-SMR-style required errors and label rows for machine/operator/site (items 17-20)', () => {
      const { container } = render(
        <MachineOperationsForm
          departmentId="dept-cr"
          machines={[
            {
              id: 'dz-22',
              name: 'BD-22',
              machine_type: 'Dozer',
              serial_number: 'SN-BD22',
              site_id: 'site-a',
              latest_smu: 1271,
            },
          ]}
          operators={[{ id: 'op-1', full_name: 'Sam Dozer', employee_code: 'OP-BD01' }]}
          sites={[{ id: 'site-a', name: 'Pit North', site_code: 'BKF' }]}
          todayOperations={[]}
        />
      );

      fireEvent.click(screen.getByRole('button', { name: /Save Operation/i }));

      const errorClass = 'text-[13px] text-accent-red leading-[18px]';
      expect(screen.getByText('Select a machine').className).toBe(errorClass);
      expect(screen.getByText('Select an operator').className).toBe(errorClass);
      expect(screen.getByText('Select a site/location').className).toBe(errorClass);

      for (const fieldName of ['machineId', 'operatorId', 'siteId'] as const) {
        const fieldWrapper = container.querySelector(`[data-field="${fieldName}"]`);
        expect(fieldWrapper).toBeInTheDocument();
        expect(fieldWrapper?.querySelector('div')?.className).toContain('min-h-[26px]');
      }

      const machineSelect = container.querySelector('#machineIdInput');
      fireEvent.change(machineSelect!, { target: { value: 'dz-22' } });

      const lifetimeSmr = screen.getByTestId('lifetime-smr-value');
      expect(lifetimeSmr.className).toContain('font-mono');
      expect(lifetimeSmr).toHaveTextContent('1271.0h');
    });

    it('validates FilterableTable collapsible category panels, sorting, and direct log button', () => {
      const machinesList = [
        {
          id: 'dt-101',
          name: 'DT-101',
          machine_type: 'Dump Truck',
          serial_number: 'SN-DT101',
          latest_smu: 1000,
          bin_factor: 28,
        },
        {
          id: 'dt-102',
          name: 'DT-102',
          machine_type: 'Dump Truck',
          serial_number: 'SN-DT102',
          latest_smu: 1200,
          bin_factor: 28,
        },
      ];

      const completedOp = {
        id: 'op-101',
        machine_id: 'dt-101',
        operator_id: 'op-1',
        site_id: 'site-a',
        shift_type: 'day' as const,
        start_time: '06:00',
        end_time: '18:00',
        hours_worked: 10,
        start_smu: 1000,
        end_smu: 1010,
        machine: { name: 'DT-101', machine_type: 'Dump Truck', bin_factor: 28 },
        operator: { full_name: 'John Driver' },
        site: { name: 'Pit North' },
      };

      const onMachineSelect = jest.fn();

      render(
        <MachineOperationsFilterableTable
          departmentId="dept-cr"
          machines={machinesList}
          operations={[completedOp]}
          onMachineSelect={onMachineSelect}
        />
      );

      // Feedback 9: Filter panel setup with golden border
      expect(screen.getByTestId('machine-operations-filter-panel')).toBeInTheDocument();

      // Feedback 8: Category header panel with golden border
      expect(screen.getByTestId('category-panel-header-adt')).toBeInTheDocument();

      // Feedback 16: Incomplete machines (DT-102) and Complete machines (DT-101) subsections
      expect(screen.getByText('Incomplete Machines (1)')).toBeInTheDocument();
      expect(screen.getByText('Complete Machines (1)')).toBeInTheDocument();

      // Feedback 12: Direct log button with small square and arrow
      const directLogBtn = screen.getByTestId('direct-log-hours-dt-102');
      expect(directLogBtn).toBeInTheDocument();
      fireEvent.click(directLogBtn);
      expect(onMachineSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'dt-102' }));

      // Feedback 8: Toggle collapse/expand category table
      fireEvent.click(screen.getByTestId('category-panel-header-adt'));
      expect(screen.queryByText('Incomplete Machines (1)')).not.toBeInTheDocument();
      fireEvent.click(screen.getByTestId('category-panel-header-adt'));
      expect(screen.getByText('Incomplete Machines (1)')).toBeInTheDocument();
    });
  });

  describe('Machine fleet image mapping', () => {
    it('maps every known fleet type to a real asset and falls back safely', () => {
      const knownCases = [
        {
          name: 'DT-12 (Volvo A35D)',
          machineType: 'Articulated Dumper',
          serialNumber: null,
          expected: '/images/fleet/volvo-adt.webp',
        },
        {
          name: 'DT-201 (CAT 777)',
          machineType: 'Dump Truck',
          serialNumber: null,
          expected: '/images/fleet/caterpillar-rdt.webp',
        },
        {
          name: 'RDT25',
          machineType: 'Rigid Dumper',
          serialNumber: 'Komatsu HD785',
          expected: '/images/fleet/komatsu-rdt.webp',
        },
        {
          name: 'BD-35 (Komatsu D65)',
          machineType: 'Bulldozer',
          serialNumber: null,
          expected: '/images/fleet/komatsu-dozer.webp',
        },
        {
          name: 'EX-101 (CAT 6060)',
          machineType: 'Excavator',
          serialNumber: null,
          expected: '/images/fleet/hitachi-excavator.webp',
        },
        {
          name: 'EX-39',
          machineType: 'Excavator',
          serialNumber: 'Komatsu PC1250 sp',
          expected: '/images/fleet/komatsu-excavator.webp',
        },
        {
          name: 'DR-301 (Sandvik DR410i)',
          machineType: 'Drill Rig',
          serialNumber: null,
          expected: '/images/fleet/atlas-copco-drill.webp',
        },
        {
          name: 'G-14 (Sany)',
          machineType: 'Grader',
          serialNumber: null,
          expected: '/images/fleet/sany-grader.webp',
        },
        {
          name: 'L-20 (Volvo L180H)',
          machineType: 'Frontend Loader',
          serialNumber: null,
          expected: '/images/fleet/volvo-loader.webp',
        },
        {
          name: 'CAT 966H',
          machineType: 'Loader',
          serialNumber: null,
          expected: '/images/fleet/caterpillar-loader.webp',
        },
        {
          name: 'WB-004',
          machineType: 'Water Bowser',
          serialNumber: null,
          expected: '/images/fleet/water-bowser.webp',
        },
        {
          name: 'FB-16',
          machineType: 'Service Bowser',
          serialNumber: 'Toyota Hino 500',
          expected: '/images/fleet/service-bowser.webp',
        },
        {
          name: 'CR-08',
          machineType: 'Crusher',
          serialNumber: null,
          expected: '/images/fleet/mobile-crusher.webp',
        },
        {
          name: 'CKN-02',
          machineType: 'Compactor',
          serialNumber: null,
          expected: '/images/fleet/roller-compactor.webp',
        },
      ] as const;

      for (const knownCase of knownCases) {
        const resolved = resolveMachineFleetImage(knownCase);
        expect(MACHINE_FLEET_IMAGE_PATHS).toContain(resolved);
        expect(resolved).toBe(knownCase.expected);
      }

      expect(resolveMachineFleetImage({ name: 'MX-999', machineType: 'Unmapped Equipment' })).toBe(
        MACHINE_FLEET_FALLBACK_IMAGE
      );
      expect(
        resolveMachineFleetImage({
          name: 'DT-500',
          machineType: 'Dump Truck',
          imageUrl: '/images/fleet/does-not-exist.webp',
        })
      ).toBe('/images/fleet/volvo-adt.webp');
    });

    it('renders mapped and fallback thumbnails in operation rows with status indicators intact', () => {
      render(
        <MachineOperationsFilterableTable
          machines={[
            {
              id: 'bd-komatsu',
              name: 'BD-35 (Komatsu D65)',
              machine_type: 'Bulldozer',
              serial_number: 'Komatsu D65',
              latest_smu: 1200,
            },
            {
              id: 'unknown-fleet-item',
              name: 'MX-999',
              machine_type: 'Unmapped Equipment',
              serial_number: null,
              latest_smu: 10,
            },
          ]}
          operations={[]}
          activeBreakdowns={[]}
        />
      );

      expect(screen.getByAltText('BD-35 (Komatsu D65) (Bulldozer)')).toHaveAttribute(
        'src',
        '/images/fleet/komatsu-dozer.webp'
      );
      expect(screen.getByAltText('MX-999 (Unmapped Equipment)')).toHaveAttribute(
        'src',
        MACHINE_FLEET_FALLBACK_IMAGE
      );
      expect(screen.getAllByTestId('machine-status-indicator')).toHaveLength(2);
      expect(screen.getAllByTestId('machine-fleet-image').length).toBeGreaterThanOrEqual(2);
    });

    it('switches a failed form thumbnail to the fallback once without retrying it', () => {
      render(
        <MachineOperationsForm
          departmentId="dept-cr"
          machines={[
            {
              id: 'bd-35',
              name: 'BD-35 (Komatsu D65)',
              machine_type: 'Bulldozer',
              serial_number: 'Komatsu D65',
            },
          ]}
          operators={[]}
          sites={[]}
          todayOperations={[]}
        />
      );

      fireEvent.change(screen.getAllByRole('combobox')[0]!, { target: { value: 'bd-35' } });
      const previewImage = within(screen.getByTestId('selected-machine-preview-card')).getByTestId(
        'machine-fleet-image'
      );
      expect(previewImage).toHaveAttribute('src', '/images/fleet/komatsu-dozer.webp');

      previewImage.setAttribute('src', '/images/fleet/missing.webp');
      fireEvent.error(previewImage);
      expect(previewImage).toHaveAttribute('src', MACHINE_FLEET_FALLBACK_IMAGE);

      fireEvent.error(previewImage);
      expect(previewImage).toHaveStyle({ visibility: 'hidden' });
    });
  });
});
