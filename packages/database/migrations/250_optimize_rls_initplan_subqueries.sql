-- ============================================================================
-- Migration 250: Optimize RLS InitPlan subqueries across 24 tables (40 policies)
-- ============================================================================
-- Wraps bare auth.uid(), auth.role(), auth.jwt(), and current_setting(...) calls
-- in scalar subqueries (SELECT ...) so Postgres evaluates them once per
-- statement instead of per row.
-- ============================================================================

DROP POLICY IF EXISTS "agent_work_reports_insert_authorized" ON public.agent_work_reports;
CREATE POLICY "agent_work_reports_insert_authorized" ON public.agent_work_reports
  FOR INSERT TO authenticated
  WITH CHECK (((( SELECT ((SELECT auth.jwt()) ->> 'role'::text)) = 'service_role'::text) OR (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['admin'::text, 'supervisor'::text])))))));

DROP POLICY IF EXISTS "ai_token_usage_admin_delete" ON public.ai_token_usage;
CREATE POLICY "ai_token_usage_admin_delete" ON public.ai_token_usage
  FOR DELETE TO public
  USING ((EXISTS ( SELECT 1
   FROM employees
  WHERE ((employees.auth_id = (SELECT auth.uid())) AND (employees.role = 'admin'::text)))));

DROP POLICY IF EXISTS "Authenticated users can insert/update ancillary shift logs" ON public.ancillary_shift_logs;
CREATE POLICY "Authenticated users can insert/update ancillary shift logs" ON public.ancillary_shift_logs
  FOR ALL TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = ancillary_shift_logs.department_id) OR (ancillary_shift_logs.department_id = ANY (e.accessible_departments)))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = ancillary_shift_logs.department_id) OR (ancillary_shift_logs.department_id = ANY (e.accessible_departments)))))));

DROP POLICY IF EXISTS "Authenticated users can read ancillary shift logs" ON public.ancillary_shift_logs;
CREATE POLICY "Authenticated users can read ancillary shift logs" ON public.ancillary_shift_logs
  FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = ancillary_shift_logs.department_id) OR (ancillary_shift_logs.department_id = ANY (e.accessible_departments)))))));

DROP POLICY IF EXISTS "compliance_audit_runs_insert_policy" ON public.compliance_audit_runs;
CREATE POLICY "compliance_audit_runs_insert_policy" ON public.compliance_audit_runs
  FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND (e.role = ANY (ARRAY['admin'::text, 'superadmin'::text, 'manager'::text]))))));

DROP POLICY IF EXISTS "control_room_shift_reports_insert_department" ON public.control_room_shift_reports;
CREATE POLICY "control_room_shift_reports_insert_department" ON public.control_room_shift_reports
  FOR INSERT TO authenticated
  WITH CHECK (((is_admin() OR has_department_access(department_id)) AND (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND (e.role = ANY (ARRAY['operator'::text, 'supervisor'::text, 'admin'::text])))))));

DROP POLICY IF EXISTS "control_room_shift_reports_update_department" ON public.control_room_shift_reports;
CREATE POLICY "control_room_shift_reports_update_department" ON public.control_room_shift_reports
  FOR UPDATE TO authenticated
  USING (((is_admin() OR has_department_access(department_id)) AND (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND (e.role = ANY (ARRAY['supervisor'::text, 'admin'::text])))))))
  WITH CHECK (((is_admin() OR has_department_access(department_id)) AND (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND (e.role = ANY (ARRAY['supervisor'::text, 'admin'::text])))))));

DROP POLICY IF EXISTS "Authenticated users can insert/update dozer rollover logs" ON public.dozer_rollover_logs;
CREATE POLICY "Authenticated users can insert/update dozer rollover logs" ON public.dozer_rollover_logs
  FOR ALL TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = dozer_rollover_logs.department_id) OR (dozer_rollover_logs.department_id = ANY (e.accessible_departments)))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = dozer_rollover_logs.department_id) OR (dozer_rollover_logs.department_id = ANY (e.accessible_departments)))))));

DROP POLICY IF EXISTS "Authenticated users can read dozer rollover logs" ON public.dozer_rollover_logs;
CREATE POLICY "Authenticated users can read dozer rollover logs" ON public.dozer_rollover_logs
  FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = dozer_rollover_logs.department_id) OR (dozer_rollover_logs.department_id = ANY (e.accessible_departments)))))));

DROP POLICY IF EXISTS "drill_operations_delete_department" ON public.drill_operations;
CREATE POLICY "drill_operations_delete_department" ON public.drill_operations
  FOR DELETE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = drill_operations.department_id) OR (drill_operations.department_id = ANY (e.accessible_departments)))))));

DROP POLICY IF EXISTS "drill_operations_insert_department" ON public.drill_operations;
CREATE POLICY "drill_operations_insert_department" ON public.drill_operations
  FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = drill_operations.department_id) OR (drill_operations.department_id = ANY (e.accessible_departments)))))));

DROP POLICY IF EXISTS "drill_operations_select_department" ON public.drill_operations;
CREATE POLICY "drill_operations_select_department" ON public.drill_operations
  FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = drill_operations.department_id) OR (drill_operations.department_id = ANY (e.accessible_departments)))))));

DROP POLICY IF EXISTS "drill_operations_update_department" ON public.drill_operations;
CREATE POLICY "drill_operations_update_department" ON public.drill_operations
  FOR UPDATE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = drill_operations.department_id) OR (drill_operations.department_id = ANY (e.accessible_departments)))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = drill_operations.department_id) OR (drill_operations.department_id = ANY (e.accessible_departments)))))));

DROP POLICY IF EXISTS "drill_operations_archive_select" ON public.drill_operations_archive;
CREATE POLICY "drill_operations_archive_select" ON public.drill_operations_archive
  FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = drill_operations_archive.department_id) OR (drill_operations_archive.department_id = ANY (e.accessible_departments)))))));

DROP POLICY IF EXISTS "embedding_cache_insert_own" ON public.embedding_cache;
CREATE POLICY "embedding_cache_insert_own" ON public.embedding_cache
  FOR INSERT TO authenticated
  WITH CHECK ((user_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS "embedding_cache_select_own" ON public.embedding_cache;
CREATE POLICY "embedding_cache_select_own" ON public.embedding_cache
  FOR SELECT TO authenticated
  USING ((user_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS "Authenticated users can insert/update excavator haul logs" ON public.excavator_haul_logs;
CREATE POLICY "Authenticated users can insert/update excavator haul logs" ON public.excavator_haul_logs
  FOR ALL TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = excavator_haul_logs.department_id) OR (excavator_haul_logs.department_id = ANY (e.accessible_departments)))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = excavator_haul_logs.department_id) OR (excavator_haul_logs.department_id = ANY (e.accessible_departments)))))));

DROP POLICY IF EXISTS "Authenticated users can read excavator haul logs" ON public.excavator_haul_logs;
CREATE POLICY "Authenticated users can read excavator haul logs" ON public.excavator_haul_logs
  FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = excavator_haul_logs.department_id) OR (excavator_haul_logs.department_id = ANY (e.accessible_departments)))))));

DROP POLICY IF EXISTS "Authenticated users can insert/update excavator truck tallies" ON public.excavator_truck_tallies;
CREATE POLICY "Authenticated users can insert/update excavator truck tallies" ON public.excavator_truck_tallies
  FOR ALL TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM (excavator_haul_logs ehl
     JOIN employees e ON ((e.auth_id = (SELECT auth.uid()))))
  WHERE ((ehl.id = excavator_truck_tallies.haul_log_id) AND ((e.role = 'admin'::text) OR (e.department_id = ehl.department_id) OR (ehl.department_id = ANY (e.accessible_departments)))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM (excavator_haul_logs ehl
     JOIN employees e ON ((e.auth_id = (SELECT auth.uid()))))
  WHERE ((ehl.id = excavator_truck_tallies.haul_log_id) AND ((e.role = 'admin'::text) OR (e.department_id = ehl.department_id) OR (ehl.department_id = ANY (e.accessible_departments)))))));

DROP POLICY IF EXISTS "Authenticated users can read excavator truck tallies" ON public.excavator_truck_tallies;
CREATE POLICY "Authenticated users can read excavator truck tallies" ON public.excavator_truck_tallies
  FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM (excavator_haul_logs ehl
     JOIN employees e ON ((e.auth_id = (SELECT auth.uid()))))
  WHERE ((ehl.id = excavator_truck_tallies.haul_log_id) AND ((e.role = 'admin'::text) OR (e.department_id = ehl.department_id) OR (ehl.department_id = ANY (e.accessible_departments)))))));

DROP POLICY IF EXISTS "admins_view_integration_audit_logs" ON public.integration_audit_logs;
CREATE POLICY "admins_view_integration_audit_logs" ON public.integration_audit_logs
  FOR SELECT TO public
  USING (((SELECT auth.uid()) IN ( SELECT e.auth_id
   FROM employees e
  WHERE (e.role = 'admin'::text))));

DROP POLICY IF EXISTS "admins_manage_integration_catalog" ON public.integration_catalog;
CREATE POLICY "admins_manage_integration_catalog" ON public.integration_catalog
  FOR ALL TO public
  USING (((SELECT auth.uid()) IN ( SELECT e.auth_id
   FROM employees e
  WHERE (e.role = 'admin'::text))));

DROP POLICY IF EXISTS "employees_read_integration_catalog" ON public.integration_catalog;
CREATE POLICY "employees_read_integration_catalog" ON public.integration_catalog
  FOR SELECT TO public
  USING (((SELECT auth.uid()) IS NOT NULL));

DROP POLICY IF EXISTS "admins_manage_integration_installations" ON public.integration_installations;
CREATE POLICY "admins_manage_integration_installations" ON public.integration_installations
  FOR ALL TO public
  USING (((SELECT auth.uid()) IN ( SELECT e.auth_id
   FROM employees e
  WHERE (e.role = 'admin'::text))));

DROP POLICY IF EXISTS "employees_view_scoped_installations" ON public.integration_installations;
CREATE POLICY "employees_view_scoped_installations" ON public.integration_installations
  FOR SELECT TO public
  USING (((SELECT auth.uid()) IN ( SELECT e.auth_id
   FROM employees e
  WHERE ((integration_installations.department_id IS NULL) OR (e.department_id = integration_installations.department_id) OR (integration_installations.department_id = ANY (e.accessible_departments))))));

DROP POLICY IF EXISTS "mv_refresh_log_insert_admin" ON public.materialized_view_refresh_log;
CREATE POLICY "mv_refresh_log_insert_admin" ON public.materialized_view_refresh_log
  FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM employees
  WHERE ((employees.auth_id = (SELECT auth.uid())) AND (employees.role = 'admin'::text)))));

DROP POLICY IF EXISTS "production_logs_insert_department" ON public.production_logs_legacy;
CREATE POLICY "production_logs_insert_department" ON public.production_logs_legacy
  FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM (daily_logs dl
     JOIN employees e ON ((e.auth_id = (SELECT auth.uid()))))
  WHERE ((dl.id = production_logs_legacy.daily_log_id) AND ((e.role = 'admin'::text) OR (e.department_id = dl.department_id) OR (dl.department_id = ANY (e.accessible_departments)))))));

DROP POLICY IF EXISTS "production_logs_select_department" ON public.production_logs_legacy;
CREATE POLICY "production_logs_select_department" ON public.production_logs_legacy
  FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM (daily_logs dl
     JOIN employees e ON ((e.auth_id = (SELECT auth.uid()))))
  WHERE ((dl.id = production_logs_legacy.daily_log_id) AND ((e.role = 'admin'::text) OR (e.department_id = dl.department_id) OR (dl.department_id = ANY (e.accessible_departments)))))));

DROP POLICY IF EXISTS "production_logs_update_department" ON public.production_logs_legacy;
CREATE POLICY "production_logs_update_department" ON public.production_logs_legacy
  FOR UPDATE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM (daily_logs dl
     JOIN employees e ON ((e.auth_id = (SELECT auth.uid()))))
  WHERE ((dl.id = production_logs_legacy.daily_log_id) AND ((e.role = 'admin'::text) OR (e.department_id = dl.department_id))))));

DROP POLICY IF EXISTS "quality_release_certifications_insert_authorized" ON public.quality_release_certifications;
CREATE POLICY "quality_release_certifications_insert_authorized" ON public.quality_release_certifications
  FOR INSERT TO authenticated
  WITH CHECK (((( SELECT ((SELECT auth.jwt()) ->> 'role'::text)) = 'service_role'::text) OR (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['admin'::text, 'supervisor'::text])))))));

DROP POLICY IF EXISTS "quality_verification_runs_insert_authorized" ON public.quality_verification_runs;
CREATE POLICY "quality_verification_runs_insert_authorized" ON public.quality_verification_runs
  FOR INSERT TO authenticated
  WITH CHECK (((( SELECT ((SELECT auth.jwt()) ->> 'role'::text)) = 'service_role'::text) OR (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['admin'::text, 'supervisor'::text])))))));

DROP POLICY IF EXISTS "remote_support_audit_events_insert_participant" ON public.remote_support_audit_events;
CREATE POLICY "remote_support_audit_events_insert_participant" ON public.remote_support_audit_events
  FOR INSERT TO authenticated
  WITH CHECK (((( SELECT ((SELECT auth.jwt()) ->> 'role'::text)) = 'service_role'::text) OR (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND ((e.role = ANY (ARRAY['admin'::text, 'supervisor'::text])) OR (EXISTS ( SELECT 1
           FROM remote_support_sessions s
          WHERE ((s.id = remote_support_audit_events.session_id) AND (s.requester_employee_id = e.id))))))))));

DROP POLICY IF EXISTS "remote_support_devices_insert_admin" ON public.remote_support_devices;
CREATE POLICY "remote_support_devices_insert_admin" ON public.remote_support_devices
  FOR INSERT TO authenticated
  WITH CHECK (((( SELECT ((SELECT auth.jwt()) ->> 'role'::text)) = 'service_role'::text) OR (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = 'admin'::text))))));

DROP POLICY IF EXISTS "remote_support_sessions_insert_requester_or_staff" ON public.remote_support_sessions;
CREATE POLICY "remote_support_sessions_insert_requester_or_staff" ON public.remote_support_sessions
  FOR INSERT TO authenticated
  WITH CHECK (((( SELECT ((SELECT auth.jwt()) ->> 'role'::text)) = 'service_role'::text) OR (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND ((e.id = remote_support_sessions.requester_employee_id) OR (e.role = ANY (ARRAY['admin'::text, 'supervisor'::text]))))))));

DROP POLICY IF EXISTS "authenticated_can_create_feedback" ON public.user_feedback;
CREATE POLICY "authenticated_can_create_feedback" ON public.user_feedback
  FOR INSERT TO authenticated
  WITH CHECK (((user_id = (SELECT auth.uid())) OR ((SELECT auth.uid()) IS NOT NULL)));

DROP POLICY IF EXISTS "vector_search_cache_insert_own" ON public.vector_search_cache;
CREATE POLICY "vector_search_cache_insert_own" ON public.vector_search_cache
  FOR INSERT TO authenticated
  WITH CHECK ((user_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS "vector_search_cache_select_own" ON public.vector_search_cache;
CREATE POLICY "vector_search_cache_select_own" ON public.vector_search_cache
  FOR SELECT TO authenticated
  USING ((user_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS "vector_search_cache_update_own" ON public.vector_search_cache;
CREATE POLICY "vector_search_cache_update_own" ON public.vector_search_cache
  FOR UPDATE TO authenticated
  USING ((user_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS "vector_search_performance_insert_own" ON public.vector_search_performance;
CREATE POLICY "vector_search_performance_insert_own" ON public.vector_search_performance
  FOR INSERT TO authenticated
  WITH CHECK ((user_id = (SELECT auth.uid())));

DROP POLICY IF EXISTS "vector_search_performance_select_own" ON public.vector_search_performance;
CREATE POLICY "vector_search_performance_select_own" ON public.vector_search_performance
  FOR SELECT TO authenticated
  USING ((user_id = (SELECT auth.uid())));
