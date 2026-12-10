# Platform Access Control

Who can change what in the production platforms backing Arch-System, and which settings are
authoritative. Keep this current — it is the reference for incident escalation and audit.

## Ownership

| Surface           | Owner account                  | Notes                                                                                 |
| ----------------- | ------------------------------ | ------------------------------------------------------------------------------------- |
| GitHub repository | `Timothy191/Arch-System`       | Sole CODEOWNER (`@Timothy191`); ruleset `main-branch-protection` (id `26682077`).     |
| Vercel team       | `server-management1`           | Project `arch-system` (`prj_ox4RE0i2KWhmfS1kqQeDnz9pfhG2`). Production branch `main`. |
| Supabase project  | Cloud project (see dashboard)  | Postgres 17 + Auth + Storage + Realtime.                                              |
| Upstash Redis     | REST database                  | Production KV/cache/rate-limit transport.                                             |
| Sentry org        | `arch-system` (portal project) | Error + release tracking.                                                             |

## Vercel

- **Deployment protection**: `all_except_custom_domains` — preview URLs require team auth,
  `plantcorarch.app` stays public. Protection Bypass for Automation tokens are held by the
  repository owner only; treat them as production secrets (rotate on personnel change).
- **Authoritative build config**: `vercel.json` (`buildCommand`, `installCommand`,
  `outputDirectory`, `regions`, `crons`). Vercel gives `vercel.json` precedence over Project
  Settings for CLI and Git builds, so the dashboard value
  (`pnpm type-check && pnpm lint && pnpm test && ...`) is inert. The equivalent checks run in
  `.github/workflows/ci.yml`; reconcile the dashboard field to
  `pnpm turbo run build --filter=portal...` when convenient to remove the drift, but do not rely
  on it for gating.
- **Environment variables**: production values live in Project Settings → Environment Variables.
  Mark secrets as _Encrypted_; only `NEXT_PUBLIC_*` may be _Plain_. Preview environments should
  point at non-production credentials where supported.
- **Team roles**: owner (release/deploy), member (read deployments). Do not grant Production
  deploy rights to contractor accounts.

## GitHub

- **Branch protection**: ruleset `main-branch-protection` is expected to require 1 approval,
  linear history, and the status checks declared in
  `.github/rulesets/main-branch-protection.json`. Drift is detected read-only with
  `pnpm branch:verify`.
- **Actions**: workflows may be disabled by repository policy. `pnpm branch:verify` reports the
  live state of every workflow.
- **Plan-dependent features**: CodeQL/advanced security features require GitHub Advanced Security;
  without it, `CodeQL` workflow runs fail by design and Semgrep/gitleaks carry SAST coverage.
- **Secrets**: repository secrets are managed by the owner. Rotate per
  `docs/operations/runbooks/secret-rotation.md`; never add `.env` files or secret values to the
  repository, including allowlists that suppress real findings.

## Supabase

- Project members: owner only unless a contractor is scoped to a branch. Service-role keys are
  production secrets — used by cron routes via `createServiceRoleClient()` and never shipped to
  the browser.
- Database migrations deploy through `packages/supabase/migrations` (generated from
  `packages/database/migrations`); see `.agents/rules/database-migrations.md`. Backups and restore
  drills are covered by `docs/DISASTER_RECOVERY.md`.

## Upstash Redis

- REST credentials (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`) are production secrets.
  The `@repo/redis` façade selects TCP (`REDIS_URL`) in development and REST in production.
- Global eviction/settings changes are console-level operations owned by the project owner; see
  `docs/operations/redis-cheatsheet.md` for the production notes.

## Change log

| Date       | Change                                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------- |
| 2026-12-09 | Initial access-control reference; documented vercel.json precedence and plan-dependent GitHub features. |
