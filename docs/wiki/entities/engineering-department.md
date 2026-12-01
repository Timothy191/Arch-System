---
title: Engineering Department
created: 2026-05-16
updated: 2026-12-01
type: entity
tags: [department, engineering]
sources:
  - raw/articles/arch-systems-project-overview.md
  - docs/wiki/entities/engineering-breakdown-tire-assessment.md
confidence: medium
---

# Engineering Department

The Engineering department in Arch-Systems handles equipment specifications, maintenance tracking, and CAD integration. It includes a specialized breakdowns workflow for equipment book-in/book-out.

> **Accuracy note (2026-12-01):** This page previously claimed **"Verified complete / 100% / production-ready."** A source audit found the layers genuinely wired (not stubs) but **operationally usable for logging only — not reliable for analytics and not a trustworthy access-control boundary.** See [[engineering-breakdown-tire-assessment]] for the evidence-backed assessment; this page is corrected to match.

## Tabs

Per `ENGINEERING_TABS` (`libs/features/departments/data-access/src/departments.ts:356-364`):

- dashboard — Engineering KPI hub & telemetry
- breakdowns — Equipment breakdown book-in/book-out workflow
- tire-management — Fleet tire serials, tread depth, wheel position & replacement lifecycle
- daily-log — Engineering shift log
- machines — Equipment inventory and specs
- history — Historical maintenance records
- reports — Engineering reports and analysis

**Corrections vs the previous version of this page:**

- There is **no `tools` tab** — that entry was never in `ENGINEERING_TABS`.
- **`engineering-notes` (the machine Overview / Delays ledger) is not an Engineering tab.** It is surfaced under **Control Room** as its "Delays" tab (`departments.ts:352`), yet `[department]/engineering-notes/page.tsx:130` allowlists the `engineering` slug — so the flagship cross-department shift-overview ledger has **no nav entry for Engineering**. This is a navigation gap, not a missing feature.
- Tire tab description previously promised "pressure"; see Key Features — PSI is **not captured**.

## Key Features

- **Breakdown Management**: Book-in/book-out workflow via `breakdowns` table. Status is a terminal two-state `CHECK ('active','completed')` (`004_breakdowns.sql:18`) — there is **no repair/investigate stage and no re-open**, so the "Investigation" step below is informal (via `repair_notes`), not a tracked status. `machine_id` is auto-resolved by trigger from free-text `fleet_id`/`machine_name`; `delay_hours`/`shift_type`/`site_code`/`photo_url`/`is_operational_defect` exist in the schema but the UI **never writes them**.
- **Tire Fleet Management**: Serial tracking, tread-depth wear monitoring, wheel-position mapping, and replacement audit logs (`tires` & `tire_inspections`). **Correction:** the previous version claimed "psi pressure telemetry" — **PSI is never captured.** There is no `pressurePsi` field in the client; every insert falls back to `pressure_psi:0` (`[department]/tire-management/actions.ts:129,251,296,481`), so the Pressure column and hub "pressure alerts" describe an unmeasured quantity.
- **Equipment Inventory**: Machine specs, serial numbers, and active status. The hub reads machines/tires/inspections **fleet-wide (no department filter)** while presenting them as Engineering KPIs (`engineering/page.tsx:106-146`).
- **Maintenance Tracking**: Repair notes, failure reasons, completion records.
- **Pending Work**: The "12 pending items" figure is a **hardcoded card stat** (`departments.ts:147-148`), not a live count.

## Breakdown Workflow

1. **Book-in**: Record `date_in`, `time_in`, `fleet_id`, `machine_type`, and `reason` (`status='active'`)
2. **Book-out**: Set `date_out`, `time_out`, `repair_notes`, mark `status='completed'` — **terminal** (two-state CHECK, no re-open)
3. **Direct checkout**: A completed row can be inserted with `date_in=date_out` (`breakdowns/actions.ts:136-139`) → zero/negative duration pollutes MTTR
4. **Audit**: `created_by`/`completed_by` track the actor; `deleted_at` supports soft delete (**action exists but has no UI**)
5. **Sharing**: `shared_with_departments` + `breakdowns_control_room_view` give Control Room a read-only view (`077`, `224`)

## Dashboard KPIs

- **Active Breakdowns**: Currently open equipment issues
- **MTTR**: Mean time to repair
- **Pending Work**: Items awaiting attention
- **Completed Today**: Breakdowns resolved this shift

## Current Completeness Status

Audited 2026-12-01 against source. "Wired" = reachable and functioning; "Reliable" = safe to use for operational/analytics decisions; "Gated" = access control actually enforced.

| Feature                                |   Wired   |     Reliable     |       Gated        | Notes                                                                     |
| -------------------------------------- | :-------: | :--------------: | :----------------: | ------------------------------------------------------------------------- |
| Dashboard & Maintenance Hub            |    ✅     |        ⚠️        |         ❌         | Reads partly fleet-wide; errors swallow to `0`; stale after save          |
| Breakdowns (Book In/Out & Drafting)    |    ✅     |        ⚠️        |         ⚠️         | SLA/MTBF partly fabricated; RLS role gate regressed (231)                 |
| Tire Management (Lifecycle, Ledger)    |    ✅     |        ⚠️        |         ❌         | No page ACL; `USING(true)` reads; PSI absent; zero-row silent success     |
| Fleet Audit Exports (CSV / JSON API)   |    ✅     |        ✅        |         ⚠️         | CSV formula-injection guarded (`engineering-hub-metrics.ts:189`)          |
| Equipment Tables (Machines, Specs)     |    ✅     |        ⚠️        |         ❌         | Global reads under Engineering label                                      |
| Reliability & Predictive MTBF Engine   |    ⚠️     |        ❌        |         —          | MTBF `Math.max(35, 720/failureCount)` & MTTR `4.5` fallback are synthetic |
| Real-time Telemetry & Service Triggers |    ⚠️     |        ❌        |         —          | Escalation compares `fleet.status` to values the CHECK forbids → dead     |
| Engineering Notes / Delays ledger      |    ✅     |        ⚠️        |         ❌         | **P0**: service-role writes bypass RLS; hard-deletes delay history        |
| Living System Documentation & SOPs     |    ⚠️     |        ❌        |         —          | This page + `ui-route-screen-inventory` + `codemap.md` were stale         |
| **Overall**                            | **Wired** | **Logging-only** | **Not a boundary** | Not analytics-grade, not access-control-grade                             |

**Status:** Functionally wired and polished for **logging and workflow**, **not** production-reliable for reliability analytics, and **not** a trustworthy access-control boundary until the P0 authorization and data-integrity items below are fixed. (`git log` corroborates: `2acaafb5 fix(tire-management): harden queries, RBAC, validation, indexes, and UI sync` merged 2026-12-01.)

## Known Operational Gaps (P0)

See [[engineering-breakdown-tire-assessment]] for full evidence and remediation. Headlines:

- **Service-role privilege escalation (Engineering Notes):** `engineering-notes/actions.ts:7,207` writes `machine_operations`/`delay_entries`/`breakdowns`/`engineering_notes` via `createServiceRoleClient()` (RLS bypass), taking `department_id` from the client payload (`:25`, UUID-shape only, never reconciled to the caller's departments) → any authenticated Engineering user (incl. `viewer`) can write for **any** department. It also hard-deletes `delay_entries` on every save (`:365`).
- **App-layer authorization absent:** `requireDepartment` is a slug allowlist; middleware gates `/engineering/*` only by department membership; `viewer` is never role-gated. Security rests on RLS, which is inconsistent (role-agnostic in breakdowns after 231/233, `USING(true)` for tyre reads).
- **Breakdown RLS regression:** 231 replaced 077's `role IN ('supervisor','operator')` with role-agnostic `has_department_access`; select policy leaks soft-deleted rows and embeds hardcoded department UUIDs.
- **Fabricated operational numbers:** breakdown SLA/MTBF/MTTR partly synthetic; tyre "Critical Alerts" inflated by zero-tread `[REPAIR]` rows; tyre PSI never captured; hub "Pending: 12" hardcoded.
- **Route shadowing:** `/engineering/daily-log` (dedicated segment) shadows `[department]/daily-log`, making the hardened log-entry form unreachable for Engineering.

## Related

- [[engineering-breakdown-tire-assessment]] — **authoritative 2026-12-01 audit** (features, gaps, P0/P1/P2 remediation) for these layers
- [[arch-systems]] — parent system
- [[rls-policy]] — security policies protecting engineering data
- [[design-system]] — UI conventions used in engineering forms
- [[database-schema]] — breakdowns table schema
- [[mobile-pwa]] — mobile responsiveness roadmap (field breakdown reporting)
- [[analytics-reporting]] — MTTR trends (note: current MTBF/MTTR figures are partly synthetic — see the assessment)
