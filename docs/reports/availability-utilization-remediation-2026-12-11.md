# Availability & Utilization — HIGH Findings Remediation (2026-12-11)

Follow-up to [`availability-utilization-verification-2026-12-11.md`](./availability-utilization-verification-2026-12-11.md). Both HIGH findings were fixed in code; implementation otherwise unchanged.

## 1. Fixes

### Shared allocation rule — `breakdown-allocation.ts`

New dependency-free module that both reporting paths consume:

- Attributes each `breakdowns` ticket to the shift containing `time_in` (day = 06:00–17:59, night = 18:00–05:59, matching the portal shift definition); missing/invalid time falls back to day.
- Caps downtime at 12h per machine-date-shift (the maximum a shift can carry).
- `buildBreakdownHoursAllocations` produces the A&U monthly lookup keyed by machine id/date/shift.
- `buildBreakdownAllocationIndex` / `consumeBreakdownMinutes` give the shift report a consume-once index: each ticket is applied at most once, through machine-name, fleet-id, or serial aliases.

### A&U monthly metrics now include breakdown records

- `mapOperationsToMachineDailyRecords` adds ticket hours when a logged operation has **no** Breakdown delay entry (recorded entries remain authoritative).
- `buildMachineMonth30DayRows` synthesizes ticket-only days (no operation row) with the breakdown budget and zero standard allowances, matching the UI reconciliation when a breakdown is entered.
- `computeFleetMonthlySummaryRows` / `buildArchivedMonthSnapshot` pass the allocations through; `page.tsx` builds them once and serializes them to the client; `ReportsDashboardClient` and `MachineMonthlySheetTab` forward them.

### Shift-report over-count stopped

- Replaced the full per-machine-date lookup with the consume-once, shift-aware index. A day ticket no longer inflates the night operation row, and duplicate tickets in one shift are summed once.

## 2. Regression tests added

- `breakdown-allocation.test.ts` — shift boundaries, allocation/cap, serial resolution, alias-once consumption, shift isolation.
- `machine-activity-helpers.test.ts` — fallback only when no Breakdown entry, shift isolation, synthetic ticket days, availability propagation (90.0% → 87.1% for a 12h ticket month).
- `reports-server-helpers.test.ts` — day ticket injected once (720 min) and night ticket once (480 min); recorded engineering delay wins over fallback.

## 3. Live re-verification (cloud Supabase, same window)

| Check                                      | Before                           | After                          |
| ------------------------------------------ | -------------------------------- | ------------------------------ |
| A&U machine-dates with tickets represented | 21 / 243 (222 missing, 2,762.8h) | **243 / 243, 0 unrepresented** |
| Shift-report injected vs ticketed minutes  | 617,022 / 184,865 (3.34×)        | **160,491 / 184,865 (0.87×)**  |
| December day availability / utilization    | 92.2% / 9.5%                     | **89.0% / 9.7%**               |
| December night availability / utilization  | 91.6% / 11.2%                    | **88.8% / 11.4%**              |
| Metric / row invariant violations          | 0                                | 0                              |
| Findings                                   | 2 HIGH + 3 MEDIUM                | **0 (INFO only)**              |

Recomputed December engineering downtime rises from 3,059.36h to 4,302.93h (day) and 3,289.75h to 4,357.13h (night), now including ticket time. Allocation covers 2,375.9h of 3,081.08h ticketed time; the remainder exceeds the 12h per-shift budget (overlapping same-shift tickets). The 0.87× shift-report factor reflects tickets on shifts with no logged operation row (e.g. 2026-12-08/09), which no operation row can carry.

## 4. Validation

- Targeted Jest suites: 9 suites / 52 tests passed.
- `pnpm --filter portal type-check`: passed.
- Full `pnpm agent:verify` gate suite: see commit evidence.

## 5. Residual notes

- Delay entries remain authoritative per shift; a ticket whose shift already has a recorded engineering delay is not added again.
- Tickets are attributed by `date_in` + `time_in`; cross-midnight night-shift bookings recorded against the ending date may shift day/night split, not month totals.
- The remaining MEDIUM items from the original report (category taxonomy divergence, MTBF/MTTR mixed sources, duplicate seed serial, logging-coverage defaults) were out of scope and remain unchanged.
