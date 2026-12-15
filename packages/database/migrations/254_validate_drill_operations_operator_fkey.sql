-- Migration: 254_validate_drill_operations_operator_fkey.sql
-- Purpose: Validate drill_operations_operator_id_fkey in a separate transaction
--          after 253_fix_drill_operations_operator_fkey.sql added it NOT VALID.
-- Rollback: No-op (constraint remains valid; drop via 253 rollback if reverting).

ALTER TABLE public.drill_operations
  VALIDATE CONSTRAINT drill_operations_operator_id_fkey;
