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

import {
  OWNERSHIP_COPYRIGHT,
  OWNERSHIP_DECLARATION,
  OwnershipNotice,
} from '@repo/ui/OwnershipNotice';
import { render, screen } from '@testing-library/react';

describe('OwnershipNotice', () => {
  it('reproduces the canonical ownership declaration verbatim', () => {
    render(<OwnershipNotice />);

    const notice = screen.getByTestId('ownership-notice');
    expect(notice).toHaveAttribute('aria-label', 'Ownership declaration');
    expect(notice).toHaveTextContent(OWNERSHIP_COPYRIGHT);
    expect(notice).toHaveTextContent(/original creator and sole owner of this design and system/);
    expect(notice).toHaveTextContent(/independent of any corporate entity affiliation/);
    expect(notice).toHaveTextContent(/UNAUTHORIZED USE, REPRODUCTION, MODIFICATION/);
  });

  it('keeps the copyright line in the shared declaration constant', () => {
    expect(OWNERSHIP_DECLARATION).toContain(OWNERSHIP_COPYRIGHT);
    expect(OWNERSHIP_DECLARATION).toContain("Timothy Angelo O'Neil");
  });

  it('uses a custom test id for the login placement', () => {
    render(<OwnershipNotice testId="login-ownership-notice" variant="login" />);
    expect(screen.getByTestId('login-ownership-notice')).toHaveTextContent(OWNERSHIP_COPYRIGHT);
  });
});
