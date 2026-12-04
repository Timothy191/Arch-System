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

import 'server-only';

import { Bucket, uniquePath } from '@upstash/blob';

let cachedBucket: Bucket | null = null;

/**
 * Returns the lazily initialized Upstash Blob bucket singleton (`UPSTASH_BLOB_TOKEN`).
 */
export function getBlobBucket(): Bucket {
  if (!cachedBucket) {
    cachedBucket = Bucket.fromEnv();
  }
  return cachedBucket;
}

export { uniquePath };
