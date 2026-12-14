# Rollback Drill Log

Proof that production rollback works and is observable. Exercises **one** of:

```bash
vercel rollback --yes
gh workflow run rollback.yml -f environment=production
```

Then verify: `node tools/scripts/quality-gate-post-deploy.cjs --url=https://plantcorarch.app`
(expect the `/api/version` commit to change back to the previously-served deployment).

| Date (UTC) | Method | From commit | To commit | Gate result | Duration | Operator |
| ---------- | ------ | ----------- | --------- | ----------- | -------- | -------- |
| _pending_  |        |             |           |             |          |          |

Drills are non-destructive: the previous production deployment remains promotable, and the rollback
can itself be reverted by promoting the newer deployment again.
