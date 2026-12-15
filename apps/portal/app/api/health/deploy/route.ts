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
import { runDeployHealthChecks } from '@/lib/observability/deploy-health';

export async function GET() {
  try {
    await connection();
  } catch {
    // Unit tests invoke GET() outside Next.js request async storage
  }
  try {
    const payload = await runDeployHealthChecks();
    const httpStatus = payload.status === 'ok' ? 200 : 503;

    return NextResponse.json(payload, {
      status: httpStatus,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      },
    });
  } catch (err) {
    logger.error({ err }, 'Deploy health check failed unexpectedly');
    return NextResponse.json(
      {
        status: 'fail',
        checks: { supabase: 'fail', redis: 'fail' },
        gitSha: 'unknown',
        builtAt: 'unknown',
      },
      {
        status: 503,
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
        },
      }
    );
  }
}
