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

import { auditBigKeys, auditHotKeys } from '../src/audit';
import { getRedisClient } from '../src/client';

jest.mock('../src/client', () => ({ getRedisClient: jest.fn() }));
jest.mock('../src/stats', () => ({
  collectRedisHealthDiagnostics: jest.fn(async () => ({ slowlogCount: 5 })),
}));

describe('audit', () => {
  it('finds big keys above threshold', async () => {
    const sendCommand = jest
      .fn()
      .mockResolvedValueOnce(['0', ['k1']])
      .mockResolvedValueOnce('string')
      .mockResolvedValueOnce(2048);
    (getRedisClient as jest.Mock).mockResolvedValue({ sendCommand });
    const res = await auditBigKeys({ sizeThresholdBytes: 1024 });
    expect(res).toEqual([{ key: 'k1', type: 'string', size: 2048 }]);
  });

  it('returns hot keys from diagnostics', async () => {
    const res = await auditHotKeys({ topN: 5 });
    expect(res[0]?.freq).toBe(5);
  });
});
