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

import { computeBackoff, createPooledClient } from '../src/client-factory';

describe('client-factory', () => {
  it('connects and disconnects', async () => {
    const c = createPooledClient({ highWatermark: 50 });
    expect(c.config.highWatermark).toBe(50);
    await c.connect();
    expect(c.isConnected()).toBe(true);
    await c.disconnect();
    expect(c.isConnected()).toBe(false);
  });

  it('computes bounded backoff', () => {
    const b = computeBackoff(3, 100, 500);
    expect(b).toBeGreaterThanOrEqual(500);
    expect(b).toBeLessThanOrEqual(625);
  });
});
