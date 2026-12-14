<!-- markdownlint-disable MD013 -->

# Control Room Excavator Shift Hydration — Requirements (EARS)

## 1. Previous Shift Template Hydration (`t-1` & `t-2` Look-back)

- **REQ-1.1:** WHEN resolving a shift template for an excavator without an active shift log, THE SYSTEM SHALL look back to `t-1` (the immediately preceding shift) to extract `category`, `subCategory`, `siteId`, `blockId`, `assignedTruckIds[]`, `stopSmr` (as `startSmr`), and `notes` (as `previousShiftHandoverNote`).
- **REQ-1.2:** WHEN resolving operator suggestions for an excavator, THE SYSTEM SHALL look back to `t-2` (the most recent prior shift matching the same `shift_type` on an earlier date) to resolve `suggestedOperatorId` and up to 3 `recentOperatorIds` for that machine, pinning them above a divider in the Operator selector.
- **REQ-1.3:** WHEN an excavator has no `t-1` or `t-2` history (first-ever machine log), THE SYSTEM SHALL fall back gracefully to `machines.site_id`, `machines.starting_smr` (`DB SMR`), `Waste` category, empty circuit, and an unpinned operator list without throwing errors.
- **REQ-1.4:** WHEN the operator clicks **Clone Previous Shift Setup** in the board header, THE SYSTEM SHALL batch-hydrate all active loading units that have a `t-1` template and no existing finalized log into `Draft (Carried Over)` state and persist them via `batchHydrateExcavatorShiftDrafts`.
- **REQ-1.5:** WHEN the operator clicks **↻ Reset to Prev Shift** on an individual card, THE SYSTEM SHALL hydrate that card's location, material, circuit, Start SMR, and suggested operator from its `t-1`/`t-2` template and display the `Carried from Prev Shift • Verify` badge.
- **REQ-1.6:** WHEN the operator interacts with Section 1 or clicks the one-tap `✓ Confirm` pill on a `Carried from Prev Shift • Verify` card, THE SYSTEM SHALL clear the unverified flag.

## 2. Haul Circuit Cloning & Inline Load Tallying

- **REQ-2.1:** WHEN no haul trucks are assigned to an excavator in the active category, THE SYSTEM SHALL render **↻ Clone Prev Circuit (N trucks)** (when `t-1` had assigned trucks, showing truck IDs in subtext/tooltip) and **+ Assign Machine** inline inside the table empty state.
- **REQ-2.2:** WHEN haul trucks are assigned to an excavator, THE SYSTEM SHALL render inline `[-]` `[ numeric input ]` `[+]` load controls and a remove (`×`) action per truck row, calculating row BCM (`loads * bin_factor`) and auto-summing `Total Loads` and `Total BCM` in the footer.
- **REQ-2.3:** WHEN the operator switches between `Waste | Coal | Plant | Other` tabs on a card, THE SYSTEM SHALL preserve loads logged under every other category in the shift sub-ledger and display an active-dot indicator on any tab with `loads > 0`.

## 3. Section 1 Layout & Progressive Collapse

- **REQ-3.1:** THE SYSTEM SHALL render Section 1 (`1. Location & Material`) in a 2-row responsive layout: Row 1 (`Site / Location` 50% + `Block Mined / Area` 50% on `sm+`) and Row 2 (`Material` / `Activity` full-width) so dropdown labels do not truncate.
- **REQ-3.2:** WHEN Section 1 is collapsed, THE SYSTEM SHALL display its active breadcrumb inline in the accordion header using `›` separators (e.g., `Brakfontein Pit › Block 4B › Hard Overburden`).

## 4. Live SMR Delta Engine & Validation

- **REQ-4.1:** THE SYSTEM SHALL preserve the `Start: DB SMR` / `Start: Prev Shift` / `Start: Current Shift` badge logic.
- **REQ-4.2:** WHEN `Stop SMR` is entered, THE SYSTEM SHALL render a live inline readout showing `Engine Delta: X.X hrs` and remaining unaccounted shift hours against `12 h − delay`.
- **REQ-4.3:** WHILE in Draft mode, IF `Stop SMR < Start SMR` or `Stop SMR > Max Stop SMR`, THE SYSTEM SHALL display a non-blocking inline warning; WHEN **Finalize Shift Log** is clicked, THE SYSTEM SHALL block submission until `Stop SMR` is valid, `Operator` is selected, and `Site` is selected.

## 5. Handover Context, Quick-Tag Chips & Draft/Finalize Lifecycle

- **REQ-5.1:** WHEN `previousShiftHandoverNote` exists from `t-1`, THE SYSTEM SHALL display a compact read-only `Prev Shift Note: "..."` callout strip above the comment textarea.
- **REQ-5.2:** THE SYSTEM SHALL render 1-tap `rounded-full` comment chips (`+ Waiting on Trucks`, `+ Hard Digging`, `+ Wet Floor / Sump`, `+ Dozer Cleanup`, `+ Breakdown / Delay`) that append structured tokens without overwriting typed notes or duplicating existing tags.
- **REQ-5.3:** WHEN **Save Draft** is clicked, THE SYSTEM SHALL persist circuit loads, location, operator, Start SMR, and comments without requiring `Stop SMR`.
- **REQ-5.4:** WHEN `Ctrl+Enter` or `Cmd+Enter` is pressed inside a card, THE SYSTEM SHALL trigger **Finalize Shift Log** if finalize-ready, or **Save Draft** otherwise.

## 6. Acceptance Criteria

- All 38+ existing `excavator-activity` tests continue to pass, plus new unit/component/action tests covering `t-1`/`t-2` hydration, multi-tab load preservation, SMR delta boundaries, Draft vs. Finalize, and keyboard shortcuts.
- `pnpm type-check`, `pnpm lint`, `pnpm test:coverage:changed`, and `pnpm agent:verify` pass with zero errors.
