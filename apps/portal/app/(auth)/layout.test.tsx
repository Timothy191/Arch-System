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

/* eslint-disable no-console */
import { render } from '@testing-library/react';
import AuthLayout from './layout';

describe('AuthLayout', () => {
  let originalConsoleError: typeof console.error;

  beforeAll(() => {
    originalConsoleError = console.error;
  });

  afterAll(() => {
    console.error = originalConsoleError;
  });

  it('renders children correctly', () => {
    const { getByText } = render(
      <AuthLayout>
        <div>Test Child</div>
      </AuthLayout>
    );
    expect(getByText('Test Child')).toBeInTheDocument();
  });

  it('applies container layout classes', () => {
    const { container } = render(
      <AuthLayout>
        <div>Test Child</div>
      </AuthLayout>
    );

    const outerContainer = container.firstChild;
    expect(outerContainer).toHaveClass('relative');
    expect(outerContainer).toHaveClass('min-h-[calc(100dvh-var(--app-chrome-offset,4rem))]');
    expect(outerContainer).toHaveClass('w-full');
    expect(outerContainer).toHaveClass('h-full');
    expect(outerContainer).toHaveClass('flex');
    expect(outerContainer).toHaveClass('overflow-hidden');
    expect(outerContainer?.querySelector('[data-auth-chrome]')).not.toBeNull();
  });

  it('unmounts cleanly without side effects', () => {
    const { unmount } = render(
      <AuthLayout>
        <div>Test Child</div>
      </AuthLayout>
    );
    expect(() => unmount()).not.toThrow();
  });
});
