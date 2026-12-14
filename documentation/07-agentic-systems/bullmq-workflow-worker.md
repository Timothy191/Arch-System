# BullMQ Workflow Queue Worker

`POST /api/workflows/dispatch` can enqueue `execute-workflow` jobs onto the
BullMQ queue `n8n-workflow-queue` when `WORKFLOW_WORKER_ENABLED=true` on the
portal deployment. Enqueuing alone does not execute anything — a separate
long-lived consumer process must be running.

## Running the consumer

From `apps/portal`:

```bash
pnpm --filter portal worker:workflows
```

The entry point is `apps/portal/scripts/workflow-worker.ts`; the processor
lives in `apps/portal/lib/workflows/worker.ts`.

## Environment contract

- A TCP Redis endpoint via `QUEUE_REDIS_URL`, `redis://`/`rediss://` `REDIS_URL`,
  or discrete `REDIS_HOST`/`REDIS_PORT`/`REDIS_PASSWORD`. The Upstash REST URL
  (`SERVERLESS_REDIS_URL`/`https://` `REDIS_URL`) is not sufficient — BullMQ
  needs raw TCP. For Upstash, use the `rediss://` endpoint on port 6379.
- `apps/portal/.env` is loaded automatically for variables not already set.
- Optional `WORKFLOW_WORKER_CONCURRENCY` (default `4`).

## Execution semantics

- The worker calls the same tracked path as the synchronous dispatch fallback
  (`triggerTrackedWorkflow` → `POST <N8N_URL>/webhook/<workflowId>`) with
  `awaitCompletion: true` and records job state under `workflow_job_<jobId>`
  (1-hour TTL).
- A job resolves only when the tracked status is `completed`; any other status
  throws so BullMQ applies the producer's retry policy (3 attempts, 5 s
  exponential backoff base, configured in `app/api/workflows/dispatch`).
- SIGINT/SIGTERM drains in-flight jobs before exit.

## Status and operations

- `GET /api/workflows/jobs/<jobId>` reports BullMQ job state, attempts, and
  timing; the `workflow_job_<jobId>` Redis key carries the tracked
  pending/running/completed/failed detail.
- Deploy the worker on any always-on host that can reach both the TCP Redis
  endpoint and `N8N_URL`. It must not run inside a Next.js route or serverless
  function.
- `@repo/redis` and `@repo/utils` are `"type": "module"` packages so tsx can
  load their TypeScript sources with named ESM exports; their Jest configs are
  `.cjs` for the same reason.
