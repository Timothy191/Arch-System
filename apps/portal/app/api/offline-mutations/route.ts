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
 * /api/offline-mutations:
 *   post:
 *     summary: Replay an authenticated employee's offline SMR mutations
 *     tags:
 *       - Offline Operations
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [clientHlc, mutations]
 *             properties:
 *               clientHlc:
 *                 type: object
 *                 required: [wall, counter, node]
 *                 properties:
 *                   wall: { type: integer, minimum: 0 }
 *                   counter: { type: integer, minimum: 0, maximum: 2147483647 }
 *                   node: { type: string, minLength: 1, maxLength: 128 }
 *               mutations:
 *                 type: array
 *                 minItems: 1
 *                 maxItems: 500
 *                 items:
 *                   type: object
 *                   required: [id, hlc, entity, entityId, op, payload]
 *                   properties:
 *                     id: { type: string, format: uuid }
 *                     entity: { type: string, enum: [smr] }
 *                     entityId: { type: string, minLength: 1, maxLength: 128 }
 *                     op: { type: string, enum: [smr.update] }
 *                     payload:
 *                       type: object
 *                       required: [meterId, reading, readingAt, deviceId]
 *                       properties:
 *                         meterId: { type: string, minLength: 1, maxLength: 128 }
 *                         reading: { type: number, minimum: 0 }
 *                         readingAt: { type: string, format: date-time }
 *                         deviceId: { type: string, minLength: 1, maxLength: 128 }
 *     responses:
 *       200:
 *         description: Mutations accepted and persisted atomically
 *       400:
 *         description: Malformed or invalid mutation batch
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Employee or department is not authorized
 *       413:
 *         description: Request body exceeds the size limit
 *       500:
 *         description: Mutation persistence failed
 */

import { offlineMutationBatchSchema } from '@repo/contract';
import { getAuthenticatedEmployee } from '@repo/supabase';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { NextResponse } from 'next/server';
import { CACHE_TAGS } from '@/lib/cache-tags';
import { logError } from '@/lib/errors/error-logger';
import { revalidateTagInRouteHandler } from '@/lib/server-cache';

const MAX_BODY_BYTES = 1024 * 1024;

export async function POST(req: Request): Promise<NextResponse> {
  const contentLength = Number(req.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return NextResponse.json(
      { success: false, error: { message: 'Request body too large', code: 'API_ERROR' } },
      { status: 413 }
    );
  }

  try {
    const supabase = await createServerSupabaseClient();
    const principal = await getAuthenticatedEmployee(supabase);

    if (!principal) {
      return NextResponse.json(
        { success: false, error: { message: 'Unauthorized', code: 'API_ERROR' } },
        { status: 401 }
      );
    }
    if (!principal.employee?.department_id) {
      return NextResponse.json(
        { success: false, error: { message: 'Employee department not found', code: 'API_ERROR' } },
        { status: 403 }
      );
    }
    if (principal.employee.role === 'viewer') {
      return NextResponse.json(
        { success: false, error: { message: 'Insufficient permissions', code: 'API_ERROR' } },
        { status: 403 }
      );
    }

    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
      return NextResponse.json(
        { success: false, error: { message: 'Request body too large', code: 'API_ERROR' } },
        { status: 413 }
      );
    }

    let body: unknown;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { success: false, error: { message: 'Malformed JSON', code: 'API_ERROR' } },
        { status: 400 }
      );
    }

    const parsed = offlineMutationBatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: { message: 'Invalid offline mutation batch', code: 'API_ERROR' } },
        { status: 400 }
      );
    }

    const { data, error } = await supabase.rpc('apply_offline_mutations', {
      p_tenant: principal.employee.department_id,
      p_mutations: parsed.data.mutations,
    });

    if (error?.code === '42501') {
      return NextResponse.json(
        { success: false, error: { message: 'Department access denied', code: 'API_ERROR' } },
        { status: 403 }
      );
    }
    if (error?.code === '22023' || error?.code === '22P02') {
      return NextResponse.json(
        { success: false, error: { message: 'Invalid offline mutation batch', code: 'API_ERROR' } },
        { status: 400 }
      );
    }
    if (error) {
      await logError(error, { context: 'offline_mutations_rpc' });
      return NextResponse.json(
        {
          success: false,
          error: { message: 'Failed to persist offline mutations', code: 'API_ERROR' },
        },
        { status: 500 }
      );
    }

    await revalidateTagInRouteHandler(CACHE_TAGS.OFFLINE_MUTATIONS, 'max');
    return NextResponse.json(data);
  } catch (error) {
    await logError(error, { context: 'offline_mutations_route' });
    return NextResponse.json(
      {
        success: false,
        error: { message: 'Failed to process offline mutations', code: 'API_ERROR' },
      },
      { status: 500 }
    );
  }
}
