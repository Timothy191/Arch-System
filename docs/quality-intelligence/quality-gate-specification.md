# Arch-System Quality Gate Specification

**Version:** 1.0.0
**Status:** Active
**Applies to:** All commits, PRs, builds, tests, reviews, and deployments in the Arch-System monorepo
**Owned by:** Platform Engineering (Arch-System)
**Review cadence:** Quarterly or on major toolchain change

---

## 1. Purpose

This document defines **four measurable quality gates** enforced at critical stages of the development and delivery workflow:

|   Gate   | Stage          | Enforced at                                              | Purpose                                                                         |
| :------: | -------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------- |
| **QG-1** | Pre-commit     | `git commit` (husky `pre-commit`)                        | Block low-quality static changes before they enter the repository               |
| **QG-2** | Pre-push       | `git push` (husky `pre-push`)                            | Verify affected packages build, type-check, and test before sharing             |
| **QG-3** | Pre-merge / PR | Pull request (`quality-intelligence.yml` CI)             | Full security, drift, contract, and architecture audit before merge             |
| **QG-4** | Pre-deploy     | Vercel deployment (`vercel-deploy.sh` + pre-deploy gate) | E2E, performance, accessibility, and production smoke validation before release |

These gates **refine** (do not replace) the existing quality infrastructure:

- **29-gate agent-verify suite** (`tools/scripts/agent-verify.sh`) — Stage 1 static gates 1–15, Stage 2 security/db/perf/e2e gates 16–23, Stage 3 AI governance gates 24–29.
- **Quality Intelligence Engine** (`tools/scripts/quality-orchestrator.mjs`) — 10 gate categories A–J, 8 weighted scoring categories (security 20%, functional testing 20%, architecture 15%, reliability 15%, performance 10%, database integrity 10%, accessibility/UX 5%, documentation/governance 5%), regression detection, release certification (10 mandatory requirements).
- **Pre-commit hooks** (`.husky/pre-commit`) — lint-staged, pre-commit-guards.cjs, biome-parse-guard, skills-pre-commit, validate:json, check-enforcement-integrity, agentic-engineer, turbo:affected:lint.
- **Pre-push hook** (`.husky/pre-push`) — fast-path evidence cache (15 min), turbo:affected:type-check, biome-parse-guard --pre-push, agent-verify.sh.
- **Vercel preflight** (`tools/scripts/vercel-preflight.cjs`) — 6-tier deployment preflight audit.

---

## 2. Gate Definitions & Measurable Criteria

### QG-1 — Pre-Commit Gate

**Enforced at:** `git commit` via `.husky/pre-commit`
**Scope:** Staged files only (targeted, fast feedback)
**Exit code:** Non-zero blocks commit

| Check ID                | Check Name                                                             | Command                                                              | Mandatory | Max Duration | Failure Action |
| :---------------------- | :--------------------------------------------------------------------- | :------------------------------------------------------------------- | :-------: | :----------: | :------------- |
| `qg1-biome`             | Biome parse & lint on staged files                                     | `node tools/scripts/biome-parse-guard.cjs --staged`                  |    Yes    |     60 s     | Block commit   |
| `qg1-lint-staged`       | lint-staged runners (biome, prettier, stylelint, markdownlint, cspell) | `pnpm lint-staged --quiet`                                           |    Yes    |    120 s     | Block commit   |
| `qg1-pre-commit-guards` | Env file + migration + tracer path guards                              | `node tools/scripts/pre-commit-guards.cjs`                           |    Yes    |     30 s     | Block commit   |
| `qg1-skills`            | Agent skill & content pre-commit audit                                 | `node tools/scripts/skills-pre-commit.mjs`                           |    Yes    |     30 s     | Block commit   |
| `qg1-json`              | JSON schema validation                                                 | `pnpm validate:json`                                                 |    Yes    |     30 s     | Block commit   |
| `qg1-enforcement`       | Enforcement integrity check                                            | `node tools/scripts/check-enforcement-integrity.cjs`                 |    Yes    |     30 s     | Block commit   |
| `qg1-agentic-engineer`  | Agentic engineer staged gate                                           | `node tools/agentic-engineer/bin/agentic-engineer.cjs gate --staged` |    Yes    |     60 s     | Block commit   |
| `qg1-affected-lint`     | Lint affected packages                                                 | `pnpm turbo:affected:lint`                                           |    Yes    |    180 s     | Block commit   |
| `qg1-secret-scan`       | Hardcoded secret scan on staged files                                  | `grep -rn -iE <secret-patterns> -- <staged files>`                   |    Yes    |     30 s     | Block commit   |

**Measurable acceptance criteria:**

- All 9 checks must `PASS` (exit 0). Any `FAIL` blocks the commit.
- Secret scan must return zero matches for production secret patterns.
- Biome parse guard must detect zero unparseable staged files.
- Total gate wall-clock time target: **≤ 5 minutes** (target), **≤ 10 minutes** (hard cap).

---

### QG-2 — Pre-Push Gate

**Enforced at:** `git push` via `.husky/pre-push`
**Scope:** Affected packages + full static verification
**Exit code:** Non-zero blocks push

| Check ID                  | Check Name                                        | Command                                                | Mandatory          | Max Duration | Failure Action     |
| :------------------------ | ------------------------------------------------- | ------------------------------------------------------ | ------------------ | ------------ | ------------------ |
| `qg2-affected-type-check` | Type-check affected packages                      | `pnpm turbo:affected:type-check`                       | Yes                | 300 s        | Block push         |
| `qg2-biome-pre-push`      | Biome parse guard (pre-push mode)                 | `node tools/scripts/biome-parse-guard.cjs --pre-push`  | Yes                | 60 s         | Block push         |
| `qg2-agent-verify`        | 29-gate agent verification suite                  | `bash tools/scripts/agent-verify.sh`                   | Yes                | 900 s        | Block push         |
| `qg2-fast-path`           | Evidence cache fast-path (skip if valid < 15 min) | `.ci-local/agent-verify-evidence.json` freshness check | No                 | 10 s         | Skip if valid      |
| `qg2-coverage-ratchet`    | Coverage regression guard                         | `node tools/scripts/coverage-ratchet.cjs`              | No (warn only)     | 30 s         | Warn, do not block |
| `qg2-dust-size-budget`    | Repository size budget (new tool)                 | `dust -b -n 20 .`                                      | No (informational) | 30 s         | Log only           |

**Measurable acceptance criteria:**

- All mandatory checks must `PASS`.
- `qg2-agent-verify` must report `${TOTAL_GATES}/${TOTAL_GATES}` gates passed (100%).
- Fast-path cache valid only when: `gitTreeHash` matches HEAD tree, all gates passed, age ≤ 15 minutes (900,000 ms).
- Coverage ratchet must not report a coverage decrease below baseline (warn only in QG-2, enforced in QG-3).
- Total gate wall-clock time target: **≤ 10 minutes** (target), **≤ 15 minutes** (hard cap).

---

### QG-3 — Pre-Merge / PR Gate

**Enforced at:** Pull request via `.github/workflows/quality-intelligence.yml`
**Scope:** Full monorepo verification (changed/PR mode)
**Exit code:** Non-zero blocks merge

| Check ID                   | Check Name                                  | Command                                             | Mandatory          | Max Duration | Failure Action |
| :------------------------- | ------------------------------------------- | --------------------------------------------------- | ------------------ | ------------ | -------------- |
| `qg3-quality-run-pr`       | Quality Intelligence orchestrator (PR mode) | `pnpm quality:run -- --mode pr --base main`         | Yes                | 900 s        | Block merge    |
| `qg3-policy-check`         | Layering & boundary policy                  | `pnpm policy:check`                                 | Yes                | 60 s         | Block merge    |
| `qg3-audit-drift`          | Contract vs DB drift audit                  | `pnpm audit:drift`                                  | Yes                | 120 s        | Block merge    |
| `qg3-audit-compliance`     | Static invariant compliance audit           | `pnpm audit:compliance`                             | Yes                | 300 s        | Block merge    |
| `qg3-supply-chain`         | Supply chain & secret hygiene audit         | `pnpm audit:supply-chain`                           | Yes                | 120 s        | Block merge    |
| `qg3-auth-matrix`          | RBAC & auth matrix audit                    | `pnpm audit:auth-matrix`                            | Yes                | 120 s        | Block merge    |
| `qg3-migration-lint`       | Migration lint & RLS check                  | `pnpm lint:migrations`                              | Yes                | 60 s         | Block merge    |
| `qg3-database-tests`       | Database RLS & rollback tests               | `pnpm --filter @repo/database test`                 | Yes                | 300 s        | Block merge    |
| `qg3-css-perf`             | CSS bundle size budget                      | `pnpm lint:css-perf`                                | Yes                | 60 s         | Block merge    |
| `qg3-tailwind`             | Tailwind utility budget audit               | `pnpm audit:tailwind`                               | Yes                | 60 s         | Block merge    |
| `qg3-tokens`               | Light-mode design token audit               | `pnpm audit:tokens`                                 | Yes                | 60 s         | Block merge    |
| `qg3-images`               | Next image accessibility audit              | `pnpm audit:images`                                 | Yes                | 60 s         | Block merge    |
| `qg3-hooks`                | SSR-safe React hooks audit                  | `pnpm audit:hooks`                                  | Yes                | 60 s         | Block merge    |
| `qg3-circular-deps`        | Circular dependency check                   | `pnpm cycles`                                       | Yes                | 60 s         | Block merge    |
| `qg3-deps-lint`            | Dependency sync lint                        | `pnpm deps:lint`                                    | Yes                | 60 s         | Block merge    |
| `qg3-knip`                 | Dead code & unused exports                  | `pnpm knip`                                         | Yes                | 120 s        | Block merge    |
| `qg3-e2e-journeys`         | E2E journey coverage audit                  | `node tools/audits/audit-e2e-journeys.cjs`          | Yes                | 120 s        | Block merge    |
| `qg3-coverage-ratchet`     | Coverage regression guard (enforced)        | `node tools/scripts/coverage-ratchet.cjs`           | Yes                | 30 s         | Block merge    |
| `qg3-pre-commit-framework` | pre-commit framework config validation      | `pre-commit run --all-files --show-diff-on-failure` | Yes                | 300 s        | Block merge    |
| `qg3-uv-python`            | Python environment validation (uv)          | `uv --version && uv sync --check`                   | Yes                | 60 s         | Block merge    |
| `qg3-repomix`              | AI context bundle validation                | `repomix --validate`                                | No (informational) | 60 s         | Log only       |
| `qg3-uipro`                | UI review check (uipro)                     | `uipro --check`                                     | No (informational) | 60 s         | Log only       |

**Measurable acceptance criteria:**

- All mandatory checks must `PASS`.
- Composite quality score **≥ 90** (8-category weighted scoring).
- Zero mandatory failures; `releaseBlocked === false`.
- `securityRiskLevel` must be `LOW` (all security checks pass).
- Coverage ratchet must not report any decrease below baseline.
- pre-commit framework must validate cleanly against `.pre-commit-config.yaml`.
- `uv` Python environment must be in sync (no outdated lockfile drift).
- Total gate wall-clock time target: **≤ 15 minutes** (target), **≤ 30 minutes** (hard cap).

---

### QG-4 — Pre-Deploy Gate

**Enforced at:** Deployment via `tools/scripts/vercel-deploy.sh`
**Scope:** Production readiness (E2E, performance, accessibility, smoke)
**Exit code:** Non-zero blocks deploy

| Check ID                     | Check Name                                        | Command                                                      | Mandatory | Max Duration | Failure Action |
| :--------------------------- | ------------------------------------------------- | ------------------------------------------------------------ | --------- | ------------ | -------------- |
| `qg4-vercel-preflight`       | Vercel deployment preflight (6 tiers)             | `node tools/scripts/vercel-preflight.cjs --env=production`   | Yes       | 120 s        | Block deploy   |
| `qg4-portal-build`           | Production portal build                           | `pnpm --filter portal build`                                 | Yes       | 600 s        | Block deploy   |
| `qg4-quality-run-release`    | Quality Intelligence orchestrator (release mode)  | `pnpm quality:run -- --mode release --base main`             | Yes       | 900 s        | Block deploy   |
| `qg4-release-certification`  | Release certification (10 mandatory requirements) | `pnpm quality:release`                                       | Yes       | 60 s         | Block deploy   |
| `qg4-live-e2e`               | Live browser Playwright E2E suite                 | `RUN_LIVE_E2E=1 pnpm test:e2e`                               | Yes       | 900 s        | Block deploy   |
| `qg4-performance-budgets`    | Performance & bundle budgets audit                | `node tools/audits/audit-performance-budgets.cjs`            | Yes       | 120 s        | Block deploy   |
| `qg4-bundle-size`            | Bundle size check                                 | `pnpm bundlesize`                                            | Yes       | 120 s        | Block deploy   |
| `qg4-observability`          | Observability & resilience audit                  | `node tools/audits/audit-observability-resilience.cjs`       | Yes       | 300 s        | Block deploy   |
| `qg4-agent-governance`       | Agent skill & governance integrity                | `bash tools/audits/skill-spector.sh`                         | Yes       | 120 s        | Block deploy   |
| `qg4-ai-hallucination`       | AI output quality & hallucination controls        | `node tools/audits/audit-ai-hallucination.cjs`               | Yes       | 120 s        | Block deploy   |
| `qg4-code-intelligence`      | Code-Intelligence Substrate Integrity             | `node tools/audits/audit-code-intelligence-drift.cjs`        | Yes       | 120 s        | Block deploy   |
| `qg4-production-smoke`       | Production smoke test (health endpoint)           | `curl -sf https://arch-system.vercel.app/login -o /dev/null` | Yes       | 30 s         | Block deploy   |
| `qg4-dust-production-budget` | Production artifact size budget (dust)            | `dust -b -n 10 apps/portal/.next`                            | Yes       | 30 s         | Block deploy   |

**Measurable acceptance criteria:**

- All mandatory checks must `PASS`.
- Vercel preflight must report zero errors across all 6 tiers.
- Portal build must complete successfully with zero errors.
- Release certification must yield `READY_FOR_REVIEW` or `APPROVED` (never `BLOCKED` or `NOT_READY`).
- Live E2E suite must pass all journey checks (requires `RUN_LIVE_E2E=1` + portal running).
- Performance budgets: LCP **≤ 2.5s**, CLS **≤ 0.1**, TBT **≤ 300ms** (per `audit-performance-budgets.cjs`).
- Bundle size: total JS **≤ 500KB** gzipped, CSS **≤ 115KB** (per `lint:css-perf`).
- Production smoke: HTTP 200 on `/login`.
- `.next` artifact size budget (dust): no single directory exceeding **50MB**.
- Total gate wall-clock time target: **≤ 20 minutes** (target), **≤ 30 minutes** (hard cap).

---

## 3. Tool Integration Matrix

| Tool                   | Installed                     | Gate(s)                                | Purpose                                       |
| :--------------------- | :---------------------------- | :------------------------------------- | :-------------------------------------------- |
| **dust** (1.2.8)       | `scripts/setup-dust.sh`       | QG-2 (informational), QG-4 (mandatory) | Disk usage / artifact size budgets            |
| **pre-commit** (4.7.0) | `scripts/setup-pre-commit.sh` | QG-1 (via husky), QG-3 (mandatory)     | Git hook framework, `.pre-commit-config.yaml` |
| **uv** (0.13.10)       | Python env                    | QG-3 (mandatory)                       | Python dependency & environment validation    |
| **repomix** (1.18.1)   | AI context                    | QG-3 (informational)                   | AI context bundle generation & validation     |
| **uipro** (2.15.0)     | UI review                     | QG-3 (informational)                   | UI/UX review automation                       |
| **jq** (1.8.2)         | JSON                          | All gates                              | Evidence JSON parsing & validation            |
| **lazygit** (0.66.2)   | Git                           | N/A (developer tool)                   | Interactive git workflows                     |
| **ffmpeg** (n9.0.2)    | Media                         | N/A (asset pipeline)                   | Media processing                              |

---

## 4. Lifecycle Wiring

```
Developer Workflow
    │
    ▼
┌─────────────────────────────────────────────────────────────┐
│ QG-1: Pre-commit (.husky/pre-commit)                        │
│   • lint-staged, biome-parse-guard, pre-commit-guards,      │
│     skills-pre-commit, validate:json, enforcement-integrity,│
│     agentic-engineer --staged, turbo:affected:lint,         │
│     secret-scan                                             │
│   Exit non-zero → commit BLOCKED                            │
└─────────────────────────────────────────────────────────────┘
    │ (commit succeeds)
    ▼
┌─────────────────────────────────────────────────────────────┐
│ QG-2: Pre-push (.husky/pre-push)                            │
│   • Fast-path evidence cache (15 min validity)              │
│   • turbo:affected:type-check, biome-parse-guard --pre-push,│
│     agent-verify.sh (29 gates), coverage-ratchet (warn),    │
│     dust size budget (informational)                        │
│   Exit non-zero → push BLOCKED                              │
└─────────────────────────────────────────────────────────────┘
    │ (push to feature branch)
    ▼
┌─────────────────────────────────────────────────────────────┐
│ QG-3: Pre-merge / PR (.github/workflows/quality-intelligence.yml)│
│   • quality:run --mode pr, policy:check, audit:drift,       │
│     audit:compliance, supply-chain, auth-matrix,            │
│     lint:migrations, database tests, css-perf, tailwind,    │
│     tokens, images, hooks, cycles, deps-lint, knip,         │
│     e2e-journeys, coverage-ratchet (enforced),              │
│     pre-commit framework, uv python, repomix, uipro         │
│   Exit non-zero → merge BLOCKED                             │
└─────────────────────────────────────────────────────────────┘
    │ (merge to main)
    ▼
┌─────────────────────────────────────────────────────────────┐
│ QG-4: Pre-deploy (tools/scripts/vercel-deploy.sh)           │
│   • vercel-preflight (6 tiers), portal build,               │
│     quality:run --mode release, quality:release,            │
│     env:check, audit:drift, vercel.json cron/CRON_SECRET,   │
│     live E2E (when RUN_LIVE_E2E=1), performance budgets,    │
│     bundle size, observability, agent governance,           │
│     AI hallucination, code-intelligence, dust budget        │
│   Exit non-zero → deploy BLOCKED                            │
└─────────────────────────────────────────────────────────────┘
    │ (deploy to Vercel production)
    ▼
┌─────────────────────────────────────────────────────────────┐
│ QG-POST-DEPLOY (tools/scripts/quality-gate-post-deploy.cjs) │
│   • Retry-tolerant live probes: /login, /api/health/live,   │
│     /api/health, zero 5xx responses                         │
│   Exit non-zero (--prod) → auto `vercel rollback --yes`     │
└─────────────────────────────────────────────────────────────┘
```

---

## 5. Exit Code & Time Budget Summary

| Gate | Stage      | Exit Code on Failure            | Target Time | Hard Cap |
| :--- | ---------- | ------------------------------- | :---------- | :------- |
| QG-1 | Pre-commit | Non-zero blocks `git commit`    | ≤ 5 min     | ≤ 10 min |
| QG-2 | Pre-push   | Non-zero blocks `git push`      | ≤ 10 min    | ≤ 15 min |
| QG-3 | Pre-merge  | Non-zero blocks PR merge        | ≤ 15 min    | ≤ 30 min |
| QG-4 | Pre-deploy | Non-zero blocks `vercel deploy` | ≤ 20 min    | ≤ 30 min |

---

## 6. Evidence & Reporting

Each gate writes evidence to `.ci-local/`:

| Artifact              | Path                                                      | Producer                                     |
| :-------------------- | :-------------------------------------------------------- | :------------------------------------------- |
| Agent verify evidence | `.ci-local/agent-verify-evidence.json`                    | `agent-verify.sh`                            |
| JUnit report          | `.ci-local/agent-verify-junit.xml`                        | `agent-verify.sh`                            |
| Quality run evidence  | `.ci-local/quality-intelligence/latest.json`              | `quality-orchestrator.mjs`                   |
| Quality run Markdown  | `.ci-local/quality-intelligence/latest-report.md`         | `quality-orchestrator.mjs`                   |
| Baseline              | `.ci-local/quality-intelligence/baseline.json`            | `quality-orchestrator.mjs --update-baseline` |
| Release certificate   | `.ci-local/quality-intelligence/release-certificate.json` | `quality-orchestrator.mjs release`           |
| Coverage baseline     | `.ci-local/coverage-baseline.json`                        | `coverage-ratchet.cjs`                       |

---

## 7. Non-Fake-Pass Policy

1. **Never mark unavailable/unimplemented checks as `PASSED`.** Missing binaries, failed preconditions, or unavailable environments record `UNAVAILABLE` with an explicit `skipReason`.
2. **Dry-run honesty:** `--dry-run` records every planned check as `SKIPPED` (`exitCode: null`, `durationMs: 0`) and sets `overallStatus: "SKIPPED"`.
3. **Mandatory gate enforcement:** Any mandatory `FAILED`, `BLOCKED`, or `UNAVAILABLE` check sets overall status to `FAILED`/`BLOCKED` and exits `1`.
4. **SKIPPED/UNAVAILABLE/BLOCKED checks earn 0 points** and trigger `releaseBlocked = true` when a mandatory gate is unverified.

---

## 8. Change Log

| Version | Date       | Author               | Change                                                                                                                                                                                            |
| :------ | :--------- | :------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1.0.0   | 2026-12-02 | Platform Engineering | Initial quality gate specification: QG-1 through QG-4 with measurable criteria, tool integration matrix, lifecycle wiring, exit codes, time budgets, evidence reporting, and non-fake-pass policy |
