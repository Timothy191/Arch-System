# 02 — Architecture Map

**Platform:** Arch-System (Plantcor / Arch OS)
**Investigation date:** 2026-12-03
**Classification:** VERIFIED (read-only investigation)

---

## Monorepo Overview

- **Root:** `/home/tim/Fork/Arch-System`
- **Package manager:** pnpm 9.15.9 (Turborepo)
- **Workspace packages:** 30 (apps/_, packages/_, libs/features/_/_, libs/shared/_, tools/_, scripts/seeds)
- **Catalog deps:** React 19 (`^19.2.7`), TypeScript, cspell shared via `pnpm-workspace.yaml` catalogs

---

## Directory Tree (Top Level)

```
/home/tim/Fork/Arch-System/
├── apps/
│   ├── portal/              # Single deployable Next.js 16 app
│   └── codemap.md
├── packages/                # 15 code packages
│   ├── agents/              # Agent coordination engine
│   ├── code-intelligence/   # tree-sitter symbol search & refactoring safety
│   ├── contract/            # SSoT Zod schemas/DTOs (93 schemas)
│   ├── database/            # SQL migrations SSoT (192 migrations)
│   ├── errors/              # Structured error classes
│   ├── eval/                # Python LLM eval suite
│   ├── intelligence/        # Mining intelligence engines
│   ├── logger/              # Pino structured logging
│   ├── rate-limiter/        # Rate limiting strategies
│   ├── redis/               # Redis client, cache, sessions, streams
│   ├── supabase/            # Supabase clients + Kysely query builder
│   ├── theme/               # OKLCH tokens, Style Dictionary codegen
│   ├── typescript-config/   # Shared tsconfig
│   ├── ui/                  # Radix/shadcn components, GlassCard
│   └── utils/               # 3rd-party integrations (Novu, Inngest, etc.)
├── libs/
│   ├── features/{auth,departments,hub}/
│   └── shared/{data-access,hooks,utils}/
├── tools/                   # agentic-engineer, audits, mcp, repo, scripts, etc.
├── scripts/                 # dev, deploy, setup, sync, monitor, etc.
├── infra/                   # argocd, cloudflared, docker, k8s, monitoring, etc.
├── .agents/                 # Agent ecosystem (agents, a2a, rules, skills, hooks)
├── .mcp.json                # MCP server configuration (14 servers)
├── vercel.json              # Vercel deployment config
├── wrangler.toml            # Cloudflare Workers SCADA edge monitor
└── package.json             # Root (arch-systems v1.6.2)
```

---

## Applications

### `apps/portal` — Sole deployable application (VERIFIED)

**Framework:** Next.js 16 App Router + React 19, Turbopack dev, standalone output (except Vercel).

**Route groups:**

| Route group     | Path                                            | Purpose                                                                                                                                             |
| --------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Root            | `/`                                             | Redirects to `/hub`                                                                                                                                 |
| `(auth)`        | `/login`, `/reset-password`, `/update-password` | Supabase Auth flows                                                                                                                                 |
| `(departments)` | `/<department>/*`                               | Dynamic department workspaces (13 departments)                                                                                                      |
| `admin`         | `/admin/*`                                      | Platform administration (users, fleet, sites, minerals, targets, integrations, audit logs, workflows, Redis, AI metrics, observability, Cloudflare) |
| `docs`          | `/docs/*`                                       | Documentation portal                                                                                                                                |
| `hub`           | `/hub/*`                                        | Executive/presentation hub                                                                                                                          |
| `overview`      | `/overview`                                     | Cross-department operational overview                                                                                                               |
| `profile`       | `/profile`                                      | User profile                                                                                                                                        |
| `privacy`       | `/privacy`                                      | Privacy policy                                                                                                                                      |
| `offline`       | `/offline`                                      | Offline fallback                                                                                                                                    |

**Error boundaries:** `error.tsx` (root + per-segment), `not-found.tsx`, `global-error.tsx`.

**API routes:** 42 segments under `app/api/` including control-room, access-control, auth, cron, health, metrics, integrations, ml, scada, webhooks, workflows.

**Server Actions:** `app/actions.ts` (logout, speculativeEmbedShiftLog, revalidateRSC, generateMonthlyReport) + feature-scoped action modules. Canonical order: authenticate → authorize → validate → rate-limit → execute → audit → invalidate → return.

**Middleware replacement:** `apps/portal/proxy.ts` (Next 16 edge proxy) delegates to `server/proxy.ts` for Supabase session refresh, RBAC gating, Redis-cached dept resolution, CSP generation.

---

## Packages (15 code packages)

| Package                   | Purpose                                                                                   | Entry            | Key Deps                                                  | Confidence |
| ------------------------- | ----------------------------------------------------------------------------------------- | ---------------- | --------------------------------------------------------- | ---------- |
| `@repo/agents`            | Agent coordination engine & specialists                                                   | `./src/index.ts` | `ai`, `openai`, `@openrouter/ai-sdk-provider`, `langfuse` | VERIFIED   |
| `@repo/code-intelligence` | tree-sitter symbol search, context assembly                                               | `dist/index.js`  | `tree-sitter` (optional)                                  | VERIFIED   |
| `@repo/contract`          | SSoT Zod schemas/DTOs (93 table schemas)                                                  | `./src/index.ts` | zod                                                       | VERIFIED   |
| `@repo/database`          | SQL migrations SSoT for Supabase                                                          | `./migrations/*` | squawk-cli, supabase                                      | VERIFIED   |
| `@repo/errors`            | Structured error classes w/ context+cause                                                 | `./src/index.ts` | none                                                      | VERIFIED   |
| `@repo/eval`              | Python LLM eval suite                                                                     | scripts only     | pytest/uv                                                 | VERIFIED   |
| `@repo/intelligence`      | Mining intelligence engines (telemetry anomaly, predictive maintenance FMEA, forecasting) | `./src/`         | `@repo/contract`, `@repo/errors`                          | VERIFIED   |
| `@repo/logger`            | Pino structured logging                                                                   | `./src/index.ts` | `pino`                                                    | VERIFIED   |
| `@repo/rate-limiter`      | Fixed/sliding/token-bucket limiting (memory/Redis)                                        | `./src/index.ts` | none                                                      | VERIFIED   |
| `@repo/redis`             | Redis client, cache, sessions, streams, locks, analytics                                  | `./src/index.ts` | `redis` ^4.7                                              | VERIFIED   |
| `@repo/supabase`          | Supabase clients + Kysely query builder                                                   | `./src/`         | `@supabase/ssr`, `kysely`, `pg`                           | VERIFIED   |
| `@repo/theme`             | OKLCH tokens, Style Dictionary codegen, Tailwind preset                                   | `./src/`         | style-dictionary                                          | VERIFIED   |
| `@repo/typescript-config` | Shared tsconfig                                                                           | config-only      | none                                                      | VERIFIED   |
| `@repo/ui`                | Radix/shadcn components, GlassCard, ~90 subpath exports                                   | `./src/index.ts` | `@repo/theme`, radix, cva, clsx, framer-motion            | VERIFIED   |
| `@repo/utils`             | 3rd-party integrations (Novu, Inngest, Excel, n8n)                                        | `./src/`         | `@novu/node`, `inngest`, `prom-client`                    | VERIFIED   |

---

## Libraries

### `libs/features/`

- **auth:** data-access, ui, utils (`use-login` hook)
- **departments:** data-access (department registry SSoT — 13 departments), ui
- **hub:** ui

### `libs/shared/`

- **data-access**, **hooks**, **utils** — `loadSecretFiles`, env validation via `@t3-oss/env-nextjs`

---

## Architectural Patterns

1. **Next.js 16 App Router** with route groups `(auth)`, `(departments)`; `'use cache'` directive + `cacheLife()`/`cacheTag()` + Redis L1/L2 caching.
2. **Server Components by default; Client Components (`'use client'`)** for interactivity islands (GlassCard, layout overlays).
3. **Server Actions** follow canonical authenticate→authorize→validate→rate-limit→execute→audit→invalidate→return pattern.
4. **GlassCard pattern** — universal surface primitive with liquid glass refraction engine, 5 variants, branding classes from `packages/theme/src/tokens/glass.ts`.
5. **Department routing** — static routes for major depts + dynamic `[department]` for shared sub-features; `DEPARTMENTS[]` registry SSoT (13 departments).
6. **Offline-first** — `useOfflineQueue`, `usePitConnectivity` hooks for unreliable mine-site networks.
7. **Idempotency keys** on all critical mutations (shift closeout, SMR updates).
8. **Atomic Supabase RPCs** for transactional integrity (`atomic_shift_closeout`, `apply_offline_mutations`).
9. **Inngest** for background jobs (AI embeddings, shift closeout reports).
10. **Zod contracts** (`@repo/contract`) for runtime validation of all payloads.
11. **Semantic OKLCH tokens** — light mode only; no raw hex/rgb; no `dark:` utilities.
12. **Tailwind budget** — ≤20 utilities/element; extracted to CVA/`cn()` constants.

---

## Dependency & Boundary Rules (enforced by gates)

| Rule                                         | Enforcement                                  | Confidence        |
| -------------------------------------------- | -------------------------------------------- | ----------------- |
| `apps/*` never import `packages/database`    | `policy:check`, `cycles`, `audit:compliance` | VERIFIED (config) |
| `packages/ui` never import database/Supabase | `policy:check`                               | VERIFIED (config) |
| `packages/theme` never import `packages/ui`  | `policy:check`                               | VERIFIED (config) |
| `tools/*` never import apps/`@repo/supabase` | `policy:check`                               | VERIFIED (config) |
| Packages/libs never import apps              | `policy:check`                               | VERIFIED (config) |

Runtime enforcement of boundary gates: DOCUMENTED BUT UNVERIFIED (gates not executed during read-only mission).

---

## Diagrams

### High-level component relationship

```mermaid
graph TD
    User[User Browser] --> Vercel[Vercel Edge/Serverless]
    Vercel --> NextApp[Next.js 16 App Router<br/>apps/portal]
    NextApp --> Supabase[Supabase Postgres 17<br/>Project: mrwhtxbhrzyttlsyuofc]
    NextApp --> Redis[Redis L1/L2<br/>local TCP dev / Upstash REST prod]
    NextApp --> Inngest[Inngest background jobs]
    NextApp --> MCP[MCP Servers<br/>14 servers via .mcp.json]
    NextApp --> Agents[Agent Ecosystem<br/>19 agents via .agents/]
    NextApp --> Packages[@repo/* packages<br/>15 shared packages]
    Agents --> A2A[A2A Bus<br/>event log + registry]
    Supabase --> RLS[RLS Policies<br/>~126 tables]
```

### Data flow (shift closeout example)

```mermaid
sequenceDiagram
    participant User
    participant UI as React UI (GlassCard)
    participant API as API Route<br/>api/control-room/shift-closeout
    participant RPC as Supabase RPC<br/>atomic_shift_closeout
    participant DB as Postgres 17<br/>RLS + audit_logs
    participant Inngest as Inngest
    participant Redis as Redis L1/L2

    User->>UI: Submit shift closeout
    UI->>API: POST with idempotency key
    API->>Redis: Deduplication check
    API->>RPC: Execute atomic closeout
    RPC->>DB: Apply SMR mutations + RLS
    DB-->>RPC: Commit
    RPC-->>API: Result
    API->>Inngest: Trigger report generation
    API->>Redis: Invalidate cache tags
    API-->>UI: Closeout confirmed
    UI-->>User: Display confirmation
```
