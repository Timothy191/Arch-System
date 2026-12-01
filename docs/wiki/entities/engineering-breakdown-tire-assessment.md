---
title: Engineering / Breakdown / Tyre Management — Operational Assessment
created: 2026-12-01
updated: 2026-12-01
type: audit
tags: [department, engineering, breakdown, tire-management, audit, rls, authz]
sources:
  - apps/portal/app/(departments)/engineering/
  - apps/portal/app/(departments)/[department]/breakdowns/
  - apps/portal/app/(departments)/[department]/tire-management/
  - apps/portal/app/(departments)/[department]/engineering-notes/
  - libs/features/departments/
  - packages/database/migrations/
confidence: high
---

# Engineering / Breakdown / Tyre Management — Operational Assessment

**Date:** 2026-12-01 · **Method:** read-only source audit (data model + navigation locked directly, every P0/P1 claim verified against `file:line`). **No code was changed.** This document supersedes the "100% / Verified complete" framing in `docs/wiki/entities/engineering-department.md` (2026-05-17) and the stale `STUBBED` rows in `docs/reports/ui-route-screen-inventory.md`.

> **Verdict:** All three layers are genuinely wired end-to-end (not stubs) and polished. They are **operationally usable for logging, but NOT reliable for analytics and NOT a trustworthy access-control boundary.** Several advertised capabilities are misleading or non-functional in practice. The `git log` confirms recent breakage — `2acaafb5 fix(tire-management): harden queries, RBAC, validation, indexes, and UI sync` landed the same day as this audit.

## 0. Navigation & security shape (applies to all three)

- **Engineering's real tabs** = `ENGINEERING_TABS` (`libs/features/departments/data-access/src/departments.ts:356-364`): dashboard, breakdowns, tire-management, daily-log, machines, history, reports. There is **no `tools` tab** and **`engineering-notes` is not an Engineering tab** — it is surfaced under **Control Room** as its "Delays" tab (`departments.ts:352`), so the flagship Delays/overview ledger has no nav entry for Engineering even though `[department]/engineering-notes/page.tsx:130` allowlists the slug.
- **App-layer authorization is essentially absent.** `requireDepartment` is a URL-slug allowlist (`apps/portal/lib/dept-context.ts:37-42`); `getDepartmentContext` performs **no** ACL (`dept-context.ts:8-26`). Middleware (`apps/portal/server/proxy.ts:496`) enforces only **department membership** for `/engineering/*` — `engineering` is in `DEPARTMENT_ROUTES` (`:224`) but absent from `RESTRICTED_ROUTES` (`:231`), and `viewer` appears nowhere in the middleware, so **role never gates an Engineering page**. Security therefore rests entirely on RLS, which is inconsistent across the three layers.
- **Canonical Server-Action order** (`authenticate → authorize → validate → rate-limit → execute → audit → invalidate → return`, `api-guidelines.md`) is **violated**: breakdowns actions skip authorize/validate/rate-limit; engineering-notes actions skip authorize/audit and **bypass RLS via service-role**; tyre actions follow order but skip authorize at the page and use a non-durable in-memory limiter.
- **Hardcoded operational data:** Engineering hub grid card shows `Pending: 12` + a fixed trend (`departments.ts:147-148`); tyre WhatsApp recipients (`EngineeringWhatsappReportClient.tsx:27-28`); breakdown SLA panel is `useState` only.
- **No E2E coverage** for any of these operational flows (the 25 `e2e/*.spec.ts` are generic navigation/permissions/data-entry); unit tests mirror happy paths.

---

## 1. Engineering Department

### 1.1 Functional specification

- **Live hub.** `apps/portal/app/(departments)/engineering/page.tsx:50-161` fans out over `breakdowns`/`machines`/`tires`/`tire_inspections`/`machine_hours`/`machine_operations` on a read replica; `buildEngineeringHubMetrics` (`engineering/engineering-hub-metrics.ts:485`) computes active breakdowns, resolved-today, fleet availability %, installed/inventory/critical tyres, avg MTTR, 14-day trend, per-machine-type stats, tyre health distribution, per-machine rollups. Uses Next 16 `'use cache'` + `cacheLife('telemetry')` + `cacheTag(...)` + `withCache` (`page.tsx:166-184`). CSV export neutralizes formula injection (`engineering-hub-metrics.ts:189`).
- **Reports** (`engineering/reports/page.tsx:20-27`) render a dashboard report plus **PDF** and **WhatsApp** digests (redirect to `/pdf`, `/whatsapp`).
- **Daily log** (`engineering/daily-log/page.tsx:14-39`) — but see the shadowing bug in §1.5.
- **Engineering Notes / Overview** (`[department]/engineering-notes/actions.ts`): `createEngineeringNote` (`:81`), `saveMachineOverviewRow` (`:129`), `bookOutMachineCarryOverBreakdown` (`:555`).

### 1.2 Operational workflow

Hub quick-links/cards → Breakdowns + Tyre sub-pages → Reports (dashboard/PDF/WhatsApp). Transactional work lives in layers 2-3; the Control-Room "Delays" grid is where cross-department shift overview + carry-over book-out happens.

### 1.3 Feature inventory (verified real)

Live KPI hub; cached telemetry aggregation; MTTR from completed durations; 14-day trend; tyre health buckets; per-machine rollup; PDF + WhatsApp generation; injection-safe CSV; engineering note + machine-overview capture; predictive-alerts widget; weather-natural-delay monitor.

### 1.4 Usability

Good: semantic layout, GlassCard/GoldenPanel conventions, loading/error boundaries, quick-link focus states. Poor: hub reads and daily-log/notes are not visually labeled by scope; PDF/WhatsApp controls are misleading (§1.5); tab bar + wide tables wrap on mobile.

### 1.5 Functional gaps & risks (verified)

1. **P0 — service-role cross-tenant write (privilege escalation).** `engineering-notes/actions.ts:7,207` writes `machine_operations`, `delay_entries`, `breakdowns`, `engineering_notes` via `createServiceRoleClient()` (`packages/supabase/src/service-role.ts:18` → raw `SUPABASE_SECRET_KEY`, **RLS bypass**). `department_id` comes from the client payload and is validated only as a UUID shape (`actions.ts:25`), **never reconciled against the caller's departments** (`:260,301,385,435,474,526`). Net: **any authenticated Engineering user (incl. `viewer`, no role check, no audit) can write machine-ops/delays/breakdowns for ANY department.** Also reachable via `app/api/sync/fallback/route.ts:64-69`.
2. **P0 — destructive, unaudited re-save.** `actions.ts:365` runs a hard `.delete()` on `delay_entries` by `machine_operation_id` on **every** save (result discarded, not the `deleted_at` soft-delete used elsewhere); delays not re-supplied in the payload are lost silently. Every inserted delay is forced `is_manual_override:true, status:'committed'` (`:385-388`) → provenance lost.
3. **P0 — cross-site book-out.** `bookOutMachineCarryOverBreakdown` matches `breakdowns` by `.in('fleet_id',[serial,name,id])` (`:579-589`) with **no `department_id` predicate and no rows-affected check**, yet returns `success:true` on zero rows → can complete another site's breakdown (see §2).
4. **P1 — stale hub after save.** Invalidation only revalidates `/control-room*` (`:539-547,599-602`); it never busts the Engineering `tagDepartment('engineering','hub-metrics')`, so the cached hub keeps serving old numbers after a save.
5. **P1 — inconsistent read scoping.** Only `breakdowns` is `department_id`-filtered (`page.tsx:68-105`); `machines/tires/tire_inspections/machine_hours/machine_operations` (`:106-146`) are global yet presented as Engineering KPIs. `safeQueryCount/Rows` (`:30-48`) swallow errors into `0/[]` → outage is indistinguishable from empty data. In `[department]/engineering-notes/page.tsx`, `engineering_notes` (`:209-213`) and related reads are **unscoped**, so all departments' notes appear under "Today's Engineering Issues"; `load-engineering-reports.ts:60-65` runs an unfiltered, unpaginated tyres query.
6. **P1 — daily-log route shadowing.** `/engineering/daily-log` (dedicated segment, `engineering/daily-log/page.tsx`) shadows `[department]/daily-log`, so the Engineering "Daily Log" tab resolves to the read-only shift report and the hardened log-entry **form** is unreachable for Engineering.
7. **P1 — broken reporting UX.** PDF download ignores all three formatting toggles (`EngineeringPdfReportClient.tsx:24-26,37` → `handleDownloadPdf` passes `{ payload }` only, `EngineeringPdfDocument.tsx:152-154`); preview is portrait while the doc is landscape (`:161`). WhatsApp ships **hardcoded fake recipients** `+27820001001/+27820001002` (`EngineeringWhatsappReportClient.tsx:27-28`) with no phone validation (`:58`) and unsaved state. The 986-line `EngineeringReportsClient.tsx` is **dead code** (imported only by its own test).
8. **P1 — KPI disagreement.** "Hours Worked" uses a per-day max in the hub (`engineering-hub-metrics.ts:246-281`) but an empty-array fallback in reports (`engineering-reports-model.ts:416-427`) → the same figure differs between screens. Timezone bugs: `getUTCHours()` vs `+02:00` writes land events in wrong shift slots; night-shift notes can get the previous calendar date.
9. **P2 — quality invariants.** Raw palette colors violate `pnpm audit:tokens` (`EngineeringDailyLogClient.tsx:56,204,...`, `EngineeringOverviewTable.tsx:89-158,...`, hardcoded hex in `EngineeringNotesList.tsx:29-76`); `role="tab"` buttons lack `aria-controls`/arrow-key handling (`EngineeringNotesTabsClient.tsx:35-55`); `useWeatherNaturalDelayMonitor.ts` hardcodes coords `-26.2,28.0` (`:70`) and auto-mutates rows client-side; **no `actions.test.ts` for the one file that most needs it**; `[department]/engineering-notes/codemap.md` falsely claims "service role never reaches the client."

### 1.6 Actionable insights (Engineering)

- **P0:** Replace service-role writes in `engineering-notes/actions.ts` with the authenticated user client + an explicit `authorize` step reconciling `payload.department_id` against `principal.accessible_departments`; switch the `delay_entries` hard-delete to soft-delete and check the result; make `bookOutMachineCarryOverBreakdown` target `breakdowns.id` scoped by department and assert rows-affected.
- **P1:** Add the Engineering hub cache tag to save invalidation; department-scope the hub/notes/reports reads (or label them fleet-wide); surface `engineering-notes` in `ENGINEERING_TABS` (or route the Delays tab here); resolve the daily-log shadow so the form is reachable; make PDF honor its toggles and remove hardcoded WhatsApp recipients + validate phone numbers.
- **P2:** Clear token violations via semantic tokens, fix tab a11y, add `engineering-notes/actions.test.ts`, correct the stale `codemap.md`, unify the two "Hours Worked" algorithms.

---

## 2. Breakdown Management Layer

### 2.1 Functional specification (verified)

`breakdowns` spans ~7 migrations (`database.types.ts:527-559`): `fleet_id TEXT NOT NULL` (**no FK to machines**, `004:10`), `machine_type TEXT NOT NULL` (no CHECK), `date_in`/`time_in`/`date_out`/`time_out`, `reason NOT NULL`, `repair_notes`, **`status CHECK IN ('active','completed')`** (`004:18` — only two states), `missing_book_in`, `created_by`/`completed_by`, `deleted_at`, `machine_name` (`029`), `shared_with_departments JSONB` (`077`), generated `duration_hours` (`016`), offline `sync_status`/`idempotency_key`/`last_synced_at` (`019`), `machine_id→machines ON DELETE SET NULL` auto-resolved by trigger (`187:65-89`), and `site_code`/`is_operational_defect`/`delay_hours CHECK 0..12`/`shift_type CHECK('day','night')`/`photo_url` (`150/189`) — **the UI never writes `delay_hours`/`shift_type`/`site_code`/`photo_url`/`is_operational_defect`.** Server actions (`libs/features/departments/ui/src/engineering/breakdowns/actions.ts`): `createBreakdown` (:11), `bookOutBreakdown` (:60), `directCheckout` (:119), `softDeleteBreakdown` (:175) — each does **authenticate → execute → audit → invalidate → return**, with **no authorize, no Zod, no rate-limit** (`:18` auth, `:23` insert directly); `@repo/contract` schemas exist but are unused.

### 2.2 Operational workflow

Book-in (`BookInForm.tsx`) inserts `status='active'`, then fire-and-forget `POST /api/engineering/breakdown-alert` → Novu `equipment.breakdown.reported` → `sleep('24h')` → escalate. Book-out (`BookOutForm.tsx`) sets `date_out/time_out/repair_notes/status='completed'/completed_by`. **Direct-checkout** (`actions.ts:119-173`) inserts an already-`completed` row with **`date_in=date_out`, `time_in=time_out`** (`:136-139`) → zero/negative duration. There is **no repair/investigate stage and no re-open** (terminal by CHECK).

### 2.3 Feature inventory

Overview tab (4 KPI cards, MTTR/MTBF bar, service-trigger cards, donut), Book In (machine select, profile card + SMR, 7 reason presets, localStorage draft, bay queue), Book Out (picker + in-since context, 7 repair presets, draft restore, direct-checkout toggle), Query Data (client search, status filter, duration column, Missing-Book-In badge), Control-Room read-only share view (`breakdowns_control_room_view`, `security_invoker=true` + `REVOKE anon`, `224:459`).

### 2.4 Usability

**Hard 200-row client cap**, newest-first (`page.tsx:7,60`) — no pagination/date-range/server search; older history unreachable while `metrics.total` labels ≤200 as "All time." Errors swallowed into generic strings (`BookInForm.tsx:223-225`, `BookOutForm.tsx:126-128`) → RLS rejection indistinguishable from network failure. No detail/edit/assign/attachment/print; **soft-delete has an action but no UI**; success message never auto-dismisses and the bay queue can briefly show the machine as absent (pre-`revalidate`). Toolbar wraps to multiple rows on mobile; truncated reasons unreadable.

### 2.5 Functional gaps & risks (verified)

1. **P0 — RLS privilege regression.** Migration **231 replaced 077's `role IN ('supervisor','operator')` with bare `has_department_access(department_id)`** on `breakdowns_insert_access` + `breakdowns_update_access`; `has_department_access` (`233:125`) is **role-agnostic** (any non-deleted dept member incl. `viewer`/`maintenance`/`trainer`), so those roles can book in/out. DELETE still correctly requires `supervisor`. The select policy has **no `deleted_at IS NULL`** (soft-deleted leak) and embeds **two hardcoded department UUIDs** (select body) that break off-prod. The route handler still enforces roles → **app/DB contradiction**.
2. **P0/P1 — fabricated reliability numbers; no SLA enforcement.** SLA panel is `useState` only (`BreakdownsDashboard.tsx:62`); MTBF `Math.max(35, 720/failureCount)` and MTTR default `4.5` (`:122-124`); "Schedule 250h Full Bay Overhaul" hardcoded (`:144`); donut mixes count+% (`:359`); availability counts breakdowns not distinct machines (`:152-158`); negative/zero MTTRs silently dropped by `diffHours>0` (`page.tsx:136`).
3. **P0 — dead escalation.** `equipment-maintenance.ts:117` compares `fleet.status` against `'breakdown'`/`'maintenance'`, but the fleet CHECK allows only `('Active','In Service','Inactive','Decommissioned')` (`199:19`) and a machine serial/UUID is passed, not `fleet.id` → `.single()` errors. Inngest event `engineering/breakdown.logged` (`packages/utils/src/inngest.ts:16`) is registered but **never sent**; its handler (`machine-breakdown-notification.ts:25-36`) only audits. Alert cooldown is an in-process `Map` (`operational-alert-triggers.ts:41`) — non-durable.
4. **P1 — concurrency + unauthorized write paths.** No status/`deleted_at`/version guard on book-out → double book-out; no unique index → two operators can book the same machine in. Extra paths: **browser** insert from `MachineOperationsForm.tsx:603` (client-chosen `shared_with_departments`, no audit) and **service-role** book-out from engineering-notes (`§1.5.3`).
5. **P2 — read/cache hygiene.** `page.tsx:53-68` omits the `cacheTag('table:breakdowns')` siblings use (`engineering/page.tsx:174`); `page.tsx:119` casts raw rows `as Breakdown[]`.

### 2.6 Actionable insights (Breakdown)

- **P0:** Restore role gating on insert/update in a migration (`role IN ('admin','supervisor','operator','control_room_operator')`); add `deleted_at IS NULL` to select; replace hardcoded UUIDs with slug lookups. Add `authorize` + Zod (`@repo/contract`) + Redis rate-limit to all four actions. Fix-or-delete the escalation workflow.
- **P1:** `.eq('status','active').is('deleted_at',null)` + version guard on book-out; unique partial index on `(machine_id) WHERE status='active' AND deleted_at IS NULL`; block/recompute zero-duration direct-checkouts; wire `delay_hours`/`shift_type`/`site_code`/`photo_url`/`is_operational_defect`; persist SLA and derive MTBF from telemetry.
- **P2:** Route browser/service-role writes through the canonical action; add delete/restore UI; add pagination + server search; render or remove the orphaned `BreakdownDiagnosticAssistant`; compute availability from distinct `machine_id`.

---

## 3. Tyre Management Layer

### 3.1 Functional specification (verified)

Two tables only. `tires` (`146:6-21`, `database.types.ts:7704-7720`): `serial_number UNIQUE NOT NULL`, `brand`, `size`, `machine_id→machines ON DELETE SET NULL`, **`position TEXT NOT NULL` free-form (no CHECK)**, **`status CHECK IN ('installed','inventory','scrapped')` — no `in_repair` state**, installed/removed dates+hours, `scrapped_reason`. `tire_inspections`: `tire_id` FK cascade, `inspection_date`, `tread_depth_mm NUMERIC(4,1)`, `pressure_psi`, `condition_status CHECK('good','warning','critical')`, `notes`, plus `machine_operation_id`, `current_smu`, `shift_date`, `shift_type` (`149`). **No `tire_repairs`/`tire_swaps` table and no `documents.tire_id` link** — swap/repair/activity panels are derived over `tires.status` + notes text. RLS: **reads are `USING (true)`** (any authenticated user reads the whole fleet); **`239` hardened only the _write_** policies (`239:52-82`) + covering indexes (`239:11-45`). Server actions follow the 8-step order but `listTireProofDocuments` skips rate-limiting; the permission rule is **duplicated** (`hasTireActivityPermission` in `actions.ts:49` vs `hasTireManagementAccess` in `tire-constants.ts:715`). The proof API (`app/api/engineering/tire-management/proofs/route.ts`) is the strongest code in the layer: RBAC, 4 MB+64 KB size cap, `%PDF-` magic-byte sniff, machine-existence check, uuid storage path, rollback, Redis `withRateLimit` (12/min).

### 3.2 Operational workflow

`logTireActivity` dispatches by mode (`actions.ts:352`): **remove** → `status=inventory|scrapped`, `machine_id=null` (**`position` never cleared** — retired tyres keep a stale wheel position); **install/replace** → reuse a spare or insert a new serial, condition from tread only; **replace** = removal + installation (two inspection rows, not atomic, no idempotency → double-submit books two changeouts); **repair** → `scrap→scrapped` else `inventory`, inserts a `[REPAIR]` ledger row with **hardcoded `tread_depth_mm:0, pressure_psi:0`** (`actions.ts:477-484`); **proof** → machine + job card only (no tyre/inspection linkage).

### 3.3 Feature inventory

Header KPIs; activity manager (mode select, date, job card, machine, SMU, wheel diagram + position, mounted-tyre line, Off/On swap grid, reason); `TyreSwapTable`; interactive `WheelPositionDiagram` (clickable/keyboard, 7 layouts); proof panel (drag-drop, XHR progress, signed-URL preview); `TireFleetStatusPanel` (5-status filter, search) with inline-edit `TiresInRepairTable`; Tyre Off/On ledger.

### 3.4 Usability

Strong ARIA labelling, actionable empty states, Off-side auto-locks serial/size/make, SMU auto-fill, client pre-validates with the same Zod schema. **Broken/misleading (verified):**

1. **"Log Inspection" is unreachable** — `'inspect'` exists in `TIRE_ACTIVITY_MODES` (`tire-constants.ts:29`), the label (`TireActivityManagerClient.tsx:91`) and handler (`:491`) but **not in `MODE_OPTIONS` (`:65`)** → `performTireInspection` + the "Inspections" pill are dead for new data.
2. **PSI can never be entered** — no `pressurePsi` field in the client; inserts fall back to `pressure_psi:0` (`actions.ts:129,251,296`, hardcoded `0` at `:481`). The Pressure column renders "0 PSI" and the hub/panel "pressure alerts"/"high PSI drift" KPI (`page.tsx:276`) describe an unmeasured quantity.
3. **Reason dropdown default is wrong** (`TireReasonDropdown.tsx:17-21`) — empty required field shows "+ Add custom reason…"; custom reasons use blocking `window.prompt` (mobile-hostile).
4. **Proof status filter broken** — `'uploading'`/`'error'` return `[]` (`TireProofUpload.tsx:202`); the position filter offers only `TIRE_POSITIONS` while the API accepts 9 `ALL_TIRE_POSITIONS` (Middle positions unfilterable).
5. **"Verified PDF" is a fabricated badge** (hardcoded, no content verification beyond magic-byte); no delete/unlink, no cancel, uploads serialized.
6. **Repair-table silent data loss + audit spam** — unmatched serials added with `tireId:''`, persist skipped (`if (matchedTire)` `TiresInRepairTable.tsx:241`, no `else`); `draftMachineId` free-text; **every blur writes an audit row + a zero-tread inspection**; status defaults to `'repaired'` so tyres at a vendor show as repaired.
7. Ledger is oldest-first under a "Recent" heading (`:731`), `.limit(500)` no pagination; tables force horizontal scroll on mobile (`min-w-[1080px]`); no `notes` field though the schema allows 1000 chars.

### 3.5 Functional gaps & risks (verified)

- **Silent zero-row updates:** `performTireRemoval` (`actions.ts:90-108`) and `updateTireRepairStatus` (`:448-464`) do `.update().eq('id',tireId)` with **no `.select()`/row-count check** → an RLS-blocked/nonexistent tyre returns success + audit + a ledger row against an unchanged tyre.
- **No page-level ACL:** `page.tsx:30` calls only `requireDepartment(slug,'engineering')`; `hasTireManagementAccess` is never called → any authenticated user (incl. `viewer`, other depts) reads all serials + ledger notes and sees the full write form (combined with `USING(true)` reads).
- **Not atomic/idempotent** (replace multi-step, no transaction/compensation, no idempotency key). **Per-instance `MemoryStore` limiter** (`actions.ts:41-47`) unenforceable on Vercel.
- **Machine↔tyre joins are string parsing:** lowercase name matching (`TireActivityManagerClient.tsx:316-330`) + reconstructing columns from a `|`-delimited note (`tire-constants.ts:595-611`); `sanitizeNoteSegmentValue` rewrites `:`→`-` (`:508`) → delimiter in a name/note corrupts every field; renaming a machine relocates/hides history.
- **Cross-layer contradiction:** a `[REPAIR]` zero-tread row can be a tyre's "latest inspection"; re-install with blank tread stores `tread:0` + `condition:'good'` → renders "good" _and_ trips `tread<15` → inflates Critical Alerts.
- **No rotation analytics** (rotation is just a reason preset; no position-conflict/TRA/cost model). `get_avg_tire_lifespan` (`146:105`) counts only `status='scrapped'`, ignoring repaired/reused casings, and joins `machines` so `ON DELETE SET NULL` drops retired assets. **Contract drift:** `tirePositionSchema` lists 9 positions the DB doesn't enforce; `tireSchema.position` downgraded to `z.string().min(1)`; the 3 `Middle *` positions are API-accepted but unreachable from any picker.

### 3.6 Actionable insights (Tyre)

- **P0:** Add `.select('id')` + row-count assertion to both update paths; gate `page.tsx` on one consolidated access predicate and hide write chrome for viewers; make `replace` atomic (Postgres RPC) + client idempotency key; migrate the limiter to `@repo/redis`.
- **P1:** Add a real Pressure (PSI) input (or delete the PSI claims from panel/hub/reports/WhatsApp); make `inspect` selectable or remove it + the pill; give repairs a `change_type` discriminator and a `tire_repairs` table (+ `documents.tire_id`) instead of note parsing.
- **P2:** Fix the proof status filter + align positions to `ALL_TIRE_POSITIONS`; drop the fake "Verified PDF" badge or implement verification; error-row on unmatched serial; debounce repair persistence; server-side filter proofs on `content->>'module'`/`machine_id` to use the 239 index; add a DB position CHECK/FK, clear `position` on removal, sort the ledger newest-first with pagination; replace `window.prompt`; render per-wheel state; add a tyre-management E2E spec.

---

## 4. Consolidated priority matrix

| Priority | Engineering                                                                                                                                                          | Breakdown                                                                                                                                         | Tyre                                                                                           |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| **P0**   | Replace service-role writes with authorized user client + `accessible_departments` reconciliation; stop hard-deleting `delay_entries`; scope book-out by `id`+dept   | Restore RLS role gating (231/233), add `deleted_at` filter, strip hardcoded UUIDs; add authorize+Zod+Redis to actions; fix/remove dead escalation | Fail loudly on zero-row updates; page-level ACL; atomic+idempotent `replace`; Redis rate-limit |
| **P1**   | Bust hub cache on save; department-scope reads (or label); add `engineering-notes` to tabs; fix daily-log shadow; PDF honor toggles; remove fake WhatsApp recipients | Guard book-out + unique active index; block zero-duration checkout; wire unwired columns; persist SLA / derive MTBF                               | Add PSI input or purge PSI claims; `tire_repairs` table; fix `inspect` path                    |
| **P2**   | Compute hardcoded hub-card stats; fix token/a11y violations; add `actions.test.ts`; unify Hours-Worked algorithm                                                     | Pagination+server search; delete UI; route stray write paths through actions; distinct-machine availability                                       | Fix proof filters + fake badge; repair-table data loss/audit-spam; string-parse→keys; E2E      |

**Bottom line for operators:** treat these three layers as **logging + workflow tooling**, not as reliable reliability analytics or as an access-control boundary, until the P0 authorization and data-integrity items are fixed. The single most misleading fact set: **breakdown MTTR/MTBF/SLA is partly fabricated and never enforced**, **tyre "Critical Alerts" are inflated by zero-tread repair rows**, and **tyre pressure ("PSI telemetry") is not captured at all** — yet all three are documented as "100% / production-ready."
