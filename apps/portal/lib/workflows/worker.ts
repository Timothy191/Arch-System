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

import { type Job, Worker } from 'bullmq';
import { triggerTrackedWorkflow } from '@/lib/jobs/workflow-runner';
import { getQueueRedisConnectionOptions, WORKFLOW_JOB_NAME, WORKFLOW_QUEUE_NAME } from './queue';

const DEFAULT_WORKER_CONCURRENCY = 4;
const DECIMAL_RADIX = 10;

/** Payload enqueued by `app/api/workflows/dispatch` for `execute-workflow` jobs. */
export interface WorkflowJobData {
  jobId: string;
  workflowId: string;
  name?: string;
  nodesCount?: number;
  edgesCount?: number;
  triggeredBy?: string;
  enqueuedAt?: string;
  status?: string;
  idempotencyKey?: string;
  [key: string]: unknown;
}

export interface WorkflowWorkerOptions {
  concurrency?: number;
}

function resolveConcurrency(): number {
  const raw = process.env.WORKFLOW_WORKER_CONCURRENCY;
  if (!raw) return DEFAULT_WORKER_CONCURRENCY;
  const parsed = Number.parseInt(raw, DECIMAL_RADIX);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_WORKER_CONCURRENCY;
}

/**
 * Executes one queued workflow job through the same tracked path used by the
 * synchronous dispatch fallback, then resolves or throws so BullMQ records the
 * final state (`completed`/`failed`) and applies retry/backoff policy.
 */
export async function processWorkflowJob(job: Job<WorkflowJobData>): Promise<{
  jobId: string;
  status: string;
}> {
  if (job.name !== WORKFLOW_JOB_NAME) {
    throw new Error(`Unsupported workflow job name: ${job.name}`);
  }
  const data = job.data;
  if (
    !data ||
    typeof data.jobId !== 'string' ||
    data.jobId.length === 0 ||
    typeof data.workflowId !== 'string' ||
    data.workflowId.length === 0
  ) {
    throw new Error('Malformed workflow job payload: missing jobId or workflowId');
  }

  const result = await triggerTrackedWorkflow(data.jobId, `/webhook/${data.workflowId}`, data, {
    awaitCompletion: true,
  });

  if (result.status !== 'completed') {
    throw new Error(result.error ?? `Workflow ${data.jobId} finished with status ${result.status}`);
  }

  return { jobId: data.jobId, status: result.status };
}

/**
 * Creates the BullMQ consumer for `n8n-workflow-queue`. Meant to run as a
 * long-lived process (`pnpm --filter portal worker:workflows`); never call this
 * from a Next.js route or serverless function.
 */
export function createWorkflowWorker(options?: WorkflowWorkerOptions): Worker<WorkflowJobData> {
  return new Worker<WorkflowJobData>(WORKFLOW_QUEUE_NAME, processWorkflowJob, {
    connection: getQueueRedisConnectionOptions(),
    concurrency: options?.concurrency ?? resolveConcurrency(),
  });
}
