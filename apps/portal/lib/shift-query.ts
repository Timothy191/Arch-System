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
 * Merges the active operational date/shift into a navigation href so historical
 * context survives Control Room tab switches. Existing query params are preserved.
 */
export function withShiftQuery(
  baseHref: string,
  dateParam: string | null | undefined,
  shiftParam: string | null | undefined
): string {
  if (!dateParam && !shiftParam) return baseHref;
  const [pathOnly, rawQuery] = baseHref.split('?');
  const params = new URLSearchParams(rawQuery ?? '');
  if (dateParam) params.set('date', dateParam);
  if (shiftParam === 'day' || shiftParam === 'night') params.set('shift', shiftParam);
  const query = params.toString();
  return query ? `${pathOnly}?${query}` : (pathOnly ?? baseHref);
}
