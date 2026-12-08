# Database Changelog

## Migration `243_production_data_integrity_and_sharing.sql`

- **`public.machine_operations`**: Added `source_machine_code`, `reported_hours`, `validation_status`, `validation_notes`, `source_report_id` + indexes `idx_machine_ops_source_report`, `idx_machine_ops_validation_status`.
- **`public.excavator_truck_tallies`**: Added `source_truck_code`, `source_report_id`, `measurement_unit`, `is_calculated_per_load`; dropped implicit defaults on `bcm_per_load` / `tonnes_per_load` so BCM and tonnes remain strictly separate.
- **`public.drill_operations`**: Added `source_machine_code`, `source_report_id`, `validation_status`, `validation_notes`.
- **`public.sync_to_drill_operations()`**: Fixed `ON CONFLICT (machine_id, operation_date, shift_type)`, guarded optional `public.shifts` lookup, and used `'completed'` status.
- **`public.auto_share_breakdown_with_control_room()`**: Added Production → Control Room + Engineering sharing and backfilled all 19 Production breakdowns.
- **`public.control_room_shift_reports`**: Added `shared_with_departments`, GIN index, updated `control_room_shift_reports_select_department` RLS policy, and re-attributed `8ecca283-fad2-469c-8b73-2c2cb886af72` to Production.
