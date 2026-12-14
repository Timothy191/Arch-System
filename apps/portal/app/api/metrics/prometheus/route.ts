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

import { timingSafeEqual } from 'node:crypto';
import { logger } from '@repo/logger/server';
import { type NextRequest, NextResponse } from 'next/server';
import { getMetrics } from '@/lib/observability/metrics';

function tokensMatchConstantTime(provided: string | null, expected: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * @swagger
 * /api/metrics/prometheus:
 *   get:
 *     summary: Prometheus metrics endpoint
 *     description: Exposes Prometheus-compatible metrics for Control Room operations. This endpoint can be scraped by Prometheus server or Grafana for monitoring and alerting.
 *     tags:
 *       - Metrics
 *     responses:
 *       200:
 *         description: Prometheus metrics in text format
 *         content:
 *           text/plain:
 *             schema:
 *               type: string
 *               description: Prometheus metrics exposition format
 *       401:
 *         description: Unauthorized - Scrape token mismatch
 *         content:
 *           text/plain:
 *             schema:
 *               type: string
 *       500:
 *         description: Error generating metrics
 *         content:
 *           text/plain:
 *             schema:
 *               type: string
 */

export async function GET(req: NextRequest) {
  try {
    // AGENT-TRACE: Optional token validation for Prometheus scraping security
    const scrapeToken = process.env.METRICS_SCRAPE_TOKEN;
    if (scrapeToken) {
      const authHeader = req.headers.get('Authorization');
      const queryToken = req.nextUrl.searchParams.get('token');
      const token = authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : queryToken;

      if (!tokensMatchConstantTime(token, scrapeToken)) {
        return new NextResponse('Unauthorized', {
          status: 401,
          headers: {
            'Content-Type': 'text/plain',
          },
        });
      }
    }

    const metrics = await getMetrics();
    return new NextResponse(metrics, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain',
      },
    });
  } catch (err) {
    logger.error({ err }, 'Error generating Prometheus metrics');
    return new NextResponse('Error generating metrics', {
      status: 500,
      headers: {
        'Content-Type': 'text/plain',
      },
    });
  }
}
