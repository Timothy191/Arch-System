# AGENTS.md

This file provides guidance to every AI agent working with code, research, operations, and documentation in this repository.

## Command authority — mandatory

`.agents/command/CHARTER.md` is the highest-priority operational policy for all agents. Read it before any non-trivial task. It overrides conflicting legacy instructions elsewhere in the repository. The project owner is the final authority. Agents may research and prepare changes autonomously within scope, but must never merge to `main`, push directly to `main`, deploy to production, change production secrets/domains/environments, or perform destructive production/database actions without explicit approval for that exact action. All code changes go through an isolated branch and pull request. A passing gate is evidence, not deployment authorization. Never weaken a gate to make a task pass.

Arch-System (Plantcor / Arch OS) is a production industrial mining portal: multi-department dashboards, live SCADA telemetry, shift closeout, and audit-logged RBAC. Next.js 16 App Router + React 19 monorepo, Turborepo, cloud Supabase (Postgres 17), Redis (local TCP in dev, Upstash REST in production), deployed to the Vercel project `arch-system`.

## Structure

- `apps/portal`: Next.js 16 App Router; `proxy.ts` delegates to `server/proxy.ts` (replaces `middleware.ts`); path aliases `@/*` and `~/*` resolve to `apps/portal/*`.
- `libs/`: feature slices `libs/features/{auth,departments,hub}` and shared code `libs/shared/{data-access,hooks,utils}`.
- `packages/`: `contract`, `database`, `supabase`, `theme`, `ui`, `redis`, `rate-limiter`, `logger`, `errors`, `eval`, `agents`, `code-intelligence`, `intelligence`, `utils`, `typescript-config`.

## Request and data flow

- `apps/portal/proxy.ts` sets tracing and CSP, then `server/proxy.ts` refreshes the Supabase session, gates routes by role and department, and resolves department slugs to UUIDs. Sessions and lookups are cached in Redis.
- `public.employees` is the authorization source of truth. Server code authorizes against it in addition to RLS.
- Schema changes flow from `packages/database/migrations/` to generated types in `@repo/supabase`, with matching Zod schemas in `@repo/contract`.
- `workers/scada-monitor.js` is a standalone, read-only Cloudflare Worker. Do not deploy it without explicit project-owner approval.

## Toolchain

- Node 24 and pnpm 9.15.9 only (`mise.toml`, `.node-version`, `packageManager`, `engine-strict=true`). Run every command from this repo root.
- If `pnpm` is missing from `PATH`: `export PATH="/home/tim/.local/share/mise/installs/node/24.15.0/bin:$HOME/.cargo/bin:$PATH"`.
- `pnpm dev:quick` starts the portal headless against cloud Supabase without Docker; `pnpm dev` also brings up local Redis and RedisInsight.

## Commands

`type-check`, `lint`, `test`, and `build` work as expected. These do not:

| Command                                          | Purpose                                                                                                                                             |
| :----------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm agent:start` / `pnpm agent:finish`         | Use for isolated task tracking and branch work only; do not invoke merge/push/deploy modes. Open a PR for review. See `.agents/command/CHARTER.md`. |
| `pnpm agent:verify` (`:fast`)                    | Fail-fast gate suite (numbered through 29; count is dynamic). Writes `.ci-local/agent-verify-evidence.json`; `--fast` skips gates 16–23.            |
| `pnpm --filter @repo/theme codegen`              | Regenerates `packages/theme/src/tokens/{generated,generated-sd}.ts` and `src/css/variables-generated.css`.                                          |
| `pnpm --filter @repo/database db:types`          | Alias for `@repo/supabase supabase:gen-types`; regenerates `packages/supabase/src/database.types.ts`.                                               |
| `pnpm turbo run build --filter=@repo/contract`   | Rebuilds `./dist/` types after editing `@repo/contract` schemas.                                                                                    |
| `pnpm policy:check`                              | Machine-enforced dependency boundaries plus the security registry. Run `pnpm policy:gen` after editing `tools/repo/policy/`.                        |
| `pnpm audit:drift`                               | Zod contract ↔ database parity.                                                                                                                     |
| `pnpm audit:compliance`                          | Static invariant sweep (tokens, RSC, caching, RLS, hooks, agents).                                                                                  |
| `pnpm ci:reindex && pnpm ci:snapshot`            | Rebuild the CodeGraph index, then snapshot it. This order, before `pnpm audit:code-intelligence`.                                                   |
| `pnpm test:coverage:changed`                     | ≥70% lines and statements on changed portal runtime files versus `origin/main`.                                                                     |
| `pnpm lint:migrations` / `pnpm db:migrate:check` | Squawk + RLS lint; migration drift and rollback checks.                                                                                             |
| `pnpm test:redis:integration`                    | Live TCP suites; run `pnpm redis:up` first.                                                                                                         |
| `pnpm token:budget-check`                        | Instruction-file byte ceiling (40 KB across AGENTS/GEMINI/CLAUDE and peers).                                                                        |
| `pnpm mcp:verify`                                | Validates `.mcp.json`.                                                                                                                              |
| `pnpm env:check`                                 | Validates `apps/portal/.env` against `libs/shared/utils/src/env.ts`.                                                                                |

Single portal test: `pnpm --filter portal test -- --testPathPatterns="name"`. Jest 30 takes the plural `--testPathPatterns`; the singular form silently matches nothing.

Other test entry points:

- One Jest package: `pnpm --filter @repo/<name> exec jest <pattern>`
- One department: `pnpm test:dept <slug>`
- SCADA worker: `pnpm test:workers`
- E2E: `pnpm test:e2e` (needs the portal on `:3000` and Chromium)

Environment gates: `RUN_LIVE_E2E=1` enables live E2E inside `agent:verify`; `CODEGRAPH_STRICT=1` makes a missing CodeGraph index fail hard; `FORCE_AGENT_VERIFY=1` bypasses the pre-push evidence cache.

## Invariants enforced by gates

- **Light mode only.** Semantic OKLCH tokens from `@repo/theme`; no `dark:` utilities and no raw hex or rgb values (`pnpm audit:tokens`).
- **Glass surfaces.** Panels, forms, and floating bars use `@repo/ui/GlassCard` with the branding classes from `packages/theme/src/tokens/glass.ts`: `liquid-glass-light gold-steel-border gold-steel-border-slim border border-white/25 bg-[var(--material-ultra-thin)] shadow-diffusion-sm backdrop-blur-md`.
- **Tailwind budget.** At most 20 utilities per element (`pnpm audit:tailwind`); extract repeated chains into CVA variants or `cn()` constants.
- **CSS budget.** Raw CSS under `packages/{theme,ui}/src` stays ≤115 KB (`pnpm lint:css-perf`; gate 19). Re-run it after your final CSS edit.
- **RLS.** Every `public` table enables RLS against `(SELECT auth.uid())` and `public.employees`.
- **Boundaries.** `apps/*` never import `packages/database`; `packages/ui` never imports database or Supabase; `packages/theme` never imports `packages/ui`; `tools/*` never import apps or `@repo/supabase`; packages and libs never import apps.
- **Generated files.** `protect-paths.sh` blocks hand-edits of `*.generated.*`, theme `variables-generated.css` / `tokens/generated.ts` / `generated-sd.ts`, `packages/supabase/src/database.types.ts`, `packages/supabase/migrations/*` (edit `packages/database/migrations/`), `codebase-maps/latest/*`, `config/tools/eslint.boundaries.cjs`, `tools/scripts/ci-{reindex,snapshot}.cjs`, and `.agents/memory_base/index-snapshot.json`. Change the source and regenerate.

## Resources

Use the full surface: CodeGraph (`codemap`) for structure, skills via the Skill tool, `memory-gateway-mcp` for recall, subagents for parallel exploration, and a real browser for UI verification. `.agents/rules/universal-agent-workflow.md` defines the per-change verification floor.

## Gotchas

- **Next 16 differs from training data.** Read `apps/portal/node_modules/next/dist/docs/` (`cacheTag`, `revalidateTag`, `updateTag`, `cacheLife`) before writing cache, proxy, or Server Function code.
- **Route Handler cache invalidation.** `updateTag()` is Server Actions only; Route Handlers must use `revalidateTagInRouteHandler(tag, 'max' | { expire: 0 })` or `revalidateTagsInRouteHandler(...)`.
- **Supabase SSR cache headers.** `@supabase/ssr` `setAll(cookiesToSet, headers)` must apply both cookies and `Cache-Control`/`Expires`/`Pragma` headers to responses and redirects.
- **Jest `moduleNameMapper` is insertion-ordered.** A new `@repo/*` subpath without an explicit entry in `apps/portal/jest.config.cjs` (and `tsconfig.base.json`) resolves to the wrong path instead of erroring.
- **`apps/portal/AGENTS.md` is generated by `next dev`.** Leave its `nextjs-agent-rules` block alone.
- **Commits.** Conventional Commits, enforced by commitlint. `--no-verify` and `--no-gpg-sign` are blocked by `.qoder/hooks/commit-guard.sh`.
- **Pre-push** runs `agent:verify` unless `.ci-local/agent-verify-evidence.json` matches the current tree, has every gate passed, and is under 15 minutes old.
- **Biome** uses 2-space indent, 100 columns, single quotes in TS and double in JSX; `noExplicitAny` and `useSortedClasses` (`cn`/`clsx`/`cva`/`twMerge`) are errors. Several a11y rules are off in Biome because Playwright and Storybook axe enforce them.
- **Portal coverage floor:** lines 40, branches 27, functions 28, statements 40 (`apps/portal/jest.config.cjs`).
- **CodeGraph DB** resolves `CODEGRAPH_DB` → `~/local.db` → `.ci-local/local.db`. Never hand-edit it.
- **Release gate.** Passing `pnpm agent:verify` is evidence only. Create/update a pull request and wait for explicit project-owner approval before merge, pushing to `main`, or production deployment. See `.agents/command/CHARTER.md`.
- **Directive symlinks.** `CLAUDE.md` and `.cursorrules` are symlinks to `GEMINI.md` — keep them symlinked (Gate 29 enforces `CLAUDE.md -> GEMINI.md`).
- **Agent-content change sync.** Editing any agent-content file (`AGENTS.md`, `GEMINI.md`, `.agents/*`, `.qoder/*`, `.cursor/rules/*`, `AGENT_TRACER.md`) triggers Gate 29 (`docs.change-sync`): include a companion update under `docs/agents/agentic-engineer/` or `documentation/07-agentic-systems/` (or run `pnpm agent:engineer:docs --write`).
- **Single tracer.** `AGENT_TRACER.md` is a single consolidated root file — never create per-package `*/AGENT_TRACER.md` files (`pnpm audit:agents:check`).
- **Pre-commit hook.** `.husky/pre-commit` runs `node tools/scripts/quality-gate-pre-commit.cjs` (QG-1), not just `lint-staged`.
- **Paradev workspaces.** Each workspace is a git worktree with `.paradev/` lifecycle scripts; `pnpm dev:quick` (the `.paradev/run.sh` command) is the only dev server to use there — `pnpm dev` starts local Redis/Docker on fixed ports that collide across workspaces. Per-workspace `PORT`/`OVERVIEW_PORT` come from `.paradev/ports.env`, written by `setup.sh`.

## Where the detail lives

This file stays short on purpose. Before working in a domain, read the matching file in `.agents/rules/` (e.g., `execution-guardrails.md`, `mandatory-ai-engineering-governance.md`, `api-guidelines.md`, `database-migrations.md`, `redis-capabilities.md`, `nextjs-16-caching.md`, `tailwind-utility-composition.md`, `testing-rules.md`, `universal-agent-workflow.md`). The canonical Server Action order (authenticate → authorize → validate → rate-limit → execute → audit → invalidate → return) is in `api-guidelines.md`. Scoped Cursor rules live in `.cursor/rules/`; repeatable workflows in `.qoder/skills/`.
