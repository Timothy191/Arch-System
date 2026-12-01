-- ============================================================================
-- Migration 239: Tire management covering indexes & RLS InitPlan alignment
-- ============================================================================
-- Adds covering B-tree / FK / partial JSONB indexes for tire-management
-- queries (page.tsx, actions.ts, proofs) and aligns write RLS on public.tires
-- and public.tire_inspections with engineering department access & viewer exclusion.
-- ============================================================================

-- 1. Covering indexes for tires, tire_inspections, machine_operations, machines, documents
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX IF NOT EXISTS idx_tires_created_at_desc
  ON public.tires (created_at DESC);

-- squawk-ignore require-concurrent-index-creation
CREATE INDEX IF NOT EXISTS idx_tires_machine_status
  ON public.tires (machine_id, status)
  WHERE machine_id IS NOT NULL;

-- squawk-ignore require-concurrent-index-creation
CREATE INDEX IF NOT EXISTS idx_tire_inspections_tire_latest
  ON public.tire_inspections (tire_id, inspection_date DESC, created_at DESC);

-- squawk-ignore require-concurrent-index-creation
CREATE INDEX IF NOT EXISTS idx_tire_inspections_date_created
  ON public.tire_inspections (inspection_date DESC, created_at DESC);

-- squawk-ignore require-concurrent-index-creation
CREATE INDEX IF NOT EXISTS idx_tire_inspections_machine_op_id
  ON public.tire_inspections (machine_operation_id)
  WHERE machine_operation_id IS NOT NULL;

-- squawk-ignore require-concurrent-index-creation
CREATE INDEX IF NOT EXISTS idx_machine_operations_machine_latest
  ON public.machine_operations (machine_id, shift_date DESC, created_at DESC)
  WHERE machine_id IS NOT NULL;

-- squawk-ignore require-concurrent-index-creation
CREATE INDEX IF NOT EXISTS idx_machines_dept_active
  ON public.machines (department_id, active)
  WHERE deleted_at IS NULL;

-- squawk-ignore require-concurrent-index-creation
CREATE INDEX IF NOT EXISTS idx_documents_tire_proofs
  ON public.documents ((content->>'machine_id'), created_at DESC)
  WHERE deleted_at IS NULL AND content->>'module' = 'tire-management';

-- 2. Align write RLS on public.tires and public.tire_inspections with InitPlan & engineering access
ALTER TABLE public.tires ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tire_inspections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tires_write_engineering_admin" ON public.tires;
CREATE POLICY "tires_write_engineering_admin"
  ON public.tires FOR ALL
  TO authenticated
  USING (
    (SELECT public.is_admin())
    OR public.can_access_department(
      (SELECT id FROM public.departments WHERE name = 'engineering' LIMIT 1),
      'operate'
    )
    OR EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.auth_id = (SELECT auth.uid())
        AND e.deleted_at IS NULL
        AND e.role IN ('supervisor', 'operator', 'manager')
        AND e.department_id = (SELECT id FROM public.departments WHERE name = 'engineering' LIMIT 1)
    )
  )
  WITH CHECK (
    (SELECT public.is_admin())
    OR public.can_access_department(
      (SELECT id FROM public.departments WHERE name = 'engineering' LIMIT 1),
      'operate'
    )
    OR EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.auth_id = (SELECT auth.uid())
        AND e.deleted_at IS NULL
        AND e.role IN ('supervisor', 'operator', 'manager')
        AND e.department_id = (SELECT id FROM public.departments WHERE name = 'engineering' LIMIT 1)
    )
  );

DROP POLICY IF EXISTS "tire_inspections_write_engineering_admin" ON public.tire_inspections;
CREATE POLICY "tire_inspections_write_engineering_admin"
  ON public.tire_inspections FOR ALL
  TO authenticated
  USING (
    (SELECT public.is_admin())
    OR public.can_access_department(
      (SELECT id FROM public.departments WHERE name = 'engineering' LIMIT 1),
      'operate'
    )
    OR EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.auth_id = (SELECT auth.uid())
        AND e.deleted_at IS NULL
        AND e.role IN ('supervisor', 'operator', 'manager')
        AND e.department_id = (SELECT id FROM public.departments WHERE name = 'engineering' LIMIT 1)
    )
  )
  WITH CHECK (
    (SELECT public.is_admin())
    OR public.can_access_department(
      (SELECT id FROM public.departments WHERE name = 'engineering' LIMIT 1),
      'operate'
    )
    OR EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.auth_id = (SELECT auth.uid())
        AND e.deleted_at IS NULL
        AND e.role IN ('supervisor', 'operator', 'manager')
        AND e.department_id = (SELECT id FROM public.departments WHERE name = 'engineering' LIMIT 1)
    )
  );
