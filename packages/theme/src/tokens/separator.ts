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
 * Separator standard tokens — the design-system contract behind
 * `@repo/ui/Separator` (`ArchSeparator`). Values are registered in
 * `packages/theme/tokens.json` under the `separator` group and emitted as
 * `--separator-*` custom properties by Style Dictionary.
 */
export const separatorTokens = {
  hairlineThickness: 'var(--separator-hairline-thickness)',
  goldThickness: 'var(--separator-gold-thickness)',
  gap: 'var(--separator-gap)',
  markSize: 'var(--separator-mark-size)',
  pipeSize: 'var(--separator-pipe-size)',
  glow: 'var(--separator-glow)',
} as const;

export type SeparatorTokens = typeof separatorTokens;
