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

import { getRedisClient } from '../src/client';
import { runPipeline } from '../src/pipeline';

jest.mock('../src/client', () => ({ getRedisClient: jest.fn() }));

describe('runPipeline', () => {
  it('chunks commands and executes via pipeline or sendSafe fallback', async () => {
    const sendCommand = jest.fn(async () => 'OK');
    (getRedisClient as jest.Mock).mockResolvedValue({ sendCommand });

    const res = await runPipeline(
      [
        ['SET', 'k1', 'v1'],
        ['SET', 'k2', 'v2'],
        ['UNLINK', 'k1'],
      ],
      { batchSize: 2 }
    );
    expect(res).toHaveLength(3);
  });

  it('returns empty array for empty commands', async () => {
    const res = await runPipeline([]);
    expect(res).toEqual([]);
  });
});
