-- ============================================================================
-- 241: Remediate Production RLS, Partition Key Backfill, Audit Coverage &
--      view_hourly_production BCM-to-Tonnes Unit Conversion
-- ============================================================================

-- ============================================================================
-- 1. Repair production_monthly_targets_write_authorized & outbox_insert_authenticated
--    (Fix d.slug -> d.name and wrap public.is_admin() / auth.uid() for InitPlan)
-- ============================================================================
DROP POLICY IF EXISTS "production_monthly_targets_write_authorized" ON public.production_monthly_targets;
CREATE POLICY "production_monthly_targets_write_authorized"
  ON public.production_monthly_targets
  FOR ALL
  TO authenticated
  USING (
    (SELECT public.is_admin())
    OR EXISTS (
      SELECT 1
      FROM public.employees e
      JOIN public.departments d ON (
        d.id = e.department_id
        OR d.id = ANY(COALESCE(e.accessible_departments, ARRAY[]::uuid[]))
      )
      WHERE e.auth_id = (SELECT auth.uid())
        AND e.deleted_at IS NULL
        AND e.role IN ('admin', 'supervisor', 'control_room_operator')
        AND d.name IN ('production', 'control-room', 'drilling')
    )
  )
  WITH CHECK (
    (SELECT public.is_admin())
    OR EXISTS (
      SELECT 1
      FROM public.employees e
      JOIN public.departments d ON (
        d.id = e.department_id
        OR d.id = ANY(COALESCE(e.accessible_departments, ARRAY[]::uuid[]))
      )
      WHERE e.auth_id = (SELECT auth.uid())
        AND e.deleted_at IS NULL
        AND e.role IN ('admin', 'supervisor', 'control_room_operator')
        AND d.name IN ('production', 'control-room', 'drilling')
    )
  );

DROP POLICY IF EXISTS "outbox_insert_authenticated" ON public.control_room_outbox;
CREATE POLICY "outbox_insert_authenticated"
  ON public.control_room_outbox
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT public.is_admin())
    OR EXISTS (
      SELECT 1
      FROM public.employees e
      JOIN public.departments d ON d.name = 'control-room'
      WHERE e.auth_id = (SELECT auth.uid())
        AND e.deleted_at IS NULL
        AND e.role IN ('admin', 'supervisor', 'operator', 'control_room_operator')
        AND (
          e.department_id = d.id
          OR d.id = ANY(COALESCE(e.accessible_departments, ARRAY[]::uuid[]))
        )
    )
  );

-- ============================================================================
-- 2. Align report_templates write RLS for production_platform_targets
-- ============================================================================
DROP POLICY IF EXISTS "report_templates_insert_admin" ON public.report_templates;
CREATE POLICY "report_templates_insert_admin"
  ON public.report_templates
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT public.is_admin())
    OR (
      report_type = 'production_platform_targets'
      AND EXISTS (
        SELECT 1
        FROM public.employees e
        JOIN public.departments d ON (
          d.id = e.department_id
          OR d.id = ANY(COALESCE(e.accessible_departments, ARRAY[]::uuid[]))
        )
        WHERE e.auth_id = (SELECT auth.uid())
          AND e.deleted_at IS NULL
          AND e.role IN ('admin', 'supervisor')
          AND d.name = 'production'
      )
    )
  );

DROP POLICY IF EXISTS "report_templates_update_admin" ON public.report_templates;
CREATE POLICY "report_templates_update_admin"
  ON public.report_templates
  FOR UPDATE
  TO authenticated
  USING (
    (SELECT public.is_admin())
    OR (
      report_type = 'production_platform_targets'
      AND EXISTS (
        SELECT 1
        FROM public.employees e
        JOIN public.departments d ON (
          d.id = e.department_id
          OR d.id = ANY(COALESCE(e.accessible_departments, ARRAY[]::uuid[]))
        )
        WHERE e.auth_id = (SELECT auth.uid())
          AND e.deleted_at IS NULL
          AND e.role IN ('admin', 'supervisor')
          AND d.name = 'production'
      )
    )
  )
  WITH CHECK (
    (SELECT public.is_admin())
    OR (
      report_type = 'production_platform_targets'
      AND EXISTS (
        SELECT 1
        FROM public.employees e
        JOIN public.departments d ON (
          d.id = e.department_id
          OR d.id = ANY(COALESCE(e.accessible_departments, ARRAY[]::uuid[]))
        )
        WHERE e.auth_id = (SELECT auth.uid())
          AND e.deleted_at IS NULL
          AND e.role IN ('admin', 'supervisor')
          AND d.name = 'production'
      )
    )
  );

-- ============================================================================
-- 3. production_logs Partition Key Backfill Trigger
-- ============================================================================
CREATE OR REPLACE FUNCTION public.populate_production_logs_daily_log_date()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL AND current_user NOT IN ('postgres', 'service_role', 'supabase_admin') THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF NEW.daily_log_date IS NULL AND NEW.daily_log_id IS NOT NULL THEN
    SELECT dl.log_date
      INTO NEW.daily_log_date
      FROM public.daily_logs AS dl
     WHERE dl.id = NEW.daily_log_id
     LIMIT 1;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.populate_production_logs_daily_log_date() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.populate_production_logs_daily_log_date() TO authenticated, service_role;

DROP TRIGGER IF EXISTS trg_populate_production_logs_daily_log_date ON public.production_logs;
CREATE TRIGGER trg_populate_production_logs_daily_log_date
  BEFORE INSERT ON public.production_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.populate_production_logs_daily_log_date();

-- ============================================================================
-- 4. Audit Trail Coverage for production_logs & production_monthly_targets
-- ============================================================================
DO $$
DECLARE
  v_table TEXT;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'production_logs',
    'production_monthly_targets'
  ]
  LOOP
    IF to_regclass('public.' || v_table) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS audit_%s ON public.%I', v_table, v_table);
      EXECUTE format(
        'CREATE TRIGGER audit_%s AFTER INSERT OR UPDATE OR DELETE ON public.%I '
        'FOR EACH ROW EXECUTE FUNCTION public.process_audit_log()',
        v_table,
        v_table
      );
    END IF;
  END LOOP;
END;
$$;

-- ============================================================================
-- 5. Repair view_hourly_production BCM-to-Tonnes Unit Conversion
-- ============================================================================
-- squawk-ignore ban-drop-view
DROP MATERIALIZED VIEW IF EXISTS public.view_hourly_production CASCADE;

CREATE MATERIALIZED VIEW public.view_hourly_production AS
WITH unpivoted_loads AS (
  -- Day Shift: 06:00 - 18:00
  SELECT
    department_id,
    machine_id,
    load_date,
    shift_type,
    material_type,
    (load_date + (h.idx + 5 || ' hours')::interval) AS hour_timestamp,
    CASE h.idx
      WHEN 1 THEN hour_01 WHEN 2 THEN hour_02 WHEN 3 THEN hour_03 WHEN 4 THEN hour_04
      WHEN 5 THEN hour_05 WHEN 6 THEN hour_06 WHEN 7 THEN hour_07 WHEN 8 THEN hour_08
      WHEN 9 THEN hour_09 WHEN 10 THEN hour_10 WHEN 11 THEN hour_11 WHEN 12 THEN hour_12
    END AS load_count
  FROM public.hourly_loads, generate_series(1, 12) AS h(idx)
  WHERE shift_type = 'day'

  UNION ALL

  -- Night Shift: 18:00 - 06:00 (next day)
  SELECT
    department_id,
    machine_id,
    load_date,
    shift_type,
    material_type,
    (load_date + (h.idx + 17 || ' hours')::interval) AS hour_timestamp,
    CASE h.idx
      WHEN 1 THEN hour_01 WHEN 2 THEN hour_02 WHEN 3 THEN hour_03 WHEN 4 THEN hour_04
      WHEN 5 THEN hour_05 WHEN 6 THEN hour_06 WHEN 7 THEN hour_07 WHEN 8 THEN hour_08
      WHEN 9 THEN hour_09 WHEN 10 THEN hour_10 WHEN 11 THEN hour_11 WHEN 12 THEN hour_12
    END AS load_count
  FROM public.hourly_loads, generate_series(1, 12) AS h(idx)
  WHERE shift_type = 'night'
)
SELECT
  ul.hour_timestamp,
  ul.department_id,
  d.name AS department_name,
  ul.material_type,
  SUM(ul.load_count) AS total_loads,
  SUM(ul.load_count * COALESCE(m.bin_factor, 1) * COALESCE(md.density_factor, 2.00)) AS total_tonnes
FROM unpivoted_loads ul
JOIN public.departments d ON d.id = ul.department_id
JOIN public.machines m ON m.id = ul.machine_id
LEFT JOIN public.material_density md
  ON LOWER(md.material_type) = CASE
    WHEN LOWER(COALESCE(ul.material_type, '')) LIKE '%coal%' THEN 'coal'
    WHEN LOWER(COALESCE(ul.material_type, '')) LIKE '%waste%'
      OR LOWER(COALESCE(ul.material_type, '')) LIKE '%overburden%' THEN 'waste'
    ELSE 'unspecified'
  END
GROUP BY ul.hour_timestamp, ul.department_id, d.name, ul.material_type;

-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX IF NOT EXISTS uidx_hourly_production
  ON public.view_hourly_production(hour_timestamp, department_id, material_type);

-- squawk-ignore require-concurrent-index-creation
CREATE INDEX IF NOT EXISTS idx_hourly_production_timestamp
  ON public.view_hourly_production(hour_timestamp DESC);

REVOKE ALL ON public.view_hourly_production FROM PUBLIC, anon;
GRANT SELECT ON public.view_hourly_production TO authenticated, service_role;

-- Recreate dependent get_production_trend(integer) dropped by CASCADE and preserve hardened ACLs
CREATE OR REPLACE FUNCTION public.get_production_trend(p_hours_back INT DEFAULT 24)
RETURNS TABLE (
  hour_label TEXT,
  department_name TEXT,
  tonnes NUMERIC
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = '' AS $$
  SELECT
    to_char(hour_timestamp, 'HH24:00') AS hour_label,
    department_name,
    SUM(total_tonnes)::NUMERIC AS tonnes
  FROM public.view_hourly_production
  WHERE hour_timestamp >= NOW() - (p_hours_back || ' hours')::interval
    AND (public.has_department_access(department_id) OR public.is_admin())
  GROUP BY hour_timestamp, department_name
  ORDER BY hour_timestamp ASC;
$$;

REVOKE ALL ON FUNCTION public.get_production_trend(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_production_trend(integer) TO authenticated, service_role;
