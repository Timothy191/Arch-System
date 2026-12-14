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
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authorizeIngest } from '@/lib/api/telemetry-auth';
import { triggerTrackedWorkflow } from '@/lib/jobs/workflow-runner';

const weatherAlertSchema = z.object({
  alert_type: z.enum(['lightning', 'heavy_rain', 'high_wind']),
  distance_km: z.number().min(0),
  severity: z.enum(['low', 'medium', 'high', 'critical']),
  timestamp: z.string().datetime(),
});

export async function POST(req: Request) {
  const denied = authorizeIngest(req);
  if (denied) return denied;

  try {
    const body = await req.json();
    const alert = weatherAlertSchema.parse(body);

    // Only trigger Red Code for lightning within 5km
    if (alert.alert_type === 'lightning' && alert.distance_km <= 5) {
      // Trigger the background n8n webhook for Emergency Muster
      const jobId = crypto.randomUUID();

      const [dispatchResult] = await Promise.allSettled([
        triggerTrackedWorkflow(jobId, '/webhook/emergency-muster', {
          alertType: alert.alert_type,
          severity: alert.severity,
          distance: alert.distance_km,
        }),
      ]);

      if (dispatchResult.status === 'rejected') {
        return NextResponse.json(
          { success: false, error: 'Failed to dispatch emergency muster workflow', jobId },
          { status: 502 }
        );
      }

      return NextResponse.json(
        {
          success: true,
          message: 'Red Code Muster Initiated',
          jobId,
        },
        { status: 202 }
      );
    }

    return NextResponse.json({ success: true, message: 'Alert logged, no action required' });
  } catch (err) {
    logger.warn({ err }, 'Invalid weather alert payload');
    return NextResponse.json({ success: false, error: 'Invalid payload' }, { status: 400 });
  }
}
