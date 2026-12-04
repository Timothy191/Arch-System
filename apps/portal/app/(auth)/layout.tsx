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

import * as Sentry from '@sentry/nextjs';

// 4rem (pt-16) is the global header offset — subtract it so the auth area sizes
// against the space actually available, not the full viewport.
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <Sentry.ErrorBoundary fallback={<p>An error has occurred in the authentication view.</p>}>
      <div className="relative flex h-full min-h-[calc(100dvh-var(--app-chrome-offset,4rem))] w-full overflow-hidden">
        <span data-auth-chrome hidden />
        {children}
      </div>
    </Sentry.ErrorBoundary>
  );
}
