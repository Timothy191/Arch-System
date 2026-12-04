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

import { telemetryPushSchema } from '@repo/contract';
import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withBodyLimit } from '@/lib/api/body-limit';
import { applyCors } from '@/lib/api/cors';
import { authorizeIngest } from '@/lib/api/telemetry-auth';
import { triggerTrackedWorkflow } from '@/lib/jobs/workflow-runner';

const bulkTelemetrySchema = z.array(telemetryPushSchema).max(500); // Max 500 records per burst

export async function POST(req: Request) {
  const authFailure = authorizeIngest(req);
  if (authFailure) return applyCors(req, authFailure);

  return withBodyLimit(
    req,
    async () => {
      try {
        const body = await req.json();
        const data = bulkTelemetrySchema.parse(body);
        const jobId = randomUUID();

        // Pass bulk data to background processor to prevent holding the HTTP connection open
        await Promise.allSettled([
          triggerTrackedWorkflow(jobId, '/webhook/telemetry-bulk-ingest', {
            records: data.length,
            payload: data,
          }),
        ]);

        return applyCors(
          req,
          NextResponse.json(
            {
              success: true,
              message: `Bulk synced ${data.length} telemetry records`,
              jobId,
            },
            { status: 202 }
          )
        );
      } catch (_error) {
        return applyCors(
          req,
          NextResponse.json({ success: false, error: 'Invalid bulk payload' }, { status: 400 })
        );
      }
    },
    { maxSize: 52428800 } // Generous 50MB limit for bulk sensor dumps
  );
}
