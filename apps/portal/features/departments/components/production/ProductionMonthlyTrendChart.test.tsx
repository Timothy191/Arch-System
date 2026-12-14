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
import { fireEvent, render, screen } from '@testing-library/react';
import type { ProductionMonthReportData } from './actions';
import {
  buildMonthlyProductionSeries,
  ProductionChartTooltip,
  ProductionMonthlyTrendChart,
} from './ProductionMonthlyTrendChart';

jest.mock('recharts', () => {
  const actual = jest.requireActual('recharts');
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div style={{ width: 640, height: 280 }}>{children}</div>
    ),
  };
});

const BASE_TARGET = {
  target_month: '2026-12',
  coal_target_tonnes: 135000,
  waste_target_tonnes: 378000,
  bcm_target: 186000,
  notes: 'December target',
  updated_at: '2026-12-01T00:00:00Z',
};

const BASE_TOTALS = {
  coalTonnes: 50000,
  wasteTonnes: 140000,
  totalTonnes: 190000,
  haulTruckLoads: 2500,
  haulTruckBcm: 50000,
  excavatorBcm: 48000,
  dozerPushBcm: 12000,
  totalBcm: 60000,
  fleetOperatingHours: 420,
  stripRatio: 2.8,
  expectedTonnesFromBcm: 120000,
  reconciliationDriftPct: 0,
  daysLogged: 10,
  totalDaysInMonth: 31,
  coalTargetProgressPct: 37,
  wasteTargetProgressPct: 37,
  bcmTargetProgressPct: 32,
  remainingCoalTonnes: 85000,
  remainingWasteTonnes: 238000,
  requiredDailyCoalRate: 4048,
  requiredDailyWasteRate: 11333,
};

function createReport(overrides?: Partial<ProductionMonthReportData>): ProductionMonthReportData {
  return {
    selectedMonth: '2026-12',
    monthLabel: 'December 2026',
    referenceDate: '2026-12-10',
    availableMonths: [
      { value: '2026-12', label: 'December 2026 (Current MTD)', isPastMonth: false },
      { value: '2026-11', label: 'November 2026 (Passed Month)', isPastMonth: true },
    ],
    target: BASE_TARGET,
    totals: BASE_TOTALS,
    dailyRows: [
      {
        date: '2026-12-10',
        hasData: true,
        dayShiftCoalTonnes: 3000,
        nightShiftCoalTonnes: 2500,
        totalCoalTonnes: 5500,
        dayShiftWasteTonnes: 8000,
        nightShiftWasteTonnes: 7000,
        totalWasteTonnes: 15000,
        haulTruckLoads: 280,
        haulTruckBcm: 5600,
        excavatorBcm: 5200,
        dozerPushBcm: 1200,
        totalBcm: 6000,
        fleetOperatingHours: 42,
        activeMachinesCount: 10,
        stripRatio: 2.73,
      },
    ],
    ...overrides,
  };
}

describe('buildMonthlyProductionSeries', () => {
  it('splits current month into solid actuals up to transitionDay and dotted estimates after', () => {
    const report = createReport({ selectedMonth: '2026-12' });
    const result = buildMonthlyProductionSeries(report, new Date('2026-12-10T12:00:00Z'));

    expect(result.isCurrentMonth).toBe(true);
    expect(result.transitionDay).toBe(10);
    expect(result.transitionDateLabel).toBe('2026-12-10');
    expect(result.dailyProjectedBcm).toBe(6000);
    expect(result.points).toHaveLength(31);

    const day9 = result.points[8];
    const day10 = result.points[9];
    const day11 = result.points[10];

    expect(day9?.actualDailyBcm).toBe(0);
    expect(day9?.hasData).toBe(false);
    expect(day9?.estimatedDailyBcm).toBeNull();

    // Transition day anchors both actual and estimated series
    expect(day10?.isTransition).toBe(true);
    expect(day10?.hasData).toBe(true);
    expect(day10?.actualDailyBcm).toBe(6000);
    expect(day10?.estimatedDailyBcm).toBe(6000);
    expect(day10?.actualCumulativeBcm).toBe(6000);
    expect(day10?.estimatedCumulativeBcm).toBe(6000);

    // Remaining days use estimated projection only and accumulate linearly
    expect(day11?.actualDailyBcm).toBeNull();
    expect(day11?.estimatedDailyBcm).toBe(6000);
    expect(day11?.actualCumulativeBcm).toBeNull();
    expect(day11?.estimatedCumulativeBcm).toBe(12000);
  });

  it('marks all days as actual with no estimated segment for passed months', () => {
    const report = createReport({
      selectedMonth: '2026-11',
      monthLabel: 'November 2026',
      totals: {
        ...createReport().totals,
        totalDaysInMonth: 30,
      },
    });
    const result = buildMonthlyProductionSeries(report, '2026-12-12');

    expect(result.isCurrentMonth).toBe(false);
    expect(result.transitionDay).toBe(30);
    expect(result.transitionDateLabel).toBeNull();
    expect(result.points).toHaveLength(30);
    expect(result.points.every((p) => p.actualDailyBcm !== null)).toBe(true);
    expect(result.points.every((p) => p.estimatedDailyBcm === null)).toBe(true);
  });

  it('projects every day for future months and handles last day of current month cleanly', () => {
    const futureResult = buildMonthlyProductionSeries(
      createReport({
        selectedMonth: '2027-01',
        totals: { ...BASE_TOTALS, totalBcm: 0, daysLogged: 0, totalDaysInMonth: 31 },
        dailyRows: [],
      }),
      '2026-12-12'
    );

    expect(futureResult.isCurrentMonth).toBe(false);
    expect(futureResult.transitionDay).toBe(0);
    expect(futureResult.transitionDateLabel).toBeNull();
    expect(futureResult.dailyProjectedBcm).toBe(Math.round(186000 / 31));
    expect(futureResult.points.every((p) => p.actualDailyBcm === null)).toBe(true);
    expect(futureResult.points.every((p) => p.estimatedDailyBcm !== null)).toBe(true);

    const lastDayResult = buildMonthlyProductionSeries(createReport(), '2026-12-31');
    expect(lastDayResult.isCurrentMonth).toBe(true);
    expect(lastDayResult.transitionDay).toBe(31);
    expect(lastDayResult.transitionDateLabel).toBeNull();
    expect(lastDayResult.points.every((p) => p.estimatedDailyBcm === null)).toBe(true);
  });

  it('does not deflate dailyProjectedBcm when non-BCM days are included in daysLogged', () => {
    const report = createReport({
      totals: { ...BASE_TOTALS, totalBcm: 12000, daysLogged: 6 },
      dailyRows: [
        {
          ...createReport().dailyRows[0]!,
          date: '2026-12-01',
          totalBcm: 6000,
        },
        {
          ...createReport().dailyRows[0]!,
          date: '2026-12-02',
          totalBcm: 6000,
        },
        {
          ...createReport().dailyRows[0]!,
          date: '2026-12-03',
          totalBcm: 0,
          hasData: true,
        },
      ],
    });

    const result = buildMonthlyProductionSeries(report, '2026-12-10');
    expect(result.dailyProjectedBcm).toBe(6000);
  });

  it('returns zero projection when neither production BCM nor monthly target exists', () => {
    const report = createReport({
      target: { ...BASE_TARGET, bcm_target: 0 },
      totals: { ...BASE_TOTALS, totalBcm: 0, daysLogged: 0 },
      dailyRows: [],
    });

    const result = buildMonthlyProductionSeries(report, '2026-12-10');
    expect(result.dailyProjectedBcm).toBe(0);
  });
});

describe('ProductionChartTooltip', () => {
  it('renders appropriate badges and details for actual, uncaptured, transition, and estimated points', () => {
    const series = buildMonthlyProductionSeries(createReport(), '2026-12-10');
    const uncapturedPoint = series.points[8]!;
    const transitionPoint = series.points[9]!;
    const estimatedPoint = series.points[10]!;

    const { rerender } = render(
      <ProductionChartTooltip
        active
        mode="daily"
        dailyProjectedBcm={6000}
        payload={[{ payload: uncapturedPoint }]}
      />
    );
    expect(screen.getByText('No data captured')).toBeInTheDocument();
    expect(screen.getByText('0 BCM')).toBeInTheDocument();

    rerender(
      <ProductionChartTooltip
        active
        mode="cumulative"
        dailyProjectedBcm={6000}
        payload={[{ payload: transitionPoint }]}
      />
    );
    expect(screen.getByText('Transition (Actual → Est.)')).toBeInTheDocument();
    expect(screen.getByText('Cumulative MTD Pit BCM')).toBeInTheDocument();
    expect(screen.getByText(/Day Coal: 5,500 t/i)).toBeInTheDocument();

    rerender(
      <ProductionChartTooltip
        active
        mode="daily"
        dailyProjectedBcm={6000}
        payload={[{ payload: estimatedPoint }]}
      />
    );
    expect(screen.getByText('Estimated Projection')).toBeInTheDocument();
    expect(screen.getByText(/Projected pace: 6,000 BCM\/day/i)).toBeInTheDocument();
  });
});

describe('ProductionMonthlyTrendChart', () => {
  it('renders legend, transition pill, mode toggle, and all four upstream source summary tiles', () => {
    render(<ProductionMonthlyTrendChart report={createReport()} referenceDate="2026-12-10" />);

    expect(screen.getByText('Actual Production (Recorded)')).toBeInTheDocument();
    expect(screen.getByText('Estimated Projection')).toBeInTheDocument();
    expect(screen.getByText('Transition: Day 10')).toBeInTheDocument();

    const dailyBtn = screen.getByRole('button', { name: 'Daily Pit BCM' });
    const cumulativeBtn = screen.getByRole('button', { name: 'Cumulative MTD' });
    expect(dailyBtn).toHaveAttribute('aria-pressed', 'true');
    expect(cumulativeBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(cumulativeBtn);
    expect(cumulativeBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(dailyBtn);
    expect(dailyBtn).toHaveAttribute('aria-pressed', 'true');

    expect(screen.getByText('1. Haul Truck Pit BCM')).toBeInTheDocument();
    expect(screen.getByText('2. Excavator Pit BCM')).toBeInTheDocument();
    expect(screen.getByText('3. Dozer Rollover Pit BCM')).toBeInTheDocument();
    expect(screen.getByText('4. Fleet SMR Ops')).toBeInTheDocument();
  });

  it('shows empty production notice when both actual BCM and target are zero', () => {
    render(
      <ProductionMonthlyTrendChart
        report={createReport({
          target: { ...BASE_TARGET, bcm_target: 0 },
          totals: { ...BASE_TOTALS, totalBcm: 0, daysLogged: 0 },
          dailyRows: [],
        })}
        referenceDate="2026-12-10"
      />
    );

    expect(
      screen.getByText(
        /No Pit BCM production or monthly target has been recorded for December 2026 yet\./i
      )
    ).toBeInTheDocument();
  });
});
