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

import { MetricCard } from '@repo/ui/components/ui/metric-card';
import { render, screen } from '@testing-library/react';

describe('MetricCard', () => {
  it('renders metric title and numeric value', () => {
    render(<MetricCard title="Total Production" value="12,450" unit="tonnes" />);
    expect(screen.getByText('Total Production')).toBeInTheDocument();
    expect(screen.getByText('12,450')).toBeInTheDocument();
    expect(screen.getByText('tonnes')).toBeInTheDocument();
  });

  it('renders positive change percentage with upward trend', () => {
    render(<MetricCard title="Drill Rate" value={142} change={5.2} changeLabel="vs last shift" />);
    expect(screen.getByText('5.2%')).toBeInTheDocument();
    expect(screen.getByText('vs last shift')).toBeInTheDocument();
  });
});
