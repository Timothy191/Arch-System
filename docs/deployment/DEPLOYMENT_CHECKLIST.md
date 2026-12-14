# Arch-System Portal Deployment Checklist

Operational runbook for certifying, deploying, and verifying `apps/portal` on Vercel (`arch-system`).

## Order of Operations

1. **Verify local environment variables** (`pnpm verify:env` -> `scripts/check-env-local.sh`)
   - **Pass**: `apps/portal/.env.local` is git-ignored and all required variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`/`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_KEY`, `DATABASE_POOLER_URL`, `REDIS_URL`, `CRON_SECRET`, `SCANNER_API_KEY`) are non-empty.
   - **Fail**: Exit code `1` on any missing key or unignored `.env.local`.

2. **Run lint, typecheck, unit tests, and deploy-gate tests** (`pnpm verify:all` or individual tasks)
   - **Pass**: `pnpm lint`, `pnpm type-check`, `pnpm test`, `pnpm test:deploy-gates` (`node --test tools/scripts/vercel-preflight.test.cjs scripts/verify-endpoints.test.mjs`) all exit `0`.
   - **Fail**: Non-zero exit; fix before building.

3. **Build portal with provenance stamp** (`rm -rf apps/portal/.next && pnpm turbo run build --filter=portal...`)
   - **Pass**: `apps/portal/.next/build-meta.json` is written by `tools/scripts/write-build-meta.mjs` (post-build) with `gitSha === HEAD`, `dirtyTree: false`, `builtAt`, `nodeVersion`, and `nextVersion`.
   - **Fail**: Missing git SHA or build failure.

4. **Run hardened preflight** (`pnpm verify:preflight` -> `node tools/scripts/vercel-preflight.cjs --env=production`)
   - **Optional scope separation check**: `node tools/scripts/vercel-preflight.cjs --env=production --check-env-scopes` (requires authenticated Vercel CLI; compares SHA-256 hashes of `SUPABASE_SERVICE_KEY`, `DATABASE_POOLER_URL`, and `REDIS_URL` between `preview` and `production` without printing values).
   - **Pass**: Exit `0` with `0 failed` across Tiers 1–6 (required files, Node/pnpm versions, URL/pooler validation, `build-meta.json` provenance, chunk budget, linkage, Supabase reachability).
   - **Fail**: Exit `1` on any blocking error.

5. **Deploy to Vercel Production** (`pnpm deploy:vercel:prod` -> `tools/scripts/vercel-deploy.sh --prod`)
   - Runs `tools/scripts/vercel-preflight.cjs`, `tools/scripts/quality-gate-pre-deploy.cjs` (QG-4), `vercel deploy --prod --yes`, and `tools/scripts/quality-gate-post-deploy.cjs` (QG-POST-DEPLOY).
   - **Pass**: Production alias (`https://plantcorarch.app`) live and QG-POST-DEPLOY `6/6` checks pass.

6. **Verify live endpoints and health**
   - `BASE_URL=https://plantcorarch.app pnpm verify:endpoints` (runs `scripts/verify-endpoints.sh` against `endpoint-expectations.tsv`).
   - `curl -fsS https://plantcorarch.app/api/health/deploy` (expects HTTP `200`, `status: "ok"`, `checks.supabase: "ok"`, `checks.redis: "ok"`, matching `gitSha`).
   - **Pass**: `Failed: 0` and HTTP `200`.

## Rollback Procedure

Run immediately if a post-deploy check fails:

```bash
vercel rollback <deployment-id>
```

### Rollback Triggers

- `GET /api/health/deploy` returns HTTP `503` or `status: "fail"`.
- `scripts/verify-endpoints.sh` reports `Failed > 0`.
- `tools/scripts/quality-gate-post-deploy.cjs` fails any live probe.
- Live `gitSha` from `/api/health/deploy` or `/api/version` does not match the expected release commit.

## Manual Vercel Dashboard Steps

- Ensure `SUPABASE_SERVICE_KEY`, `DATABASE_POOLER_URL`, `REDIS_URL`, `CRON_SECRET`, `SCANNER_API_KEY`, and `METRICS_SCRAPE_TOKEN` are configured separately in **Preview** and **Production** scopes in the Vercel Project Settings.
