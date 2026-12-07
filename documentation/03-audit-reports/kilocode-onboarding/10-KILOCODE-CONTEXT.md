# 10 — KiloCode Context

**Platform:** Arch-System (Plantcor / Arch OS)
**Repository:** <https://github.com/Timothy191/Arch-System.git>
**Working directory:** /home/tim/Fork/Arch-System
**Branch:** `deploy-main` (tracking `origin/main`)
**Current commit:** `4191116c` (matches `origin/main`; 0 ahead/behind)
**Investigation date:** 2026-12-03
**Classification:** VERIFIED

---

## Repository Identity

Arch-System is a production industrial mining operations portal serving Plantcor / Arch OS. Multi-department dashboards, live SCADA telemetry, shift closeout, and audit-logged RBAC.

**Stack (verified against source):**

- Next.js 16 App Router + React 19
- Turborepo monorepo, pnpm 9.15.9, Node 24
- TypeScript (strict)
- Cloud Supabase (Postgres 17), Redis (local TCP dev / Upstash REST prod)
- Vercel (`arch-system`, region `dub1`)
- Docker, Kubernetes (dormant GitOps path), Rust tooling, Python AI eval

---

## Architecture (Concise)

- **Single deployable app:** `apps/portal` (Next.js 16 App Router)
- **15 shared packages** under `packages/` (`@repo/*`)
- **Route groups:** `(auth)`, `(departments)`, `admin`, `docs`, `hub`, `overview`, `profile`, `privacy`, `offline`
- **13 departments** registered in `libs/features/departments/data-access/src/departments.ts`
- **Edge proxy:** `apps/portal/proxy.ts` → `server/proxy.ts` (session, RBAC, CSP)
- **Server Actions:** `apps/portal/actions.ts` + feature modules (canonical auth→authorize→validate→rate-limit→execute→audit→invalidate→return)
- **Caching:** Next 16 `'use cache'` + `cacheLife()`/`cacheTag()` + Redis L1/L2
- **Surface primitive:** `@repo/ui/GlassCard` (liquid glass refraction, branding from `packages/theme/src/tokens/glass.ts`)
- **Contracts:** `@repo/contract` Zod schemas (93 tables)
- **Migrations:** 192 SQL files, latest v242, RLS on ~126 tables

---

## Governance (Concise)

- **Toolchain:** Node 24, pnpm 9.15.9; run all commands from repo root
- **Verification:** `pnpm agent:verify` (29 gates) before claiming work complete
- **Light mode only:** OKLCH tokens, no `dark:`, no raw hex/rgb
- **Glass surfaces:** `@repo/ui/GlassCard` + branding classes
- **Tailwind budget:** ≤20 utilities/element
- **CSS budget:** ≤115 KB raw CSS under `packages/{theme,ui}/src`
- **RLS:** every `public` table vs `(SELECT auth.uid())` and `public.employees`
- **Boundaries:** `apps/*` ⊄ `packages/database`; `packages/ui` ⊄ DB/Supabase; `packages/theme` ⊄ `packages/ui`; `tools/*` ⊄ apps/`@repo/supabase`
- **Generated files:** never hand-edit; change source and regenerate
- **Commits:** Conventional Commits; `--no-verify`/`--no-gpg-sign` blocked
- **Pre-push:** `agent:verify` unless fresh evidence cache (<15 min)

---

## Current State

| Item                  | State                                                                                        |
| --------------------- | -------------------------------------------------------------------------------------------- |
| Commit alignment      | `HEAD` == `origin/main` (4191116c)                                                           |
| Working tree          | **NOT clean** — 383 modified files, 2 merge conflicts                                        |
| Merge conflicts       | `apps/portal/app/(auth)/login/page.tsx` (`UU`); `packages/ui/src/components/Logo.tsx` (`UU`) |
| Untracked             | `.openship/`, `.swc/`                                                                        |
| Dependencies          | Installed (except `@formkit/auto-animate/react` — npm registry 405)                          |
| MCP onboarding        | 100% PASS (14 servers, 8 client configs)                                                     |
| Environment preflight | PASS                                                                                         |
| Production alignment  | Fully aligned (Vercel path)                                                                  |

---

## Critical Dependencies

- `pnpm` via mise: `export PATH="/home/tim/.local/share/mise/installs/node/24.15.0/bin:$HOME/.cargo/bin:$PATH"`
- `@repo/*` path aliases in `tsconfig.base.json` and `apps/portal/jest.config.cjs` (insertion-ordered — new subpaths need explicit entries)
- Supabase project ref: `mrwhtxbhrzyttlsyuofc`
- Redis: local TCP `127.0.0.1:6379` dev / Upstash REST prod
- Vercel token required for deploy MCP/CLI operations

---

## Engineering Conventions

- **Server Action order:** authenticate → authorize → validate → rate-limit → execute → audit → invalidate → return
- **Response shape:** `ServerActionResponse<T>` = `{success, data?, url?, error?, code?}`
- **Error classes:** `@repo/errors` (`AuthError`, `ForbiddenError`, `ValidationError`, `isAppError`)
- **Cache invalidation:** `updateTags` + Redis tag invalidation
- **Idempotency:** keys on all critical mutations (shift closeout, SMR)
- **Testing:** Jest (portal coverage floor lines 40/branches 27/functions 28/statements 40); Playwright E2E; Storybook axe a11y
- **Biome:** 2-space, 100 cols, single quotes TS / double JSX; `noExplicitAny` and `useSortedClasses` errors
- **Jest moduleNameMapper:** insertion-ordered — new `@repo/*` subpaths need explicit entries

---

## Important Operational Facts

1. **Do not merge, push, or deploy** without explicit owner approval (non-negotiable governance).
2. **Working tree is dirty** — 383 modifications + 2 conflicts block clean workflows.
3. **`apps/portal/AGENTS.md` is generated by `next dev`** — leave its `nextjs-agent-rules` block alone.
4. **`@formkit/auto-animate/react`** excluded from install due to persistent npm registry HTTP 405.
5. **No live DB access** in this environment — cannot verify Supabase schema parity empirically.
6. **Agent ecosystem:** 19 agents (`.agents/agents/`), A2A bus (`.agents/a2a/`), 14 MCP servers (`.mcp.json`), 15 skills, 53 rules — all under `.agents/`.
7. **Reports directory:** `documentation/03-audit-reports/kilocode-onboarding/` contains this onboarding set.

---

## Next Steps for KiloCode

1. Resolve merge conflicts and assess modified files.
2. Run `pnpm agent:verify` to establish gate baseline.
3. Address top security findings (HttpOnly cookies, CSP nonce).
4. Verify live DB schema parity once `DATABASE_URL` is available.
5. Investigate 93-vs-88 contract drift discrepancy.
