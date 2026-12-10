<!-- markdownlint-disable MD013 -->

# Control Room Excavator Shift Logging Card & Handover Pipeline — Outline

## 1. Architectural Overview

The Control Room Excavator Activity module (`apps/portal/app/(departments)/[department]/excavator-activity/`) manages per-shift loading unit activity, haul-truck circuit assignments, SMR (Service Meter Reading) continuity, and shift handover notes for active excavators (e.g., `EX-10`).

Data flows from Supabase (`machines`, `operators`, `sites`, `mine_blocks`, `excavator_activity`, `excavator_dumper_assignments`, `hourly_loads`, `machine_operations`, `machine_operations_with_delays`) through the RSC page (`page.tsx`) into the interactive client board (`ExcavatorActivityForm.tsx`), with mutations persisted via Next.js Server Actions (`actions.ts` and `../hourly-loads/actions.ts`).

## 2. Current UX Friction vs. Target State

| Area                     | Current Friction                                                                                                                                                                        | Target State                                                                                                                                                                                                            |
| :----------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Shift Initialization** | Operators re-select Site, Block, Material, Operator, and Haul Circuit every shift from blank or partial defaults.                                                                       | Deterministic `t-1` (preceding shift) & `t-2` (24h crew rotation) template hydration + board-level **Clone Previous Shift Setup** & per-card **↻ Reset to Prev Shift**.                                                 |
| **Haul Circuit & Loads** | Empty state shows dead-end `No machines assigned this shift`; no inline load tallying on the card; switching `Waste \| Coal \| Plant \| Other` overwrites `hourly_loads.material_type`. | Inline **↻ Clone Prev Circuit (N trucks)** and **+ Assign Machine** pills; inline `[-]` `[input]` `[+]` load controls + remove; multi-category sub-ledger preserving loads per category with active-dot tab indicators. |
| **Section 1 Layout**     | 3-column squeezed row (`sm:grid-cols-3`) truncates `Select block / a...` and `Select waste m...`.                                                                                       | Clean 2-row responsive layout (Row 1: Site 50% + Block 50%; Row 2: Material full-width) + `›` breadcrumb in collapsed accordion header.                                                                                 |
| **SMR Telemetry**        | Only shows `Max Stop SMR` hint; no live engine delta or unaccounted shift hours readout; no draft vs. finalize distinction.                                                             | Live `Engine Delta: X.X hrs` & unaccounted hours readout; non-blocking Draft warnings vs. strict Finalize validation.                                                                                                   |
| **Handover & Drafts**    | No incoming `t-1` handover note callout; free-text comment only; single `Save Shift Log` button.                                                                                        | Read-only `Prev Shift Note` strip; 1-tap `rounded-full` comment chips; **Save Draft** (no Stop SMR required) + **Finalize Shift Log** + `Ctrl+Enter` / `Cmd+Enter`.                                                     |

## 3. Affected Files & Modules

- **Spec Artifacts (new):** `specs/control-room-shift-hydration/{outline,requirements,spec}.md`
- **Pure Domain Logic (new):** `apps/portal/app/(departments)/[department]/excavator-activity/excavator-shift-hydration.ts`
- **Server Loader:** `apps/portal/app/(departments)/[department]/excavator-activity/page.tsx`
- **Server Actions:** `apps/portal/app/(departments)/[department]/excavator-activity/actions.ts`
- **UI Components:**
  - `apps/portal/app/(departments)/[department]/excavator-activity/ExcavatorDropdown.tsx`
  - `apps/portal/app/(departments)/[department]/excavator-activity/ExcavatorLoadsTable.tsx`
  - `apps/portal/app/(departments)/[department]/excavator-activity/ExcavatorShiftTelemetryControls.tsx`
  - `apps/portal/app/(departments)/[department]/excavator-activity/ExcavatorActivityForm.tsx`
  - `apps/portal/app/(departments)/[department]/excavator-activity/excavator-activity-styles.ts`
- **Tests:** `excavator-shift-hydration.test.ts` (new), `ExcavatorDropdown.test.tsx`, `ExcavatorActivityForm.test.tsx`, `actions.test.ts`, `page.test.tsx`

## 4. `t-1` & `t-2` Data Flow into Active Shift Draft

1. `page.tsx` queries `excavator_activity` (`.lte('activity_date', today)`), `machine_operations` (`.lte('shift_date', today)`), and `excavator_dumper_assignments` for those activity IDs.
2. `buildExcavatorShiftTemplatesMap` resolves per `(excavatorId, shiftType)`:
   - **`t-1` (immediately preceding shift):** For `night` on `today`, checks `(today, 'day')` first, then prior dates descending; for `day` on `today`, checks prior dates descending (`night` before `day`). Extracts `siteId`, `blockId`, `category`, `subCategory`, `assignedTruckIds[]`, `startSmr` (`end_smu ?? start_smu`), and `previousShiftHandoverNote` (`notes`).
   - **`t-2` (24h crew rotation):** Finds the most recent prior shift with the same `shift_type` and `date < today`, resolving `suggestedOperatorId` and up to 3 `recentOperatorIds` for that machine.
3. `ExcavatorActivityForm` seeds initial state from `todayActivities` / `todayAssignments` when present, or allows 1-click board-level/per-card hydration from `shiftTemplates` into `Draft (Carried Over)` state.
