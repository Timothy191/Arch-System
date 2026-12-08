# Production Data Audit — 7 December 2026 Night Shift A

## Baseline Scope

- **Supabase Project**: `mrwhtxbhrzyttlsyuofc`
- **Source Report**: `8ecca283-fad2-469c-8b73-2c2cb886af72` (`2026-12-07`, `night`)
- **Daily Log**: `8876677c-6224-4db6-b835-e3c2da36accf`
- **Departments**: Production (`d03eb891-ca1f-40df-90c7-ba0104303b71`), Control Room (`0f160914-d92e-45d9-9547-d3d1a11ef6a1`), Engineering (`1046533d-55a4-4dbd-a174-e57717d18812`).

## Key Findings

1. **Machine Hours vs Machine Operations**: 45 `machine_hours` records existed, but only 2 `machine_operations` rows existed for `2026-12-07`.
2. **Excavator Truck Tallies**: 5 `excavator_haul_logs` existed (`EX-48`, `EX-53`, `EX-21`, `EX-24`, `EX-39`), with 0 `excavator_truck_tallies`.
3. **Drilling Operations**: `DR-06` (`EX12-04-05`) and `DR-12` (`SS04-02-03`) had no `drill_operations` rows; `sync_to_drill_operations()` also referenced a non-existent `public.shifts` table and `'pending'` status.
4. **Breakdown Sharing**: All 19 Production `breakdowns` had empty `shared_with_departments`, and `auto_share_breakdown_with_control_room()` only handled Engineering → Control Room.
5. **Source Report Ownership**: `8ecca283-fad2-469c-8b73-2c2cb886af72` was owned by Control Room instead of Production.
