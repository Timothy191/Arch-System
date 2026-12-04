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

// packages/redis/src/serialization.ts
export const ENVELOPE_VERSION = 1 as const;

export interface Envelope<T> {
  v: number;
  d: T;
}

export function serializeEnvelope<T>(payload: T): string {
  return JSON.stringify({ v: ENVELOPE_VERSION, d: payload });
}

export function deserializeEnvelope<T>(raw: string): { version: number; value: T } {
  try {
    const parsed = JSON.parse(raw) as { v?: number; d?: unknown };
    if (typeof parsed?.v === 'number' && 'd' in (parsed ?? {})) {
      return { version: parsed.v, value: parsed.d as T };
    }
    return { version: 0, value: JSON.parse(raw) as T };
  } catch {
    return { version: 0, value: raw as unknown as T };
  }
}

export function isEnvelopeVersionSupported(version: number, known = ENVELOPE_VERSION): boolean {
  return version === 0 || version === known;
}
