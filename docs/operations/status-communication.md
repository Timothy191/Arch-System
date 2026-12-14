# Status Communication

Machine surfaces (always on):

- `https://plantcorarch.app/api/health` — readiness (DB/Redis/dependency probes)
- `https://plantcorarch.app/api/health/live` — liveness
- `https://plantcorarch.app/api/version` — deployed commit stamp
- `.github/workflows/uptime-probe.yml` — external probe every 15 minutes (GitHub runner vantage)
- `.ci-local/qg-post-deploy-evidence.json` — last post-deploy verification evidence

No hosted public status page is configured. Until one exists:

1. **Declare** the incident in a GitHub issue labeled `incident` (durable, timestamped log).
2. **Notify** users through the operations distribution list (maintained outside the repo by the
   repository owner); state scope, start time, and next update time.
3. **Update** every 30 minutes for P1/P2; every 2 hours for P3.
4. **Resolve** by posting the restoring deployment/commit from `/api/version` plus the post-deploy
   gate result, then close with an RCA link.

Maintenance windows: announce at least 24 hours ahead through the same channel; verify with the
post-deploy gate afterwards. If a hosted status page is added, link it here and in
`docs/operations/runbooks/deploy-failure.md`.
