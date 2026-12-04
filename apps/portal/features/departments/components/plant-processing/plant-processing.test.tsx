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

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PlantDelaysClient } from './PlantDelaysClient';
import { PlantHistoryDatabaseClient } from './PlantHistoryDatabaseClient';
import { PlantHourlySheetClient } from './PlantHourlySheetClient';
import {
  buildDefaultHourlyRows,
  buildInitialPlantDelays,
  type PlantHourlySheetRecord,
} from './types';

jest.mock('./actions', () => ({
  savePlantHourlySheetAction: jest.fn(async () => ({
    success: true,
    message: 'Saved 12 hourly rows for 2026-10-21 (DAY shift).',
    savedAt: '2026-10-21T12:00:00.000Z',
  })),
  logPlantDelayAction: jest.fn(async (input) => {
    const hasEnd = Boolean(input.endTime && input.endTime.trim().length > 0);
    return {
      success: true,
      isUpdate: Boolean(input.id),
      entry: {
        id: input.id || 'delay-test-999',
        date: input.date,
        shift: input.shift,
        circuit: input.circuit,
        category: input.category,
        impactType: input.impactType,
        startTime: input.startTime,
        endTime: input.endTime || '',
        durationMinutes: hasEnd ? input.durationMinutes || 20 : 0,
        reason: input.reason,
        correctiveAction: input.correctiveAction || 'Inspected circuit',
        loggedBy: 'Test Operator',
        status: hasEnd ? 'Resolved' : 'Active',
      },
      message: input.id
        ? `Updated delay on ${input.circuit} — End Time ${input.endTime} logged.`
        : 'Logged delay on primary crusher.',
    };
  }),
  quickAddPlantEquipmentAction: jest.fn(async (input) => ({
    success: true,
    equipmentName: input.name,
    message: `Added equipment "${input.name}" to Plant & Processing database.`,
  })),
}));

const sampleSheet: PlantHourlySheetRecord = {
  id: 'sheet-2026-10-21-day-DMS-MOD-1',
  date: '2026-10-21',
  shift: 'day',
  moduleId: 'DMS-MOD-1',
  operatorName: 'S. Mokoena',
  updatedAt: '2026-10-21T10:00:00.000Z',
  rows: buildDefaultHourlyRows('day'),
};

describe('Plant & Processing Workspace Components', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  describe('PlantHourlySheetClient (Telemetry Cards, Pulse Graph, Pie Chart & Excel Grid)', () => {
    it('should render the 6 telemetry and chart cards (ROM Scale, Product Yield, Product Ash, Running Density, Live Production Pulse Graph, Production Mix Pie Chart) and update when cells change', async () => {
      render(<PlantHourlySheetClient initialDate="2026-10-21" initialSheets={[sampleSheet]} />);

      // Verify all requested telemetry & visual cards render (including Mass Balance, ROM Quality, and Delay Panel under Production Mix)
      expect(screen.getByTestId('card-rom-scale')).toHaveTextContent(
        /ROM Scale \(t \/ Latest Hour\)/i
      );
      expect(screen.getByTestId('card-product-yield')).toHaveTextContent(
        /Product Yield \(% Recovery\)/i
      );
      expect(screen.getByTestId('card-product-ash')).toHaveTextContent(/Product Ash \(% ADB\)/i);
      expect(screen.getByTestId('card-running-density')).toHaveTextContent(/Running Density/i);
      expect(screen.getByTestId('card-mass-balance')).toHaveTextContent(
        /Mass Balance \(Feed vs Split\)/i
      );
      expect(screen.getByTestId('card-rom-quality')).toHaveTextContent(
        /ROM Quality \(Feed Grade\)/i
      );
      expect(screen.getByTestId('card-live-production-pulse')).toHaveTextContent(
        /Live Production Pulse Graph — Current Throughput \(t\/h\)/i
      );
      expect(screen.getByTestId('card-live-production-pulse')).toHaveTextContent(/vs Prior Shift/i);
      expect(
        screen.getByRole('img', {
          name: /Live Production Pulse Graph showing hourly throughput in tonnes per hour/i,
        })
      ).toBeInTheDocument();
      expect(screen.queryByText(/Live DMS & Belt Scale SSoT/i)).not.toBeInTheDocument();
      expect(screen.getByTestId('card-production-mix')).toHaveTextContent(
        /Production Mix — Product, Discard & Recovery/i
      );
      expect(screen.getByTestId('card-plant-delays-under-mix')).toHaveTextContent(
        /Plant Delays — Active Shift Downtime/i
      );
      expect(screen.getByRole('img', { name: /Production Mix Pie Chart/i })).toBeInTheDocument();

      // Verify Control Room style 12-Hour Matrix Grid renders without Excel formula bar or old toolbar
      expect(
        screen.getByRole('table', { name: /Plant and Processing Hourly Input Sheet/i })
      ).toBeInTheDocument();
      expect(screen.queryByLabelText('Active Cell Reference')).not.toBeInTheDocument();
      expect(screen.queryByText(/Auto-calc Discard/i)).not.toBeInTheDocument();
      expect(screen.getByText('Plant Stream / Metric')).toBeInTheDocument();
      expect(screen.queryByTestId('stream-row-source')).not.toBeInTheDocument();
      expect(screen.getByText('ROM Scale')).toBeInTheDocument();
      expect(screen.getByText('Plant Feed')).toBeInTheDocument();
      expect(screen.getByText('Cyclone Feed')).toBeInTheDocument();
      expect(screen.getByText('New Product Scale')).toBeInTheDocument();
      expect(screen.getByText('05:00 - 06:00')).toBeInTheDocument();
      expect(screen.getByText('06:00 - 07:00')).toBeInTheDocument();
      expect(screen.getByText('06:00-07:00')).toBeInTheDocument();
      expect(screen.getByText('16:00 - 17:00')).toBeInTheDocument();

      // Verify initial auto-calculated variance block between 06:00 (420) and 07:00 (445) -> +25
      const romVarSlot1 = screen.getByTestId('variance-romFeedTonnes-1');
      expect(romVarSlot1).toHaveTextContent('+25');

      // Verify redesigned Circuit & Unit column material dropdowns include 4#Lower, 2#Lower, 2#Upper, 5#Seam
      const romMaterialSelect = screen.getByTestId(
        'material-select-romFeedTonnes'
      ) as HTMLSelectElement;
      expect(romMaterialSelect.value).toBe('Seam 2 Lower');
      const romOptionValues = Array.from(romMaterialSelect.options).map((opt) => opt.value);
      expect(romOptionValues).toEqual(
        expect.arrayContaining(['4#Lower', '2#Lower', '2#Upper', '5#Seam'])
      );
      fireEvent.change(romMaterialSelect, { target: { value: '4#Lower' } });
      expect(romMaterialSelect.value).toBe('4#Lower');

      const headerMaterialSelect = screen.getByLabelText(
        'Circuit & Unit Material'
      ) as HTMLSelectElement;
      const headerOptionValues = Array.from(headerMaterialSelect.options).map((opt) => opt.value);
      expect(headerOptionValues).toEqual(
        expect.arrayContaining(['4#Lower', '2#Lower', '2#Upper', '5#Seam'])
      );
      fireEvent.change(headerMaterialSelect, { target: { value: '5#Seam' } });
      expect(romMaterialSelect.value).toBe('5#Seam');

      const row1RomInput = screen.getByLabelText('Row 1 ROM Feed') as HTMLInputElement;
      const row1CleanInput = screen.getByLabelText('Row 1 Clean Coal') as HTMLInputElement;
      const row1DiscardInput = screen.getByLabelText('Row 1 Discard') as HTMLInputElement;
      const row1AshInput = screen.getByLabelText('Row 1 Product Ash') as HTMLInputElement;

      fireEvent.change(row1RomInput, { target: { value: '500' } });
      fireEvent.change(row1CleanInput, { target: { value: '450' } });
      fireEvent.change(row1AshInput, { target: { value: '13.5' } });

      expect(row1DiscardInput.value).toBe('50');
      expect(row1AshInput.value).toBe('13.5');
      // After changing 06:00 ROM Feed to 500, variance (06:00-07:00) auto-calculates 445 - 500 = -55
      expect(romVarSlot1).toHaveTextContent('-55');

      // Test stepper button (+5 t/hr on ROM Feed -> 505, variance becomes 445 - 505 = -60)
      fireEvent.click(screen.getByRole('button', { name: 'Increase Row 1 ROM Feed' }));
      expect(row1RomInput.value).toBe('505');
      expect(romVarSlot1).toHaveTextContent('-60');

      const saveBtn = screen.getByTestId('save-plant-hourly-sheet');
      fireEvent.click(saveBtn);

      await waitFor(() => {
        expect(screen.getByRole('status')).toHaveTextContent(/Saved 12 hourly rows/i);
      });
    }, 15000);

    it('should switch to Night Shift (18:00-06:00) hourly slots when Night Shift is selected', () => {
      render(<PlantHourlySheetClient initialDate="2026-10-21" initialSheets={[sampleSheet]} />);

      fireEvent.click(screen.getByRole('button', { name: /Night Shift \(18:00–06:00\)/i }));
      expect(screen.getByText('18:00 - 19:00')).toBeInTheDocument();
      expect(screen.getByText('05:00 - 06:00')).toBeInTheDocument();
    });

    it('should separate Dashboard mode (/plant-processing) and Hourly Sheet mode (/plant-processing/hourly-sheet)', () => {
      const { unmount } = render(
        <PlantHourlySheetClient
          initialDate="2026-10-21"
          initialSheets={[sampleSheet]}
          mode="dashboard"
        />
      );
      expect(screen.getByTestId('card-rom-scale')).toBeInTheDocument();
      expect(screen.getByTestId('card-live-production-pulse')).toBeInTheDocument();

      // Verify golden branding border classes on header toolbar, pills, badges, and pulse graph container
      const hourlySheetLink = screen.getByRole('link', { name: /^Hourly Sheet$/i });
      const logDelayLink = screen.getByRole('link', { name: /^Log Delay$/i });
      const exportCsvBtn = screen.getByRole('button', { name: /^Export CSV$/i });
      expect(hourlySheetLink).toHaveClass('gold-steel-border', 'gold-steel-border-slim');
      expect(logDelayLink).toHaveClass('gold-steel-border', 'gold-steel-border-slim');
      expect(exportCsvBtn).toHaveClass('gold-steel-border', 'gold-steel-border-slim');
      expect(hourlySheetLink.parentElement).toHaveClass(
        'gold-steel-border',
        'gold-steel-border-slim'
      );

      const priorShiftBadge = screen.getByText(/vs Prior Shift/i, { selector: 'span' });
      expect(priorShiftBadge).toHaveClass('gold-steel-border', 'gold-steel-border-slim');
      expect(priorShiftBadge.parentElement).toHaveClass('-mt-1', 'self-start');

      expect(
        screen.queryByRole('table', { name: /Plant and Processing Hourly Input Sheet/i })
      ).not.toBeInTheDocument();
      unmount();

      render(
        <PlantHourlySheetClient
          initialDate="2026-10-21"
          initialSheets={[sampleSheet]}
          mode="sheet"
        />
      );
      expect(
        screen.getByRole('table', { name: /Plant and Processing Hourly Input Sheet/i })
      ).toBeInTheDocument();
      expect(screen.queryByTestId('card-rom-scale')).not.toBeInTheDocument();
    });
  });

  describe('PlantDelaysClient (Delays Tab)', () => {
    it('should render initial plant delays and book in a new active delay without requiring an End Time', async () => {
      const initialDelays = buildInitialPlantDelays('2026-10-21');
      render(<PlantDelaysClient initialDate="2026-10-21" initialDelays={initialDelays} />);

      expect(
        screen.getByRole('heading', { name: /Plant & Processing Delays/i })
      ).toBeInTheDocument();
      expect(screen.getByLabelText(/Booked In Time \(Time Occurred\)/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/End Time/i)).not.toBeRequired();
      expect(
        screen.getByText(/Oversize slab bridged across primary jaw crusher/i)
      ).toBeInTheDocument();

      const causeTextarea = screen.getByPlaceholderText(
        /Oversize ROM rock bridged primary jaw crusher/i
      );
      expect(causeTextarea).toHaveClass('gold-steel-border', 'gold-steel-border-slim');

      // Verify Golden Bordering across all 20 /plant-processing/delays feedback elements
      expect(screen.getByText(/Plant & Processing Downtime & Delay Log/i)).toHaveClass(
        'gold-steel-border',
        'gold-steel-border-slim'
      );
      expect(screen.getByRole('link', { name: /Hourly Input Sheet/i })).toHaveClass(
        'gold-steel-border',
        'gold-steel-border-slim'
      );
      expect(screen.getByRole('button', { name: /Export Delays CSV/i })).toHaveClass(
        'gold-steel-border',
        'gold-steel-border-slim'
      );
      expect(screen.getByText('Logged Delay Events').parentElement).toHaveClass(
        'gold-steel-border',
        'gold-steel-border-slim'
      );
      expect(screen.getByText('Cumulative Downtime').parentElement).toHaveClass(
        'gold-steel-border',
        'gold-steel-border-slim'
      );
      expect(screen.getByText('Plant Circuit Availability').parentElement).toHaveClass(
        'gold-steel-border',
        'gold-steel-border-slim'
      );
      expect(screen.getByText('Primary Bottleneck Circuit').parentElement).toHaveClass(
        'gold-steel-border',
        'gold-steel-border-slim'
      );
      expect(screen.getByRole('form', { name: /Log Plant and Processing Delay/i })).toHaveClass(
        'gold-steel-border',
        'gold-steel-border-slim'
      );
      expect(
        screen.getByRole('heading', { name: /Plant & Processing Delay Database/i }).parentElement
          ?.parentElement
      ).toHaveClass('gold-steel-border', 'gold-steel-border-slim');
      expect(screen.getByLabelText('Operational Date')).toHaveClass(
        'gold-steel-border',
        'gold-steel-border-slim'
      );
      expect(screen.getByLabelText('Shift')).toHaveClass(
        'gold-steel-border',
        'gold-steel-border-slim'
      );
      expect(screen.getByLabelText('Plant Circuit / Equipment Section')).toHaveClass(
        'gold-steel-border',
        'gold-steel-border-slim'
      );
      expect(screen.getByTestId('quick-add-equipment-btn')).toHaveClass(
        'gold-steel-border',
        'gold-steel-border-slim'
      );
      expect(screen.getByLabelText('Delay Category')).toHaveClass(
        'gold-steel-border',
        'gold-steel-border-slim'
      );
      expect(screen.getByTestId('quick-add-category-btn')).toHaveClass(
        'gold-steel-border',
        'gold-steel-border-slim'
      );
      expect(screen.getByLabelText('Operational Impact')).toHaveClass(
        'gold-steel-border',
        'gold-steel-border-slim'
      );
      expect(screen.getByTestId('quick-add-impact-btn')).toHaveClass(
        'gold-steel-border',
        'gold-steel-border-slim'
      );
      expect(screen.getByLabelText(/Booked In Time \(Time Occurred\)/i)).toHaveClass(
        'gold-steel-border',
        'gold-steel-border-slim'
      );
      expect(screen.getByLabelText(/End Time/i)).toHaveClass(
        'gold-steel-border',
        'gold-steel-border-slim'
      );

      fireEvent.change(causeTextarea, {
        target: { value: 'Magnetite medium pump seal flush interruption' },
      });

      fireEvent.click(screen.getByTestId('submit-plant-delay-btn'));

      await waitFor(() => {
        expect(
          screen.getByText('Magnetite medium pump seal flush interruption')
        ).toBeInTheDocument();
      });
    });

    it('should allow quick-adding Equipment (+), Delay Category (+), and Operational Impact (+)', async () => {
      const initialDelays = buildInitialPlantDelays('2026-10-21');
      render(<PlantDelaysClient initialDate="2026-10-21" initialDelays={initialDelays} />);

      // 1. Quick add Equipment (adds to database)
      fireEvent.click(screen.getByTestId('quick-add-equipment-btn'));
      fireEvent.change(screen.getByLabelText('New Equipment Name'), {
        target: { value: 'Tertiary Cone Crusher (CR-103)' },
      });
      fireEvent.click(screen.getByTestId('confirm-add-equipment-btn'));

      await waitFor(() => {
        expect(
          (screen.getByLabelText('Plant Circuit / Equipment Section') as HTMLSelectElement).value
        ).toBe('Tertiary Cone Crusher (CR-103)');
      });

      // 2. Quick add Delay Category
      fireEvent.click(screen.getByTestId('quick-add-category-btn'));
      fireEvent.change(screen.getByLabelText('New Delay Category'), {
        target: { value: 'Magnetite Medium Loss' },
      });
      fireEvent.click(screen.getByTestId('confirm-add-category-btn'));
      expect((screen.getByLabelText('Delay Category') as HTMLSelectElement).value).toBe(
        'Magnetite Medium Loss'
      );

      // 3. Quick add Operational Impact
      fireEvent.click(screen.getByTestId('quick-add-impact-btn'));
      fireEvent.change(screen.getByLabelText('New Operational Impact'), {
        target: { value: 'Yield Recovery Drop' },
      });
      fireEvent.click(screen.getByTestId('confirm-add-impact-btn'));
      expect((screen.getByLabelText('Operational Impact') as HTMLSelectElement).value).toBe(
        'Yield Recovery Drop'
      );
    });

    it('should allow selecting a booked-in delay from the database list to pull its details into the form and log End Time', async () => {
      const initialDelays = buildInitialPlantDelays('2026-10-21');
      render(<PlantDelaysClient initialDate="2026-10-21" initialDelays={initialDelays} />);

      // Select the open delay (delay-pp-104 has no endTime)
      fireEvent.click(screen.getByTestId('select-delay-delay-pp-104'));

      expect(
        (screen.getByLabelText('Plant Circuit / Equipment Section') as HTMLSelectElement).value
      ).toBe('Tailings Thickener & Press (TH-501)');
      expect(
        (screen.getByLabelText(/Booked In Time \(Time Occurred\)/i) as HTMLInputElement).value
      ).toBe('09:40');
      expect((screen.getByLabelText(/End Time/i) as HTMLInputElement).value).toBe('');

      // Enter End Time and submit update
      fireEvent.change(screen.getByLabelText(/End Time/i), {
        target: { value: '10:05' },
      });
      fireEvent.click(screen.getByTestId('submit-plant-delay-btn'));

      await waitFor(() => {
        expect(screen.getByRole('status')).toHaveTextContent(
          /Updated delay on Tailings Thickener & Press \(TH-501\) — End Time 10:05 logged/i
        );
      });
    });

    it('should open the Log End Time popup with a simple input when clicking "Log End Time" and save on confirmation', async () => {
      const initialDelays = buildInitialPlantDelays('2026-10-21');
      render(<PlantDelaysClient initialDate="2026-10-21" initialDelays={initialDelays} />);

      fireEvent.click(screen.getByTestId('select-delay-delay-pp-104'));

      expect(screen.getByTestId('log-end-time-popup')).toBeInTheDocument();
      const popupInput = screen.getByTestId('popup-end-time-input') as HTMLInputElement;
      expect(popupInput.value).toBe('');

      fireEvent.change(popupInput, { target: { value: '10:12' } });
      fireEvent.click(screen.getByTestId('confirm-popup-end-time-btn'));

      await waitFor(() => {
        expect(screen.queryByTestId('log-end-time-popup')).not.toBeInTheDocument();
        expect(screen.getByRole('status')).toHaveTextContent(
          /Updated delay on Tailings Thickener & Press \(TH-501\) — End Time 10:12 logged/i
        );
      });
    });
  });

  describe('PlantHistoryDatabaseClient (History Reports Database)', () => {
    it('should switch between Monthly Reports, Daily Reports, and Hourly Reports database tables', () => {
      const initialDelays = buildInitialPlantDelays('2026-10-21');
      render(
        <PlantHistoryDatabaseClient
          initialDate="2026-10-21"
          initialSheets={[sampleSheet]}
          initialDelays={initialDelays}
        />
      );

      // Default is Daily Reports
      expect(
        screen.getByRole('table', { name: /Daily Plant Reports Database/i })
      ).toBeInTheDocument();

      // Switch to Monthly Reports
      fireEvent.click(screen.getByRole('tab', { name: /Monthly Reports/i }));
      expect(
        screen.getByRole('table', { name: /Monthly Plant Reports Database/i })
      ).toBeInTheDocument();
      expect(screen.getByText(/October 2026/i)).toBeInTheDocument();

      // Switch to Hourly Reports
      fireEvent.click(screen.getByRole('tab', { name: /Hourly Reports/i }));
      expect(
        screen.getByRole('table', { name: /Hourly Plant Reports Database/i })
      ).toBeInTheDocument();
      expect(screen.getByText('06:00 - 07:00')).toBeInTheDocument();

      // Verify shared DepartmentFilterToolbar is rendered and filters records
      expect(screen.getByTestId('department-filter-toolbar')).toBeInTheDocument();
      const searchInput = screen.getByLabelText('Search logged database records');
      fireEvent.change(searchInput, { target: { value: '06:00' } });
      expect(screen.getByText('06:00 - 07:00')).toBeInTheDocument();
    });
  });
});
