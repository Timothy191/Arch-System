# Availability & Utilization — Post-Merge Verification

> **Remediation status (2026-12-11):** the HIGH and MEDIUM findings below were fixed after this snapshot; see [`availability-utilization-remediation-2026-12-11.md`](./availability-utilization-remediation-2026-12-11.md).

- **Date:** 2026-12-11
- **Repository state verified:** `main` @ `53eb9793cc3d55e329a9efe95ec4fdaa4821dd4e` (identical to `origin/main`)
- **Department:** `availability-utilization` (`a9156126-cea0-4a4d-8291-6f915498a8c0`)
- **Data source:** cloud Supabase project `mrwhtxbhrzyttlsyuofc` (read-only service-role access)
- **Implementation changes:** none (verified as-is, per instruction)

## 1. Merge confirmation

| Check                                                                                         | Result                                                                            |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Local `main` vs `origin/main`                                                                 | Identical; no unpushed commits                                                    |
| Mission branch `feat/seed-scanner-audit-inventory`                                            | No longer present locally or remotely                                             |
| Migration `packages/database/migrations/247_seed_scanner_audit_inventory.sql`                 | Present on `origin/main`                                                          |
| `app/(departments)/audit-equipment/*` and `features/departments/components/audit-equipment/*` | Present on `origin/main`                                                          |
| Live `public.equipment` for `audit-equipment`                                                 | 14 rows seeded (13 `Active`, 1 `Inactive`), all linked to department `1d4d4b52-…` |

## 2. Metric model verified

Per machine, per calendar month and shift type (`apps/portal/lib/shift-sheet-buckets.ts` → `computeMachineOverviewMetrics`):

- `scheduledHours = 12 × daysInMonth`
- `engineeringDelayHours = GES/Maintenance + Tyres/Tracks + Greasing/Startup + Breakdown`
- `availableHours = scheduledHours − engineeringDelayHours`
- `availabilityPercent = availableHours / scheduledHours × 100`
- `utilizationPercent = totalSmrWorked / availableHours × 100`, with `totalSmrWorked = Σ min(12, stopSMR − startSMR)`
- Fleet figures are the arithmetic mean of per-machine percentages across **all 105 active machines** (`computeFleetMonthlySummaryRows`, `MachineMonthlySummaryTab`, `buildArchivedMonthSnapshot`).

Input sources:

- **A&U monthly tab:** `machine_operations` + embedded `delay_entries` (category name → overview bucket via `OVERVIEW_DELAY_BY_CATEGORY`). Missing machine-days accrue `STANDARD_OVERVIEW_DELAY_DEFAULTS` (1.2h engineering downtime/day).
- **Shift/report tab:** `machine_operations.delay_entries` classified by `reports-server-helpers.ts`, with `breakdowns` used only when an operation has zero engineering minutes.
- **Engineering logs / predictive maintenance:** `breakdowns` + `engineering_notes`; MTBF count comes from breakdown/note logs while MTTR hours come from delay entries.

## 3. Verification executed

1. Read-only live audit importing the production `shift-sheet-buckets.ts` and replicating the pure `machine-activity-helpers.ts` pipeline.
2. Independent recomputation of every machine summary (availability from hours, utilization from worked/available) compared against the production function output.
3. Input-integrity checks: duplicates, missing keys, SMR inversions, shift-cap breaches, category mapping parity, breakdown-to-delay coverage, engineering-note linkage.
4. Jest suites for the reporting pipeline — 7 suites / 32 tests passed.
5. Full `pnpm agent:verify` gate suite — see §4.

## 4. Gate results

`pnpm agent:verify` — **28/28 gates passed (100%)**, exit 0. This includes gate 17 (Database & Migration Integrity) and gate 18 (Build, Deployment & Rollback Verification, 65.5s), plus type-check, lint/styles/spelling, unit tests, architectural boundaries, contract drift, MCP, rule drift, maps parity, security headers, license sync, circular dependencies, Tailwind composition, Knip, and the authorization matrix.

## 5. Calculation results (internally consistent)

| Month   | Shift | Availability | Utilization | Independent recompute | Worked (h) | Eng. delay (h) | Machines | Invariant violations |
| ------- | ----- | ------------ | ----------- | --------------------- | ---------- | -------------- | -------- | -------------------- |
| 2026-11 | day   | 90.0%        | 0.0%        | 90.0% / 0.0%          | 0.0        | 3,780.00       | 105      | 0                    |
| 2026-11 | night | 90.0%        | 0.0%        | 90.0% / 0.0%          | 0.0        | 3,780.00       | 105      | 0                    |
| 2026-12 | day   | 92.2%        | 9.5%        | 92.2% / 9.5%          | 3,432.4    | 3,059.36       | 105      | 0                    |
| 2026-12 | night | 91.6%        | 11.2%       | 91.6% / 11.2%         | 4,039.0    | 3,289.75       | 105      | 0                    |

- November availability is the standard-allowance floor: there are **no `machine_operations` rows** in the audit window for November (operations exist only for 2026-12-01 → 2026-12-07). Unlogged days accrue 1.2h/day of default engineering downtime, giving 90% availability and 0% utilization.
- December has 84 machines with any activity (63 with day-shift activity); utilization is a mean across all 105 active machines over a 7-day month-to-date window.

## 6. Input population results

| Check                                    | Value                                                                |
| ---------------------------------------- | -------------------------------------------------------------------- |
| Active machines                          | 105                                                                  |
| Operations in window                     | 1,437                                                                |
| Delay entries (all live)                 | 434                                                                  |
| Delay entries without category           | 0                                                                    |
| Delay categories used / defined          | 14 / 23                                                              |
| Breakdowns in window                     | 360                                                                  |
| Breakdowns matched to a machine          | 360                                                                  |
| Breakdowns without duration              | 2                                                                    |
| Breakdown total duration                 | 3,081.08h                                                            |
| Breakdown hours entered as delay entries | 187.9h                                                               |
| Machine-dates with breakdown record      | 243                                                                  |
| … represented by a Breakdown delay entry | 21 (318.3h of ticket time)                                           |
| … **not** represented by a delay entry   | **222 (2,762.8h of ticket time)**                                    |
| Engineering notes                        | 360 (100% machine-linked, all `mechanical`/`open`)                   |
| Stored `monthly_machine_snapshots`       | 0                                                                    |
| Row integrity defects                    | 0 duplicates, 0 missing keys, 0 SMR inversions, 0 shift-cap breaches |

### Category mapping (14 live categories)

All live categories map to an A&U overview bucket. Two classify differently from the shift report:

| Category                 | A&U bucket / group       | Shift-report bucket |
| ------------------------ | ------------------------ | ------------------- |
| `Production`             | `other` / non-production | production          |
| `Other Production Delay` | `other` / non-production | non-site            |

`Blasting`, `Lunches`, `Safety Talks`, `Refueling`, `Standby` → production; `Engineering`/`Breakdown`/`Equipment Breakdown`/`Maintenance`/`Maintenance & GET`/`Tyres & Tracks`/`Greasing & Startup` → engineering in both paths; `Weather` → natural in both.

## 7. Findings

No implementation code was changed. The following were observed in the merged state and its live data.

### HIGH — Breakdown records are absent from A&U monthly metrics (222 machine-dates / 2,762.8h)

The A&U monthly tab reads only `delay_entries`. Of 243 machine-dates with a `breakdowns` ticket, 222 have no Breakdown delay entry, so 2,762.8h of logged downtime never reaches A&U availability/utilization. The headline 92.2% / 91.6% availability is therefore not supported by the breakdown ledger. A 12h ticket on a 12h shift budget would drive that machine-day to 0% availability.

### HIGH — Shift-report fallback over-injects breakdown minutes

When an operation has no engineering delay entry, `computeOperationDelays` adds the **entire** machine-date breakdown total. Across the window this injected 617,022 minutes (10,283.7h) for 421 operations against 3,081.08h of breakdown tickets — a 3.34× over-count caused by applying the full daily total to both shifts (and to every ticket on the date). The shift report and the A&U monthly tab therefore disagree on downtime.

### MEDIUM — Category taxonomy diverges between the two paths

`Production` is non-production in A&U while production in the shift report; `Other Production Delay` is non-production in A&U while non-site in the shift report. This changes delay totals and remaining-shift figures (not availability, since neither group is engineering).

### MEDIUM — MTBF/MTTR use mixed sources

`computeMachinePredictiveMetrics` counts breakdowns from `breakdowns`/`engineering_notes` but computes MTTR hours from `delay_entries`. With no Breakdown delay entries, MTTR reports 0.0h despite open tickets, understating repair time.

### MEDIUM — Duplicate serial number in the merged seed

Migration 247 assigns serial `HC660DE251203944` to both `ACS-04` (Access Control Scanner) and `DSL-07` (Diesel Scanner). `equip_code` is unique; device serials should be too. The seed has already been applied to the live DB.

### LOW — Unlogged days accrue default downtime

Days without a `machine_operations` row receive standard allowances (1.2h engineering), while logged days with no delays receive 0h. Availability therefore depends on logging completeness (a missing log reads as 90%, a clean logged shift as 100%).

### INFO — Data appears seeded/synthetic

Uniform 720-minute breakdowns, identical breakdown/engineering-note counts (360/360), and operations only for Dec 1–7 indicate a seeded dataset. Performance conclusions apply to this dataset, not real mine production.

### INFO — Single snapshots

No sealed `monthly_machine_snapshots` rows exist, so there is no stored-output comparison; the first seal will persist the values computed above.

## 8. Operational-standards assessment

- **Availability target 85%** (`MachineMultiMonthTrendChart`, `ExecutiveBoardroomPrintView`): December MTD reads 92.2%/91.6%, but the calculation excludes 2,762.8h of breakdown tickets. The target **cannot be certified** on current inputs. November's 90.0% is a standard-allowance floor, not an operational measurement.
- **Utilization target >85%** (`ShiftReportA4Preview`): fleet mean is 9.5% (day) / 11.2% (night) over a 7-day MTD window averaged across all 105 active machines; top active machines reach ~21–23%. This is structurally below target and, under the current formula (`worked / available`), low availability raises utilization rather than lowering it. Target compliance is not demonstrated.

## 9. Conclusion

- The scanner-audit inventory change set is fully merged to `main`, pushed, and present in the live database; the merge itself is clean.
- The A&U calculation logic, category mapping, and fleet aggregation are deterministically reproducible: independent recomputation matches the production function exactly, and there are zero row-level or metric-invariant defects. All 28 verification gates pass.
- **Confirmation of "no data integrity issues" is not possible.** Two HIGH-severity data-population defects exist (breakdown records missing from A&U monthly inputs; shift-report fallback over-counting), plus taxonomy, MTTR-source, seed-serial, and logging-coverage issues.
- Per instruction, the implementation was left in its current state. Recommended follow-ups (not applied): decide the single source of truth for breakdown downtime and populate `delay_entries` (or ingest `breakdowns` in the A&U path); allocate fallback minutes once per shift rather than per operation; unify the category taxonomy; source MTTR hours consistently; correct the duplicate serial with a new migration; and backfill/close the November operations gap.

## 10. Reproduction

```bash
export PATH="/home/tim/.local/share/mise/installs/node/24.15.0/bin:$PATH"

# Reporting-pipeline tests (7 suites / 32 tests)
pnpm --filter portal test -- --testPathPatterns="reports-server-helpers|predictive-maintenance|reports-analytics-helpers|ReportsDashboardClient|ShiftReportA4Preview|ShiftReportA4"

# Full gate suite (28 gates)
pnpm agent:verify
```

The live input/output cross-check was performed with a temporary read-only harness (gitignored under `.ci-local/`) that imported `apps/portal/lib/shift-sheet-buckets.ts`, replicated the pure `machine-activity-helpers.ts` pipeline, and queried Supabase REST with the service key. It writes no data.
