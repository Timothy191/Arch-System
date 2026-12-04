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
import DashboardChartsRow from './DashboardChartsRow';
import DashboardKPIGrid from './DashboardKPIGrid';
import QRStatusDistributionChart from './QRStatusDistributionChart';

jest.mock('next/dynamic', () => () => {
  const MockChart = () => <div data-testid="dynamic-chart-stub" />;
  return MockChart;
});

jest.mock('recharts', () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="responsive-container">{children}</div>
  ),
  RadialBarChart: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="radial-bar-chart">{children}</div>
  ),
  RadialBar: () => <div data-testid="radial-bar" />,
  Tooltip: () => <div data-testid="chart-tooltip" />,
}));

describe('Access Control Dashboard Widgets', () => {
  it('renders DashboardKPIGrid with en-US formatted counts for active and zero values', () => {
    const { rerender } = render(
      <DashboardKPIGrid
        metrics={{
          activeQrCodes: 1250,
          expiringSoon: 12,
          deniedToday: 3,
          accessEventsToday: 2450,
          expiredAssigned: 4,
          entityCoverage: 95,
        }}
      />
    );

    expect(screen.getByText('1,250')).toBeInTheDocument();
    expect(screen.getByText('1,250 active')).toBeInTheDocument();
    expect(screen.getByText('2,450')).toBeInTheDocument();
    expect(screen.getByText('2,450 logged')).toBeInTheDocument();
    expect(screen.getByText('95%')).toBeInTheDocument();

    rerender(
      <DashboardKPIGrid
        metrics={{
          activeQrCodes: 0,
          expiringSoon: 0,
          deniedToday: 0,
          accessEventsToday: 0,
          expiredAssigned: 0,
          entityCoverage: 80,
        }}
      />
    );

    expect(screen.getByText('None expiring')).toBeInTheDocument();
    expect(screen.getByText('Zero denied')).toBeInTheDocument();
    expect(screen.getByText('All cleared')).toBeInTheDocument();

    const activeQrCard = screen.getByText('Active QR Codes').closest('div.rounded-xl');
    expect(activeQrCard).toHaveClass('liquid-glass-light', 'gold-steel-border');
  });

  it('renders DashboardChartsRow and QRStatusDistributionChart with en-US numbers', () => {
    const distribution = [
      { name: 'Active', value: 1200, fill: '#10b981' },
      { name: 'Expired', value: 50, fill: '#ef4444' },
    ];

    render(
      <DashboardChartsRow
        hourlyStats={[{ hour: '08:00', granted: 40, denied: 2 }]}
        distribution={distribution}
      />
    );
    expect(screen.getByText(/1,250 registered QR codes/i)).toBeInTheDocument();

    render(<QRStatusDistributionChart data={distribution} />);
    expect(screen.getByText('1,200')).toBeInTheDocument();
    expect(screen.getByText('50')).toBeInTheDocument();
  });
});
