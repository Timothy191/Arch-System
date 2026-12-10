# Runbook: Redis Unavailable (production)

Production Redis is **Upstash REST** (`packages/redis/src/client.ts` selects REST when
`UPSTASH_REDIS_REST_URL/TOKEN` are present; local dev uses TCP `REDIS_URL`).

## Detection

- `/api/health` reports the `redis` probe as `unhealthy` (see `health-probes.ts`).
- Cron/UI paths log cache errors; `/api/metrics` shows cache error counters rising.
- Upstash console status / Supabase-style status page for Upstash incidents.

## Immediate actions

1. Confirm scope: `curl -s https://plantcorarch.app/api/health | jq '.checks'`.
2. Check the Upstash console for the database state and any outage notice.
3. Verify credentials are intact (`vercel env ls` — names only; never print values) — a
   rotated `UPSTASH_REDIS_REST_TOKEN` mis-set in Production looks identical to an outage.
4. Do **not** flush keys or change eviction policy during an incident.

## Expected behavior without Redis

- Cache reads degrade to source-of-truth reads (Postgres); latency rises, data stays correct.
- Rate limiters fail closed only where documented; verify the endpoint-specific behavior in
  `packages/redis/README.md`.
- Stream-backed features (`scada:stream:*`) buffer through their producers; if Redis data was
  lost, expect gaps in stream history, not in Postgres.

## Recovery

1. Restore Upstash availability (wait for vendor or fail over to the secondary database URL).
2. Re-deploy the emergency env change only via `VERCEL_PREBUILT=0 pnpm deploy:vercel:prod` if a
   credential was the cause; confirm the post-deploy gate passes.
3. Watch `/api/metrics` cache hit/miss returning to baseline for 15 minutes.
4. Record an incident note: duration, affected features, data-loss assessment (expect none for
   Postgres-backed data).
