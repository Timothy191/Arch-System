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

import { embedDashboardSchema } from '@repo/contract';
import { createServerSupabaseClient, getUserSafely } from '@repo/supabase/server';
import { type NextRequest, NextResponse } from 'next/server';
import { applyCors } from '@/lib/api/cors';
import { withRateLimit } from '@/lib/api/rate-limit-middleware';
import { getMetabaseEmbedUrl } from '@/lib/metabase/token';

export async function OPTIONS(request: NextRequest): Promise<NextResponse> {
  return applyCors(request, new NextResponse(null, { status: 204 }));
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  return withRateLimit(request, async () => {
    // 1. Authenticate user session
    const supabase = await createServerSupabaseClient();
    const user = await getUserSafely(supabase);
    if (!user) {
      return applyCors(
        request,
        NextResponse.json(
          { success: false, error: 'Unauthorized access', code: 'UNAUTHORIZED' },
          { status: 401 }
        )
      );
    }

    // 2. Extract query parameters
    const searchParams = request.nextUrl.searchParams;
    const dashboardIdStr = searchParams.get('dashboardId');
    const departmentIdStr = searchParams.get('departmentId');

    // 3. Contract Validation
    const parsed = embedDashboardSchema.safeParse({
      dashboardId: dashboardIdStr,
      departmentId: departmentIdStr || undefined,
    });

    if (!parsed.success) {
      return applyCors(
        request,
        NextResponse.json(
          {
            success: false,
            error: 'Missing dashboardId parameter',
            details: parsed.error.issues,
            code: 'BAD_REQUEST',
          },
          { status: 400 }
        )
      );
    }

    // 4. Generate signed token and iframe URL
    const iframeUrl = getMetabaseEmbedUrl(parsed.data.dashboardId, parsed.data.departmentId);

    const response = NextResponse.json({
      success: true,
      iframeUrl,
      expiresInSeconds: 600,
    });

    // Enforce origin allowlist CORS headers instead of wildcard '*'
    return applyCors(request, response);
  });
}
