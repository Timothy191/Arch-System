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

import { StatusBadge } from '@repo/ui/components/ui/status-badge';
import { render, screen } from '@testing-library/react';

describe('StatusBadge', () => {
  it('renders online status correctly with accessible role and label', () => {
    render(<StatusBadge status="online" />);
    const badge = screen.getByRole('status');
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveTextContent('Online');
    expect(badge).toHaveAttribute('aria-label', 'Status: Online');
  });

  it('renders custom label when provided', () => {
    render(<StatusBadge status="maintenance" label="Under Maintenance" />);
    const badge = screen.getByRole('status');
    expect(badge).toHaveTextContent('Under Maintenance');
  });

  it('renders critical alert status with correct visual classes', () => {
    render(<StatusBadge status="critical" />);
    const badge = screen.getByRole('status');
    expect(badge).toHaveTextContent('Critical');
  });
});
