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

import { cacheGet, cacheSet } from '@repo/redis/cache';
import { createServiceRoleClient } from '@repo/supabase/service-role';
import { type NextRequest, NextResponse } from 'next/server';

export async function GET(_req: NextRequest) {
  const startedAt = Date.now();
  const components: Record<string, string> = {
    postgres: 'skipped',
    redis: 'skipped',
  };

  try {
    const supabase = createServiceRoleClient();
    const { error: pgError } = await supabase.from('departments').select('id').limit(1);

    if (pgError) {
      components.postgres = `error: ${pgError.message}`;
    } else {
      components.postgres = 'ok';
    }
  } catch (error) {
    components.postgres = `error: ${error instanceof Error ? error.message : String(error)}`;
  }

  try {
    await cacheSet('health:warmup:v1', Date.now().toString(), 60);
    const _cached = await cacheGet<string>('health:warmup:v1');
    components.redis = 'ok';
  } catch (error) {
    components.redis = `error: ${error instanceof Error ? error.message : String(error)}`;
  }

  const degraded = Object.values(components).some((value) => value.startsWith('error'));
  const status = degraded ? 'degraded' : 'ok';

  return NextResponse.json(
    { status, latencyMs: Date.now() - startedAt, components },
    {
      status: degraded ? 503 : 200,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
        'X-Health-Status': status,
      },
    }
  );
}
