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

import { render, screen } from '@testing-library/react';
import { SkipLinks } from '../SkipLinks';

describe('SkipLinks', () => {
  test('renders skip links for keyboard navigation', () => {
    render(<SkipLinks />);

    const mainContentLink = screen.getByText('Skip to main content');
    const navigationLink = screen.getByText('Skip to navigation');

    expect(mainContentLink).toBeInTheDocument();
    expect(navigationLink).toBeInTheDocument();
  });

  test('skip links have correct href attributes', () => {
    render(<SkipLinks />);

    const mainContentLink = screen.getByText('Skip to main content');
    const navigationLink = screen.getByText('Skip to navigation');

    expect(mainContentLink).toHaveAttribute('href', '#main-content');
    expect(navigationLink).toHaveAttribute('href', '#navigation');
  });

  test('skip links are visually hidden but focusable', () => {
    render(<SkipLinks />);

    const mainContentLink = screen.getByText('Skip to main content');

    // Check that the link has sr-only class (screen reader only)
    expect(mainContentLink.className).toContain('sr-only');
  });
});
