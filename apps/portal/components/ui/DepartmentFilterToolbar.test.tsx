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

import { DepartmentFilterToolbar } from '@repo/ui/DepartmentFilterToolbar';
import { fireEvent, render, screen } from '@testing-library/react';

describe('DepartmentFilterToolbar', () => {
  it('renders search, shift selector, date inputs, and triggers callbacks', () => {
    const onSearchChange = jest.fn();
    const onShiftFilterChange = jest.fn();
    const onDateFromChange = jest.fn();
    const onDateToChange = jest.fn();
    const onExportCsv = jest.fn();

    render(
      <DepartmentFilterToolbar
        searchQuery=""
        onSearchChange={onSearchChange}
        searchPlaceholder="Search machines..."
        shiftFilter="ALL"
        onShiftFilterChange={onShiftFilterChange}
        dateFrom="2026-11-01"
        dateTo="2026-11-10"
        onDateFromChange={onDateFromChange}
        onDateToChange={onDateToChange}
        onExportCsv={onExportCsv}
        exportLabel="Download CSV"
      />
    );

    expect(screen.getByTestId('department-filter-toolbar')).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('department-filter-search'), {
      target: { value: 'EX-01' },
    });
    expect(onSearchChange).toHaveBeenCalledWith('EX-01');

    fireEvent.change(screen.getByTestId('department-filter-shift'), {
      target: { value: 'NIGHT' },
    });
    expect(onShiftFilterChange).toHaveBeenCalledWith('NIGHT');

    fireEvent.change(screen.getByTestId('department-filter-date-from'), {
      target: { value: '2026-11-02' },
    });
    expect(onDateFromChange).toHaveBeenCalledWith('2026-11-02');

    fireEvent.change(screen.getByTestId('department-filter-date-to'), {
      target: { value: '2026-11-09' },
    });
    expect(onDateToChange).toHaveBeenCalledWith('2026-11-09');

    fireEvent.click(screen.getByTestId('department-filter-export'));
    expect(onExportCsv).toHaveBeenCalledTimes(1);
  });
});
