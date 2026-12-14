# apps/portal/features/departments/components/production/

## Responsibility

Owns the Production Department command center, monthly Pit BCM trend visualization, reusable month selector dropdown, target configuration, machine target compliance, shift/daily/weekly/monthly performance analytics, and Foreman PDF/CSV reporting.

## Design

- **Pit BCM SSoT**: Production accounting aggregates Pit BCM Moved across haulage (`hourly_loads`), bench excavation (`excavator_dumper_assignments`), overburden dozer rollover (`dozer_rolls`), shift production logs (`daily_logs` + `production_logs`), and verified fleet SMR hours (`machine_operations`).
- **Monthly Trend Chart (`ProductionMonthlyTrendChart.tsx`)**: Full-calendar-month Recharts line graph separating actual recorded days (solid blue line) from estimated projections for remaining days (dotted amber line), anchored at the operational-timezone (`Africa/Johannesburg`) transition point with Daily Pit BCM and Cumulative MTD modes.
- **Month Selector (`ProductionMonthDropdown.tsx`)**: Portal-rendered (`document.body`), light-mode glass listbox dropdown with Framer Motion animations (`useReducedMotion`-aware), full keyboard navigation (`ArrowDown`/`ArrowUp`/`Home`/`End`/`Enter`/`Space`/`Escape`/`Tab`), pointer/click-outside dismissal, and clean ARIA semantics reused across Command Center, Performance Analytics, and Reports.
- **Server Actions & Types (`actions.ts`, `production-types.ts`)**: Strict `YYYY-MM` month parameter validation, `Africa/Johannesburg` operational calendar alignment via `getOperationalToday()`, Redis-backed `withCache` invalidation tags, and Zod-validated target persistence.

## Flow

1. Server Component (`ProductionDashboard.tsx` via `app/(departments)/[department]/page.tsx`) reads optional `?month=YYYY-MM` and calls `getProductionDepartmentData(month, deptId)`.
2. `ProductionCommandCenterClient.tsx` renders KPI cards, target/shift-log drawers, `ProductionMonthDropdown`, `ProductionMonthlyTrendChart`, and the full-month daily ledger. Month switches guard against out-of-order responses, roll back on error, and sync `?month=YYYY-MM` in browser history.
3. Sibling views (`ProductionPerformanceClient.tsx`, `ProductionReportsWorkspace.tsx`, `ProductionTargetsPanel.tsx`, `ProductionMachinesTargetPanel.tsx`) consume `getProductionPerformanceData`, `getProductionPlatformTargets`, and `getProductionMachinesTargetReport`, sharing `ProductionMonthDropdown` and sanitized CSV/PDF exports.

## Integration

- Mounted by `apps/portal/app/(departments)/[department]/page.tsx` (`/production`), `daily-log/page.tsx`, `machines/page.tsx`, `history/page.tsx`, and `reports/page.tsx`.
- Cross-department target banner (`MonthlyProductionTargetBanner`) is shared with Control Room and Drilling dashboards.
- Reuses `@repo/ui` (`GlassCard`, `Button`, `Badge`), `@repo/utils` (`getOperationalToday`), `@repo/redis`, `@repo/supabase`, and `apps/portal/lib/api/csv-utils.ts` (`sanitizeCsvCell`).
