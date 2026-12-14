# Runbook: Deployment Failure (Vercel)

## Detection

- `vercel-deploy.sh` exits non-zero (preflight, QG-4, upload, or post-deploy gate).
- Post-deploy gate failure triggers automatic `vercel rollback --yes` in production mode.

## Triage by stage

1. **Preflight (`vercel-preflight.cjs`)**: missing/invalid production secrets or DB URL — fix the
   Vercel env (names only, never print values) and retry.
2. **QG-4 (`quality-gate-pre-deploy.cjs`)**: build or contract failure — run the failing command
   locally (`pnpm type-check`, `pnpm lint`, targeted tests) before retrying.
3. **`vercel build` / upload**: prebuilt ENOENT means a traced file is excluded by `.vercelignore`
   — check for new fs reads at build time and extend `traceExcludes` in
   `apps/portal/next.config.mjs` (root artifacts need the `../../` prefix) or the sanitizer list.
4. **Post-deploy gate**: if the live site fails `/api/version` identity or commit match, a rollback
   has already been attempted; verify the alias now serves the previous deployment.

## Recovery

```bash
vercel rollback --yes
gh workflow run rollback.yml -f environment=production
node tools/scripts/quality-gate-post-deploy.cjs --url=https://plantcorarch.app
```

## Comms

Open a GitHub issue labeled `incident` (P2 unless the site is down), note the failing stage, and
update every 30 minutes until the deploy is green.
