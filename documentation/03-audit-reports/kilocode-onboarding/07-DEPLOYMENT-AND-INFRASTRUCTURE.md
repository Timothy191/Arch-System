# 07 — Deployment and Infrastructure

**Platform:** Arch-System (Plantcor / Arch OS)
**Investigation date:** 2026-12-03
**Classification:** VERIFIED (read-only; no deployment settings changed)

---

## Vercel

| Item                   | Value                                                                                                                                                                                                        | Confidence |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- |
| Project                | `arch-system`                                                                                                                                                                                                | VERIFIED   |
| Team                   | `team_uW3uV9UOCqr95WZcfih4H6sp`                                                                                                                                                                              | VERIFIED   |
| Project ID             | `prj_ox4RE0i2KWhmfS1kqQeDnz9pfhG2`                                                                                                                                                                           | VERIFIED   |
| Region                 | `dub1` (Dublin)                                                                                                                                                                                              | VERIFIED   |
| Node version           | 24.x                                                                                                                                                                                                         | VERIFIED   |
| Framework              | nextjs                                                                                                                                                                                                       | VERIFIED   |
| Build command          | `pnpm turbo run build --filter=portal...` (`vercel.json`)                                                                                                                                                    | VERIFIED   |
| Output directory       | `apps/portal/.next`                                                                                                                                                                                          | VERIFIED   |
| Install                | `pnpm install --frozen-lockfile`                                                                                                                                                                             | VERIFIED   |
| Production deploy path | `pnpm deploy:vercel:prod` → `tools/scripts/vercel-deploy.sh --prod`                                                                                                                                          | VERIFIED   |
| Deploy preflight       | `vercel-preflight.cjs --env=production` + QG-4 pre-deploy gate                                                                                                                                               | VERIFIED   |
| Redirect               | `www.plantcorarch.app` → `https://plantcorarch.app/:path*` (308)                                                                                                                                             | VERIFIED   |
| Cron jobs              | 7: `/api/cron` (10:00 daily), `shift-handoff` (05:45), `contractor-expiry` (06:00), `visitor-auto-exit` (_/15), `preventative-maintenance` (02:00), `webhook-deliveries` (08:00), `observability-slo` (_/15) | VERIFIED   |

### `.vercel/project.json` build command divergence

`.vercel/project.json:10` runs `pnpm type-check && pnpm lint && pnpm test && pnpm turbo run build --filter=portal...` (stricter than `vercel.json`). Vercel uses `vercel.json` for actual builds, so this is informational only. **Confidence: LOW-MEDIUM.**

---

## CI/CD — GitHub Actions (`.github/workflows/`)

| Workflow                   | Triggers                                  | Key Jobs                                                                                                                                        | Secrets (names only)                                                                                                                                                                                                                         | Confidence |
| -------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| `ci.yml`                   | push/PR `main`                            | rust-quality, deps-lint, security-audit, knip, policy-check, html-meta, md-lint, quality, redis-integration, e2e, lighthouse, a11y, tier2-check | `TURBO_TOKEN`, `GITHUB_TOKEN`                                                                                                                                                                                                                | VERIFIED   |
| `deploy.yml`               | push `main`, tags `v*`, workflow_dispatch | quality-check, deploy-staging, deploy-production                                                                                                | `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_KEY`, `DOCKER_PASSWORD`, `DOCKER_USERNAME`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN`, `DEPLOY_WEBHOOK_URL` | VERIFIED   |
| `codeql.yml`               | push/PR `main` + weekly                   | analyze                                                                                                                                         | —                                                                                                                                                                                                                                            | VERIFIED   |
| `commitlint.yml`           | PR opened/sync/reopen                     | commitlint                                                                                                                                      | —                                                                                                                                                                                                                                            | VERIFIED   |
| `ga.yml`                   | push/PR `main`                            | ga-hardening, eval-gates                                                                                                                        | `OPENAI_API_KEY`, `DEEPEVAL_API_KEY`                                                                                                                                                                                                         | VERIFIED   |
| `gitleaks.yml`             | push/PR `main`                            | gitleaks + TruffleHog                                                                                                                           | `GITHUB_TOKEN`                                                                                                                                                                                                                               | VERIFIED   |
| `migration-dryrun.yml`     | PR on `packages/database/migrations/**`   | check-migrations                                                                                                                                | —                                                                                                                                                                                                                                            | VERIFIED   |
| `quality-intelligence.yml` | PR/push `main` + weekly + dispatch        | changed-quality-gate, database-migration-gate, security-and-agent-governance, full-and-release-certification                                    | —                                                                                                                                                                                                                                            | VERIFIED   |
| `rollback.yml`             | workflow_dispatch                         | rollback                                                                                                                                        | —                                                                                                                                                                                                                                            | VERIFIED   |
| `semgrep.yml`              | PR/push `main` + weekly                   | semgrep scan + SARIF                                                                                                                            | —                                                                                                                                                                                                                                            | VERIFIED   |
| `theme-ci.yml`             | push/PR on `packages/theme/**`            | build-and-lint, visual-smoke                                                                                                                    | —                                                                                                                                                                                                                                            | VERIFIED   |

---

## CI Gates — `pnpm agent:verify`

- **29-gate enterprise suite** (`tools/scripts/agent-verify.sh`)
- **Stage 1 (gates 1–15):** type-check, lint/styles/spelling, unit tests, boundaries (`policy:check`), contract drift, SkillSpector, `mcp:verify`, agent-rule drift, maps parity, security hooks, deps lint, cycles, tailwind, knip
- **Stage 2 (gates 16–23, skipped by `--fast`):** auth/RLS matrix, DB/migration integrity, build + Vercel preflight (gate 18), perf budgets, E2E journeys, supply-chain, observability/resilience + Redis integration
- **Stage 3 (gates 25,26,28,29):** agent permissions, AI hallucination, Code-Intelligence drift, Agentic Engineer interop
- **Evidence:** `.ci-local/agent-verify-evidence.json` with per-gate sha256 + git tree hash; verified by `verify-gates.cjs`; JUnit `.ci-local/agent-verify-junit.xml`
- **Evidence cache status:** `.ci-local/` currently empty — regenerated per run, not committed (by design)

---

## Infrastructure (`infra/`)

| Domain          | Directories      | Summary                                                                                                                                                            |
| --------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GitOps          | `argocd/`        | ArgoCD app `arch-system` → GitHub → `infra/k8s/kustomize/overlays/prod` (dormant parallel path)                                                                    |
| Edge/Zero Trust | `cloudflared/`   | Cloudflare tunnel: portal (3000), FUXA SCADA (8088), SCADA API, remote-support bridge (8085)                                                                       |
| Scheduling      | `cron/`          | `db-backup.cron`                                                                                                                                                   |
| Containers      | `docker/`        | 13 compose files: portal, production, staging, full-stack, redis, redis-stack, tools, ai-tools, security, dashboards, n8n-production, remote-support               |
| K8s             | `k8s/`           | Deployment, service, ingress, HPA, Argo Rollouts, NetworkPolicy, cert-manager, external-dns, external-secrets, Velero, Helm, Kustomize overlays (dev/staging/prod) |
| Monitoring      | `monitoring/`    | otel-collector, Prometheus, Grafana (3005), Alertmanager, cAdvisor, Loki, Tempo                                                                                    |
| Observability   | `observability/` | Cluster Prometheus/Alertmanager + 5 Grafana dashboards                                                                                                             |
| Redis           | `redis/`         | Local TCP dev (`redis:7.4-alpine` on `127.0.0.1:6379` + RedisInsight `5540`)                                                                                       |
| Systemd         | `systemd/`       | `arch-systems.service`, `arch-systems-local.service`, `arch-agents.service`, `arch-health.service/.timer`, `arch-backup.timer`                                     |
| Vault           | `vault/`         | `vault-config.hcl` + `policies/portal.hcl`                                                                                                                         |

### Redis topology

- **Local dev:** `compose.redis.yml` runs `redis:7.4-alpine` on `127.0.0.1:6379` + RedisInsight on `5540`
- **Production/serverless:** `packages/redis/src/client.ts` auto-routes to **Upstash REST** when `REDIS_URL` is http(s) or `UPSTASH_REDIS_REST_URL` is set; local TCP only for explicit localhost URLs

### Cloudflare Workers (`wrangler.toml`)

- Worker: `arch-system-scada-monitor` (edge SCADA monitor only, **not** the main app)
- Durable Object: `AGENT_COORDINATOR` (SQLite, migration v1)
- Explicit note: primary portal stays on Vercel; do not attach `/*` route

---

## Deployment Scripts

| Script                   | Path                             | Purpose                                                                                           |
| ------------------------ | -------------------------------- | ------------------------------------------------------------------------------------------------- |
| Vercel deploy            | `tools/scripts/vercel-deploy.sh` | Preflight → QG-4 gate → link → `vercel deploy --prod`                                             |
| Full deploy orchestrator | `scripts/deploy.sh`              | 11-phase local/staging/production (pre-flight → build → migrations → portal → tests → monitoring) |
| Production env verify    | `scripts/verify-prod-env.sh`     | Production pre-flight checks                                                                      |
| Vercel ops               | `tools/scripts/vercel-ops.mjs`   | Build/deploy/invalidate/purge/comments/prune                                                      |

---

## Production Alignment Status

| Area                      | Status                                 | Confidence |
| ------------------------- | -------------------------------------- | ---------- |
| Vercel project linkage    | Fully aligned                          | HIGH       |
| Deploy path (Vercel prod) | Fully aligned                          | HIGH       |
| CI gates (29)             | Fully aligned                          | HIGH       |
| Node/pnpm pinning         | Fully aligned                          | HIGH       |
| Redis topology            | Fully aligned                          | HIGH       |
| Cloudflare Workers        | Scoped correctly (edge monitor only)   | HIGH       |
| GitOps/k8s path           | Parallel, dormant                      | MEDIUM     |
| Build command consistency | Minor divergence (informational only)  | LOW-MEDIUM |
| Evidence cache            | Not materialized (regenerated per run) | HIGH       |
| Secret hygiene            | Strong                                 | HIGH       |

**Production alignment: FULLY ALIGNED** for the Vercel-based production path.
