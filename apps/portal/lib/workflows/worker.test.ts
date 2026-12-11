/**
 * @jest-environment node
 */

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

const mockWorkerCtor = jest.fn();
const mockTriggerTrackedWorkflow = jest.fn();

jest.mock('bullmq', () => ({
  Worker: jest.fn((name: string, processor: unknown, options: unknown) => {
    mockWorkerCtor(name, processor, options);
    return { name, processor, options };
  }),
}));

jest.mock('@/lib/jobs/workflow-runner', () => ({
  triggerTrackedWorkflow: (...args: unknown[]) => mockTriggerTrackedWorkflow(...args),
}));

import type { Job } from 'bullmq';
import { WORKFLOW_JOB_NAME, WORKFLOW_QUEUE_NAME } from './queue';
import { createWorkflowWorker, processWorkflowJob, type WorkflowJobData } from './worker';

const ENV_KEYS = [
  'QUEUE_REDIS_URL',
  'REDIS_URL',
  'REDIS_HOST',
  'REDIS_PORT',
  'REDIS_PASSWORD',
  'REDIS_TLS',
  'REDIS_TLS_INSECURE',
  'WORKFLOW_WORKER_CONCURRENCY',
] as const;

function makeJob(
  overrides: Partial<WorkflowJobData> = {},
  name = WORKFLOW_JOB_NAME
): Job<WorkflowJobData> {
  return {
    id: 'job-1',
    name,
    data: {
      jobId: 'wf_123',
      workflowId: 'shift-closeout',
      name: 'Shift Closeout',
      ...overrides,
    },
  } as unknown as Job<WorkflowJobData>;
}

describe('processWorkflowJob', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTriggerTrackedWorkflow.mockResolvedValue({ jobId: 'wf_123', status: 'completed' });
  });

  it('rejects jobs with an unsupported name', async () => {
    await expect(processWorkflowJob(makeJob({}, 'other-job'))).rejects.toThrow(
      'Unsupported workflow job name'
    );
    expect(mockTriggerTrackedWorkflow).not.toHaveBeenCalled();
  });

  it('rejects malformed payloads missing jobId or workflowId', async () => {
    await expect(processWorkflowJob(makeJob({ jobId: '' }))).rejects.toThrow('Malformed');
    await expect(processWorkflowJob(makeJob({ workflowId: undefined }))).rejects.toThrow(
      'Malformed'
    );
    expect(mockTriggerTrackedWorkflow).not.toHaveBeenCalled();
  });

  it('runs the tracked workflow against the n8n webhook path and awaits completion', async () => {
    const job = makeJob({ triggeredBy: 'cron' });
    const result = await processWorkflowJob(job);

    expect(mockTriggerTrackedWorkflow).toHaveBeenCalledWith(
      'wf_123',
      '/webhook/shift-closeout',
      job.data,
      { awaitCompletion: true }
    );
    expect(result).toEqual({ jobId: 'wf_123', status: 'completed' });
  });

  it('throws when the tracked workflow does not complete so BullMQ retries', async () => {
    mockTriggerTrackedWorkflow.mockResolvedValue({
      jobId: 'wf_123',
      status: 'failed',
      error: 'n8n unreachable',
    });

    await expect(processWorkflowJob(makeJob())).rejects.toThrow('n8n unreachable');
  });

  it('throws a generic error when failure has no message', async () => {
    mockTriggerTrackedWorkflow.mockResolvedValue({ jobId: 'wf_123', status: 'failed' });

    await expect(processWorkflowJob(makeJob())).rejects.toThrow('finished with status failed');
  });
});

describe('createWorkflowWorker', () => {
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    jest.clearAllMocks();
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
    process.env.QUEUE_REDIS_URL = 'redis://127.0.0.1:6379';
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
  });

  it('constructs a Worker on the shared queue with TCP connection options', () => {
    createWorkflowWorker();

    expect(mockWorkerCtor).toHaveBeenCalledTimes(1);
    const [name, processor, options] = mockWorkerCtor.mock.calls[0] as [
      string,
      unknown,
      { connection: { host: string; port: number }; concurrency: number },
    ];
    expect(name).toBe(WORKFLOW_QUEUE_NAME);
    expect(typeof processor).toBe('function');
    expect(options.connection.host).toBe('127.0.0.1');
    expect(options.connection.port).toBe(6379);
    expect(options.concurrency).toBe(4);
  });

  it('honours WORKFLOW_WORKER_CONCURRENCY and explicit overrides', () => {
    process.env.WORKFLOW_WORKER_CONCURRENCY = '8';
    createWorkflowWorker();
    expect(
      (mockWorkerCtor.mock.calls[0] as [string, unknown, { concurrency: number }])[2].concurrency
    ).toBe(8);

    createWorkflowWorker({ concurrency: 2 });
    expect(
      (mockWorkerCtor.mock.calls[1] as [string, unknown, { concurrency: number }])[2].concurrency
    ).toBe(2);
  });
});
