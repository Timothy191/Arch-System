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
  deserializeEnvelope,
  isEnvelopeVersionSupported,
  serializeEnvelope,
} from '../src/serialization';

describe('serialization', () => {
  it('round-trips envelope', () => {
    const raw = serializeEnvelope({ a: 1 });
    const out = deserializeEnvelope<{ a: number }>(raw);
    expect(out.version).toBe(1);
    expect(out.value).toEqual({ a: 1 });
  });

  it('reads legacy v0 payload', () => {
    const out = deserializeEnvelope<{ a: number }>(JSON.stringify({ a: 2 }));
    expect(out.version).toBe(0);
    expect(out.value).toEqual({ a: 2 });
  });

  it('checks version support', () => {
    expect(isEnvelopeVersionSupported(1)).toBe(true);
    expect(isEnvelopeVersionSupported(0)).toBe(true);
    expect(isEnvelopeVersionSupported(99)).toBe(false);
  });
});
