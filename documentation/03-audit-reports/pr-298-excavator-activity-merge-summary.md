# PR #298 Merge Summary — Control Room Excavator Activity

- **Pull Request**: [#298](https://github.com/Timothy191/Arch-System/pull/298) (`feat(control-room): reorder excavator card, add loads dropdown, and auto-carryover`)
- **Source Branch → Target**: `feat/excavator-loads-dropdown-auto-carryover` → `main`
- **Merge Commit**: `b7b2beabe7f15eb869a9bf4be1c9d15550aa826e`
- **Merged At**: `2026-12-15T04:13:55Z`
- **Diff Footprint**: 9 files modified (`+658` / `-171` lines)

---

## 1. Scope of Changes & Implemented Features

1. **Automatic Previous-Shift Carryover**:
   - When no current-shift `excavator_activity` record exists yet, `ExcavatorActivityForm` and `buildInitialCategorySubLedger` automatically carry over the previous shift's site, block, material/sub-category, and assigned haul-truck circuit until changed by the user.
   - `buildInitialDumperShiftTelemetryMap` hydrates per-dumper `Stop SMR` (`end_smu`) from the current shift and `Operator` (`operator_id`) from the current shift or most recent prior shift.
2. **6-Column `Machines & Loads` Table & Persistence**:
   - `ExcavatorLoadsTable` now renders 6 columns in order: `Machine ID`, `Stop SMR`, `Operator`, `Loads`, `Bin Factor`, and `Total Material Moved` (with `overflow-x-auto` wrapper for narrow cards).
   - `saveExcavatorShiftTelemetry` (`actions.ts`) extends `dumperAssignmentPatchSchema` with optional `stopSmr`, `operatorId`, and `operatorName`, persisting per-dumper `machine_operations` rows (`end_smu`, `operator_id`, `operator_name`) via `syncDumperOperations` / `syncDumperShiftData`.
3. **Card Section Reordering & Collapsible Loads Dropdown**:
   - `1. Location & Material` is now positioned above `Machines & Loads` inside each excavator card.
   - `ExcavatorLoadsTable` is wrapped in `ExcavatorCollapsibleSection` (`Machines & Loads`, collapsed by default) displaying a live truck/load/BCM summary and badge.

---

## 2. Modified Code Modules

All changes are scoped to `apps/portal/app/(departments)/[department]/excavator-activity/`:

| Module                            |    +/-     | Purpose                                                                                                              |
| :-------------------------------- | :--------: | :------------------------------------------------------------------------------------------------------------------- |
| `ExcavatorActivityForm.tsx`       | +205 / -63 | Reorder sections, wrap loads in collapsible dropdown, wire auto-carryover & dumper telemetry drafts                  |
| `ExcavatorLoadsTable.tsx`         | +140 / -65 | 6-column table (`Machine ID`, `Stop SMR`, `Operator`, `Loads`, `Bin Factor`, `Total Material Moved`)                 |
| `actions.ts`                      |  +95 / -1  | Extend `dumperAssignmentPatchSchema`; add `syncDumperOperations` & `syncDumperShiftData`                             |
| `ExcavatorActivityForm.test.tsx`  |  +76 / -1  | Update existing assertions for collapsible table & add tests for section order, carryover, and dumper telemetry      |
| `page.tsx`                        | +63 / -36  | Parallel query for dumper `machine_operations` and pass `initialDumperShiftTelemetry`                                |
| `excavator-shift-helpers.ts`      |  +46 / -0  | Add `binFactor` to `ExcavatorLoadTableRow` and `buildInitialDumperShiftTelemetryMap`                                 |
| `excavator-shift-hydration.ts`    |  +18 / -0  | Populate `binFactor` in `buildCategoryLoadTable`; auto-seed previous-shift trucks in `buildInitialCategorySubLedger` |
| `excavator-shift-helpers.test.ts` |  +9 / -3   | Assert `binFactor` in `buildExcavatorLoadTable` expectations                                                         |
| `excavator-activity-styles.ts`    |  +5 / -1   | Add `overflow-x-auto` wrapper, `LOAD_TABLE_SMR_INPUT_CLASS`, and `LOAD_TABLE_OPERATOR_SELECT_CLASS`                  |

---

## 3. Resolved Issues & Technical Impact

- **Infinite Re-render OOM Fixed**: Stabilized default props (`EMPTY_DUMPER_SHIFT_TELEMETRY`, `EMPTY_SHIFT_TEMPLATES`) at module scope in `ExcavatorActivityForm.tsx` so `useEffect` hydration hooks do not re-fire on every render.
- **Dirty-State Tracking**: Editing a dumper's `Stop SMR` or `Operator` marks the parent excavator shift draft dirty so `Save draft` is enabled immediately.
- **Complexity & Style Compliance**: Extracted `collectDumperTelemetryRows`, `buildDumperOperationMutation`, and `syncDumperShiftData` in `actions.ts` to stay within cyclomatic complexity (`<= 8`) and function length (`<= 50`) gates; all Tailwind utility chains remain `<= 20` utilities per element.
- **Zero Schema Migrations**: Reuses existing `machine_operations` columns (`end_smu`, `operator_id`, `operator_name`, `site_id`).

---

## 4. Business Value & Integration Points

- **Operational Efficiency**: Eliminates repetitive shift-handover re-entry of excavator sites, blocks, haul-truck circuits, and truck operators while keeping cards compact via the collapsible `Machines & Loads` dropdown.
- **Downstream Integration**: Persisted dumper `machine_operations` rows and `excavator_dumper_assignments` feed `/control-room/machine-operations`, `/control-room`, and `/production` (cache-invalidated via `invalidateExcavatorTelemetryCaches`).

---

## 5. Testing & Verification Outcomes

- **Unit Tests**: `pnpm --filter portal test -- --testPathPatterns="excavator-activity"` — **9/9 suites, 56/56 tests passed**.
- **Design & Type Audits**: `pnpm audit:tailwind` passed, `pnpm audit:tokens` passed (100%), `pnpm type-check` passed (29/29 packages).
- **Pre-Commit (QG-1)**: **11/11 checks passed** (`commitlint` passed).
- **Pre-Push (QG-2) & Full Gate Suite (`pnpm agent:verify`)**: **4/4 QG-2 checks passed** and **28/28 `agent:verify` gates passed** (run with `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` unset so Gate 22 ran against local Redis TCP; external Upstash REST parity timed out with `TimeoutError` in this network environment).

---

## 6. Stakeholder Merge Notice (Draft)

> **Notice — Control Room Excavator Activity Updated (PR #298 Merged)**  
> PR #298 (`b7b2beab`) has been merged to `main`. Control Room Excavator Activity now automatically carries over the previous shift's site, block, material, and haul-truck circuit until changed, places `1. Location & Material` above a collapsible `Machines & Loads` dropdown, and adds `Stop SMR`, `Operator`, `Bin Factor`, and `Total Material Moved` columns with `machine_operations` persistence. No database migrations are required.
