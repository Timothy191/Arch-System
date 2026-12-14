<!-- markdownlint-disable MD013 -->

# Control Room Excavator Shift Hydration — Technical Specification

## 1. TypeScript Interfaces & DTOs (`excavator-shift-hydration.ts` — net-new)

```ts
export interface ExcavatorShiftTemplate {
  readonly excavatorId: string;
  readonly shiftType: HourlyShift;
  readonly hasPreviousTemplate: boolean;
  readonly siteId: string | null;
  readonly blockId: string | null;
  readonly category: ExcavatorActivityMaterial;
  readonly subCategory: string;
  readonly assignedTruckIds: readonly string[];
  readonly startSmr: number | null;
  readonly startSmrSource: StartSmrSource;
  readonly previousShiftHandoverNote: string | null;
  readonly suggestedOperatorId: string | null;
  readonly recentOperatorIds: readonly string[];
}

export interface CategorySubLedgerEntry {
  readonly machineId: string;
  readonly loads: number;
}

export type ExcavatorCategorySubLedger = Record<
  ExcavatorActivityMaterial,
  readonly CategorySubLedgerEntry[]
>;

export interface LiveSmrTelemetry {
  readonly startVal: number | null;
  readonly stopVal: number | null;
  readonly engineDeltaHours: number | null;
  readonly unaccountedHours: number | null;
  readonly maxStopSmr: number | null;
  readonly isValid: boolean;
  readonly error: string | null;
}
```

## 2. Backend Query & Server Action Contracts

### `page.tsx` (`apps/portal/app/(departments)/[department]/excavator-activity/page.tsx`)

- Query `excavator_activity` with `.lte('activity_date', today).order('activity_date', { ascending: false }).order('created_at', { ascending: false }).limit(250)`.
- Filter `todayActivity = recentActivities.filter((a) => a.activity_date === today)`.
- Query `excavator_dumper_assignments` for `recentActivityIds`, partitioning `todayAssignments` vs `recentAssignments`.
- Compute `shiftTemplates = buildExcavatorShiftTemplatesMap(...)` and pass to `<ExcavatorActivityForm />`.

### `actions.ts` (`apps/portal/app/(departments)/[department]/excavator-activity/actions.ts`)

- **`saveExcavatorShiftTelemetry(rawInput)`** (backwards-compatible extension):
  - Optional `mode?: 'draft' | 'finalize'` (default `'draft'`).
  - Optional `dumperAssignments?: Array<{ dumperMachineId: string; materialType: 'Waste' | 'Coal' | 'Plant' | 'Other'; totalLoads: number; totalBcm: number | null }>`.
  - When `mode === 'finalize'`: requires `stopSmr !== null`, `operatorId !== null`, `siteId !== null`, `stopSmr >= startSmr`, and `validateStopSmrCap`.
  - When `dumperAssignments` is provided: replaces `excavator_dumper_assignments` for `activityId` and updates `excavator_activity.loads` with total loads across all categories.
- **`batchHydrateExcavatorShiftDrafts(rawInput)`** (net-new Server Action):
  - Input: `{ departmentId, loadDate, shiftType, drafts: Array<{ excavatorId, siteId, blockMinedId, materialType, operatorId, operatorName, startSmr, assignedTruckIds }> }`.
  - Auth -> RBAC -> Zod -> Rate Limit -> Upsert `excavator_activity`, `machine_operations` (draft `start_smu`), and 0-load `excavator_dumper_assignments` -> Audit Log -> Cache Invalidation.

## 3. Component Hierarchy & Keyboard Shortcuts

- `ExcavatorActivityForm`
  - Board Header: Shift toggle (`Day` / `Night`) + **Clone Previous Shift Setup** pill
  - `ExcavatorSiteFilterBar`
  - Per-Excavator Card (`Ctrl+Enter` / `Cmd+Enter` -> Finalize if ready, else Save Draft):
    - Card Header: Machine Name, `Carried from Prev Shift • Verify` + `✓ Confirm` pill, `↻ Reset to Prev Shift` pill, `Waste | Coal | Plant | Other` segmented pills (with active-dot when `loads > 0`)
    - `ExcavatorLoadsTable`: Empty state (`↻ Clone Prev Circuit (N trucks)` + `+ Assign Machine`) & inline `[-]` `[input]` `[+]` + remove (`×`)
    - `ExcavatorCollapsibleSection` (`1. Location & Material`): 2-row layout + `›` collapsed breadcrumb
    - `ExcavatorShiftTelemetryControls`:
      - `2. Operator & Shift SMR`: `ExcavatorDropdown` with `pinnedOptions` (`Suggested / Recent`), `Start` / `Stop SMR`, live `Engine Delta` & unaccounted hours
      - `3. Shift Comment`: `Prev Shift Note` strip, 1-tap `rounded-full` chips, **Save Draft** + **Finalize Shift Log**

## 4. Verification Test Matrix

- [x] `excavator-shift-hydration.test.ts`: `t-1` template, `t-2` operator suggestion & missing-history fallback, multi-category sub-ledger, live SMR delta, comment chips
- [x] `ExcavatorDropdown.test.tsx`: `pinnedOptions` + keyboard navigation
- [x] `ExcavatorActivityForm.test.tsx`: Clone Previous Shift Setup, Reset/Confirm badge, Clone Prev Circuit, inline load controls, multi-tab preservation, 2-row Section 1, `Prev Shift Note` & chips, Draft vs Finalize, `Ctrl+Enter`
- [x] `actions.test.ts`: `saveExcavatorShiftTelemetry` (`draft` vs `finalize` + `dumperAssignments`) & `batchHydrateExcavatorShiftDrafts`
- [x] `page.test.tsx`: `shiftTemplates` passed from server page
- [x] `pnpm type-check`, `pnpm lint`, `pnpm test:coverage:changed`, `pnpm agent:verify`
