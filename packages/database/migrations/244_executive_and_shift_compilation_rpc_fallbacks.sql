-- Copyright (c) 2025 Timothy Angelo O'Neil. All rights reserved.
-- This software is the original work of Timothy Angelo O'Neil. Timothy Angelo O'Neil is
-- the original creator and sole owner of this design and system.
--
-- All patent rights associated with this work belong exclusively to Timothy Angelo
-- O'Neil, independent of any corporate entity affiliation.
--
-- THIS SOFTWARE AND ALL ASSOCIATED DOCUMENTATION ARE THE SOLE PROPERTY OF TIMOTHY
-- ANGELO O'NEIL. UNAUTHORIZED USE, REPRODUCTION, MODIFICATION, DISTRIBUTION, OR PUBLIC
-- DISPLAY IS STRICTLY PROHIBITED AND MAY RESULT IN LEGAL ACTION.

-- ============================================================================
-- Migration 244: Executive Read-Replica RPC Authorization & Shift Compilation
--                Excavator Assignment Fallback
-- ============================================================================
-- Reversible: Yes (CREATE OR REPLACE FUNCTION preserves signatures and grants).
-- 1. Allows service_role / supabase_admin callers (Next.js 16 'use cache'
--    read-replica server loader on /hub/executive) in public.get_production_summary.
-- 2. Falls back to public.excavator_dumper_assignments + public.excavator_activity
--    in public.get_unified_shift_compilation when public.hourly_loads has 0 rows
--    for the shift so /control-room/shift-compilation reflects pit haul loads.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_production_summary(p_start_date date, p_end_date date)
RETURNS SETOF public.view_production_summary
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT s.*
  FROM public.view_production_summary s
  WHERE (
    COALESCE(
      NULLIF(pg_catalog.current_setting('request.jwt.claim.role', true), ''),
      CASE
        WHEN NULLIF(pg_catalog.current_setting('request.jwt.claims', true), '') IS NOT NULL
        THEN pg_catalog.current_setting('request.jwt.claims', true)::jsonb ->> 'role'
        ELSE NULL
      END,
      ''
    ) IN ('service_role', 'supabase_admin')
    OR (
      NULLIF(pg_catalog.current_setting('request.jwt.claims', true), '') IS NULL
      AND session_user IN ('postgres', 'supabase_admin')
    )
    OR public.has_department_access(s.department_id)
    OR public.is_admin()
  )
    AND s.log_date >= p_start_date
    AND s.log_date <= p_end_date;
$$;

REVOKE ALL ON FUNCTION public.get_production_summary(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_production_summary(date, date) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_unified_shift_compilation(
  p_department_id uuid,
  p_shift_date date,
  p_shift_type character varying
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_raw_claims text;
  v_jwt_role text;
  v_has_jwt_context boolean;
  v_is_service boolean;
  v_result jsonb;
  v_shift_status jsonb;
  v_production_summary jsonb;
  v_machine_kpis jsonb;
  v_breakdowns jsonb;
  v_tire_events jsonb;
  v_is_control_room boolean;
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
    IF COALESCE(v_jwt_role, '') = 'anon' OR auth.uid() IS NULL THEN
      RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.employees e
      WHERE e.auth_id = auth.uid()
        AND e.deleted_at IS NULL
        AND (
          e.role = 'admin'
          OR e.department_id = p_department_id
          OR p_department_id = ANY(COALESCE(e.accessible_departments, ARRAY[]::uuid[]))
          OR EXISTS (
            SELECT 1
            FROM public.employee_department_access eda
            WHERE eda.employee_id = e.id
              AND eda.department_id = p_department_id
              AND (eda.expires_at IS NULL OR eda.expires_at > pg_catalog.now())
          )
        )
    ) THEN
      RAISE EXCEPTION 'Not authorized to access department' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.departments d WHERE d.id = p_department_id AND d.name = 'control-room'
  ) INTO v_is_control_room;

  -- A. Shift Status & Sign-off Metadata
  SELECT pg_catalog.to_jsonb(s) INTO v_shift_status
  FROM (
    SELECT
      id, department_id, shift_date, shift_type::text AS shift_type, status::text AS status,
      closed_at, closed_by, approved_by, notes
    FROM public.shift_status
    WHERE department_id = p_department_id
      AND shift_date = p_shift_date
      AND shift_type::text = p_shift_type::text
    LIMIT 1
  ) s;

  -- B. Hourly Loads & Excavator Output Summary (12-hour shift columns hour_01..hour_12)
  SELECT pg_catalog.jsonb_build_object(
    'total_loads', COALESCE(SUM(hl.total_loads), 0)::int,
    'machines', COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'machine_id', m.id,
      'machine_name', m.name,
      'machine_type', m.machine_type,
      'total_loads', COALESCE(hl.total_loads, 0)::int,
      'hourly_distribution', pg_catalog.jsonb_build_object(
        'h06', COALESCE(hl.hour_01, 0), 'h07', COALESCE(hl.hour_02, 0),
        'h10', COALESCE(hl.hour_05, 0), 'h11', COALESCE(hl.hour_06, 0),
        'h08', COALESCE(hl.hour_03, 0), 'h09', COALESCE(hl.hour_04, 0),
        'h12', COALESCE(hl.hour_07, 0), 'h13', COALESCE(hl.hour_08, 0),
        'h14', COALESCE(hl.hour_09, 0), 'h15', COALESCE(hl.hour_10, 0),
        'h16', COALESCE(hl.hour_11, 0), 'h17', COALESCE(hl.hour_12, 0),
        'h18', COALESCE(hl.hour_01, 0), 'h19', COALESCE(hl.hour_02, 0),
        'h20', COALESCE(hl.hour_03, 0), 'h21', COALESCE(hl.hour_04, 0),
        'h22', COALESCE(hl.hour_05, 0), 'h23', COALESCE(hl.hour_06, 0),
        'h00', COALESCE(hl.hour_07, 0), 'h01', COALESCE(hl.hour_08, 0),
        'h02', COALESCE(hl.hour_09, 0), 'h03', COALESCE(hl.hour_10, 0),
        'h04', COALESCE(hl.hour_11, 0), 'h05', COALESCE(hl.hour_12, 0)
      )
    )), '[]'::jsonb)
  ) INTO v_production_summary
  FROM public.hourly_loads hl
  JOIN public.machines m ON hl.machine_id = m.id
  WHERE (hl.department_id = p_department_id OR v_is_control_room)
    AND hl.load_date = p_shift_date
    AND hl.shift_type::text = p_shift_type::text;

  -- Fallback to excavator_dumper_assignments when hourly_loads is unpopulated for the shift
  IF COALESCE((v_production_summary ->> 'total_loads')::int, 0) = 0 THEN
    SELECT pg_catalog.jsonb_build_object(
      'total_loads', COALESCE(SUM(t.machine_loads), 0)::int,
      'machines', COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'machine_id', t.machine_id,
        'machine_name', t.machine_name,
        'machine_type', t.machine_type,
        'total_loads', t.machine_loads,
        'hourly_distribution', pg_catalog.jsonb_build_object(
          'h06', 0, 'h07', 0, 'h08', 0, 'h09', 0, 'h10', 0, 'h11', 0,
          'h12', 0, 'h13', 0, 'h14', 0, 'h15', 0, 'h16', 0, 'h17', 0,
          'h18', 0, 'h19', 0, 'h20', 0, 'h21', 0, 'h22', 0, 'h23', 0,
          'h00', 0, 'h01', 0, 'h02', 0, 'h03', 0, 'h04', 0, 'h05', 0
        )
      ) ORDER BY t.machine_name), '[]'::jsonb)
    ) INTO v_production_summary
    FROM (
      SELECT
        m.id AS machine_id,
        m.name AS machine_name,
        m.machine_type,
        SUM(COALESCE(eda.total_loads, 0))::int AS machine_loads
      FROM public.excavator_dumper_assignments eda
      JOIN public.excavator_activity ea ON ea.id = eda.excavator_activity_id
      JOIN public.machines m ON m.id = eda.dumper_machine_id
      WHERE ea.activity_date = p_shift_date
        AND ea.shift_type::text = p_shift_type::text
        AND (ea.department_id = p_department_id OR v_is_control_room)
      GROUP BY m.id, m.name, m.machine_type
      HAVING SUM(COALESCE(eda.total_loads, 0)) > 0
    ) t;
  END IF;

  -- C. Machine Operating Hours, Delays & Availability Calculation with Close-to-Start SMR Rollover
  SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'machine_id', m.id,
    'machine_name', m.name,
    'machine_type', m.machine_type,
    'hours_worked', COALESCE(mo.hours_worked, 0),
    'start_smu', COALESCE(mo.start_smu, public.get_machine_latest_closing_smr(m.id)),
    'end_smu', mo.end_smu,
    'start_time', mo.start_time::text,
    'end_time', mo.end_time::text,
    'breakdown_hours', COALESCE(bd.downtime_hours, 0),
    'delay_hours', COALESCE(de.total_delay_hours, 0),
    'mechanical_availability_pct', ROUND(
      CASE
        WHEN (COALESCE(mo.hours_worked, 0) + COALESCE(bd.downtime_hours, 0)) = 0 THEN 100.0
        ELSE (COALESCE(mo.hours_worked, 0) / (COALESCE(mo.hours_worked, 0) + COALESCE(bd.downtime_hours, 0))) * 100.0
      END, 1
    )
  ) ORDER BY m.name), '[]'::jsonb) INTO v_machine_kpis
  FROM public.machines m
  LEFT JOIN LATERAL (
    SELECT mo_inner.*
    FROM public.machine_operations mo_inner
    WHERE mo_inner.machine_id = m.id
      AND mo_inner.shift_date = p_shift_date
      AND mo_inner.shift_type::text = p_shift_type::text
    ORDER BY mo_inner.end_smu DESC NULLS LAST, mo_inner.created_at DESC
    LIMIT 1
  ) mo ON true
  LEFT JOIN (
    SELECT
      machine_operation_id,
      SUM(COALESCE(manual_duration_hours, duration_hours)) AS total_delay_hours
    FROM public.delay_entries
    WHERE status = 'committed'
    GROUP BY machine_operation_id
  ) de ON mo.id = de.machine_operation_id
  LEFT JOIN (
    SELECT
      fleet_id,
      SUM(EXTRACT(EPOCH FROM (COALESCE(time_out, pg_catalog.now()::time) - time_in)) / 3600.0) AS downtime_hours
    FROM public.breakdowns
    WHERE date_in = p_shift_date
    GROUP BY fleet_id
  ) bd ON bd.fleet_id = m.id::text OR bd.fleet_id = m.serial_number
  WHERE m.active = true
    AND (m.department_id = p_department_id OR v_is_control_room OR mo.id IS NOT NULL);

  -- D. Engineering Breakdowns during Shift
  SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id', b.id,
    'machine_id', m.id,
    'machine_name', COALESCE(m.name, b.machine_name, b.fleet_id),
    'time_in', COALESCE(b.time_in::text, '06:00'),
    'time_out', b.time_out::text,
    'reason', b.reason,
    'repair_notes', b.repair_notes,
    'status', b.status
  )), '[]'::jsonb) INTO v_breakdowns
  FROM public.breakdowns b
  LEFT JOIN public.machines m ON b.fleet_id = m.id::text OR b.fleet_id = m.serial_number
  WHERE b.date_in = p_shift_date
    AND (b.department_id = p_department_id OR v_is_control_room OR b.shared_with_departments ? p_department_id::text);

  -- E. Tire Inspections & Swaps during Shift
  v_tire_events := '[]'::jsonb;

  v_result := pg_catalog.jsonb_build_object(
    'meta', pg_catalog.jsonb_build_object(
      'department_id', p_department_id,
      'shift_date', p_shift_date,
      'shift_type', p_shift_type,
      'compiled_at', pg_catalog.now()
    ),
    'shift_status', COALESCE(v_shift_status, '{"status": "open"}'::jsonb),
    'production', COALESCE(v_production_summary, '{"total_loads": 0, "machines": []}'::jsonb),
    'fleet_performance', COALESCE(v_machine_kpis, '[]'::jsonb),
    'breakdowns', COALESCE(v_breakdowns, '[]'::jsonb),
    'tire_management', v_tire_events
  );

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_unified_shift_compilation(uuid, date, character varying) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_unified_shift_compilation(uuid, date, character varying) TO authenticated, service_role;
