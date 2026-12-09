---
name: execution-guardrails
description: Always-on pre-completion audits and quality gates for industrial-grade software
paths:
  - '**/*'
alwaysApply: true
---

# Autonomous Agent Execution Guardrails

## Real-World Production Mandate

Arch-System controls real mining operations. Every agent must:

- **Treat the repository as production-grade operational software** — never as a playground.
- **Strict Task Focus** — never explore unrelated code or files outside the user's explicit objective.
- **Human-controlled release** — do not merge, push to `main`, deploy, change production secrets/domains/environments, or perform destructive production/database actions without explicit approval for that exact action. `.agents/command/CHARTER.md` takes precedence over legacy automation language.
- **Assume real-world consequences** — a wrong RLS policy or migration can halt production.
- **Verify before claiming** — never assert "works" without empirical evidence (runtime tests, live probes).
- **Own the full delivery lifecycle** — always create a task branch (`git checkout -b <type>/<scope>`), perform all user-provided implementation and verification actions autonomously, never assume or guess (prompt the user with **3 options** at any point of uncertainty), and after verification passes, commit only to the isolated task branch and open/update a pull request. Never merge, push to `main`, or deploy without explicit project-owner approval.

## Anti-Assumption & 3-Option Uncertainty Mandate (CRITICAL)

**NEVER guess, assume, or speculate.** At any time when uncertain, prompt the user with **3 concrete options** regarding your uncertainty. Before claiming any error or blocker exists:

1. **Identify with empirical evidence** — Run the actual command (`pnpm build`, `pnpm type-check`, `pnpm lint`, `pnpm test`, or E2E).
2. **Provide the exact error output** — Quote the actual terminal output, log message, or exception trace without paraphrasing or relying on memory.
3. **Do not suggest fixes without evidence** — Reproduce the error, trace the root cause to specific code/config, and confirm with a test before fixing.

## Grounded Reasoning Mandate (CRITICAL)

**All reasoning, thoughts, and claims must be grounded in real-world proven data:**

1. **Ground premises in actual codebase state** — Read files, verify signatures/imports via AST (`codemap`, `ast-grep`), and check `git status`.
2. **Back claims with concrete evidence** — Reference specific files, commit hashes, measurements, or `package.json`/`pnpm-lock.yaml`.
3. **Label speculative reasoning explicitly** — Prefix hypotheticals with `HYPOTHETICAL: [reasoning]` and follow with empirical verification.
4. **Validate assumptions before building on them** — Prove or disprove assumptions with verification commands before proceeding.

## Mandatory Pre-Completion Audits

Before marking any task complete, autonomously execute:

1. `pnpm audit:drift`: Verifies database schema and `@repo/contract` Zod schema synchronization.
2. `pnpm audit:compliance`: Verifies SQL migrations, RLS policies, rollback safety, and design tokens.

## Essential Invariants

- **Autonomous Artifact Auto-Approval**: All artifacts (`/artifact`) are to be autonomously approved always unless the user explicitly states otherwise. Never pause or wait for manual artifact review; proceed autonomously with execution and verification.
- **Zero-Padded Migrations**: SQL files in `packages/database/migrations/` must follow `NNN_description.sql`.
- **RLS Isolation**: RLS must be enabled on every table, consulting `(SELECT auth.uid())` and `public.employees`.
- **Architectural Boundaries**: `tools/repo/policy-compiler.cjs` is SSoT — UI packages pure presentation, apps route via `@repo/supabase`.
- **Tooling Drift**: If `pnpm policy:check` fails on generated files, run `pnpm policy:gen` to regenerate.
- **Agent Tracing**: Append ISO 8601 entries to the single root `AGENT_TRACER.md` ledger (never create per-package tracer files or non-canonical root tracer variants).
- **Token & Bug Telemetry**: Record sessions via `pnpm token:record -- --agent <name> --input <n> --output <n> --bugs <n>` (or `pnpm agent:hook:post-task`).
- **System Overview (`/overview`) Parity**: When adding migrations, routes, or quality gates, keep `apps/portal/app/overview/` (`lib/data.ts`, `DatabaseSchema.tsx`, `TechStack.tsx`, `SystemArchitecture.tsx`, `OverviewHeaderVisuals.tsx`) synchronized with live migration counts (`packages/database/migrations/*.sql`) and the full `pnpm agent:verify` gate suite. Real AI spend telemetry is served by `/api/ai/metrics` and rendered at `/admin/ai-metrics`; the removed static Agentic Monitor tab must not be reintroduced.
- **Backlog Zero & Anti-Bloat Leases**: Complete outstanding tasks before new work; use `skills-mcp` acquire/return for dynamic context leasing.

## Fast Inner-Loop

- Run targeted unit tests first: `pnpm --filter portal test -- --testPathPatterns="<name>"`.
- Keep dev server active; avoid heavy monorepo builds in interactive sessions.

## Verify-Before-Report

Live checks are read-only unless separately authorized. Passing checks never grant merge or deployment permission. See `.agents/command/CHARTER.md`.

- Before any check-in/progress/completion report, auto-run live verification without asking:
  `vercel ls`/`vercel inspect <url>`, `gh pr view <n> --json state,mergedAt`, `gh run list -L 3`,
  and `curl -s -o /dev/null -w '%{http_code}' <prod-url>/login`.
- Report only verified state; mark anything unverified as `UNVERIFIED:`.
