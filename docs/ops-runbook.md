# Operations Runbook

## Quick Reference

| Command         | Purpose                         |
| --------------- | ------------------------------- |
| `pnpm dev`      | Start portal dev server         |
| `pnpm redis:up` | Start the local Redis container |
| `pnpm build`    | Full build                      |
| `pnpm test`     | Run tests                       |

---

## Common Issues

### Database Connection Refused

- **Cause**: Cloud Supabase unreachable, connection-pooler limit, or missing env vars
- **Fix**:
  1. Check `curl -s https://plantcorarch.app/api/health | jq '.checks'`
  2. Check status.supabase.com and the project dashboard (Connection Pooler metrics)
  3. Verify `DATABASE_URL` / `DATABASE_POOLER_URL` are set in the environment you are running

### Types Not Updating

- **Cause**: Migration pushed but types not regenerated
- **Fix**: Run `pnpm --filter @repo/database supabase:gen` and restart TS server

### Auth Errors in Tests

- **Cause**: Mock not properly set up
- **Fix**: Ensure `createServerSupabaseClient` is mocked in test file

---

## Health Checks

### Check Service Health

```bash
# Portal
curl http://localhost:3000/api/health

# Supabase
curl -H "apikey: $NEXT_PUBLIC_SUPABASE_ANON_KEY" https://mrwhtxbhrzyttlsyuofc.supabase.co/rest/v1/

# Redis
redis-cli -u redis://localhost:6379 ping
```

### Check Error Rates

```bash
# View recent Sentry errors
# Check Sentry dashboard for error trends
```

---

## Emergency Procedures

### Complete Service Restart

```bash
# 1. Stop all services (Ctrl+C in each terminal)
# 2. Restart Supabase
pnpm --filter @repo/database supabase:dev

# 3. Restart portal
pnpm dev
```

### Rollback Last Deployment

```bash
# Find previous stable commit
git log --oneline -10

# Checkout previous version
git checkout <commit-hash>

# Rebuild
pnpm build
```

---

## Deployment & Rollback (Vercel)

Canonical production surface: **<https://plantcorarch.app>** (alias `arch-system-dun.vercel.app`).
`arch-system.vercel.app` belongs to a different Vercel project — never use it as a verification target.

### Deploy path (CLI, prebuilt)

```bash
pnpm deploy:vercel:preview                 # preview deploy (vercel-deploy.sh)
VERCEL_PREBUILT=1 pnpm deploy:vercel:prod  # production: preflight → QG-4 → vercel build
                                           # → vercel-prebuilt-sanitize.cjs → deploy --prebuilt
                                           # → post-deploy gate (auto-rollback on failure)
```

- `tools/scripts/vercel-prebuilt-sanitize.cjs` strips `.env*` and `codemap.md` `filePathMap`
  entries (at any depth) the `@vercel/next` builder injects but `.vercelignore` excludes —
  without it the prebuilt uploader fails with ENOENT.
- `apps/portal/next.config.mjs` mirrors every `outputFileTracingExcludes` pattern with a
  `../../` prefix; Next resolves patterns against `apps/portal`, so repo-root artifacts
  (`.ci-local`, `.vibemon`) only match when prefixed.
- Post-deploy gate (`quality-gate-post-deploy.cjs`) asserts `/api/version` identifies
  Arch-System and (when passed `--expected-commit`) that the live commit matches the build.

### Rollback

```bash
vercel rollback --yes                          # previous production deployment
gh workflow run rollback.yml -f environment=production
gh workflow run rollback.yml -f environment=production -f deployment=<dpl_...|url>
```

After rollback, re-run the post-deploy gate against `https://plantcorarch.app`.

## Monitoring

### Key Metrics

- **SLO Dashboard**: Check `current_slo_status` view in Supabase
- **Cost Alerts**: Run `node tools/ops/cost-monitor.mjs --notify`
- **Anomaly Detection**: Run `node tools/ops/anomaly-detector.mjs --notify`

### Log Locations

- **Application**: Sentry dashboard
- **Database**: Supabase dashboard logs
- **API**: Next.js console output

---

## Related Operations Docs

- `docs/incident-playbook.md` — P1–P4 severities, cloud-first recovery playbooks
- `docs/operations/status-communication.md` — machine endpoints and user communication cadence
- `docs/operations/platform-access-control.md` — who can change Vercel/GitHub/Supabase/Upstash
- `docs/operations/runbooks/secret-rotation.md` — credential rotation and secret-alert response
- `docs/operations/runbooks/deploy-failure.md` — bad-deploy diagnosis and rollback
- `docs/operations/runbooks/redis-unavailable.md` — cache degradation behavior
- `docs/DISASTER_RECOVERY.md` — RTO/RPO, restore procedure, drills
- `docs/runbooks/rollback-drill.md` / `docs/runbooks/restore-drill.md` — drill logs
