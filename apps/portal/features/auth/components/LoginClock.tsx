'use client';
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

import { Clock } from '@repo/ui/Clock';

export function LoginClock() {
  return (
    <Clock
      ariaLabel="Current time"
      className="font-medium font-mono text-[13px] text-zinc-700"
      format="time"
      testId="login-clock"
    />
  );
}

export function LoginFooterDate() {
  return (
    <Clock
      ariaLabel="Current date"
      className="font-medium text-[13px] text-zinc-600"
      format="date"
      testId="footer-date"
    />
  );
}
