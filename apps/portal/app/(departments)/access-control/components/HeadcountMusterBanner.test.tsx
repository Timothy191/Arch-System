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
import { HeadcountMusterBanner } from './HeadcountMusterBanner';

describe('HeadcountMusterBanner', () => {
  it('renders the on-site total and all four sequential headcount stats', () => {
    render(
      <HeadcountMusterBanner
        totalSouls={18}
        employeesCount={12}
        contractorsCount={4}
        visitorsCount={2}
        vehiclesCount={9}
      />
    );

    expect(screen.getByText('18')).toBeInTheDocument();
    expect(screen.getByText(/Souls On-Site/i)).toBeInTheDocument();
    expect(screen.getByTestId('muster-stat-carousel')).toBeInTheDocument();

    for (const key of ['personnel', 'contractors', 'visitors', 'fleet']) {
      expect(screen.getByTestId(`muster-slide-${key}`)).toBeInTheDocument();
    }
    expect(screen.getByLabelText('Pause headcount carousel')).toBeInTheDocument();
  });

  it('renders without the macOS window title-bar chrome', () => {
    const { container } = render(<HeadcountMusterBanner />);
    expect(container.querySelector('[class*="--mac-close"]')).toBeNull();
  });
});
