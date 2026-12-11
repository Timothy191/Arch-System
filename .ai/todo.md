# Task Plan: Remediate Audit Warnings, Policy Gaps, and Past Audit Findings

- [x] Step 1: Reset `.ai/todo.md` (untracked)
- [x] Step 2: Fix `audit:compliance` advisory warning in `apps/portal/app/(departments)/database/page.tsx` and update `page.test.tsx`
- [x] Step 3: Harden `tools/repo/policy-compiler.cjs`, `tools/audits/enforce-security-checks.cjs`, and `tools/audits/antidrift-test.cjs`; regenerate policies (`pnpm policy:gen`)
- [x] Step 4: Remediate rate-limit bypass guard, SSRF DNS fail-closed in prod, and stale GA workflow labels
- [x] Step 5: Run targeted verification (`policy:check`, `policy:security`, `audit:compliance`, portal tests, type-check, biome)

## Review

- `pnpm policy:check` and `pnpm policy:security` pass with 0 CI errors.
- `pnpm audit:compliance` passes with 0 violations and 0 warnings (previously 1 advisory warning on `database/page.tsx`).
- `pnpm --filter portal test -- --testPathPatterns="(database/page|rate-limit-middleware|ssrf-guard)\\.test"` passes (3 suites, 26 tests).
- `pnpm --filter portal type-check` and `biome check` on all modified files pass.
