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
 * /api/health/n8n:
 *   get:
 *     summary: n8n Workflow Engine health check
 *     description: Probes external n8n automation engine. n8n is an optional service; if offline or unreachable, the endpoint returns HTTP 200 with optional flag true and backend status normal so backend functions continue unaffected.
 *     tags:
 *       - Health
 *     responses:
 *       200:
 *         description: n8n health status (always 200 as n8n is an optional integration)
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 status:
 *                   type: string
 *                   enum: [healthy, degraded, unavailable]
 *                 optional:
 *                   type: boolean
 *                 backend_status:
 *                   type: string
 *                 latency_ms:
 *                   type: integer
 *                 last_check:
 *                   type: string
 *                   format: date-time
 *                 details:
 *                   type: object
 *                   properties:
 *                     url:
 *                       type: string
 *                     http_status:
 *                       type: integer
 *                       nullable: true
 *                     error:
 *                       type: string
 *                       nullable: true
 */
import { checkN8nHealth } from '@repo/utils/n8n';
import { type NextRequest, NextResponse } from 'next/server';

export async function GET(_req: NextRequest) {
  const result = await checkN8nHealth({ timeoutMs: 2500 });

  const payload = {
    status: result.status,
    optional: true,
    configured: result.configured,
    backend_status: 'normal',
    latency_ms: result.latencyMs,
    last_check: new Date().toISOString(),
    details: {
      url: result.url,
      http_status: result.statusCode,
      error: result.error ?? null,
    },
  };

  // n8n is optional: Always return HTTP 200 so external status monitors and health probes
  // do not trigger alerts or break portal operations when n8n is absent.
  return NextResponse.json(payload, {
    status: 200,
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    },
  });
}
