# Data Reconciliation Report — 7 December 2026 Night Shift A

| Area                                          | Source Records |   Before |     After | Result                                                                                                                     |
| --------------------------------------------- | -------------: | -------: | --------: | -------------------------------------------------------------------------------------------------------------------------- |
| Machine hours → `machine_operations`          |             45 |        2 |        45 | **Verified complete** (idempotent re-run: `45 updated, 0 inserted`)                                                        |
| Breakdowns (`shared_with_departments`)        |             19 | 0 shared | 19 shared | **Verified complete** (`["control-room", "engineering"]`)                                                                  |
| Excavator haulage (`excavator_haul_logs`)     |              5 |        5 |         5 | **Verified complete**                                                                                                      |
| Truck tallies (`excavator_truck_tallies`)     |             18 |        0 |        18 | **Verified complete** (EX-48: 189/2646 BCM, EX-53: 137/1918 BCM, EX-21: 64/2598.4 t, EX-24: 60/2436 t, EX-39: 63/2557.8 t) |
| Dozer rollover (`dozer_rollover_logs`)        |              4 |        4 |         4 | **Verified complete**                                                                                                      |
| Ancillary activities (`ancillary_shift_logs`) |              9 |        9 |         9 | **Verified complete**                                                                                                      |
| Drilling (`drill_operations`)                 |              2 |        0 |         2 | **Implemented** (`DR-06` EX12-04-05, `DR-12` SS04-02-03; `holes`/`meters_drilled` retained as `null`)                      |

## Unresolved Exceptions (Preserved, Not Fabricated)

- **Decreasing SMU readings (4)**: `BD-35` (19194→19106), `DT-69` (38693→38604), `BD-33` (17234→17143), `DT-14` (29777→29677) — confirmed to keep as-is with `validation_status = 'FAILED'`.
- **Unregistered identifier**: `TLB12` — left unregistered pending fleet admin confirmation.
- **Confirmed alias**: `CMH LPX105` → `LPX-105` (mapped in `machine-alias.ts`).
- **Incomplete drilling metrics**: `holes` and `meters_drilled` retained as `null` (`validation_status = 'WARNING'`).
