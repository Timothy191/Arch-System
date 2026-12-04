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

import { send, sendSafe } from '../src/raw';

describe('raw denylist', () => {
  const client = { sendCommand: jest.fn(async () => 'OK') } as unknown as Parameters<
    typeof send
  >[0];

  it('blocks KEYS by default', async () => {
    await expect(send(client, ['KEYS', '*'])).rejects.toThrow(/denied/i);
  });

  it('allows KEYS with allowDangerous', async () => {
    const r = await send(client, ['KEYS', '*'], { allowDangerous: true });
    expect(r).toBe('OK');
  });

  it('sendSafe returns null for blocked command', async () => {
    const r = await sendSafe(client, ['FLUSHALL']);
    expect(r).toBeNull();
  });
});
