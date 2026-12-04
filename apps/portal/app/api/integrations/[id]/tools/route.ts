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

/**
 * @swagger
 * /api/integrations/{id}/tools:
 *   post:
 *     summary: Refresh MCP tool discovery
 *     description: Admin-only. Re-runs tools/list against the connector and persists the result into the installation tool cache.
 *     tags:
 *       - Integrations
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *     responses:
 *       200:
 *         description: Discovered tools
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden (non-admin)
 *       409:
 *         description: Installation disabled
 *       502:
 *         description: MCP server unreachable
 */

import { integrationIdParamSchema } from '@repo/contract/schemas/integration.schema';
import { getAuthenticatedEmployee } from '@repo/supabase';
import { type NextRequest, NextResponse } from 'next/server';
import { applyCors } from '@/lib/api/cors';
import { withRateLimit } from '@/lib/api/rate-limit-middleware';
import { isAppError } from '@/lib/errors/error-classes';
import { logError } from '@/lib/errors/error-logger';
import { refreshTools } from '@/lib/integrations/service';

async function handleRefresh(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const principal = await getAuthenticatedEmployee();
  if (!principal)
    return NextResponse.json(
      { success: false, error: { message: 'Unauthorized', code: 'API_ERROR' } },
      { status: 401 }
    );
  if (principal.employee?.role !== 'admin') {
    return NextResponse.json(
      { success: false, error: { message: 'Admin access required', code: 'API_ERROR' } },
      { status: 403 }
    );
  }

  const rawParams = await params;
  const parsedId = integrationIdParamSchema.safeParse(rawParams);
  if (!parsedId.success) {
    return NextResponse.json(
      { success: false, error: { message: 'Invalid integration ID', code: 'VALIDATION_ERROR' } },
      { status: 400 }
    );
  }
  const tools = await refreshTools(parsedId.data.id);
  return NextResponse.json({ tools });
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const response = await withRateLimit(request, () => handleRefresh(request, context));
    return applyCors(request, response);
  } catch (error) {
    await logError(error, { context: 'integrations_tools_route' });
    const status = isAppError(error)
      ? error.statusCode
      : error instanceof Error && error.message.includes('disabled')
        ? 409
        : 502;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Tool discovery failed' },
      { status }
    );
  }
}
