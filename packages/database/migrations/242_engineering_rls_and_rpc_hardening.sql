-- ============================================================================
-- Migration 242: Engineering RLS, Cross-Dept Breakdown Sharing, Tire RPCs &
--                Engineering Notes Schema Hardening
-- ============================================================================
-- 1. Add public.has_department_write_access(dept_id uuid) excluding viewer
--    role with (SELECT auth.uid()) InitPlan caching.
-- 2. Harden public.breakdowns and public.engineering_notes RLS policies:
--    - Exclude viewer role from INSERT/UPDATE writes via has_department_write_access
--    - Replace hardcoded production UUIDs with dynamic public.departments slug lookup
--    - Enable bidirectional shared_with_departments sharing (Engineering <-> Control Room)
-- 3. Add nullable last_machine_id on public.tires, fix public.get_avg_tire_lifespan()
--    so scrapped tires with machine_id IS NULL still compute lifespan, and add
--    transactional public.replace_tire_atomic(...) RPC.
-- 4. Relax public.engineering_notes.action_taken with safe default '' & nullable.
-- ============================================================================

-- ============================================================================
-- 1. Department Write-Access Helper (Excludes role = 'viewer')
-- ============================================================================
CREATE OR REPLACE FUNCTION public.has_department_write_access(dept_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.employees e
    WHERE e.auth_id = (SELECT auth.uid())
      AND e.deleted_at IS NULL
      AND (
        e.role = 'admin'
        OR (
          e.role <> 'viewer'
          AND (
            e.department_id = dept_id
            OR dept_id = ANY(COALESCE(e.accessible_departments, ARRAY[]::uuid[]))
          )
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.has_department_write_access(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_department_write_access(UUID) TO authenticated, service_role;

-- ============================================================================
-- 2. Harden public.breakdowns RLS (Dynamic Slug Lookup + Bidirectional Sharing
--    + Exclude Viewers from Writes)
-- ============================================================================
DROP POLICY IF EXISTS "breakdowns_select_access" ON public.breakdowns;
CREATE POLICY "breakdowns_select_access" ON public.breakdowns
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_admin())
    OR public.has_department_access(department_id)
    OR EXISTS (
      SELECT 1
      FROM public.departments d
      WHERE public.has_department_access(d.id)
        AND (
          COALESCE(breakdowns.shared_with_departments, '[]'::jsonb) ? d.name
          OR (
            d.name = 'control-room'
            AND breakdowns.department_id = (
              SELECT ed.id
              FROM public.departments ed
              WHERE ed.name = 'engineering'
              LIMIT 1
            )
          )
          OR (
            d.name = 'engineering'
            AND breakdowns.department_id = (
              SELECT cd.id
              FROM public.departments cd
              WHERE cd.name = 'control-room'
              LIMIT 1
            )
          )
        )
    )
  );

DROP POLICY IF EXISTS "breakdowns_insert_access" ON public.breakdowns;
CREATE POLICY "breakdowns_insert_access" ON public.breakdowns
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.is_admin())
    OR public.has_department_write_access(department_id)
  );

DROP POLICY IF EXISTS "breakdowns_update_access" ON public.breakdowns;
CREATE POLICY "breakdowns_update_access" ON public.breakdowns
  FOR UPDATE TO authenticated
  USING (
    (SELECT public.is_admin())
    OR public.has_department_write_access(department_id)
    OR EXISTS (
      SELECT 1
      FROM public.departments d
      WHERE d.name IN ('engineering', 'control-room')
        AND public.has_department_write_access(d.id)
        AND (
          COALESCE(breakdowns.shared_with_departments, '[]'::jsonb) ? d.name
          OR (
            d.name = 'engineering'
            AND breakdowns.department_id = (
              SELECT cd.id
              FROM public.departments cd
              WHERE cd.name = 'control-room'
              LIMIT 1
            )
          )
          OR (
            d.name = 'control-room'
            AND breakdowns.department_id = (
              SELECT ed.id
              FROM public.departments ed
              WHERE ed.name = 'engineering'
              LIMIT 1
            )
          )
        )
    )
  )
  WITH CHECK (
    (SELECT public.is_admin())
    OR public.has_department_write_access(department_id)
    OR EXISTS (
      SELECT 1
      FROM public.departments d
      WHERE d.name IN ('engineering', 'control-room')
        AND public.has_department_write_access(d.id)
        AND (
          COALESCE(breakdowns.shared_with_departments, '[]'::jsonb) ? d.name
          OR (
            d.name = 'engineering'
            AND breakdowns.department_id = (
              SELECT cd.id
              FROM public.departments cd
              WHERE cd.name = 'control-room'
              LIMIT 1
            )
          )
          OR (
            d.name = 'control-room'
            AND breakdowns.department_id = (
              SELECT ed.id
              FROM public.departments ed
              WHERE ed.name = 'engineering'
              LIMIT 1
            )
          )
        )
    )
  );

-- ============================================================================
-- 3. Harden public.engineering_notes Write Policies (Exclude Viewer Role)
--    and Relax action_taken Column Safely
-- ============================================================================
DROP POLICY IF EXISTS "engineering_notes_insert_department" ON public.engineering_notes;
CREATE POLICY "engineering_notes_insert_department" ON public.engineering_notes
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT public.is_admin())
    OR public.has_department_write_access(department_id)
  );

DROP POLICY IF EXISTS "engineering_notes_update_department" ON public.engineering_notes;
DROP POLICY IF EXISTS "engineering_notes_update_admin" ON public.engineering_notes;
CREATE POLICY "engineering_notes_update_department" ON public.engineering_notes
  FOR UPDATE TO authenticated
  USING (
    (SELECT public.is_admin())
    OR public.has_department_write_access(department_id)
  )
  WITH CHECK (
    (SELECT public.is_admin())
    OR public.has_department_write_access(department_id)
  );

ALTER TABLE public.engineering_notes
  ALTER COLUMN action_taken SET DEFAULT '';

-- ============================================================================
-- 4. Tire Lifespan Analytics Fix & Atomic Tire Replacement RPC
-- ============================================================================
ALTER TABLE public.tires
  ADD COLUMN IF NOT EXISTS last_machine_id UUID;

-- squawk-ignore require-concurrent-index-creation
CREATE INDEX IF NOT EXISTS idx_tires_last_machine_id
  ON public.tires (last_machine_id)
  WHERE last_machine_id IS NOT NULL;

-- Backfill last_machine_id for currently mounted tires without locking/rewriting table
UPDATE public.tires
SET last_machine_id = machine_id
WHERE machine_id IS NOT NULL
  AND last_machine_id IS NULL;

CREATE OR REPLACE FUNCTION public.get_avg_tire_lifespan()
RETURNS TABLE(
  brand text,
  machine_type text,
  avg_lifespan_hours numeric,
  avg_lifespan_days numeric,
  scrapped_count bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_raw_claims text;
  v_jwt_role text;
  v_has_jwt_context boolean;
  v_is_service boolean;
BEGIN
  v_raw_claims := NULLIF(pg_catalog.current_setting('request.jwt.claims', true), '');
  v_jwt_role := COALESCE(
    NULLIF(pg_catalog.current_setting('request.jwt.claim.role', true), ''),
    CASE WHEN v_raw_claims IS NOT NULL THEN v_raw_claims::jsonb ->> 'role' ELSE NULL END
  );
  v_has_jwt_context := v_jwt_role IS NOT NULL
    OR v_raw_claims IS NOT NULL
    OR NULLIF(pg_catalog.current_setting('request.jwt.claim.sub', true), '') IS NOT NULL;
  v_is_service := COALESCE(v_jwt_role, '') IN ('service_role', 'supabase_admin')
    OR (NOT v_has_jwt_context AND session_user IN ('postgres', 'supabase_admin'));

  IF NOT v_is_service THEN
    IF COALESCE(v_jwt_role, '') = 'anon' OR (SELECT auth.uid()) IS NULL THEN
      RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.employees e
      WHERE e.auth_id = (SELECT auth.uid())
        AND e.deleted_at IS NULL
    ) THEN
      RAISE EXCEPTION 'Employee authorization required' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN QUERY
  SELECT
    t.brand,
    COALESCE(m.machine_type, 'Unassigned')::text AS machine_type,
    ROUND(AVG(GREATEST(t.removed_hours - t.installed_hours, 0))::numeric, 1) AS avg_lifespan_hours,
    ROUND(AVG(GREATEST(t.removed_at - t.installed_at, 0))::numeric, 1) AS avg_lifespan_days,
    COUNT(t.id) AS scrapped_count
  FROM public.tires t
  LEFT JOIN public.machines m ON COALESCE(t.machine_id, t.last_machine_id) = m.id
  WHERE t.status = 'scrapped'
    AND t.removed_hours IS NOT NULL
    AND t.removed_at IS NOT NULL
  GROUP BY t.brand, COALESCE(m.machine_type, 'Unassigned');
END;
$$;

REVOKE ALL ON FUNCTION public.get_avg_tire_lifespan() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_avg_tire_lifespan() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.replace_tire_atomic(
  p_machine_id UUID,
  p_position TEXT,
  p_old_tire_id UUID,
  p_removed_at DATE,
  p_removed_hours INTEGER,
  p_remove_destination TEXT,
  p_scrapped_reason TEXT DEFAULT NULL,
  p_existing_spare_tire_id UUID DEFAULT NULL,
  p_new_serial_number TEXT DEFAULT NULL,
  p_new_brand TEXT DEFAULT NULL,
  p_new_size TEXT DEFAULT NULL,
  p_installed_at DATE DEFAULT CURRENT_DATE,
  p_installed_hours INTEGER DEFAULT 0,
  p_removal_tread_depth_mm NUMERIC DEFAULT NULL,
  p_removal_pressure_psi NUMERIC DEFAULT NULL,
  p_removal_condition_status TEXT DEFAULT NULL,
  p_removal_notes TEXT DEFAULT NULL,
  p_install_tread_depth_mm NUMERIC DEFAULT NULL,
  p_install_pressure_psi NUMERIC DEFAULT NULL,
  p_install_condition_status TEXT DEFAULT NULL,
  p_install_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_auth_uid UUID;
  v_eng_dept_id UUID;
  v_new_tire_id UUID;
  v_removed_count INTEGER;
  v_spare_count INTEGER;
  v_now TIMESTAMPTZ := timezone('utc'::text, now());
BEGIN
  v_auth_uid := (SELECT auth.uid());
  IF v_auth_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT d.id INTO v_eng_dept_id
  FROM public.departments d
  WHERE d.name = 'engineering'
  LIMIT 1;

  IF NOT EXISTS (
    SELECT 1
    FROM public.employees e
    WHERE e.auth_id = v_auth_uid
      AND e.deleted_at IS NULL
      AND (
        e.role = 'admin'
        OR (
          e.role IN ('engineering', 'supervisor', 'manager', 'operator')
          AND v_eng_dept_id IS NOT NULL
          AND (
            e.department_id = v_eng_dept_id
            OR v_eng_dept_id = ANY(COALESCE(e.accessible_departments, ARRAY[]::uuid[]))
          )
        )
      )
  ) THEN
    RAISE EXCEPTION 'Insufficient permissions for engineering tire management' USING ERRCODE = '42501';
  END IF;

  IF p_remove_destination NOT IN ('inventory', 'scrapped') THEN
    RAISE EXCEPTION 'Invalid tire removal destination: %', p_remove_destination USING ERRCODE = '22023';
  END IF;

  -- Step 1: Remove the existing tire while preserving last_machine_id for lifespan analytics
  UPDATE public.tires
  SET
    status = p_remove_destination,
    removed_at = p_removed_at,
    removed_hours = p_removed_hours,
    scrapped_reason = p_scrapped_reason,
    last_machine_id = COALESCE(p_machine_id, machine_id, last_machine_id),
    machine_id = NULL,
    updated_at = v_now
  WHERE id = p_old_tire_id;

  GET DIAGNOSTICS v_removed_count = ROW_COUNT;
  IF v_removed_count = 0 THEN
    RAISE EXCEPTION 'Removed tire record not found: %', p_old_tire_id USING ERRCODE = 'P0002';
  END IF;

  -- Step 2: Log removal inspection only when actual telemetry was provided
  IF p_removal_tread_depth_mm IS NOT NULL AND p_removal_pressure_psi IS NOT NULL THEN
    INSERT INTO public.tire_inspections (
      tire_id,
      inspection_date,
      tread_depth_mm,
      pressure_psi,
      condition_status,
      current_smu,
      notes
    ) VALUES (
      p_old_tire_id,
      p_removed_at,
      p_removal_tread_depth_mm,
      p_removal_pressure_psi,
      COALESCE(p_removal_condition_status, 'good'),
      p_removed_hours,
      p_removal_notes
    );
  END IF;

  -- Step 3: Mount replacement tire (existing inventory spare or newly registered tire)
  IF p_existing_spare_tire_id IS NOT NULL THEN
    UPDATE public.tires
    SET
      machine_id = p_machine_id,
      last_machine_id = p_machine_id,
      position = p_position,
      status = 'installed',
      installed_at = p_installed_at,
      installed_hours = p_installed_hours,
      removed_at = NULL,
      removed_hours = NULL,
      scrapped_reason = NULL,
      updated_at = v_now
    WHERE id = p_existing_spare_tire_id
      AND status = 'inventory';

    GET DIAGNOSTICS v_spare_count = ROW_COUNT;
    IF v_spare_count = 0 THEN
      RAISE EXCEPTION 'Inventory spare tire not found or not available: %', p_existing_spare_tire_id
        USING ERRCODE = 'P0002';
    END IF;
    v_new_tire_id := p_existing_spare_tire_id;
  ELSE
    IF p_new_serial_number IS NULL OR btrim(p_new_serial_number) = ''
       OR p_new_brand IS NULL OR btrim(p_new_brand) = ''
       OR p_new_size IS NULL OR btrim(p_new_size) = '' THEN
      RAISE EXCEPTION 'Replacement serial number, brand, and size are required' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.tires (
      serial_number,
      brand,
      size,
      machine_id,
      last_machine_id,
      position,
      status,
      installed_at,
      installed_hours,
      removed_at,
      removed_hours
    ) VALUES (
      btrim(p_new_serial_number),
      btrim(p_new_brand),
      btrim(p_new_size),
      p_machine_id,
      p_machine_id,
      p_position,
      'installed',
      p_installed_at,
      p_installed_hours,
      NULL,
      NULL
    )
    RETURNING id INTO v_new_tire_id;
  END IF;

  -- Step 4: Log installation inspection only when actual telemetry was provided
  IF p_install_tread_depth_mm IS NOT NULL AND p_install_pressure_psi IS NOT NULL THEN
    INSERT INTO public.tire_inspections (
      tire_id,
      inspection_date,
      tread_depth_mm,
      pressure_psi,
      condition_status,
      current_smu,
      notes
    ) VALUES (
      v_new_tire_id,
      p_installed_at,
      p_install_tread_depth_mm,
      p_install_pressure_psi,
      COALESCE(p_install_condition_status, 'good'),
      p_installed_hours,
      p_install_notes
    );
  END IF;

  RETURN jsonb_build_object(
    'removed_tire_id', p_old_tire_id,
    'installed_tire_id', v_new_tire_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.replace_tire_atomic(
  UUID, TEXT, UUID, DATE, INTEGER, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, DATE, INTEGER,
  NUMERIC, NUMERIC, TEXT, TEXT, NUMERIC, NUMERIC, TEXT, TEXT
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.replace_tire_atomic(
  UUID, TEXT, UUID, DATE, INTEGER, TEXT, TEXT, UUID, TEXT, TEXT, TEXT, DATE, INTEGER,
  NUMERIC, NUMERIC, TEXT, TEXT, NUMERIC, NUMERIC, TEXT, TEXT
) TO authenticated, service_role;
