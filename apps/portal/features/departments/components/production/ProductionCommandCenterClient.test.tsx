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
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import { createDailyLog } from '@/app/(departments)/[department]/daily-log/actions';
import {
  getProductionDepartmentData,
  type ProductionMonthReportData,
  upsertMonthlyProductionTarget,
} from './actions';
import { ProductionCommandCenterClient } from './ProductionCommandCenterClient';

jest.mock('sonner', () => ({
  toast: { success: jest.fn(), error: jest.fn() },
}));

jest.mock('recharts', () => {
  const actual = jest.requireActual('recharts');
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div style={{ width: 640, height: 280 }}>{children}</div>
    ),
  };
});

jest.mock('./actions', () => ({
  getProductionDepartmentData: jest.fn(),
  upsertMonthlyProductionTarget: jest.fn(),
}));

jest.mock('@/app/(departments)/[department]/daily-log/actions', () => ({
  createDailyLog: jest.fn(),
}));

const mockReportData: ProductionMonthReportData = {
  selectedMonth: '2026-03',
  monthLabel: 'March 2026',
  availableMonths: [
    { value: '2026-03', label: 'March 2026 (Current MTD)', isPastMonth: false },
    { value: '2026-02', label: 'February 2026 (Passed Month)', isPastMonth: true },
  ],
  target: {
    target_month: '2026-03',
    coal_target_tonnes: 100000,
    waste_target_tonnes: 300000,
    bcm_target: 150000,
    notes: 'March target',
    updated_at: '2026-03-01T00:00:00Z',
  },
  totals: {
    coalTonnes: 85000,
    wasteTonnes: 250000,
    totalTonnes: 335000,
    haulTruckLoads: 4500,
    haulTruckBcm: 90000,
    excavatorBcm: 80000,
    dozerPushBcm: 10000,
    totalBcm: 100000,
    fleetOperatingHours: 450.5,
    stripRatio: 2.94,
    expectedTonnesFromBcm: 195000,
    reconciliationDriftPct: 71.79,
    daysLogged: 1,
    totalDaysInMonth: 31,
    coalTargetProgressPct: 85.0,
    wasteTargetProgressPct: 83.3,
    bcmTargetProgressPct: 66.7,
    remainingCoalTonnes: 15000,
    remainingWasteTonnes: 50000,
    requiredDailyCoalRate: 714,
    requiredDailyWasteRate: 2381,
  },
  dailyRows: [
    {
      date: '2026-03-10',
      hasData: true,
      dayShiftCoalTonnes: 4500,
      nightShiftCoalTonnes: 4000,
      totalCoalTonnes: 8500,
      dayShiftWasteTonnes: 12000,
      nightShiftWasteTonnes: 13000,
      totalWasteTonnes: 25000,
      haulTruckLoads: 450,
      haulTruckBcm: 9000,
      excavatorBcm: 8000,
      dozerPushBcm: 1000,
      totalBcm: 10000,
      fleetOperatingHours: 45.0,
      activeMachinesCount: 12,
      stripRatio: 2.94,
    },
    {
      date: '2026-03-09',
      hasData: false,
      dayShiftCoalTonnes: 0,
      nightShiftCoalTonnes: 0,
      totalCoalTonnes: 0,
      dayShiftWasteTonnes: 0,
      nightShiftWasteTonnes: 0,
      totalWasteTonnes: 0,
      haulTruckLoads: 0,
      haulTruckBcm: 0,
      excavatorBcm: 0,
      dozerPushBcm: 0,
      totalBcm: 0,
      fleetOperatingHours: 0,
      activeMachinesCount: 0,
      stripRatio: 0,
    },
  ],
};

const mockFebReportData: ProductionMonthReportData = {
  ...mockReportData,
  selectedMonth: '2026-02',
  monthLabel: 'February 2026',
  target: {
    ...mockReportData.target,
    target_month: '2026-02',
    coal_target_tonnes: 95000,
  },
  totals: {
    ...mockReportData.totals,
    totalDaysInMonth: 28,
  },
};

describe('ProductionCommandCenterClient', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders full-month calendar ledger, Pit BCM upstream tiles, progress bars, and zero weighbridge references', () => {
    render(<ProductionCommandCenterClient initialData={mockReportData} deptId="dept-prod-01" />);

    expect(screen.getByText('Production Command & Pit BCM Ledger')).toBeInTheDocument();
    expect(
      screen.getByText('March 2026 — Automated Daily Production & Stripping Ledger')
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Showing full month \(all 31 days\) for March 2026 — 1 active production day\(s\) captured/i
      )
    ).toBeInTheDocument();

    expect(screen.getByText('1. Haul Truck Pit BCM')).toBeInTheDocument();
    expect(screen.getByText('2. Excavator Pit BCM')).toBeInTheDocument();
    expect(screen.getByText('3. Dozer Rollover Pit BCM')).toBeInTheDocument();
    expect(screen.getByText('4. Fleet SMR Ops')).toBeInTheDocument();
    expect(screen.getAllByRole('progressbar')).toHaveLength(3);

    expect(screen.getByRole('link', { name: 'Production Targets' })).toHaveAttribute(
      'href',
      '/production/daily-log'
    );
    expect(screen.getByRole('link', { name: 'Hourly Loads Matrix' })).toHaveAttribute(
      'href',
      '/production/hourly-loads'
    );
    expect(screen.getByRole('link', { name: 'Detailed Shift Logs' })).toHaveAttribute(
      'href',
      '/production/reports'
    );

    expect(screen.queryByText(/weighbridge/i)).not.toBeInTheDocument();
    expect(screen.getByText('No data captured')).toBeInTheDocument();
    expect(screen.getByText('MONTHLY TOTAL')).toBeInTheDocument();
    expect(screen.getAllByText('4,500').length).toBeGreaterThan(0);
    expect(screen.getAllByText('4,000').length).toBeGreaterThan(0);
    expect(screen.getAllByText('85,000 t').length).toBeGreaterThan(0);
    expect(screen.getAllByText('250,000 t').length).toBeGreaterThan(0);
  });

  it('switches months via ProductionMonthDropdown and rolls back selectedMonth on fetch error', async () => {
    (getProductionDepartmentData as jest.Mock).mockResolvedValueOnce(mockFebReportData);

    render(<ProductionCommandCenterClient initialData={mockReportData} deptId="dept-prod-01" />);

    const trigger = screen.getByRole('button', { name: 'Select production report month' });
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('option', { name: /February 2026/i }));

    await waitFor(() => {
      expect(getProductionDepartmentData).toHaveBeenCalledWith('2026-02', 'dept-prod-01');
      expect(
        screen.getByText('February 2026 — Automated Daily Production & Stripping Ledger')
      ).toBeInTheDocument();
      expect(screen.getAllByText(/Month closed · Shortfall:/i)).toHaveLength(2);
      expect(screen.queryByText(/Req\. Run-Rate:/i)).not.toBeInTheDocument();
      expect(trigger).not.toBeDisabled();
    });

    (getProductionDepartmentData as jest.Mock).mockRejectedValueOnce(new Error('Network offline'));
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('option', { name: /March 2026/i }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith('Network offline');
      expect(trigger).toHaveTextContent('February 2026');
    });
  });

  it('switches to passed month via quick-action button and toggles trend chart mode', async () => {
    (getProductionDepartmentData as jest.Mock).mockResolvedValueOnce(mockFebReportData);

    render(<ProductionCommandCenterClient initialData={mockReportData} deptId="dept-prod-01" />);

    const cumulativeBtn = screen.getByRole('button', { name: 'Cumulative MTD' });
    fireEvent.click(cumulativeBtn);
    expect(cumulativeBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByRole('button', { name: /Passed Month Report \(2026-02\)/i }));

    await waitFor(() => {
      expect(getProductionDepartmentData).toHaveBeenCalledWith('2026-02', 'dept-prod-01');
    });
  });

  it('opens Set Monthly Target drawer and saves updated targets via upsertMonthlyProductionTarget', async () => {
    (upsertMonthlyProductionTarget as jest.Mock).mockResolvedValueOnce(undefined);
    (getProductionDepartmentData as jest.Mock).mockResolvedValueOnce(mockReportData);

    render(<ProductionCommandCenterClient initialData={mockReportData} deptId="dept-prod-01" />);

    fireEvent.click(screen.getByRole('button', { name: /Set Monthly Target/i }));

    fireEvent.change(screen.getByLabelText(/Monthly Coal Target/i), {
      target: { value: '120000' },
    });
    fireEvent.change(screen.getByLabelText(/Monthly Waste Target/i), {
      target: { value: '320000' },
    });
    fireEvent.change(screen.getByLabelText(/Monthly Pit BCM Target/i), {
      target: { value: '165000' },
    });
    fireEvent.change(screen.getByLabelText(/Target Notes/i), {
      target: { value: 'Revised Seam 4 target' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Save & Broadcast Monthly Target/i }));

    await waitFor(() => {
      expect(upsertMonthlyProductionTarget).toHaveBeenCalledWith({
        target_month: '2026-03',
        coal_target_tonnes: 120000,
        waste_target_tonnes: 320000,
        bcm_target: 165000,
        notes: 'Revised Seam 4 target',
      });
    });

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining('Monthly Coal & Waste targets updated for March 2026')
      );
    });
  });

  it('renders empty state message when dailyRows is empty', () => {
    const emptyData: ProductionMonthReportData = {
      ...mockReportData,
      dailyRows: [],
    };

    render(<ProductionCommandCenterClient initialData={emptyData} deptId="dept-prod-01" />);

    expect(
      screen.getByText('No shift logs or haulage loads recorded for March 2026 yet.')
    ).toBeInTheDocument();
    expect(screen.queryByText('MONTHLY TOTAL')).not.toBeInTheDocument();
  });

  it('triggers CSV export when CSV button is clicked', () => {
    const createObjectURLMock = jest.fn().mockReturnValue('blob:mock-url');
    const revokeObjectURLMock = jest.fn();
    global.URL.createObjectURL = createObjectURLMock;
    global.URL.revokeObjectURL = revokeObjectURLMock;

    render(<ProductionCommandCenterClient initialData={mockReportData} deptId="dept-prod-01" />);

    const csvButton = screen.getByRole('button', { name: /CSV/i });
    fireEvent.click(csvButton);

    expect(createObjectURLMock).toHaveBeenCalled();
    expect(revokeObjectURLMock).toHaveBeenCalledWith('blob:mock-url');
  });

  it('opens Log Shift Tonnage drawer and submits shift coal & waste tonnes via createDailyLog', async () => {
    (createDailyLog as jest.Mock).mockResolvedValueOnce({ id: 'dl-new' });
    (getProductionDepartmentData as jest.Mock).mockResolvedValueOnce(mockReportData);

    render(<ProductionCommandCenterClient initialData={mockReportData} deptId="dept-prod-01" />);

    fireEvent.click(screen.getByRole('button', { name: /Log Shift Tonnage/i }));

    fireEvent.change(screen.getByLabelText(/ROM Coal Tonnes/i), { target: { value: '2400' } });
    fireEvent.change(screen.getByLabelText(/Overburden Waste Tonnes/i), {
      target: { value: '6100' },
    });
    fireEvent.change(screen.getByLabelText(/Shift Handover Notes/i), {
      target: { value: 'Clean seam 2 cut completed' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Save Shift Tonnage/i }));

    await waitFor(() => {
      expect(createDailyLog).toHaveBeenCalledWith({
        departmentId: 'dept-prod-01',
        today: '2026-03-10',
        shift: 'day',
        actualCoalTonnes: 2400,
        actualWasteTonnes: 6100,
        notes: 'Clean seam 2 cut completed',
        isProduction: true,
      });
    });

    await waitFor(() => {
      expect(getProductionDepartmentData).toHaveBeenCalledWith('2026-03', 'dept-prod-01');
    });
  });
});
