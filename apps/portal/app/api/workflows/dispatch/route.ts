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

import { workflowDispatchSchema } from '@repo/contract';
import { logger } from '@repo/logger/server';
import { getAuthenticatedEmployee } from '@repo/supabase';
import { NextRequest, NextResponse } from 'next/server';
import { withBodyLimit } from '@/lib/api/body-limit';
import { withRateLimit } from '@/lib/api/rate-limit-middleware';
import { authorizeWorkflowRequest } from '@/lib/api/telemetry-auth';
import { logError } from '@/lib/errors/error-logger';
import { triggerTrackedWorkflow } from '@/lib/jobs/workflow-runner';
import { getWorkflowQueue, WORKFLOW_JOB_NAME } from '@/lib/workflows/queue';

const JOB_COMPLETE_RETENTION_SECONDS = 3600;
const JOB_FAIL_RETENTION_SECONDS = 86_400;
const MAX_JOB_ATTEMPTS = 3;
const BACKOFF_DELAY_MS = 5000;
const MAX_DISPATCH_BODY_BYTES = 262_144;

function isBullMqWorkerDeployed(): boolean {
  return process.env.WORKFLOW_WORKER_ENABLED === 'true';
}

interface WorkflowJobPayload {
  jobId: string;
  workflowId: string;
  name: string;
  nodesCount: number;
  edgesCount: number;
  triggeredBy: string;
  enqueuedAt: string;
  status: string;
  idempotencyKey?: string;
  [key: string]: unknown;
}

interface DispatchJob {
  jobId: string;
  jobData: WorkflowJobPayload;
}

function buildDispatchJob(payload: {
  idempotencyKey?: string;
  workflowId?: string;
  name?: string;
  nodes?: unknown[];
  edges?: unknown[];
  triggeredBy?: string;
}): DispatchJob {
  const idempotencyKey = payload.idempotencyKey?.trim();
  const jobId = idempotencyKey
    ? `idem_${idempotencyKey}`
    : `wf_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const jobData = {
    jobId,
    workflowId: payload.workflowId || 'custom_workflow',
    name: payload.name || 'n8n Automated Workflow',
    nodesCount: payload.nodes?.length || 0,
    edgesCount: payload.edges?.length || 0,
    triggeredBy: payload.triggeredBy || process.env.DEFAULT_TRIGGERED_BY || 'system',
    enqueuedAt: new Date().toISOString(),
    status: 'queued',
    ...(idempotencyKey ? { idempotencyKey } : {}),
  };
  return { jobId, jobData };
}

async function executeDirectFallback(jobId: string, jobData: WorkflowJobPayload) {
  const directResult = await triggerTrackedWorkflow(
    jobId,
    `/webhook/${jobData.workflowId}`,
    jobData,
    { awaitCompletion: true }
  );
  const didSucceed = directResult.status === 'completed';
  return NextResponse.json(
    {
      success: didSucceed,
      jobId,
      queueStatus: didSucceed ? 'executed_direct' : 'failed',
      workerDeployed: false,
      details: jobData,
      ...(directResult.error ? { error: directResult.error } : {}),
    },
    { status: didSucceed ? 200 : 502 }
  );
}

async function enqueueWorkflowJob(jobId: string, jobData: WorkflowJobPayload) {
  const activeQueue = getWorkflowQueue();
  if (!activeQueue) {
    return NextResponse.json(
      {
        success: false,
        queueStatus: 'unavailable',
        workerDeployed: true,
        jobId,
        message: 'Workflow queue is not configured (no Redis connection)',
      },
      { status: 503 }
    );
  }

  try {
    await activeQueue.add(WORKFLOW_JOB_NAME, jobData, {
      jobId,
      removeOnComplete: { age: JOB_COMPLETE_RETENTION_SECONDS },
      removeOnFail: { age: JOB_FAIL_RETENTION_SECONDS },
      attempts: MAX_JOB_ATTEMPTS,
      backoff: { type: 'exponential', delay: BACKOFF_DELAY_MS },
    });
    return NextResponse.json({
      success: true,
      jobId,
      queueStatus: 'enqueued',
      workerDeployed: true,
      details: jobData,
    });
  } catch (err: unknown) {
    await logError(err instanceof Error ? err : new Error(String(err)), {
      context: 'workflow_dispatch_enqueue_failed',
      jobId,
    });
    logger.error({
      event: 'workflow_dispatch_enqueue_failed',
      jobId,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json(
      {
        success: false,
        queueStatus: 'unavailable',
        workerDeployed: true,
        jobId,
        message: 'Queue unavailable',
      },
      { status: 503 }
    );
  }
}

async function handleWorkflowDispatch(req: NextRequest): Promise<NextResponse> {
  const secretFailure = authorizeWorkflowRequest(req);
  if (secretFailure) {
    const principal = await getAuthenticatedEmployee().catch(() => null);
    if (principal?.employee?.role !== 'admin') {
      return secretFailure;
    }
  }

  const rawPayload = await req.json().catch(() => ({}));
  const parseResult = workflowDispatchSchema.safeParse(rawPayload);
  if (!parseResult.success) {
    return NextResponse.json(
      { success: false, error: { message: 'Invalid payload schema', details: parseResult.error } },
      { status: 400 }
    );
  }

  const { jobId, jobData } = buildDispatchJob(parseResult.data);
  if (!isBullMqWorkerDeployed()) {
    return executeDirectFallback(jobId, jobData);
  }
  return enqueueWorkflowJob(jobId, jobData);
}

export async function POST(req: NextRequest) {
  return withRateLimit(req, () =>
    withBodyLimit(req, () => handleWorkflowDispatch(req), { maxSize: MAX_DISPATCH_BODY_BYTES })
  );
}
