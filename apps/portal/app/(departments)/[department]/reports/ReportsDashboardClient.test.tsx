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

jest.mock('@/styles/print-report.css', () => ({}));

jest.mock('next/server', () => ({
  connection: jest.fn(async () => undefined),
}));

jest.mock('@react-pdf/renderer', () => {
  const React = require('react');
  return {
    Document: ({ children }: { children?: React.ReactNode }) => (
      <div data-testid="shift-pdf-doc">{children}</div>
    ),
    Page: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
    View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
    Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
    StyleSheet: { create: (styles: unknown) => styles },
    pdf: jest.fn(() => ({
      toBlob: jest.fn().mockResolvedValue(new Blob(['%PDF-1.4'], { type: 'application/pdf' })),
    })),
  };
});

import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { getShiftCompleteness } from '@/lib/shift-completeness';
import { getDepartmentContext } from '~/lib/dept-context';
import ReportsPage from './page';
import {
  type MachineOperationLogItem,
  ReportsDashboardClient,
  type ShiftReportRow,
} from './ReportsDashboardClient';
import { buildPdfSiteGroups } from './ShiftPdfReportTab';
import { ShiftReportPdfDocument } from './ShiftReportPdfDocument';

jest.mock('@/features/analytics/components/PDFDownloadButton', () => ({
  PDFDownloadButton: ({ reportData }: { reportData: { title: string } }) => (
    <button type="button" data-testid="pdf-download-btn">
      Export PDF ({reportData.title})
    </button>
  ),
}));

jest.mock('@/features/analytics/components/ExportButton', () => ({
  ExportButton: () => <button type="button">Export CSV</button>,
}));

jest.mock('./CopyReportButton', () => ({
  CopyReportButton: () => <button type="button">Copy CSV</button>,
}));

jest.mock('~/lib/dept-context', () => ({
  getDepartmentContext: jest.fn(),
}));

jest.mock('@/lib/shift-completeness', () => ({
  getShiftCompleteness: jest.fn(),
}));

jest.mock('@/app/(departments)/[department]/engineering-notes/actions', () => ({
  saveMachineOverviewRow: jest.fn().mockResolvedValue({ success: true }),
}));

describe('ReportsDashboardClient — PDF Report Subtab', () => {
  const shiftRows: ShiftReportRow[] = [
    {
      id: 'Pit North|2026-10-22|day',
      site: 'Pit North',
      date: '2026-10-22',
      shift: 'day',
      hours: 24,
      loads: 40,
      haulBcm: 720,
      dozerRolloverBcm: 2000,
      totalBcm: 2720,
      delayMin: 95,
      dozerPasses: 50,
      fuelLitres: 600,
      coalTonnes: 500,
      wasteTonnes: 220,
      notes: 'Normal operations',
    },
  ];

  // Intentionally provided out of order (Site Machine first, Dozer second, Excavator third)
  // to verify that each site groups machines strictly:
  // 1. Excavators First -> 2. Roll Over -> 3. Machines Worked on Site
  const machineOperationLogs: MachineOperationLogItem[] = [
    {
      id: 'op-truck-1',
      date: '2026-10-22',
      shift: 'day',
      machineName: 'ADT-04 Bell B40E',
      machineType: 'ADT',
      operatorName: 'Sipho Ndlovu',
      siteName: 'Pit North',
      startSmu: 4100.0,
      endSmu: 4108.5,
      hoursWorked: 8.5,
      bcmMoved: 360,
      isDozer: false,
      delayMinutes: 35,
      productionDelayMinutes: 15,
      engineeringDelayMinutes: 0,
      naturalDelayMinutes: 20,
      nonSiteDelayMinutes: 0,
      excavatorActivity: 'Excavator: EX-01 Liebherr 984 · Coal · 20 loads (360.0 BCM)',
      siteGroupRole: 'site_machine',
      status: 'completed',
    },
    {
      id: 'op-dozer-1',
      date: '2026-10-22',
      shift: 'day',
      machineName: 'DZ-02 CAT D9R',
      machineType: 'Dozer',
      operatorName: 'Thabo Mokoena',
      siteName: 'Pit North',
      startSmu: 8200.0,
      endSmu: 8208.0,
      hoursWorked: 8.0,
      bcmMoved: 2000,
      isDozer: true,
      delayMinutes: 25,
      productionDelayMinutes: 0,
      engineeringDelayMinutes: 25,
      naturalDelayMinutes: 0,
      nonSiteDelayMinutes: 0,
      excavatorActivity: 'Roll-over: 2,000 BCM (8.0h × 250 BCM/h · 50 passes)',
      siteGroupRole: 'rollover',
      status: 'completed',
    },
    {
      id: 'op-exc-1',
      date: '2026-10-22',
      shift: 'day',
      machineName: 'EX-01 Liebherr 984',
      machineType: 'Excavator',
      operatorName: 'Johannes Mahlangu',
      siteName: 'Pit North',
      startSmu: 12500.5,
      endSmu: 12508.0,
      hoursWorked: 7.5,
      bcmMoved: 720,
      isDozer: false,
      delayMinutes: 35,
      productionDelayMinutes: 20,
      engineeringDelayMinutes: 0,
      naturalDelayMinutes: 0,
      nonSiteDelayMinutes: 15,
      excavatorActivity: 'Block SS07 · Coal · 40 loads (720.0 BCM) · Dumpers: ADT-04 (20)',
      siteGroupRole: 'excavator',
      status: 'completed',
    },
    {
      id: 'op-grader-prev-day',
      date: '2026-10-21',
      shift: 'night',
      machineName: 'GR-09 CAT 140K',
      machineType: 'Grader',
      operatorName: 'Kabelo Sithole',
      siteName: 'Pit North',
      startSmu: 3000.0,
      endSmu: 3007.0,
      hoursWorked: 7.0,
      bcmMoved: 0,
      isDozer: false,
      delayMinutes: 10,
      productionDelayMinutes: 0,
      engineeringDelayMinutes: 0,
      naturalDelayMinutes: 10,
      nonSiteDelayMinutes: 0,
      excavatorActivity: 'Haul road maintenance',
      siteGroupRole: 'site_machine',
      status: 'completed',
    },
  ];

  const mockEngineeringLogs: EngineeringLogItem[] = [
    {
      id: 'eng-log-1',
      date: '2026-10-22',
      shift: 'day',
      source: 'breakdown',
      machineName: 'ADT-04 Bell B40E',
      category: 'Hydraulics',
      severity: 'critical',
      status: 'open',
      description: 'Boom cylinder seal leak causing high hydraulic temperature',
      actionTaken: 'Isolated machine, ordered seal kit replacement',
    },
  ];

  const baseProps = {
    departmentId: 'dept-control-room',
    departmentSlug: 'control-room',
    departmentName: 'Control Room',
    isControlRoom: true,
    todayStr: '2026-10-22',
    currentShift: 'day' as const,
    fromDateStr: '2026-09-01',
    toDateStr: '2026-10-22',
    totalFleetCount: 10,
    coveredFleetCount: 8,
    missingCoverage: [],
    shiftRows,
    machineOperationLogs,
    engineeringLogs: mockEngineeringLogs,
    csvContent: 'Date,Shift\n2026-10-22,day',
    exportRows: [],
    pdfReportData: {
      title: 'Control Room Report',
      subtitle: 'Subtitle',
      kpis: [],
      tableHeaders: [],
      tableRows: [],
    },
  };

  it('should render the PDF Report sub-tab and display site-grouped machines ordered by Excavators first, then Roll Over, then Machines Worked on Site', () => {
    render(<ReportsDashboardClient {...baseProps} />);

    const pdfTabButton = screen.getByRole('tab', { name: /PDF Report/i });
    expect(pdfTabButton).toBeInTheDocument();

    // Verify Report View dropdown & Shift Filter dropdown are rendered
    const viewDropdown = screen.getByTestId('report-view-dropdown');
    expect(viewDropdown).toHaveValue('shift');
    const shiftDropdown = screen.getByTestId('shift-filter-dropdown');
    expect(shiftDropdown).toHaveValue('all');

    fireEvent.change(viewDropdown, { target: { value: 'pdf-report' } });
    expect(viewDropdown).toHaveValue('pdf-report');

    const previewContainer = screen.getByTestId('shift-pdf-report-preview');
    expect(previewContainer).toBeInTheDocument();
    expect(within(previewContainer).getByText(/ISO A4 · 210 × 297 mm/i)).toBeInTheDocument();

    // Verify all required streamlined column headers exist
    expect(
      within(previewContainer).getAllByRole('columnheader', { name: 'Machine ID' }).length
    ).toBeGreaterThanOrEqual(1);
    expect(
      within(previewContainer).getAllByRole('columnheader', { name: 'Worked SMR' }).length
    ).toBeGreaterThanOrEqual(1);
    expect(
      within(previewContainer).getAllByRole('columnheader', { name: 'Operator' }).length
    ).toBeGreaterThanOrEqual(1);
    expect(
      within(previewContainer).getAllByRole('columnheader', { name: 'Site / Block' }).length
    ).toBeGreaterThanOrEqual(1);
    expect(
      within(previewContainer).getAllByRole('columnheader', { name: 'Comment' }).length
    ).toBeGreaterThanOrEqual(1);
    // Verify Site header
    expect(within(previewContainer).getByText(/Site: Pit North/i)).toBeInTheDocument();

    // Verify ordering within the Site table:
    // 1. EX-01 Liebherr 984 (Excavator) -> 2. DZ-02 CAT D9R (Roll Over) -> 3. ADT-04 Bell B40E (Site Machine)
    const htmlContent = previewContainer.innerHTML;
    const excIdx = htmlContent.indexOf('EX-01 Liebherr 984');
    const rollIdx = htmlContent.indexOf('DZ-02 CAT D9R');
    const siteMachIdx = htmlContent.indexOf('ADT-04 Bell B40E');

    expect(excIdx).toBeGreaterThan(-1);
    expect(rollIdx).toBeGreaterThan(excIdx);
    expect(siteMachIdx).toBeGreaterThan(rollIdx);

    // Verify SMU start - stop and delay values render
    expect(within(previewContainer).getByText('12500.5 - 12508.0')).toBeInTheDocument();
    expect(within(previewContainer).getByText('8200.0 - 8208.0')).toBeInTheDocument();
    expect(within(previewContainer).getByText('4100.0 - 4108.5')).toBeInTheDocument();

    // Verify Embedded PDF Frame mode toggle works
    fireEvent.click(within(previewContainer).getByRole('button', { name: /Embedded PDF Frame/i }));
    expect(within(previewContainer).getByTitle('Shift Report PDF Preview')).toBeInTheDocument();

    // Verify Shift Date selector filters out machines from other dates
    expect(within(previewContainer).getByText('GR-09 CAT 140K')).toBeInTheDocument();
    const dateSelect = within(previewContainer).getByLabelText('Filter PDF by Shift Date');
    expect(dateSelect).toHaveValue('all');
    fireEvent.change(dateSelect, { target: { value: '2026-10-22' } });
    expect(dateSelect).toHaveValue('2026-10-22');
    expect(within(previewContainer).queryByText('GR-09 CAT 140K')).not.toBeInTheDocument();
    expect(within(previewContainer).getByText('EX-01 Liebherr 984')).toBeInTheDocument();
  });

  it('should render ShiftReportPdfDocument with A4 landscape site-grouped sections', () => {
    const siteGroups = buildPdfSiteGroups(machineOperationLogs);
    render(
      <ShiftReportPdfDocument
        departmentName="Control Room"
        todayStr="2026-10-22"
        currentShift="day"
        periodLabel="2026-10-01 to 2026-10-22"
        shiftFilterLabel="All Shifts"
        siteGroups={siteGroups}
        totals={{
          totalHours: 31,
          totalMachines: 4,
          prod: 85,
          eng: 60,
          nat: 50,
          nonSite: 35,
        }}
      />
    );
    const pdfDoc = screen.getByTestId('shift-pdf-doc');
    expect(within(pdfDoc).getByText(/SITE: Pit North/i)).toBeInTheDocument();
    expect(within(pdfDoc).getByText('EX-01 Liebherr 984')).toBeInTheDocument();
    expect(within(pdfDoc).getByText('DZ-02 CAT D9R')).toBeInTheDocument();
    expect(within(pdfDoc).getByText('ADT-04 Bell B40E')).toBeInTheDocument();
    expect(siteGroups[0]?.orderedMachines.map((m) => m.machineName)).toEqual([
      'EX-01 Liebherr 984',
      'DZ-02 CAT D9R',
      'ADT-04 Bell B40E',
      'GR-09 CAT 140K',
    ]);
  });

  it('should synchronize ?tab=pdf-report and ?tab=shift in URL history without snapping back, and trigger client PDF download', async () => {
    const replaceStateSpy = jest.spyOn(window.history, 'replaceState');
    let downloadedFileName = '';
    const anchorClickSpy = jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        downloadedFileName = this.download;
      });
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = jest.fn(() => 'blob:shift-report-pdf');
    URL.revokeObjectURL = jest.fn();

    try {
      render(<ReportsDashboardClient {...baseProps} initialTab="pdf-report" />);
      expect(screen.getByRole('tab', { name: /PDF Report/i })).toHaveAttribute(
        'aria-selected',
        'true'
      );

      // Switch from PDF Report to Shift and verify it stays on Shift (does not snap back)
      const shiftTabBtn = screen.getByRole('tab', { name: /^Shift/i });
      fireEvent.click(shiftTabBtn);
      expect(shiftTabBtn).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByRole('tab', { name: /PDF Report/i })).toHaveAttribute(
        'aria-selected',
        'false'
      );
      expect(replaceStateSpy).toHaveBeenCalledWith(null, '', expect.stringContaining('tab=shift'));

      // Switch back to PDF Report and trigger client PDF download
      const pdfTabBtn = screen.getByRole('tab', { name: /PDF Report/i });
      fireEvent.click(pdfTabBtn);
      expect(replaceStateSpy).toHaveBeenCalledWith(
        null,
        '',
        expect.stringContaining('tab=pdf-report')
      );

      const downloadBtn = screen.getByRole('button', { name: /Download Shift PDF/i });
      fireEvent.click(downloadBtn);

      await waitFor(() => {
        expect(URL.createObjectURL).toHaveBeenCalled();
        expect(anchorClickSpy).toHaveBeenCalled();
      });
      expect(downloadedFileName).toBe('Shift-Report-dept-control-room-2026-10-22.pdf');
    } finally {
      URL.createObjectURL = originalCreateObjectURL;
      URL.revokeObjectURL = originalRevokeObjectURL;
      anchorClickSpy.mockRestore();
      replaceStateSpy.mockRestore();
    }
  });
  it('should not double-count dozerRolloverBcm when a dozer has both machine_operations and dozer_rolls rows, and should bucket all 4 delay types in ReportsPage', async () => {
    const mockTableData: Record<string, unknown[]> = {
      machine_operations: [
        {
          id: 'op-dozer-10',
          machine_id: 'mach-dz-1',
          shift_date: '2026-10-22',
          shift_type: 'day',
          start_smu: 100,
          end_smu: 108,
          hours_worked: 8,
          machine: {
            name: 'DZ-01',
            machine_type: 'Dozer',
            bin_factor: null,
            sites: { name: 'Pit Alpha' },
          },
          operator: { full_name: 'Operator One' },
          site: { name: 'Pit Alpha' },
          delay_entries: [
            {
              duration_hours: 0.5,
              deleted_at: null,
              description: 'Chute wait',
              delay_category: { name: 'Production' },
            },
            {
              duration_hours: 0.25,
              deleted_at: null,
              description: 'Hydraulic hose',
              delay_category: { name: 'Engineering' },
            },
            {
              duration_hours: 0.5,
              deleted_at: null,
              description: 'Heavy rain storm',
              delay_category: { name: 'Weather' },
            },
            {
              duration_hours: 0.25,
              deleted_at: null,
              description: 'Grid outage',
              delay_category: { name: 'External' },
            },
          ],
        },
      ],
      hourly_loads: [],
      excavator_dumper_assignments: [],
      dozer_rolls: [
        {
          id: 'roll-1',
          machine_id: 'mach-dz-1',
          roll_date: '2026-10-22',
          shift_type: 'day',
          blade_passes: 42,
          hours_operated: 8,
          machine: { name: 'DZ-01', machine_type: 'Dozer', sites: { name: 'Pit Alpha' } },
          operator: { full_name: 'Operator One' },
        },
      ],
      breakdowns: [],
      engineering_notes: [],
      daily_logs: [],
    };

    const makeChain = (table: string) => {
      const rows = mockTableData[table] || [];
      const chain: Record<string, unknown> = {};
      const resolveSelf = () => chain;
      chain.select = resolveSelf;
      chain.gte = resolveSelf;
      chain.lte = resolveSelf;
      chain.is = resolveSelf;
      chain.in = resolveSelf;
      chain.order = () => Promise.resolve({ data: rows });
      chain.then = (resolve: (val: { data: unknown[] }) => unknown) =>
        Promise.resolve({ data: rows }).then(resolve);
      return chain;
    };

    (getDepartmentContext as jest.Mock).mockResolvedValue({
      dept: { name: 'control-room', displayName: 'Control Room', type: 'control_room' },
      deptId: 'dept-cr',
      today: '2026-10-22',
      supabase: { from: (t: string) => makeChain(t) },
    });
    (getShiftCompleteness as jest.Mock).mockResolvedValue({ statuses: [] });

    const element = await ReportsPage({
      params: Promise.resolve({ department: 'control-room' }),
      searchParams: Promise.resolve({ tab: 'pdf-report' }),
    });

    render(element);

    const previewContainer = screen.getByTestId('shift-pdf-report-preview');
    // 8 hours * 250 BCM/h = 2,000 BCM once (not 4,000 BCM)
    expect(within(previewContainer).getByText(/Volume:/i).parentElement?.textContent).toContain(
      '2,000 BCM'
    );
    // Canonical taxonomy: generic Production (30m) joins External (15m) as non-site;
    // this row also folds natural (30m) into the non-site label = 75m.
    expect(within(previewContainer).getByText(/Non-Site: 75m/i)).toBeInTheDocument();
    expect(within(previewContainer).getByText(/Eng: 15m/i)).toBeInTheDocument();
  });

  it('should display a visible Partial Data Warning banner when a Supabase query returns an error in ReportsPage', async () => {
    const makeFailingChain = (table: string) => {
      const res =
        table === 'machine_operations'
          ? { data: null, error: { message: 'Embed relation delay_categories failed' } }
          : { data: [], error: null };
      const chain: Record<string, unknown> = {};
      const resolveSelf = () => chain;
      chain.select = resolveSelf;
      chain.gte = resolveSelf;
      chain.lte = resolveSelf;
      chain.is = resolveSelf;
      chain.in = resolveSelf;
      chain.order = () => Promise.resolve(res);
      chain.then = (resolve: (val: typeof res) => unknown) => Promise.resolve(res).then(resolve);
      return chain;
    };

    (getDepartmentContext as jest.Mock).mockResolvedValue({
      dept: { name: 'control-room', displayName: 'Control Room', type: 'control_room' },
      deptId: 'dept-cr',
      today: '2026-10-22',
      supabase: { from: (t: string) => makeFailingChain(t) },
    });
    (getShiftCompleteness as jest.Mock).mockResolvedValue({ statuses: [] });

    const element = await ReportsPage({
      params: Promise.resolve({ department: 'control-room' }),
      searchParams: Promise.resolve({ tab: 'pdf-report' }),
    });

    render(element);

    const warningBanner = screen.getByTestId('reports-query-warning-banner');
    expect(warningBanner).toBeInTheDocument();
    expect(warningBanner).toHaveTextContent(
      'machine_operations: Embed relation delay_categories failed'
    );
  });

  it('should render the 30-Day Machine Sheet tab with calendar-day rows, allow switching machines, and navigate to Monthly Summary with safe monthly archiving', () => {
    render(<ReportsDashboardClient {...baseProps} />);

    // 1. Open 30-Day Machine Sheet tab
    fireEvent.click(screen.getByRole('tab', { name: /30-Day Machine Sheet/i }));
    expect(screen.getByTestId('machine-30d-sheet-tab')).toBeInTheDocument();

    // Verify all 31 calendar days of October 2026 are rendered for the active machine
    expect(screen.getByTestId('machine-day-row-2026-10-01')).toBeInTheDocument();
    expect(screen.getByTestId('machine-day-row-2026-10-30')).toBeInTheDocument();
    expect(screen.getByTestId('machine-day-row-2026-10-31')).toBeInTheDocument();

    // Expand per-day underlying issue & breakdown details for 2026-10-22 on EX-01 Liebherr 984
    fireEvent.click(screen.getByTestId('inspect-day-details-2026-10-22'));
    const detailPanel = screen.getByTestId('day-detail-panel-2026-10-22');
    expect(detailPanel).toBeInTheDocument();
    expect(detailPanel).toHaveTextContent(/Underlying Daily Operational & Engineering Report/i);
    expect(detailPanel).toHaveTextContent(/Boom cylinder seal leak/i);

    // Verify switching machines via Next button switches the 30-day table
    fireEvent.click(screen.getByTestId('next-machine-30d-btn'));
    expect(
      screen.getByRole('table', { name: /30-Day Activity Table for DZ-02 CAT D9R/i })
    ).toBeInTheDocument();

    // 2. Open Monthly Summary tab and verify CEO Executive Issue & Bottleneck Digest and Multi-Month Trend Chart
    fireEvent.click(screen.getByRole('tab', { name: /Monthly Summary/i }));
    expect(screen.getByTestId('machine-monthly-summary-tab')).toBeInTheDocument();
    expect(screen.getByTestId('multi-month-trend-chart')).toBeInTheDocument();
    expect(screen.getByTestId('ceo-monthly-issue-digest')).toBeInTheDocument();
    expect(screen.getByTestId('ceo-monthly-issue-digest')).toHaveTextContent(
      /Boom cylinder seal leak/i
    );
    expect(screen.getByTestId('archived-machine-months-vault')).toBeInTheDocument();

    // Verify Boardroom Executive Print View opens and renders
    fireEvent.click(screen.getByTestId('open-boardroom-print-view-btn'));
    expect(screen.getByTestId('executive-boardroom-modal')).toBeInTheDocument();
    expect(screen.getByTestId('executive-boardroom-modal')).toHaveTextContent(
      /Monthly Fleet Operational & Reliability Report/i
    );
    fireEvent.click(screen.getByTestId('close-boardroom-modal-btn'));
    expect(screen.queryByTestId('executive-boardroom-modal')).not.toBeInTheDocument();

    // Archive and seal the active month into the Machine Activity Database
    fireEvent.click(screen.getByTestId('seal-monthly-summary-archive-btn'));
    expect(screen.getByTestId('seal-monthly-summary-archive-btn')).toHaveTextContent(
      /Archived & Sealed/i
    );

    // 3. Open Archived tab and verify Historical Monthly Machine Activity Database is accessible
    fireEvent.click(screen.getByRole('tab', { name: /Archived/i }));
    expect(screen.getByTestId('archived-tab-machine-db-vault')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('archived-open-summary-2026-10'));
    expect(screen.getByTestId('machine-monthly-summary-tab')).toBeInTheDocument();

    // Drill down from Monthly Summary into EX-01 Liebherr 984's 30-day table
    fireEvent.click(screen.getByTestId('open-machine-30d-mach-ex-01-liebherr-984'));
    expect(screen.getByTestId('machine-30d-sheet-tab')).toBeInTheDocument();
    expect(
      screen.getByRole('table', { name: /30-Day Activity Table for EX-01 Liebherr 984/i })
    ).toBeInTheDocument();
  });
});
