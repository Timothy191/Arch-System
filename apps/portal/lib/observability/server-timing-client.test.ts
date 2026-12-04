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
  formatServerTimingSummary,
  parseServerTimingHeader,
} from '@/lib/observability/server-timing-client';

describe('server-timing-client', () => {
  it('parses single and multi-metric W3C Server-Timing headers', () => {
    const metrics = parseServerTimingHeader(
      'scada_probe;dur=1.42;desc="SCADA Status", total;dur=2.18;desc="Total Handler"'
    );

    expect(metrics).toEqual([
      { name: 'scada_probe', durationMs: 1.42, description: 'SCADA Status' },
      { name: 'total', durationMs: 2.18, description: 'Total Handler' },
    ]);
    expect(formatServerTimingSummary(metrics)).toBe('2.2ms');
  });

  it('falls back to the first timed metric when total is absent', () => {
    const metrics = parseServerTimingHeader('redis_ping;dur=0.84;desc="Redis L2"');
    expect(formatServerTimingSummary(metrics)).toBe('0.8ms');
  });

  it('returns empty array and null summary for missing or duration-less headers', () => {
    expect(parseServerTimingHeader(null)).toEqual([]);
    expect(parseServerTimingHeader('')).toEqual([]);
    expect(formatServerTimingSummary(parseServerTimingHeader('cache_hit;desc="L1"'))).toBeNull();
  });
});
