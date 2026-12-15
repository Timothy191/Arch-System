-- Migration: 253_fix_drill_operations_operator_fkey.sql
-- Purpose: Repoint public.drill_operations.operator_id FK from public.employees(id)
--          to public.operators(id) so Control Room machine_operations sync works.
-- Rollback:
--   ALTER TABLE public.drill_operations DROP CONSTRAINT IF EXISTS drill_operations_operator_id_fkey;
--   ALTER TABLE public.drill_operations ADD CONSTRAINT drill_operations_operator_id_fkey
--     FOREIGN KEY (operator_id) REFERENCES public.employees(id) ON DELETE SET NULL NOT VALID;
--   ALTER TABLE public.drill_operations VALIDATE CONSTRAINT drill_operations_operator_id_fkey;

UPDATE public.drill_operations
SET operator_id = NULL
WHERE operator_id IS NOT NULL
  AND operator_id NOT IN (SELECT id FROM public.operators);

ALTER TABLE public.drill_operations
  DROP CONSTRAINT IF EXISTS drill_operations_operator_id_fkey;

ALTER TABLE public.drill_operations
  ADD CONSTRAINT drill_operations_operator_id_fkey
  FOREIGN KEY (operator_id) REFERENCES public.operators(id)
  ON DELETE SET NULL NOT VALID;
