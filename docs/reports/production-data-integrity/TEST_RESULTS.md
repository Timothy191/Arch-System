# Test Results

- **Jest Unit Tests (`machine-alias.test.ts`, `reconciliation-engine.test.ts`)**: `2/2` suites, `15/15` tests **PASSED**.
- **Migration Lint (`pnpm lint:migrations`)**: **PASSED** (exit 0).
- **Theme Type-Check (`pnpm --filter @repo/theme type-check`)**: **PASSED** (exit 0) after Tailwind v4 `preset.ts` fix.
- **Live Idempotent Reconciliation (`tools/scripts/reconcile-production-shift.mjs --apply`)**: **PASSED** twice with `0` duplicates on re-run.
- **Note on Monorepo `pnpm type-check`**: `@repo/auth/ui#type-check` failed on pre-existing missing `@sentry/nextjs` module in `libs/features/auth/data-access/src/use-login.ts` (from an unrelated session's uncommitted `package.json` / `pnpm-lock.yaml` edits).
