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

/** Leading characters that spreadsheet apps interpret as formulas (CSV injection). */
const CSV_FORMULA_PREFIX = /^[=+\-@\t\r]/;

/** Neutralizes CSV/formula injection and RFC-4180 quotes a single cell. */
export function sanitizeCsvCell(cellText: string): string {
  const sanitized = CSV_FORMULA_PREFIX.test(cellText) ? `'${cellText}` : cellText;
  return `"${sanitized.replace(/"/g, '""')}"`;
}
