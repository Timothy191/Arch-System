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

import { NextResponse } from 'next/server';

/**
 * This endpoint previously forwarded any anonymous request body to Vercel Blob
 * with public access. It had no authentication, MIME/size validation, or
 * server-generated filename and no in-repo consumers, so it is retired.
 *
 * If a file-upload capability is needed again, add it under an authenticated
 * route with a size/MIME allowlist, a server-generated key, and private access
 * with signed reads.
 */
export async function POST(): Promise<NextResponse> {
  return NextResponse.json(
    { success: false, error: 'This endpoint has been retired.', code: 'GONE' },
    { status: 410 }
  );
}
