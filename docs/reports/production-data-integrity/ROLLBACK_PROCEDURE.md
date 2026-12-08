# Rollback Procedure

To revert `243_production_data_integrity_and_sharing.sql` if needed:

1. Restore `control_room_shift_reports` ownership for `8ecca283-fad2-469c-8b73-2c2cb886af72` if required:
   ```sql
   UPDATE public.control_room_shift_reports
   SET department_id = '0f160914-d92e-45d9-9547-d3d1a11ef6a1', shared_with_departments = '[]'::jsonb
   WHERE id = '8ecca283-fad2-469c-8b73-2c2cb886af72';
   ```
2. Drop added columns and indexes:
   ```sql
   ALTER TABLE public.machine_operations
     DROP COLUMN IF EXISTS source_machine_code,
     DROP COLUMN IF EXISTS reported_hours,
     DROP COLUMN IF EXISTS validation_status,
     DROP COLUMN IF EXISTS validation_notes,
     DROP COLUMN IF EXISTS source_report_id;
   ALTER TABLE public.excavator_truck_tallies
     DROP COLUMN IF EXISTS source_truck_code,
     DROP COLUMN IF EXISTS source_report_id,
     DROP COLUMN IF EXISTS measurement_unit,
     DROP COLUMN IF EXISTS is_calculated_per_load;
   ALTER TABLE public.drill_operations
     DROP COLUMN IF EXISTS source_machine_code,
     DROP COLUMN IF EXISTS source_report_id,
     DROP COLUMN IF EXISTS validation_status,
     DROP COLUMN IF EXISTS validation_notes;
   ALTER TABLE public.control_room_shift_reports
     DROP COLUMN IF EXISTS shared_with_departments;
   ```
