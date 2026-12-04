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

/**
 * SkipLinks provides keyboard navigation shortcuts for accessibility.
 * Allows keyboard users to skip repetitive navigation and go directly to main content.
 *
 * WCAG 2.1 Success Criteria:
 * - 2.4.1 Bypass Blocks (Level A)
 * - 2.4.3 Focus Order (Level A)
 *
 * @see https://www.w3.org/WAI/WCAG21/Understanding/bypass-blocks.html
 */
export function SkipLinks() {
  return (
    <div className="sr-only focus-within:not-sr-only">
      <a
        href="#main-content"
        className="fixed top-0 left-0 z-skip-link rounded-br-lg bg-[var(--accent-blue)] px-4 py-2 font-medium text-white focus:not-sr-only focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)] focus:ring-offset-2"
      >
        Skip to main content
      </a>
      <a
        href="#navigation"
        className="fixed top-0 left-0 z-skip-link ml-48 rounded-br-lg bg-[var(--accent-blue)] px-4 py-2 font-medium text-white focus:not-sr-only focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)] focus:ring-offset-2"
      >
        Skip to navigation
      </a>
    </div>
  );
}
