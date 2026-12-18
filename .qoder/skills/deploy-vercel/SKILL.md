---
name: deploy-vercel
description: Deploy Arch-System's portal to Vercel (preview or production, including local prebuilt uploads via VERCEL_PREBUILT=1) with preflight and owner-approved release verification. Use when asked to deploy, promote a preview to production, or roll back a Vercel release. Covers the arch-system project guard, the post-deploy /api/version gate with auto-rollback, and verification before shipping.
disable-model-invocation: true
---

# Deploy (Vercel)

After `pnpm agent:verify` and `pnpm deploy:vercel:preflight:prod` pass, open or update a pull request and wait. Merge, push to `origin/main`, or run `pnpm deploy:vercel:prod` only with explicit project-owner approval for that action (`.agents/command/CHARTER.md`).

## 1. Preconditions

```bash
git status --porcelain            # must be empty — the deploy ships the working tree
cat .vercel/project.json          # projectName must be "arch-system"
```

If `projectName` is anything else, **stop**. Do not relink: the `server-management1` duplicate projects were removed and must not come back.

## 2. Verify before shipping

```bash
pnpm agent:verify                 # 28-gate fail-fast suite
pnpm deploy:vercel:preflight:prod # required env vars, Next config, Supabase/DB reachability
```

## 3. Deploy

```bash
pnpm deploy:vercel:preview        # tools/scripts/vercel-deploy.sh --preview
pnpm deploy:vercel:prod           # tools/scripts/vercel-deploy.sh --prod  (owner approval required)
```

`vercel-deploy.sh` runs the preflight itself, runs `vercel link --yes` if `.vercel/project.json` is absent, then calls `vercel deploy --yes` (`--prod` for production). With `VERCEL_PREBUILT=1` it builds locally, runs `tools/scripts/vercel-prebuilt-sanitize.cjs` (strips `.env*` and `codemap.md` `filePathMap` entries at any depth or the uploader dies with ENOENT), then deploys `--prebuilt`. The `vercel` CLI comes from mise.

## 4. After deploy

- Canonical production surface: **<https://plantcorarch.app>** (alias `arch-system-dun.vercel.app`). `arch-system.vercel.app` is a foreign Vercel project — never verify against it.
- The script's post-deploy gate asserts `/api/version` identifies Arch-System and matches the built commit, with auto-rollback on failure.
- Purge edge cache only when stale content is observed: `pnpm vercel:cache:purge`.
- Roll back with `vercel rollback --yes` or `gh workflow run rollback.yml -f environment=production` (the workflow sets org/project context and verifies the restored alias).

## Guardrails

- Never `--no-verify`; `.qoder/hooks/commit-guard.sh` blocks it.
- Never force-push `main`.
- If preflight fails, fix the reported cause. Do not skip the preflight or ship from a dirty tree.
