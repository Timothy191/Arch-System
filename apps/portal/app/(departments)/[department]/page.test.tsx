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
import DepartmentDashboard from './page';

jest.mock('next/server', () => ({
  connection: jest.fn(async () => undefined),
}));

jest.mock('~/lib/dept-context', () => ({
  getDepartmentContext: jest
    .fn()
    .mockImplementation(async ({ department }: { department: string }) => ({
      dept: {
        name: department,
        displayName: department === 'plant-inventory' ? 'Stock Control Department' : 'Department',
        type: department === 'control-room' ? 'control_room' : 'standard',
      },
      deptId: 'dept-uuid-1',
      today: '2026-10-22',
    })),
}));

jest.mock('~/features/departments/components/plant-processing/actions', () => ({
  getPlantProcessingWorkspaceData: jest.fn().mockResolvedValue({
    currentDate: '2026-10-22',
    initialSheets: {},
  }),
}));

jest.mock('~/features/departments/components/plant-processing/PlantHourlySheetClient', () => ({
  PlantHourlySheetClient: () => <div data-testid="plant-hourly-sheet-client" />,
}));

jest.mock('~/features/departments/components/production/ProductionDashboard', () => ({
  ProductionDashboard: () => <div data-testid="production-dashboard" />,
  MonthlyProductionTargetBanner: () => <div data-testid="monthly-target-banner" />,
}));

jest.mock('./reports/page', () => ({
  __esModule: true,
  default: () => <div data-testid="availability-utilization-reports-page" />,
}));

jest.mock('./ControlRoomSummaryGridClient', () => ({
  ControlRoomSummaryGridClient: () => <div data-testid="control-room-summary" />,
}));

jest.mock('./NonControlRoomSummaryGridClient', () => ({
  NonControlRoomSummaryGridClient: () => <div data-testid="non-control-room-summary" />,
}));

describe('DepartmentDashboard ([department]/page.tsx)', () => {
  describe('when department is plant-inventory', () => {
    it('renders the Stock Dashboard KPI strip with Total Stock Lines, Nominal Stock Levels, Stock Required Alerts, and Equipment Tracked', async () => {
      const jsx = await DepartmentDashboard({
        params: Promise.resolve({ department: 'plant-inventory' }),
      });
      render(jsx);

      expect(screen.getByText('Stock Dashboard')).toBeInTheDocument();
      expect(screen.getByText('Total Stock Lines')).toBeInTheDocument();
      expect(screen.getByText('Nominal Stock Levels')).toBeInTheDocument();
      expect(screen.getByText('Stock Required Alerts')).toBeInTheDocument();
      expect(screen.getByText('Equipment Tracked')).toBeInTheDocument();
      expect(screen.getByText('2026-10-22')).toBeInTheDocument();
    });

    it('renders the Items Requiring Replenishment quick list with below-par equipment stock items', async () => {
      const jsx = await DepartmentDashboard({
        params: Promise.resolve({ department: 'plant-inventory' }),
      });
      render(jsx);

      expect(screen.getByText('Items Requiring Replenishment')).toBeInTheDocument();
      expect(screen.getByText('Magnetite Superfine Medium (96% Fe3O4)')).toBeInTheDocument();
      expect(screen.getByText('MIBC Frother Reagent (IBC Bulk)')).toBeInTheDocument();
      expect(screen.getByText('Dense Medium Cyclone Vortex Finders')).toBeInTheDocument();
      expect(screen.getByText('Warman 10/8 Slurry Pump Impellers')).toBeInTheDocument();
    });

    it('renders the Stock Drawdown by Equipment summary cards for plant equipment', async () => {
      const jsx = await DepartmentDashboard({
        params: Promise.resolve({ department: 'plant-inventory' }),
      });
      render(jsx);

      expect(screen.getByText('Stock Drawdown by Equipment')).toBeInTheDocument();
      expect(screen.getAllByText('Primary DMC Module CR-101').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Secondary Sizing Screen SC-201').length).toBeGreaterThan(0);
      expect(screen.getAllByText('Tailings Thickener TH-501').length).toBeGreaterThan(0);
    });
  });

  describe('when department is availability-utilization', () => {
    it('directly renders ReportsPage configured for Availability & Utilization', async () => {
      const jsx = await DepartmentDashboard({
        params: Promise.resolve({ department: 'availability-utilization' }),
      });
      render(jsx);

      expect(screen.getByTestId('availability-utilization-reports-page')).toBeInTheDocument();
    });
  });
});
