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

import * as React from 'react';
import { cn } from '../lib/utils';

/**
 * Copyright line reproduced verbatim from docs/OWNERSHIP_NOTICE.md.
 */
export const OWNERSHIP_COPYRIGHT = "Copyright (c) 2025 Timothy Angelo O'Neil. All rights reserved.";

/**
 * Remaining paragraphs of the canonical ownership declaration. Keep in sync with
 * docs/OWNERSHIP_NOTICE.md, EULA.md, and LICENSE.
 */
export const OWNERSHIP_DECLARATION_PARAGRAPHS = [
  "This software and associated documentation files are the original work of Timothy Angelo O'Neil. Timothy Angelo O'Neil is the original creator and sole owner of this design and system.",
  "All patent rights associated with this work belong exclusively to Timothy Angelo O'Neil, independent of any corporate entity affiliation.",
  "THIS SOFTWARE AND ALL ASSOCIATED DOCUMENTATION ARE THE SOLE PROPERTY OF TIMOTHY ANGELO O'NEIL. UNAUTHORIZED USE, REPRODUCTION, MODIFICATION, DISTRIBUTION, OR PUBLIC DISPLAY IS STRICTLY PROHIBITED AND MAY RESULT IN LEGAL ACTION.",
] as const;

/**
 * The full canonical ownership declaration as a single string, for metadata,
 * machine-readable outputs, and tests.
 */
export const OWNERSHIP_DECLARATION = [
  OWNERSHIP_COPYRIGHT,
  ...OWNERSHIP_DECLARATION_PARAGRAPHS,
].join(' ');

export type OwnershipNoticeVariant = 'footer' | 'login' | 'page';

export interface OwnershipNoticeProps {
  variant?: OwnershipNoticeVariant;
  className?: string;
  /** Rendered as `data-testid` on the root element. */
  testId?: string;
}

const VARIANT_CLASS = {
  footer:
    'mt-1.5 space-y-0.5 border-black/10 border-t pt-1.5 text-[10px] text-[var(--text-secondary)] leading-[14px]',
  login: 'mx-auto max-w-2xl space-y-1 text-center text-[10px] text-zinc-500 leading-[15px]',
  page: 'mx-auto max-w-4xl space-y-2 text-[11px] text-[var(--text-muted)] leading-[16px]',
} as const;

/**
 * Canonical, non-dismissible ownership declaration. Reproduces the notice in
 * docs/OWNERSHIP_NOTICE.md §3 verbatim and must not be removed or obscured through
 * standard user interactions.
 */
export function OwnershipNotice({
  variant = 'page',
  className,
  testId = 'ownership-notice',
}: OwnershipNoticeProps): React.JSX.Element {
  return (
    <section
      aria-label="Ownership declaration"
      className={cn(VARIANT_CLASS[variant], className)}
      data-testid={testId}
    >
      <p className="font-semibold text-[var(--text-heading)]">{OWNERSHIP_COPYRIGHT}</p>
      {OWNERSHIP_DECLARATION_PARAGRAPHS.map((paragraph) => (
        <p key={paragraph.slice(0, 32)}>{paragraph}</p>
      ))}
    </section>
  );
}
