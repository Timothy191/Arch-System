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

import { withShiftQuery } from './shift-query';

describe('withShiftQuery', () => {
  it('returns the base href untouched when no date or shift is active', () => {
    expect(withShiftQuery('/control-room/hourly-loads', null, null)).toBe(
      '/control-room/hourly-loads'
    );
    expect(withShiftQuery('/control-room/hourly-loads', undefined, '')).toBe(
      '/control-room/hourly-loads'
    );
  });

  it('appends an active date parameter', () => {
    expect(withShiftQuery('/control-room/hourly-loads', '2026-12-06', null)).toBe(
      '/control-room/hourly-loads?date=2026-12-06'
    );
  });

  it('appends a valid day/night shift parameter', () => {
    expect(withShiftQuery('/control-room/hourly-loads', null, 'night')).toBe(
      '/control-room/hourly-loads?shift=night'
    );
    expect(withShiftQuery('/control-room/hourly-loads', null, 'day')).toBe(
      '/control-room/hourly-loads?shift=day'
    );
  });

  it('preserves existing query params such as a tab selector', () => {
    expect(
      withShiftQuery('/control-room/shift-compilation?tab=closeout', '2026-12-06', 'night')
    ).toBe('/control-room/shift-compilation?tab=closeout&date=2026-12-06&shift=night');
  });

  it('ignores an invalid shift value but still merges the date', () => {
    expect(withShiftQuery('/control-room/hourly-loads', '2026-12-06', 'afternoon')).toBe(
      '/control-room/hourly-loads?date=2026-12-06'
    );
    expect(withShiftQuery('/control-room/hourly-loads', null, 'afternoon')).toBe(
      '/control-room/hourly-loads'
    );
  });
});
