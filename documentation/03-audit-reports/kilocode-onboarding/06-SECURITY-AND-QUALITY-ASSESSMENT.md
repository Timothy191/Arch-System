# 06 — Security and Quality Assessment

**Platform:** Arch-System (Plantcor / Arch OS)
**Investigation date:** 2026-12-03
**Classification:** VERIFIED (read-only; no secret values reproduced; no destructive tests)

---

## Authentication & Authorization

| Finding                       | Severity      | Confidence | Summary                                                                                                                                        |
| ----------------------------- | ------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth cookies `httpOnly:false` | High          | High       | Session cookies re-emitted with `httpOnly: false` and 400-day max-age (`apps/portal/server/proxy.ts`, lines 50, 124-153), exposing JWTs to XSS |
| 400-day session lifetime      | Medium        | High       | `AUTH_COOKIE_MAX_AGE_SECONDS = 34560000` — excessively long                                                                                    |
| No Clerk integration          | Informational | High       | Auth is exclusively Supabase Auth (`@supabase/ssr` + `@repo/supabase`); no `@clerk/nextjs` found                                               |
| Distributed API auth          | Low           | Medium     | `api/` excluded from proxy matcher; each route self-authorizes (spot-checks positive)                                                          |
| `getClaims()` local JWKS      | Informational | High       | Session validation via local JWKS, lower latency than network `getUser()`                                                                      |

**Auth implementation:** `apps/portal/app/(auth)/` — login (server component), reset-password, update-password (client components) with Sentry ErrorBoundary wrapper.

---

## RLS & Data Isolation

| Finding                    | Severity | Confidence | Summary                                                                                                           |
| -------------------------- | -------- | ---------- | ----------------------------------------------------------------------------------------------------------------- |
| RLS coverage               | —        | High       | ~126 tables RLS-enabled; `ENABLE ROW LEVEL SECURITY` in 67 migration files                                        |
| InitPlan hardening         | —        | High       | Migrations 236, 241, 242 wrap `auth.uid()` in `(SELECT auth.uid())`                                               |
| Migration `204`            | —        | High       | Full `anon` revoke + RLS on all partitions + self-verifying exception                                             |
| Migration `057`            | —        | High       | Anti-privilege-escalation triggers; `handle_new_user()` hardcodes `'operator'`                                    |
| Service-role in Basic auth | Low      | Medium     | `Buffer.from(\`service_role:${serviceKey}\`)`in`apps/portal/app/(departments)/database/supabase-telemetry.ts:460` |

**No Critical RLS gaps identified.** Anon fully revoked; authenticated access department-scoped.

---

## Input Validation & Protection

| Finding                          | Severity | Confidence | Summary                                                                                                     |
| -------------------------------- | -------- | ---------- | ----------------------------------------------------------------------------------------------------------- |
| CSP `script-src 'unsafe-inline'` | Medium   | High       | `next.config.mjs` and `proxy.ts` allow `'unsafe-inline'`; generated nonce (`x-nonce`) is not wired into CSP |
| SSRF allows `http:`              | Low      | High       | `assertSafeUrl` permits `http:` (prefer https-only)                                                         |
| SSRF DNS fail-open               | Low      | Medium     | DNS lookup errors swallowed in `assertSafeResolvedUrl`                                                      |
| Rate limit bypass env            | Low      | Medium     | `DISABLE_RATE_LIMIT=true` fully bypasses limiting                                                           |
| `x-forwarded-for` trust          | Low      | Medium     | First value trusted; spoofable if origin directly reachable                                                 |
| Zod contracts                    | —        | High       | ~50 schema files in `packages/contract/src/schemas/`; 93 table schemas registered                           |

---

## Secret Handling

| Finding                                | Severity      | Confidence | Summary                                                                                            |
| -------------------------------------- | ------------- | ---------- | -------------------------------------------------------------------------------------------------- |
| Live publishable key in `.env.example` | Informational | High       | `apps/portal/.env.example:25` contains a real `sb_publishable_…` value                             |
| Cloudflare account ID in config        | Informational | High       | `security-config.json` embeds account ID (semi-sensitive identifier)                               |
| `.mcp.json` env placeholders           | Informational | High       | No hardcoded tokens; uses `${ENV}` references                                                      |
| `.gitignore` excludes `.env*`          | —             | High       | `.env` mode `0600`; `!.env.example` whitelisted                                                    |
| AES-256-GCM + React taint              | —             | High       | Integration credentials encrypted; `experimental_taintObjectReference` blocks RSC-boundary leakage |
| `timingSafeEqual` manifest token       | —             | High       | `api/integrations/manifest/route.ts` compares token without leaking plaintext                      |

---

## Security Automation

| Workflow                   | Status                                                                                    | Confidence |
| -------------------------- | ----------------------------------------------------------------------------------------- | ---------- |
| `codeql.yml`               | SHA-pinned JS/TS, `security-events: write`                                                | Strong     |
| `semgrep.yml`              | p/typescript + react + nextjs + owasp + custom; blocking custom scan                      | Strong     |
| `gitleaks.yml`             | Gitleaks SHA-pinned; TruffleHog stage **non-blocking** (`\|\| true`) +`curl\|sh` unpinned | Medium     |
| `commitlint.yml`           | Conventional Commits on PR                                                                | Strong     |
| `migration-dryrun.yml`     | PRs touching migrations; Postgres 16 service                                              | Strong     |
| `quality-intelligence.yml` | Full quality gates; release certification (never deploys)                                 | Strong     |
| `theme-ci.yml`             | Theme build + token drift + determinism check                                             | Strong     |

**Finding:** TruffleHog stage is non-blocking and uses unpinned `curl\|sh` — secret findings will not fail the build.

---

## AI Tool & MCP Permissions

| Finding                           | Severity      | Confidence | Summary                                                                                        |
| --------------------------------- | ------------- | ---------- | ---------------------------------------------------------------------------------------------- |
| `npx @latest` MCP servers         | Low           | Medium     | context7, chrome-devtools, next-devtools launch unpinned remote code from `/tmp`               |
| Broad browser/runtime MCP control | Low           | Medium     | chrome-devtools + next-devtools grant broad local control to agent sessions                    |
| `.agents/` governance             | Informational | High       | 53 rule files; version-controlled agent permissions; `.agents/mcp_config.json` gitignored/0600 |

---

## Quality Infrastructure

| Tool                        | Purpose                                                                           | Confidence |
| --------------------------- | --------------------------------------------------------------------------------- | ---------- |
| Biome                       | Lint + format (2-space, 100 cols, `noExplicitAny` error, sorted Tailwind classes) | VERIFIED   |
| Knip                        | Dead code detection                                                               | VERIFIED   |
| dependency-cruiser          | Cycle detection (`pnpm cycles`)                                                   | VERIFIED   |
| syncpack                    | Dependency mismatch lint                                                          | VERIFIED   |
| Jest                        | Portal tests; coverage floor lines 40/branches 27/functions 28/statements 40      | VERIFIED   |
| Playwright                  | E2E testing                                                                       | VERIFIED   |
| Storybook + axe             | A11y enforcement                                                                  | VERIFIED   |
| CodeQL / Semgrep / Gitleaks | Security scanning in CI                                                           | VERIFIED   |
| `pnpm agent:verify`         | 29-gate enterprise suite                                                          | VERIFIED   |

---

## Consolidated Findings (Prioritized)

| #   | Severity      | Confidence | Area       | Summary                                                     |
| --- | ------------- | ---------- | ---------- | ----------------------------------------------------------- |
| 1   | High          | High       | Auth       | Auth cookies `httpOnly:false`, exposing session JWTs to XSS |
| 2   | Medium        | High       | Headers    | CSP `script-src 'unsafe-inline'`; nonce unused              |
| 3   | Medium        | High       | Auth       | 400-day session cookie lifetime                             |
| 4   | Medium        | High       | CI         | TruffleHog non-blocking + `curl\|sh` unpinned               |
| 5   | Low           | High       | SSRF       | `assertSafeUrl` allows `http:`                              |
| 6   | Low           | Medium     | SSRF       | DNS errors fail-open                                        |
| 7   | Low           | Medium     | Rate limit | `DISABLE_RATE_LIMIT` full bypass                            |
| 8   | Low           | Medium     | Rate limit | `x-forwarded-for` first-value trust                         |
| 9   | Low           | Medium     | Auth       | Distributed per-route API auth                              |
| 10  | Low           | Medium     | Secrets    | Service-role key in HTTP Basic auth                         |
| 11  | Low           | Medium     | MCP        | `npx @latest` remote servers                                |
| 12  | Low           | Medium     | MCP        | Broad local browser/runtime control                         |
| 13  | Informational | High       | Secrets    | Live publishable key in `.env.example`                      |
| 14  | Informational | High       | Secrets    | Cloudflare account ID in `security-config.json`             |
| 15  | Informational | High       | Auth       | No Clerk; Supabase-only                                     |
| 16  | Informational | High       | MCP        | `.mcp.json` uses `${ENV}` placeholders only                 |

**Top remediation priority:** Finding 1 (HttpOnly auth cookies) and Finding 2 (CSP nonce) together form the most exploitable XSS chain.
