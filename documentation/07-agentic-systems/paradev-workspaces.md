# Paradev Workspaces

How Arch-System runs inside [Paradev](https://docs.paradev.com) (formerly
Superset): one git worktree and branch per workspace, integrated through
ordinary branches and PRs.

## Lifecycle config

`.paradev/config.toml` (committed) defines the per-workspace lifecycle:

| Table             | Script                | Purpose                                                                                                                                                                                                                                                                             |
| ----------------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `[install]`       | `.paradev/install.sh` | `pnpm install --frozen-lockfile` with mise Node 24 on PATH. Cacheable across workspaces.                                                                                                                                                                                            |
| `[setup]`         | `.paradev/setup.sh`   | Copies untracked `.env*` files from `$SUPERSET_ROOT_PATH` (the main checkout), reserves free `PORT`/`OVERVIEW_PORT` into `.paradev/ports.env` (gitignored), then runs `pnpm env:check` and fails setup loudly if the environment is unusable. Idempotent; safe on every cloud boot. |
| `[terminals.dev]` | `.paradev/run.sh`     | Sources `ports.env` and runs `pnpm dev:quick` on the workspace's port.                                                                                                                                                                                                              |
| `[ports.web]`     | —                     | Declares port 3000 with `preview = true` for cloud preview URLs. Local workspaces actually serve on the reserved 3100+ port; Paradev auto-detects it.                                                                                                                               |

Personal overrides go in `.paradev/config.local.toml` (gitignored), merged
over the shared config per key.

## Parallel-workspace collision rules

- **Dev server:** `pnpm dev:quick` only. `pnpm dev` starts local
  Redis/Docker on fixed container names and ports that collide across
  worktrees. `dev:quick` is headless against cloud Supabase with no Docker.
- **Ports:** never hardcode 3000 in workspace commands; `setup.sh` reserves
  a free port per worktree and `run.sh` exports it.
- **Shared state:** all workspaces share the same cloud Supabase database —
  concurrent agents can interfere at the data layer. There is no
  per-workspace DB isolation.
- **Per-worktree state is isolated:** `node_modules`, `.next`, `.ci-local/`
  (agent-verify evidence, CodeGraph `local.db` fallback).
- **Sparse checkout stays off:** `audit:compliance`, `audit:tailwind`, and
  `policy:check` scan the whole repo; partial worktrees produce false
  failures.

## Agent settings

- Enable **Settings → Experimental → Wait for workspace setup before
  starting agents** (`wait_for_setup_before_agent` in
  `~/.paradev/local.db`): `install.sh` runs a full `pnpm install`, and an
  agent launched in parallel would hit missing `node_modules`.
- Finish line for agent work is `pnpm agent:verify`, not bare
  `type-check`/`lint` — the gate suite writes the pre-push evidence cache.
