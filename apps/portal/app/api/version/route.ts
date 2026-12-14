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

import { logger } from '@repo/logger/server';
import { connection, NextResponse } from 'next/server';
import {
  APP_VERSION,
  BUILD_TIMESTAMP,
  GIT_BRANCH,
  GIT_COMMIT_FULL,
  GIT_COMMIT_SHA,
  RELEASE_NAME,
  SYSTEM_CODENAME,
} from '@/lib/version';

export async function GET() {
  try {
    await connection();
  } catch {
    // Unit tests invoke GET() outside Next.js request async storage
  }
  try {
    return NextResponse.json(
      {
        status: 'nominal',
        name: 'Arch-System Portal',
        version: APP_VERSION,
        branch: GIT_BRANCH,
        commit: GIT_COMMIT_SHA,
        commitFull: GIT_COMMIT_FULL,
        buildTimestamp: BUILD_TIMESTAMP,
        releaseName: RELEASE_NAME,
        systemCodename: SYSTEM_CODENAME,
        environment: process.env.NODE_ENV || 'development',
        nodeVersion: process.version,
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
          'X-App-Version': APP_VERSION,
        },
      }
    );
  } catch (err) {
    logger.error({ err }, 'Failed to serve version metadata');
    return NextResponse.json({ status: 'error' }, { status: 500 });
  }
}
