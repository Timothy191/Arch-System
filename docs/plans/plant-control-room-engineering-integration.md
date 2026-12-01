# Phase 2 Blueprint: Control Room & Engineering Integration for Plant Processing & Plant Inventory

## Overview

This blueprint defines the follow-on integration between **Plant Processing**, **Plant Inventory**, **Control Room**, and **Engineering** after the Phase 1 P0 hardening (`daily_logs` `log_date` alignment, Zod validation enforcement, DB error propagation, and UI data-source indicators).

---

## 1. Control Room Integration

### 1.1 Read-Only Summary Loader (`getControlRoomPlantSummary`)

- **Location**: `apps/portal/lib/control-room-plant-summary.ts` (new server module using `createReadReplicaClient` + `withCache` with tags `['table:plant_hourly_logs', 'table:plant_delays', 'table:plant_inventory_items']`).
- **Queries**:
  1. Latest shift `plant_hourly_logs` (`operation_date`, `shift`, `module_id`, `total_rom_tonnes`, `total_clean_coal_tonnes`, `avg_yield_pct`).
  2. Active/open `plant_delays` (`status = 'Active'`, ordered by `created_at DESC`).
  3. Critical/out-of-stock `plant_inventory_items` (`stock_status IN ('OUT_OF_STOCK', 'CRITICAL')`).

### 1.2 UI Wiring

- **`ControlRoomSummaryGridClient.tsx`**: Add a compact **Wash Plant & Critical Stock** card displaying latest ROM/Clean Coal tonnes, yield %, active delay count, and critical/out-of-stock reagent/spare alerts with deep links to `/plant-processing` and `/plant-inventory/history`.
- **`MultiSiteShiftReportClient.tsx`**: Wire the `PLANT` filter pill to render wash-plant shift throughput (`plant_hourly_logs`) and shift delays (`plant_delays`) alongside `fleet_smu` operations.
- **Safety Invariant**: Control Room remains strictly read-only for plant operations (`plant.control.start` / `plant.control.stop` remain prohibited per `cloudflare.schema.ts`).

---

## 2. Engineering Consumption Integration

### 2.1 Database Migration (Zero-Padded)

- Add a new migration in `packages/database/migrations/` (and regenerate `packages/supabase/src/database.types.ts`):
  - `ALTER TABLE public.plant_inventory_items ADD COLUMN IF NOT EXISTS machine_id UUID REFERENCES public.machines(id) ON DELETE SET NULL;`
  - `ALTER TABLE public.plant_inventory_usage ADD COLUMN IF NOT EXISTS breakdown_id UUID REFERENCES public.breakdowns(id) ON DELETE SET NULL;`
  - Add partial indexes on `machine_id` and `breakdown_id` for join performance.
  - Preserve existing RLS policies (`is_admin() OR has_department_access(department_id)`).

### 2.2 Server Action & Trigger Flow

- **`consumePlantInventoryForBreakdownAction`**:
  - Validates input against `plantInventoryUsageSchema` (`@repo/contract`) plus optional `breakdown_id`.
  - Inserts into `public.plant_inventory_usage`, which automatically fires the existing `trg_plant_inventory_usage_deduct` (`apply_plant_inventory_usage_drawdown()`) trigger to deduct `amount_used` from `plant_inventory_items.amount_present`.
  - Invalidates `['plant-inventory', 'department:plant-inventory', 'table:plant_inventory_items', 'table:plant_inventory_usage']`.
- **Engineering Breakdowns UI**: Add an optional "Spare Parts Consumed" selector in the breakdown resolution modal, querying `plant_inventory_items` where `amount_present > 0`.

---

## 3. Verification Criteria for Phase 2

1. `pnpm lint:migrations` and `pnpm db:migrate:check` pass cleanly.
2. `pnpm audit:drift` and `pnpm policy:check` pass with zero boundary violations.
3. Unit tests cover `getControlRoomPlantSummary` and `consumePlantInventoryForBreakdownAction`.
4. Browser verification confirms Control Room renders Wash Plant & Critical Stock without console errors.
