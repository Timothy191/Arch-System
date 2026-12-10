-- Migration: 245_employee_site_access.sql
-- Description: Per-site write grants for Control Room excavator activity (RBAC: admins write everywhere,
-- every other role writes only on sites an administrator granted explicitly)

-- 1. Junction table recording which sites an employee may write
CREATE TABLE IF NOT EXISTS public.employee_site_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  site_id UUID NOT NULL REFERENCES public.sites(id) ON DELETE CASCADE,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  granted_by UUID REFERENCES public.employees(id),
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_employee_site_access UNIQUE (employee_id, site_id)
);

-- 2. Indexes for the per-request grant lookup
CREATE INDEX IF NOT EXISTS idx_emp_site_access_lookup
  ON public.employee_site_access(employee_id, site_id);

CREATE INDEX IF NOT EXISTS idx_emp_site_access_site
  ON public.employee_site_access(site_id);

-- 3. Enable Row Level Security
ALTER TABLE public.employee_site_access ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'employee_site_access' AND policyname = 'emp_site_access_select'
  ) THEN
    CREATE POLICY "emp_site_access_select"
      ON public.employee_site_access
      FOR SELECT TO authenticated
      USING (
        employee_id IN (SELECT id FROM public.employees WHERE auth_id = (SELECT auth.uid()))
        OR (SELECT public.is_admin())
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'employee_site_access' AND policyname = 'emp_site_access_admin_write'
  ) THEN
    CREATE POLICY "emp_site_access_admin_write"
      ON public.employee_site_access
      FOR ALL TO authenticated
      USING ((SELECT public.is_admin()))
      WITH CHECK ((SELECT public.is_admin()));
  END IF;
END $$;
