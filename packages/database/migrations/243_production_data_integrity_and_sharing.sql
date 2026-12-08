-- ============================================================================
-- Migration 243: Production Data Integrity, Canonical Traceability &
--                Cross-Department Sharing Hardening
-- ============================================================================
-- Reversible: Yes (see docs/reports/production-data-integrity/ROLLBACK_PROCEDURE.md)
-- Preserves all existing records and identifiers.
-- ============================================================================

-- ── 1. machine_operations: source traceability & validation columns ──────────
-- squawk-ignore adding-foreign-key-constraint
ALTER TABLE public.machine_operations
  ADD COLUMN IF NOT EXISTS source_machine_code TEXT,
  ADD COLUMN IF NOT EXISTS reported_hours NUMERIC(10, 2),
  ADD COLUMN IF NOT EXISTS validation_status TEXT NOT NULL DEFAULT 'PASS'
    CHECK (validation_status IN ('PASS', 'WARNING', 'FAILED', 'NOT VERIFIABLE')),
  ADD COLUMN IF NOT EXISTS validation_notes TEXT,
  ADD COLUMN IF NOT EXISTS source_report_id UUID;

-- squawk-ignore require-concurrent-index-creation
CREATE INDEX IF NOT EXISTS idx_machine_ops_source_report
  ON public.machine_operations(source_report_id)
  WHERE source_report_id IS NOT NULL;

-- squawk-ignore require-concurrent-index-creation
CREATE INDEX IF NOT EXISTS idx_machine_ops_validation_status
  ON public.machine_operations(validation_status)
  WHERE validation_status <> 'PASS';

-- ── 2. excavator_truck_tallies: unit separation & source traceability ──────
-- squawk-ignore adding-foreign-key-constraint
ALTER TABLE public.excavator_truck_tallies
  ADD COLUMN IF NOT EXISTS source_truck_code TEXT,
  ADD COLUMN IF NOT EXISTS source_report_id UUID,
  ADD COLUMN IF NOT EXISTS measurement_unit TEXT
    CHECK (measurement_unit IN ('bcm', 'tonnes')),
  ADD COLUMN IF NOT EXISTS is_calculated_per_load BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.excavator_truck_tallies
  -- squawk-ignore ban-drop-default
  ALTER COLUMN bcm_per_load DROP DEFAULT,
  -- squawk-ignore ban-drop-default
  ALTER COLUMN tonnes_per_load DROP DEFAULT;

-- ── 3. drill_operations: source traceability & validation columns ────────────
-- squawk-ignore adding-foreign-key-constraint
ALTER TABLE public.drill_operations
  ADD COLUMN IF NOT EXISTS source_machine_code TEXT,
  ADD COLUMN IF NOT EXISTS source_report_id UUID,
  ADD COLUMN IF NOT EXISTS validation_status TEXT NOT NULL DEFAULT 'PASS'
    CHECK (validation_status IN ('PASS', 'WARNING', 'FAILED', 'NOT VERIFIABLE')),
  ADD COLUMN IF NOT EXISTS validation_notes TEXT;

-- ── 4. Fix sync_to_drill_operations() ON CONFLICT target ───────────────────
CREATE OR REPLACE FUNCTION public.sync_to_drill_operations()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_machine_type TEXT;
  v_site_name TEXT;
  v_valid_shift_id UUID;
BEGIN
  SELECT machine_type INTO v_machine_type
  FROM public.machines
  WHERE id = NEW.machine_id;

  IF v_machine_type = 'Drill Rig' THEN
    IF NEW.site_id IS NOT NULL THEN
      SELECT name INTO v_site_name FROM public.sites WHERE id = NEW.site_id;
    END IF;
    v_site_name := COALESCE(v_site_name, NEW.site_code, 'BKF');

    IF to_regclass('public.shifts') IS NOT NULL THEN
      SELECT id INTO v_valid_shift_id
      FROM public.shifts
      WHERE LOWER(shift_type) = LOWER(NEW.shift_type)
      LIMIT 1;
    END IF;

    INSERT INTO public.drill_operations (
      machine_id,
      department_id,
      operation_date,
      open_hours,
      close_hours,
      operator_id,
      operator_name,
      block_drilled,
      holes,
      meters_drilled,
      shift_id,
      shift_type,
      site,
      status,
      source_machine_code,
      source_report_id,
      created_by
    )
    VALUES (
      NEW.machine_id,
      NEW.department_id,
      NEW.shift_date,
      NEW.start_smu,
      NEW.end_smu,
      NEW.operator_id,
      NEW.operator_name,
      NEW.block_drilled,
      NEW.holes_drilled,
      NEW.meters_drilled,
      v_valid_shift_id,
      NEW.shift_type,
      v_site_name,
      'completed',
      NEW.source_machine_code,
      NEW.source_report_id,
      NEW.created_by
    )
    ON CONFLICT (machine_id, operation_date, shift_type)
    DO UPDATE SET
      open_hours = COALESCE(EXCLUDED.open_hours, public.drill_operations.open_hours),
      close_hours = COALESCE(EXCLUDED.close_hours, public.drill_operations.close_hours),
      operator_id = COALESCE(EXCLUDED.operator_id, public.drill_operations.operator_id),
      operator_name = COALESCE(EXCLUDED.operator_name, public.drill_operations.operator_name),
      block_drilled = COALESCE(EXCLUDED.block_drilled, public.drill_operations.block_drilled),
      holes = COALESCE(EXCLUDED.holes, public.drill_operations.holes),
      meters_drilled = COALESCE(EXCLUDED.meters_drilled, public.drill_operations.meters_drilled),
      site = COALESCE(EXCLUDED.site, public.drill_operations.site),
      source_machine_code = COALESCE(EXCLUDED.source_machine_code, public.drill_operations.source_machine_code),
      source_report_id = COALESCE(EXCLUDED.source_report_id, public.drill_operations.source_report_id),
      updated_at = pg_catalog.now();
  END IF;

  RETURN NEW;
END;
$$;

-- ── 5. Breakdown cross-department sharing policy & backfill ────────────────
CREATE OR REPLACE FUNCTION public.auto_share_breakdown_with_control_room()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_origin_slug TEXT;
  v_shared JSONB;
BEGIN
  SELECT LOWER(name) INTO v_origin_slug
  FROM public.departments
  WHERE id = NEW.department_id;

  v_shared := COALESCE(NEW.shared_with_departments, '[]'::jsonb);

  IF v_origin_slug = 'production' THEN
    IF NOT (v_shared ? 'control-room') THEN
      v_shared := v_shared || '"control-room"'::jsonb;
    END IF;
    IF NOT (v_shared ? 'engineering') THEN
      v_shared := v_shared || '"engineering"'::jsonb;
    END IF;
  ELSIF v_origin_slug = 'engineering' THEN
    IF NOT (v_shared ? 'control-room') THEN
      v_shared := v_shared || '"control-room"'::jsonb;
    END IF;
  END IF;

  NEW.shared_with_departments := v_shared;
  RETURN NEW;
END;
$$;

UPDATE public.breakdowns b
SET shared_with_departments = '["control-room", "engineering"]'::jsonb
FROM public.departments d
WHERE b.department_id = d.id
  AND LOWER(d.name) = 'production'
  AND (
    b.shared_with_departments IS NULL
    OR b.shared_with_departments = '[]'::jsonb
    OR NOT (b.shared_with_departments ? 'engineering')
    OR NOT (b.shared_with_departments ? 'control-room')
  );

-- ── 6. control_room_shift_reports: sharing & Production ownership ──────────
ALTER TABLE public.control_room_shift_reports
  ADD COLUMN IF NOT EXISTS shared_with_departments JSONB NOT NULL DEFAULT '[]'::jsonb;

-- squawk-ignore require-concurrent-index-creation
CREATE INDEX IF NOT EXISTS idx_crsr_shared_departments
  ON public.control_room_shift_reports USING GIN (shared_with_departments);

DROP POLICY IF EXISTS "control_room_shift_reports_select_department"
  ON public.control_room_shift_reports;

CREATE POLICY "control_room_shift_reports_select_department"
  ON public.control_room_shift_reports
  FOR SELECT
  TO authenticated
  USING (
    (SELECT public.is_admin())
    OR (SELECT public.has_department_access(department_id))
    OR EXISTS (
      SELECT 1
      FROM public.departments d
      WHERE control_room_shift_reports.shared_with_departments ? d.name
        AND (SELECT public.has_department_access(d.id))
    )
  );

UPDATE public.control_room_shift_reports r
SET
  department_id = 'd03eb891-ca1f-40df-90c7-ba0104303b71',
  shared_with_departments = '["control-room"]'::jsonb
WHERE r.id = '8ecca283-fad2-469c-8b73-2c2cb886af72'
  AND r.department_id = '0f160914-d92e-45d9-9547-d3d1a11ef6a1'
  AND NOT EXISTS (
    SELECT 1
    FROM public.control_room_shift_reports existing
    WHERE existing.department_id = 'd03eb891-ca1f-40df-90c7-ba0104303b71'
      AND existing.report_date = r.report_date
      AND existing.shift_type = r.shift_type
      AND existing.id <> r.id
  );
