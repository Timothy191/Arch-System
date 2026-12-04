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

import { DataTable, type DataTableColumn } from '@repo/ui/components/ui/data-table';
import { render, screen } from '@testing-library/react';

interface MachineItem {
  id: string;
  name: string;
  hours: number;
}

const testData: MachineItem[] = [
  { id: 'M-01', name: 'Excavator Alpha', hours: 1200 },
  { id: 'M-02', name: 'Haul Truck Beta', hours: 850 },
];

const testColumns: DataTableColumn<MachineItem>[] = [
  { key: 'id', header: 'Machine ID', sortable: true },
  { key: 'name', header: 'Name', sortable: true },
  { key: 'hours', header: 'Hours', align: 'right' },
];

describe('DataTable', () => {
  it('renders rows and column headers correctly', () => {
    render(<DataTable data={testData} columns={testColumns} keyExtractor={(item) => item.id} />);

    expect(screen.getByText('Machine ID')).toBeInTheDocument();
    expect(screen.getByText('Excavator Alpha')).toBeInTheDocument();
    expect(screen.getByText('Haul Truck Beta')).toBeInTheDocument();
  });

  it('renders empty message when no items exist', () => {
    render(
      <DataTable
        data={[]}
        columns={testColumns}
        keyExtractor={(item) => item.id}
        emptyState={<div>No machines available</div>}
      />
    );

    expect(screen.getByText('No machines available')).toBeInTheDocument();
  });
});
