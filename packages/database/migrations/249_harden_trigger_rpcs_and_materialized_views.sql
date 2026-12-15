-- ============================================================================
-- Migration 249: Harden trigger RPCs and materialized view API exposure
-- ============================================================================
-- Forward-only security hardening:
--   1. Revoke direct RPC EXECUTE on 10 zero-arg SECURITY DEFINER trigger
--      functions from PUBLIC, anon, and authenticated (Postgres invokes
--      triggers via trigger metadata, not direct RPC calls).
--   2. Revoke Data API SELECT on 5 materialized views from PUBLIC, anon, and
--      authenticated, and grant SELECT to service_role only.
-- ============================================================================

-- 1. Revoke direct EXECUTE on SECURITY DEFINER trigger functions
REVOKE ALL ON FUNCTION public.apply_plant_inventory_usage_drawdown() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.auto_share_breakdown_with_control_room() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.autofill_machine_operation_start_smu() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_employee_update_constraints() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.resolve_breakdown_machine_id() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_employee_to_operators() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_personnel_to_operators() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_smr_reading_to_machine_operations() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_to_drill_operations() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trg_control_room_shift_reports_lifecycle() FROM PUBLIC, anon, authenticated;

-- 2. Revoke Data API SELECT on materialized views; allow service_role only
REVOKE SELECT ON public.machine_utilization_weekly FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.machine_utilization_weekly TO service_role;

REVOKE SELECT ON public.dept_production_summary FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.dept_production_summary TO service_role;

REVOKE SELECT ON public.smr_latest FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.smr_latest TO service_role;

REVOKE SELECT ON public.view_hourly_production FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.view_hourly_production TO service_role;

REVOKE SELECT ON public.view_production_summary FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.view_production_summary TO service_role;
