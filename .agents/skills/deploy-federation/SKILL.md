---
name: deploy-federation
description: Execute deployment preflight checks, build verification, and owner-approved release gates for Arch-System production deployments.
---

# Deploy Federation

Coordinate preflight verification and release safety checks before merging to `main` or deploying to Vercel production.

## Preflight Sequence

1. `pnpm env:check -- --target=prod` — Verify required production environment variables are present without exposing secret values.
2. `pnpm deploy:vercel:preflight:prod` — Validate Vercel monorepo build and configuration invariants.
3. `pnpm agent:verify` — Verify all mandatory quality, security, and build gates pass.

## Owner-Approved Release Gate

- Once preflight and `pnpm agent:verify` pass, open or update a pull request and wait. Merge, push to `main`, or run `pnpm deploy:vercel:prod` only with explicit project-owner approval for that action (`.agents/command/CHARTER.md`).
- Verify live health endpoints after deployment rather than inferring health from local builds.
