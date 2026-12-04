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
 * /api/webhooks/{id}/logs:
 *   get:
 *     summary: Get webhook delivery logs
 *     description: Retrieve delivery logs for a specific webhook endpoint. Returns the last 50 log entries in reverse chronological order. Non-admins can only view logs for webhooks in their department.
 *     tags:
 *       - Webhooks
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Webhook endpoint ID
 *     responses:
 *       200:
 *         description: List of delivery logs
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 logs:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       id:
 *                         type: string
 *                       webhook_endpoint_id:
 *                         type: string
 *                       event_type:
 *                         type: string
 *                       status:
 *                         type: string
 *                         enum: [success, failed, retrying]
 *                       response_status:
 *                         type: number
 *                         nullable: true
 *                       error_message:
 *                         type: string
 *                         nullable: true
 *                       created_at:
 *                         type: string
 *                         format: date-time
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden
 *       404:
 *         description: Webhook not found
 *       429:
 *         description: Rate limit exceeded
 *       500:
 *         description: Internal server error
 */

import { uuidSchema } from '@repo/contract/schemas/common.schema';
import { getAuthenticatedEmployee } from '@repo/supabase';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { type NextRequest, NextResponse } from 'next/server';
import { withRateLimit } from '@/lib/api/rate-limit-middleware';

async function handleGetLogs(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const { id } = await params;
  const principal = await getAuthenticatedEmployee();
  if (!principal)
    return NextResponse.json(
      { success: false, error: { message: 'Unauthorized', code: 'API_ERROR' } },
      { status: 401 }
    );
  if (!principal.employee) {
    return NextResponse.json(
      { success: false, error: { message: 'Employee not found', code: 'API_ERROR' } },
      { status: 404 }
    );
  }
  const { employee } = principal;
  if (employee.role !== 'admin' && employee.role !== 'supervisor') {
    return NextResponse.json(
      { success: false, error: { message: 'Forbidden', code: 'API_ERROR' } },
      { status: 403 }
    );
  }
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json(
      { success: false, error: { message: 'Invalid webhook ID', code: 'VALIDATION_ERROR' } },
      { status: 400 }
    );
  }

  const supabase = await createServerSupabaseClient();

  // Get the webhook to check ownership
  const { data: existingWebhook } = await supabase
    .from('webhook_endpoints')
    .select('*')
    .eq('id', id)
    .is('deleted_at', null)
    .single();

  if (!existingWebhook) {
    return NextResponse.json(
      { success: false, error: { message: 'Webhook not found', code: 'API_ERROR' } },
      { status: 404 }
    );
  }

  // Check if user has permission to view logs for this webhook
  if (employee.role !== 'admin') {
    if (
      existingWebhook.department_id !== employee.department_id &&
      !employee.accessible_departments?.includes(existingWebhook.department_id)
    ) {
      return NextResponse.json(
        { success: false, error: { message: 'Forbidden', code: 'API_ERROR' } },
        { status: 403 }
      );
    }
  }

  // Get delivery logs (project safe columns; omit raw upstream response_body to prevent Read-SSRF leakage)
  const { data: logs, error } = await supabase
    .from('webhook_delivery_logs')
    .select(
      'id, webhook_endpoint_id, event_type, payload, response_status, delivered_at, retry_count, success, error_message, created_at'
    )
    .eq('webhook_endpoint_id', id)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    return NextResponse.json(
      { success: false, error: { message: 'Database query failed', code: 'API_ERROR' } },
      { status: 500 }
    );
  }

  return NextResponse.json({ logs });
}

// GET /api/webhooks/[id]/logs - Get delivery logs for a webhook
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withRateLimit(request, () => handleGetLogs(request, { params }));
}
