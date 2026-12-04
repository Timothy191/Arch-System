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

export interface SupabaseCookie {
  name: string;
  value: string;
}

export function normalizeSupabaseCookies<T extends SupabaseCookie>(all: T[]): T[] {
  const normalized = [...all];
  for (const cookie of all) {
    const match = cookie.name.match(/^__tb\d+_(sb-.*)$/);
    if (match?.[1] && !all.some((existing) => existing.name === match[1])) {
      normalized.push({ name: match[1], value: cookie.value } as T);
    }
  }
  return normalized;
}
