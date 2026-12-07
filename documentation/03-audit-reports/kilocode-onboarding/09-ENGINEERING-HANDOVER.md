# 09 — Engineering Handover

**Platform:** Arch-System (Plantcor / Arch OS)
**Investigation date:** 2026-12-03
**Classification:** VERIFIED

---

## How Another AI Assistant Should Understand This System

Arch-System is a production industrial mining operations portal. It is a **monorepo** (Turborepo, pnpm 9.15.9, Node 24) with a **single deployable Next.js 16 app** (`apps/portal`) and **15 shared packages** under `packages/`. It is deployed to **Vercel** (`arch-system`, region `dub1`) backed by **cloud Supabase** (Postgres 17) and **Redis** (local TCP dev / Upstash REST prod). A substantial **agent ecosystem** (19 agents, A2A bus, 14 MCP servers, 15 skills, 53 rules) lives under `.agents/`.

---

## Important Paths

| Path                                                  | Purpose                                                             |
| ----------------------------------------------------- | ------------------------------------------------------------------- |
| `AGENTS.md`                                           | Canonical agent guidance (toolchain, gates, invariants, gotchas)    |
| `package.json`                                        | Root scripts (build, test, lint, agent:verify, deploy, mcp:onboard) |
| `pnpm-workspace.yaml`                                 | Workspace package globs + catalog deps                              |
| `turbo.json`                                          | Build/test/lint pipelines + remote caching                          |
| `tsconfig.base.json`                                  | Path aliases (`@repo/*`, `@/`)                                      |
| `biome.json`                                          | Lint/format rules                                                   |
| `apps/portal/`                                        | Sole deployable Next.js 16 app                                      |
| `apps/portal/app/`                                    | App Router route groups                                             |
| `apps/portal/proxy.ts`                                | Next 16 edge proxy (middleware replacement)                         |
| `apps/portal/server/proxy.ts`                         | Session refresh, RBAC, dept resolution, CSP                         |
| `apps/portal/actions.ts`                              | Server Actions                                                      |
| `apps/portal/app/api/`                                | 42 API route segments                                               |
| `packages/contract/`                                  | SSoT Zod schemas (93 tables)                                        |
| `packages/database/migrations/`                       | SQL migrations SSoT (192 files, latest v242)                        |
| `packages/supabase/src/database.types.ts`             | Generated DB types (9,023 lines)                                    |
| `packages/ui/src/components/GlassCard.tsx`            | Universal surface component                                         |
| `packages/theme/src/tokens/glass.ts`                  | Glass branding tokens                                               |
| `.mcp.json`                                           | 14 MCP server configurations                                        |
| `.agents/agents/`                                     | 19 agent definitions                                                |
| `.agents/a2a/`                                        | A2A bus, registry, schemas, whiteboard                              |
| `.agents/rules/`                                      | 53 governance rules                                                 |
| `.github/workflows/`                                  | 11 CI/CD workflows                                                  |
| `vercel.json`                                         | Vercel deployment config                                            |
| `.env`                                                | Environment variables (gitignored, 0600)                            |
| `.env.integrations`                                   | Integration credentials (gitignored)                                |
| `documentation/03-audit-reports/kilocode-onboarding/` | This onboarding report set                                          |

---

## Key Commands (run from repo root)

```
export PATH="/home/tim/.local/share/mise/installs/node/24.15.0/bin:$HOME/.cargo/bin:$PATH"

pnpm install                 # Install dependencies
pnpm type-check              # Turbo type-check (concurrency 2)
pnpm lint                    # Biome lint via turbo
pnpm test                    # Turbo test (concurrency 4)
pnpm build                   # sync-assets + patch-glass-css + turbo build
pnpm agent:verify            # 29-gate verification suite
pnpm agent:verify:fast       # Skips gates 16-23
pnpm mcp:onboard             # Register MCP servers across agent clients
pnpm mcp:verify              # Validate .mcp.json
pnpm env:check               # Validate apps/portal/.env
pnpm policy:check            # Dependency boundaries + security registry
pnpm audit:drift             # Zod contract <-> DB parity
pnpm audit:compliance        # Static invariant sweep
pnpm audit:tokens            # OKLCH light-mode tokens
pnpm audit:tailwind          # <=20 utilities per element
pnpm lint:css-perf           # CSS budget <=115 KB
pnpm db:migrate:check        # Migration drift/rollback checks
pnpm test:redis:integration  # Live TCP Redis suites (requires redis:up first)
pnpm deploy:vercel:prod      # Deploy to Vercel production
```

**Single portal test:** `pnpm --filter portal test -- --testPathPatterns="name"` (plural form required; singular silently matches nothing).

---

## Constraints & Governance (Non-Negotiable)

1. **Do not merge, push, or deploy** without explicit owner approval.
2. **Do not modify** production database structures, env vars, Vercel config, DNS, or CI/CD workflows.
3. **Do not expose or print secrets** — reference key names only.
4. **Light mode only** — semantic OKLCH tokens from `@repo/theme`; no `dark:` utilities, no raw hex/rgb.
5. **Glass surfaces** — use `@repo/ui/GlassCard` with branding classes from `packages/theme/src/tokens/glass.ts`.
6. **Tailwind budget** — ≤20 utilities per element; extract to CVA/`cn()` constants.
7. **CSS budget** — raw CSS under `packages/{theme,ui}/src` ≤115 KB.
8. **RLS** — every `public` table enables RLS against `(SELECT auth.uid())` and `public.employees`.
9. **Boundaries** — `apps/*` ⊄ `packages/database`; `packages/ui` ⊄ database/Supabase; `packages/theme` ⊄ `packages/ui`; `tools/*` ⊄ apps/`@repo/supabase`; packages/libs ⊄ apps.
10. **Generated files** — never hand-edit `*.generated.*`, theme generated files, `database.types.ts`, migrations, codebase-maps, etc. Change source and regenerate.
11. **Commits** — Conventional Commits enforced by commitlint; `--no-verify`/`--no-gpg-sign` blocked.
12. **Pre-push** — runs `agent:verify` unless evidence cache is fresh (<15 min, all gates passed).
13. **Next 16** — read `node_modules/next/dist/docs/` (`cacheTag`, `revalidateTag`, `updateTag`, `cacheLife`) before writing cache/Server Action code.
14. **Biome** — 2-space indent, 100 columns, single quotes TS / double JSX; `noExplicitAny` and `useSortedClasses` are errors.

---

## Existing Agents (for delegation)

| Agent                          | Best For                                     |
| ------------------------------ | -------------------------------------------- |
| `database-architect`           | PostgreSQL schemas, migrations, RLS InitPlan |
| `security-quality-gatekeeper`  | Boundary/TS/Biome/SQL-injection audit        |
| `critique-council-reviewer`    | Independent feasibility/RLS review           |
| `telemetry-codebase-architect` | Topology maps, contract drift audit          |
| `ui-engineer`                  | React 19 components, OKLCH tokens            |
| `responder-orchestrator`       | Goal decomposition, A2A delegation           |
| `system-simplifier`            | Dead code, bundle, dependency pruning        |
| `github-workflow-specialist`   | GitHub PR automation, CI/CD                  |

---

## Tool Availability

| Tool                       | Status                                                                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------------------ |
| pnpm 9.15.9                | Installed (via mise)                                                                                   |
| Node 24.15.0               | Installed (via mise)                                                                                   |
| Dependencies               | Installed (30 workspace projects); `@formkit/auto-animate/react` excluded due to npm registry HTTP 405 |
| MCP onboarding             | 100% PASS across all 8 agent client configs                                                            |
| Environment preflight      | PASS                                                                                                   |
| Live DB access             | BLOCKED (no `DATABASE_URL` in this environment)                                                        |
| Vercel/Supabase remote MCP | Configured but requires tokens (`SUPABASE_MCP_TOKEN`, `VERCEL_TOKEN`, etc.)                            |

---

## Current Blockers

1. **Working tree not clean** — 383 modified files + 2 merge conflicts (`apps/portal/app/(auth)/login/page.tsx`, `packages/ui/src/components/Logo.tsx`). Must be resolved before any clean commit/push workflow.
2. **npm registry HTTP 405** — `@formkit/auto-animate/react` cannot be fetched; excluded from `apps/portal/package.json` to allow install to complete.
3. **No live DB access** — Cannot empirically verify Supabase schema vs contract parity without `DATABASE_URL`.

---

## Next Investigation Priorities

1. Resolve the 2 merge conflicts and assess the 383 modified files.
2. Run `pnpm agent:verify` to establish the gate baseline.
3. Verify live DB schema parity (`pnpm audit:drift`) once `DATABASE_URL` is available.
4. Investigate the 93-vs-88 contract drift discrepancy.
5. Address the top security findings (HttpOnly cookies, CSP nonce).
6. Confirm production deployment commit alignment with GitHub main.
