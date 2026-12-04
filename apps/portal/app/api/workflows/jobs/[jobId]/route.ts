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

import { NextRequest, NextResponse } from 'next/server';
import { authorizeWorkflowRequest } from '@/lib/api/telemetry-auth';
import { getWorkflowQueue } from '@/lib/workflows/queue';

const VALID_JOB_ID_PATTERN = /^[\w:-]{1,128}$/;

export async function GET(req: NextRequest, { params }: { params: Promise<{ jobId: string }> }) {
  const unauthorized = authorizeWorkflowRequest(req);
  if (unauthorized) {
    return unauthorized;
  }

  const { jobId } = await params;
  if (!VALID_JOB_ID_PATTERN.test(jobId)) {
    return NextResponse.json(
      { found: false, queueAvailable: false, jobId, message: 'Invalid jobId format' },
      { status: 400 }
    );
  }

  const activeQueue = getWorkflowQueue();
  if (!activeQueue) {
    return NextResponse.json({
      found: false,
      queueAvailable: false,
      jobId,
      message: 'Queue not wired',
    });
  }

  try {
    const job = await activeQueue.getJob(jobId);
    if (!job) {
      return NextResponse.json(
        { found: false, queueAvailable: true, jobId, message: 'Job not found' },
        { status: 404 }
      );
    }
    const state = await job.getState();
    return NextResponse.json({
      found: true,
      queueAvailable: true,
      jobId,
      state,
      attemptsMade: job.attemptsMade,
      madeAt: job.timestamp ? new Date(job.timestamp).toISOString() : null,
      finishedOn: job.finishedOn ? new Date(job.finishedOn).toISOString() : null,
      details: job.data ?? {},
    });
  } catch (_err: unknown) {
    return NextResponse.json(
      { found: false, queueAvailable: false, jobId, message: 'Lookup failed' },
      { status: 503 }
    );
  }
}
