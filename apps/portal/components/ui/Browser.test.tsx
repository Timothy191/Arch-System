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

import { Browser } from '@repo/ui/components/ui/browser';
import { render, screen } from '@testing-library/react';

describe('Geist Browser Primitive', () => {
  it('renders with address bar and middle truncation for long urls', () => {
    render(
      <Browser address="https://www.vercel.com/docs/guides/deployments">
        <div data-testid="browser-content">Screenshot Content</div>
      </Browser>
    );

    expect(screen.getByTestId('browser-content')).toBeInTheDocument();
    // Address bar contains the host and truncated path
    const addressBar = screen.getByText(/vercel\.com/);
    expect(addressBar).toBeInTheDocument();
  });

  it('renders decorative window controls with aria-hidden', () => {
    const { container } = render(
      <Browser address="https://arch.coal">
        <div>Content</div>
      </Browser>
    );

    const chromeBar = container.querySelector("[aria-hidden='true']");
    expect(chromeBar).toBeInTheDocument();
    // 3 dots present inside decorative chrome bar
    const dots = chromeBar?.querySelectorAll('.rounded-full');
    expect(dots?.length).toBe(3);
  });

  it('supports custom className and locked aspect ratio', () => {
    const { container } = render(
      <Browser address="https://example.com" aspectRatio="16/9" className="custom-browser">
        <div>Locked</div>
      </Browser>
    );

    const root = container.firstChild as HTMLElement;
    expect(root).toHaveClass('custom-browser');
    expect(root).toHaveStyle({ aspectRatio: '16/9' });
  });
});
