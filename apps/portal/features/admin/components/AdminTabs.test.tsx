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
import { AdminTabs } from './AdminTabs';

describe('AdminTabs', () => {
  it('renders tab children and mobile tab list without the redundant Console desktop banner', () => {
    const onValueChange = jest.fn();

    render(
      <AdminTabs value="departments" onValueChange={onValueChange}>
        <div data-testid="admin-tab-body">Departments Panel Body</div>
      </AdminTabs>
    );

    expect(screen.getByTestId('admin-tab-body')).toBeInTheDocument();
    expect(screen.queryByText(/Console ·/i)).not.toBeInTheDocument();
    expect(screen.queryByText('Operational divisions & cost centers')).not.toBeInTheDocument();
    expect(screen.getByRole('tablist')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Departments/i })).toHaveAttribute(
      'aria-selected',
      'true'
    );
  });
});
