# Disaster Recovery (DR) Plan

> Scope: the production stack is Vercel project `arch-system` (portal, <https://plantcorarch.app>),
> Supabase cloud Postgres 17, and Upstash Redis (REST transport). Kubernetes/Terraform/Patroni
> manifests under `infra/k8s`, `infra/argocd`, and `infra/redis` are legacy and are **not** used
> for the production web path. Do not describe them as production infrastructure.

## 1. Objectives

- **RTO:** 4 hours — portal restored or rolled back, database restored, smoke gate re-run.
- **RPO:** ≤24 hours via daily logical dumps (`scripts/backup-db.sh`, scheduled 02:00 in
  `infra/cron/db-backup.cron`). Supabase point-in-time recovery (minutes) applies **only** if the
  project tier includes it — verify in the Supabase Dashboard → Database → Backups and record the
  window here once confirmed; do not assume it.
- **Redis:** prod is Upstash REST. Cache keys can be rebuilt; loss degrades features but must not
  corrupt database state. Durability/eviction is an Upstash project setting — verify in the Upstash
  console that eviction is disabled (or `scada:stream:*` is excluded) before relying on stream data.

## 2. Backups

- **Postgres logical dumps:** `scripts/backup-db.sh` writes `backup-schema-<TS>.sql.gz` +
  `backup-data-<TS>.sql.gz` + manifest into `scripts/backups/`. Retention is 30 days
  (`scripts/backup-retention.sh`); archive integrity is checked by `scripts/backup-verify.sh`.
- **Restore drill:** `scripts/restore-drill.sh` restores the latest dump pair into a scratch
  database (`DRILL_DATABASE_URL`) and compares row counts for `employees`, `system_logs`, and
  `control_room_outbox`. It refuses to run against `DATABASE_URL`. Log every drill in
  `docs/runbooks/restore-drill.md`.
- **Supabase managed backups/PITR:** platform feature; confirm tier and window in the dashboard and
  record it here (External owner action).
- **Redis (Upstash):** rely on Upstash durability settings; there is no self-managed AOF/snapshot
  path in this repo. Rebuild expectations: see `packages/redis/README.md`.

## 3. Restore Procedure

1. Declare a P1 incident and open a GitHub issue labeled `incident` (durable timeline, IC named).
2. **Portal-only failure:** `vercel rollback --yes` (or `gh workflow run rollback.yml -f
environment=production`), then re-run
   `node tools/scripts/quality-gate-post-deploy.cjs --url=https://plantcorarch.app`.
3. **Database restore:** run `./scripts/restore-db.sh <backup-timestamp>` per its usage output, or
   use Supabase Dashboard restore/PITR when the tier provides it.
4. Verify rows (`employees`, `system_logs`, `control_room_outbox`) and run `pnpm audit:drift`.
5. Smoke: `node tools/scripts/quality-gate-post-deploy.cjs --url=https://plantcorarch.app`.
6. Record timeline and RCA (8D via `.agents/skills/industrial-rca`).

## 4. Assumptions and open items (external verification required)

- Supabase backup/PITR tier and window — confirm in dashboard.
- Upstash eviction policy and durability — confirm in console.
- DNS/TLS is managed in Vercel (apex `plantcorarch.app`, nameservers Vercel, verified).
- Restore drills must run at least quarterly; the log lives in `docs/runbooks/restore-drill.md`.
