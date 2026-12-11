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
 * Long-lived BullMQ consumer for `n8n-workflow-queue`.
 *
 * Run from `apps/portal` with `pnpm worker:workflows` (tsx). Requires a TCP Redis
 * endpoint via `QUEUE_REDIS_URL`, `REDIS_URL` (redis://|rediss://), or discrete
 * `REDIS_HOST`/`REDIS_PORT`/`REDIS_PASSWORD` vars — the Upstash REST URL alone is
 * not sufficient. Loads `apps/portal/.env` for vars not already present in the
 * environment. Producing jobs additionally requires `WORKFLOW_WORKER_ENABLED=true`
 * on the portal deployment.
 */

import { hasTcpQueueRedisConfig } from '../lib/workflows/queue';
import { createWorkflowWorker } from '../lib/workflows/worker';

function loadPortalEnv(): void {
  try {
    process.loadEnvFile?.(new URL('../.env', import.meta.url));
  } catch {
    // No .env file or unsupported runtime — rely on the real environment.
  }
}

async function main(): Promise<void> {
  loadPortalEnv();

  if (!hasTcpQueueRedisConfig()) {
    console.error(
      '[workflow-worker] No TCP Redis configured. Set QUEUE_REDIS_URL, REDIS_URL ' +
        '(redis:// or rediss://), or REDIS_HOST/REDIS_PORT/REDIS_PASSWORD.'
    );
    process.exit(1);
  }

  const worker = createWorkflowWorker();

  worker.on('completed', (job) => {
    console.log(`[workflow-worker] job ${job.id} completed`);
  });
  worker.on('failed', (job, err) => {
    console.error(`[workflow-worker] job ${job?.id ?? 'unknown'} failed: ${err.message}`);
  });
  worker.on('error', (err) => {
    console.error(`[workflow-worker] worker error: ${err.message}`);
  });

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[workflow-worker] received ${signal}, draining...`);
    try {
      await worker.close();
    } finally {
      process.exit(0);
    }
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  console.log('[workflow-worker] consuming n8n-workflow-queue');
}

void main();
