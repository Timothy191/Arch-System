/** @jest-environment node */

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
import { Bucket } from '@upstash/blob';
import { getBlobBucket, uniquePath } from './blob';

jest.mock('server-only', () => ({}), { virtual: true });

describe('Upstash Blob client (lib/blob)', () => {
  const originalToken = process.env.UPSTASH_BLOB_TOKEN;

  beforeEach(() => {
    const syntheticBytes = Buffer.concat([
      Buffer.from([0x02, 0x00, 4, 0, 4, 4]),
      Buffer.from('test-test-aa'),
    ]);
    process.env.UPSTASH_BLOB_TOKEN = syntheticBytes.toString('base64url');
  });

  afterAll(() => {
    process.env.UPSTASH_BLOB_TOKEN = originalToken;
  });

  it('returns a singleton Bucket instance from env', () => {
    const first = getBlobBucket();
    const second = getBlobBucket();
    expect(first).toBeInstanceOf(Bucket);
    expect(second).toBe(first);
  });

  it('re-exports uniquePath helper for safe object keys', () => {
    const path = uniquePath`reports/${'shift-1.pdf'}`;
    expect(path).toMatch(/^reports\/shift-1-[A-Za-z0-9_-]+\.pdf$/);
  });
});
