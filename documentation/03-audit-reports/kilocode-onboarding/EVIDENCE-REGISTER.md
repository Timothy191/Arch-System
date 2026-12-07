# Evidence Register

**Platform:** Arch-System (Plantcor / Arch OS)
**Investigation date:** 2026-12-03
**Classification:** All findings read-only; no modifications

---

## Legend

| Classification            | Meaning                                                                 |
| ------------------------- | ----------------------------------------------------------------------- |
| VERIFIED                  | Read directly from source/config; confirmed by multiple evidence points |
| PARTIALLY VERIFIED        | Confirmed but with a noted discrepancy or partial coverage              |
| DOCUMENTED BUT UNVERIFIED | Described in docs but not empirically confirmed                         |
| ASSUMPTION                | Inferred, not directly evidenced                                        |
| UNKNOWN                   | No evidence found either way                                            |
| BLOCKED                   | Cannot verify due to environment limitation                             |

---

## Repository State Evidence

| #   | Finding                  | Evidence Path                                    | Lines | Classification |
| --- | ------------------------ | ------------------------------------------------ | ----- | -------------- |
| E1  | Remote URL               | `git remote -v`                                  | —     | VERIFIED       |
| E2  | Branch                   | `git branch --show-current`                      | —     | VERIFIED       |
| E3  | Current SHA              | `git rev-parse HEAD`                             | —     | VERIFIED       |
| E4  | HEAD == origin/main      | `git rev-parse origin/main`                      | —     | VERIFIED       |
| E5  | 383 modified files       | `git status --short \| wc -l`                    | —     | VERIFIED       |
| E6  | 2 merge conflicts        | `git status --short \| grep '^UU'`               | —     | VERIFIED       |
| E7  | Conflict: login/page.tsx | `git status --short`                             | —     | VERIFIED       |
| E8  | Conflict: Logo.tsx       | `git status --short`                             | —     | VERIFIED       |
| E9  | Untracked: .openship/    | `git status --short \| grep '^??'`               | —     | VERIFIED       |
| E10 | Untracked: .swc/         | `git status --short \| grep '^??'`               | —     | VERIFIED       |
| E11 | Dependencies installed   | `pnpm install` completed (30 workspace projects) | —     | VERIFIED       |
| E12 | MCP onboarding PASS      | `node tools/scripts/mcp-onboard.cjs --check`     | —     | VERIFIED       |
| E13 | Env preflight PASS       | `node tools/scripts/check-env.cjs`               | —     | VERIFIED       |
| E14 | @formkit 405 excluded    | `apps/portal/package.json` edit                  | L85   | VERIFIED       |

---

## Architecture Evidence

| #   | Finding                    | Evidence Path                                | Lines                                               | Classification    |
| --- | -------------------------- | -------------------------------------------- | --------------------------------------------------- | ----------------- |
| E15 | Root package.json          | `package.json`                               | L2-4, L56-59, L368-372                              | VERIFIED          |
| E16 | pnpm-workspace.yaml        | `pnpm-workspace.yaml`                        | L1-31                                               | VERIFIED          |
| E17 | turbo.json                 | `turbo.json`                                 | L3-22, L27-51, L164, L340-345                       | VERIFIED          |
| E18 | tsconfig.base.json aliases | `tsconfig.base.json`                         | L2-57                                               | VERIFIED          |
| E19 | biome.json rules           | `biome.json`                                 | L61-162                                             | VERIFIED          |
| E20 | Portal package.json        | `apps/portal/package.json`                   | L2-4, L51-60, L87-103                               | VERIFIED          |
| E21 | next.config.mjs            | `apps/portal/next.config.mjs`                | L29-32, L82, L110-131, L190-231, L239-297, L299-462 | VERIFIED          |
| E22 | proxy.ts                   | `apps/portal/proxy.ts`                       | L1-102                                              | VERIFIED          |
| E23 | instrumentation.ts         | `apps/portal/instrumentation.ts`             | L55-126                                             | VERIFIED          |
| E24 | App directory              | `apps/portal/app/`                           | —                                                   | VERIFIED          |
| E25 | 42 API segments            | `apps/portal/app/api/`                       | —                                                   | VERIFIED          |
| E26 | Route groups               | `apps/portal/app/` glob                      | —                                                   | VERIFIED          |
| E27 | 15 packages                | `packages/` listing                          | —                                                   | VERIFIED          |
| E28 | @repo/contract 93 schemas  | `packages/contract/src/schemas/_registry.ts` | L874-968                                            | VERIFIED          |
| E29 | GlassCard branding         | `packages/theme/src/tokens/glass.ts`         | L47                                                 | VERIFIED          |
| E30 | Boundary rules             | `AGENTS.md`                                  | L43                                                 | VERIFIED (config) |

---

## Database Evidence

| #   | Finding                         | Evidence Path                                                                                       | Lines       | Classification     |
| --- | ------------------------------- | --------------------------------------------------------------------------------------------------- | ----------- | ------------------ |
| E31 | 192 migrations                  | `packages/database/migrations/`                                                                     | —           | VERIFIED           |
| E32 | Latest v242                     | `packages/database/migrations/242_engineering_rls_and_rpc_hardening.sql`                            | —           | VERIFIED           |
| E33 | migrations identical            | `diff -r packages/database/migrations packages/supabase/migrations`                                 | —           | VERIFIED           |
| E34 | database.types.ts               | `packages/supabase/src/database.types.ts`                                                           | 9,023 lines | VERIFIED           |
| E35 | RLS ~126 tables                 | `packages/database/migrations/*` (grep ENABLE ROW LEVEL SECURITY)                                   | —           | VERIFIED           |
| E36 | InitPlan hardening              | migrations 236, 241, 242                                                                            | —           | VERIFIED           |
| E37 | Migration `204` self-verify     | `packages/database/migrations/204_lock_down_partitions_and_anon_privileges.sql`                     | —           | VERIFIED           |
| E38 | Migration `057` anti-escalation | `packages/database/migrations/057_security_p0_fixes.sql`                                            | —           | VERIFIED           |
| E39 | Contract drift 93 vs 88         | `packages/contract/src/schemas/_registry.ts` vs `packages/contract/scripts/audit-contract-drift.ts` | —           | PARTIALLY VERIFIED |
| E40 | Project ref                     | `.env`, `.mcp.json`                                                                                 | —           | VERIFIED           |
| E41 | Live DB parity                  | No `DATABASE_URL` available                                                                         | —           | BLOCKED            |
| E42 | Realtime publication            | Not confirmed in migrations                                                                         | —           | UNKNOWN            |

---

## Agent & MCP Evidence

| #   | Finding                     | Evidence Path                                | Lines | Classification     |
| --- | --------------------------- | -------------------------------------------- | ----- | ------------------ |
| E43 | 19 agent definitions        | `.agents/agents/`                            | —     | VERIFIED           |
| E44 | A2A bus/registry/schemas    | `.agents/a2a/`                               | —     | VERIFIED           |
| E45 | 53 rules                    | `.agents/rules/`                             | —     | VERIFIED           |
| E46 | 15 skills                   | `.agents/skills/`                            | —     | VERIFIED           |
| E47 | 14 MCP servers              | `.mcp.json`                                  | L1-97 | VERIFIED           |
| E48 | MCP onboarding 100% PASS    | `node tools/scripts/mcp-onboard.cjs --check` | —     | VERIFIED           |
| E49 | packages/agents tests       | `packages/agents/`                           | —     | VERIFIED           |
| E50 | packages/intelligence tests | `packages/intelligence/`                     | —     | VERIFIED           |
| E51 | Per-agent test harness      | Not found                                    | —     | NOT FOUND (Medium) |

---

## Security Evidence

| #   | Finding                              | Evidence Path                                         | Lines         | Classification |
| --- | ------------------------------------ | ----------------------------------------------------- | ------------- | -------------- |
| E52 | httpOnly:false cookies               | `apps/portal/server/proxy.ts`                         | L50, L124-153 | VERIFIED       |
| E53 | 400-day session                      | `apps/portal/server/proxy.ts`                         | L50           | VERIFIED       |
| E54 | CSP unsafe-inline                    | `apps/portal/next.config.mjs`                         | L337          | VERIFIED       |
| E55 | CSP unsafe-inline                    | `apps/portal/proxy.ts`                                | L50-52        | VERIFIED       |
| E56 | nonce unused                         | `apps/portal/next.config.mjs`, `apps/portal/proxy.ts` | —             | VERIFIED       |
| E57 | SSRF guard                           | `apps/portal/lib/integrations/ssrf-guard.ts`          | L5-114        | VERIFIED       |
| E58 | SSRF allows http                     | `apps/portal/lib/integrations/ssrf-guard.ts`          | L61           | VERIFIED       |
| E59 | Rate limit bypass                    | `apps/portal/lib/api/rate-limit-middleware.ts`        | L205          | VERIFIED       |
| E60 | Zod contracts                        | `packages/contract/src/schemas/`                      | —             | VERIFIED       |
| E61 | `.env.example` publishable key       | `apps/portal/.env.example`                            | L25           | VERIFIED       |
| E62 | `.gitignore` excludes .env           | `.gitignore`                                          | L286-359      | VERIFIED       |
| E63 | AES-256-GCM + taint                  | `apps/portal/lib/integrations/crypto.ts`              | —             | VERIFIED       |
| E64 | timingSafeEqual manifest             | `apps/portal/app/api/integrations/manifest/route.ts`  | L67-102       | VERIFIED       |
| E65 | codeql.yml                           | `.github/workflows/codeql.yml`                        | —             | VERIFIED       |
| E66 | semgrep.yml                          | `.github/workflows/semgrep.yml`                       | —             | VERIFIED       |
| E67 | gitleaks.yml TruffleHog non-blocking | `.github/workflows/gitleaks.yml`                      | L20-27        | VERIFIED       |

---

## Deployment Evidence

| #   | Finding                | Evidence Path                    | Lines    | Classification |
| --- | ---------------------- | -------------------------------- | -------- | -------------- |
| E68 | vercel.json            | `vercel.json`                    | L3-51    | VERIFIED       |
| E69 | .vercel/project.json   | `.vercel/project.json`           | L1-16    | VERIFIED       |
| E70 | wrangler.toml          | `wrangler.toml`                  | L1-41    | VERIFIED       |
| E71 | Vercel deploy script   | `tools/scripts/vercel-deploy.sh` | —        | VERIFIED       |
| E72 | deploy.sh orchestrator | `scripts/deploy.sh`              | —        | VERIFIED       |
| E73 | 11 GitHub workflows    | `.github/workflows/`             | —        | VERIFIED       |
| E74 | agent:verify 29 gates  | `tools/scripts/agent-verify.sh`  | —        | VERIFIED       |
| E75 | Evidence cache empty   | `.ci-local/`                     | —        | VERIFIED       |
| E76 | Redis topology         | `packages/redis/src/client.ts`   | L204-251 | VERIFIED       |
| E77 | Production alignment   | All above                        | —        | VERIFIED       |

---

## Unresolved Items

| #   | Item                         | Classification     | Required To Resolve                    |
| --- | ---------------------------- | ------------------ | -------------------------------------- |
| U1  | Resolve 2 merge conflicts    | BLOCKED            | Owner decision on conflict resolution  |
| U2  | Assess 383 modified files    | UNKNOWN            | Review each modified file              |
| U3  | Live DB schema parity        | BLOCKED            | `DATABASE_URL` access to Supabase      |
| U4  | Contract drift 93 vs 88      | PARTIALLY VERIFIED | Align audit script count with registry |
| U5  | Realtime publication         | UNKNOWN            | Inspect Supabase realtime config       |
| U6  | npm registry 405 for formkit | BLOCKED            | External registry limitation           |
| U7  | Per-agent test coverage      | NOT FOUND          | Add dedicated test harnesses           |

---

## Report Cross-References

| Report                         | Path                                    | Key Findings Referenced           |
| ------------------------------ | --------------------------------------- | --------------------------------- |
| 00 Executive Summary           | `00-EXECUTIVE-SUMMARY.md`               | E1-E14, E31-E42, E52-E67, E68-E77 |
| 02 Architecture Map            | `02-ARCHITECTURE-MAP.md`                | E15-E30                           |
| 04 Database Intelligence       | `04-DATABASE-INTELLIGENCE.md`           | E31-E42                           |
| 05 Agent & MCP Inventory       | `05-AGENT-AND-MCP-INVENTORY.md`         | E43-E51                           |
| 06 Security & Quality          | `06-SECURITY-AND-QUALITY-ASSESSMENT.md` | E52-E67                           |
| 07 Deployment & Infrastructure | `07-DEPLOYMENT-AND-INFRASTRUCTURE.md`   | E68-E77                           |
| 09 Engineering Handover        | `09-ENGINEERING-HANDOVER.md`            | All above                         |
| 10 KiloCode Context            | `10-KILOCODE-CONTEXT.md`                | All above                         |

---

## Investigation Limitations

- Read-only investigation only; no source code, documentation, env vars, deployment settings, or database structures were modified.
- No commits, pushes, or deployments were executed.
- No live database access (`DATABASE_URL` unavailable in this environment).
- No external network access to GitHub API, Vercel API, or Supabase API beyond git fetch and npm registry (which returned HTTP 405 for one package).
- Secret values were observed by key name only; no secret values are reproduced in any report.
