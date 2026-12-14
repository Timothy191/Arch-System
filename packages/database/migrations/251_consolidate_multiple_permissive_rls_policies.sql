-- ============================================================================
-- Migration 251: Consolidate multiple permissive RLS policies
-- ============================================================================
-- Eliminates all 56 multiple_permissive_policies warnings across 26
-- (table, action) pairs by:
--   1. Scoping TO public policies on integration/webhook tables to authenticated.
--   2. Splitting FOR ALL policies into explicit INSERT/UPDATE/DELETE policies
--      (and merging admin read predicates into the single SELECT policy).
--   3. Merging overlapping same-action permissive policies into one OR policy.
-- ============================================================================

-- --- ancillary_shift_logs ---
DROP POLICY IF EXISTS "Authenticated users can insert/update ancillary shift logs" ON public.ancillary_shift_logs;
DROP POLICY IF EXISTS "Authenticated users can read ancillary shift logs" ON public.ancillary_shift_logs;
CREATE POLICY "Authenticated users can read ancillary shift logs" ON public.ancillary_shift_logs
  FOR SELECT TO authenticated
  USING (((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = ancillary_shift_logs.department_id) OR (ancillary_shift_logs.department_id = ANY (e.accessible_departments))))))));
CREATE POLICY "ancillary_shift_logs_insert_policy" ON public.ancillary_shift_logs
  FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = ancillary_shift_logs.department_id) OR (ancillary_shift_logs.department_id = ANY (e.accessible_departments)))))));
CREATE POLICY "ancillary_shift_logs_update_policy" ON public.ancillary_shift_logs
  FOR UPDATE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = ancillary_shift_logs.department_id) OR (ancillary_shift_logs.department_id = ANY (e.accessible_departments)))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = ancillary_shift_logs.department_id) OR (ancillary_shift_logs.department_id = ANY (e.accessible_departments)))))));
CREATE POLICY "ancillary_shift_logs_delete_policy" ON public.ancillary_shift_logs
  FOR DELETE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = ancillary_shift_logs.department_id) OR (ancillary_shift_logs.department_id = ANY (e.accessible_departments)))))));

-- --- cache_anomalies ---
DROP POLICY IF EXISTS "cache_anomalies_modify_admin" ON public.cache_anomalies;
DROP POLICY IF EXISTS "cache_anomalies_select_admin" ON public.cache_anomalies;
CREATE POLICY "cache_anomalies_select_admin" ON public.cache_anomalies
  FOR SELECT TO authenticated
  USING ((( SELECT is_admin() AS is_admin)));
CREATE POLICY "cache_anomalies_modify_admin_insert" ON public.cache_anomalies
  FOR INSERT TO authenticated
  WITH CHECK (( SELECT is_admin() AS is_admin));
CREATE POLICY "cache_anomalies_modify_admin_update" ON public.cache_anomalies
  FOR UPDATE TO authenticated
  USING (( SELECT is_admin() AS is_admin))
  WITH CHECK (( SELECT is_admin() AS is_admin));
CREATE POLICY "cache_anomalies_modify_admin_delete" ON public.cache_anomalies
  FOR DELETE TO authenticated
  USING (( SELECT is_admin() AS is_admin));

-- --- cache_events ---
DROP POLICY IF EXISTS "cache_events_modify_admin" ON public.cache_events;
DROP POLICY IF EXISTS "cache_events_select_admin" ON public.cache_events;
CREATE POLICY "cache_events_select_admin" ON public.cache_events
  FOR SELECT TO authenticated
  USING ((( SELECT is_admin() AS is_admin)));
CREATE POLICY "cache_events_modify_admin_insert" ON public.cache_events
  FOR INSERT TO authenticated
  WITH CHECK (( SELECT is_admin() AS is_admin));
CREATE POLICY "cache_events_modify_admin_update" ON public.cache_events
  FOR UPDATE TO authenticated
  USING (( SELECT is_admin() AS is_admin))
  WITH CHECK (( SELECT is_admin() AS is_admin));
CREATE POLICY "cache_events_modify_admin_delete" ON public.cache_events
  FOR DELETE TO authenticated
  USING (( SELECT is_admin() AS is_admin));

-- --- dozer_rollover_logs ---
DROP POLICY IF EXISTS "Authenticated users can insert/update dozer rollover logs" ON public.dozer_rollover_logs;
DROP POLICY IF EXISTS "Authenticated users can read dozer rollover logs" ON public.dozer_rollover_logs;
CREATE POLICY "Authenticated users can read dozer rollover logs" ON public.dozer_rollover_logs
  FOR SELECT TO authenticated
  USING (((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = dozer_rollover_logs.department_id) OR (dozer_rollover_logs.department_id = ANY (e.accessible_departments))))))));
CREATE POLICY "dozer_rollover_logs_insert_policy" ON public.dozer_rollover_logs
  FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = dozer_rollover_logs.department_id) OR (dozer_rollover_logs.department_id = ANY (e.accessible_departments)))))));
CREATE POLICY "dozer_rollover_logs_update_policy" ON public.dozer_rollover_logs
  FOR UPDATE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = dozer_rollover_logs.department_id) OR (dozer_rollover_logs.department_id = ANY (e.accessible_departments)))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = dozer_rollover_logs.department_id) OR (dozer_rollover_logs.department_id = ANY (e.accessible_departments)))))));
CREATE POLICY "dozer_rollover_logs_delete_policy" ON public.dozer_rollover_logs
  FOR DELETE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = dozer_rollover_logs.department_id) OR (dozer_rollover_logs.department_id = ANY (e.accessible_departments)))))));

-- --- employee_department_access ---
DROP POLICY IF EXISTS "emp_dept_access_admin_write" ON public.employee_department_access;
DROP POLICY IF EXISTS "emp_dept_access_select" ON public.employee_department_access;
CREATE POLICY "emp_dept_access_select" ON public.employee_department_access
  FOR SELECT TO authenticated
  USING ((((employee_id IN ( SELECT employees.id
   FROM employees
  WHERE (employees.auth_id = ( SELECT (SELECT auth.uid()) AS uid)))) OR ( SELECT is_admin() AS is_admin))) OR (( SELECT is_admin() AS is_admin)));
CREATE POLICY "emp_dept_access_admin_write_insert" ON public.employee_department_access
  FOR INSERT TO authenticated
  WITH CHECK (( SELECT is_admin() AS is_admin));
CREATE POLICY "emp_dept_access_admin_write_update" ON public.employee_department_access
  FOR UPDATE TO authenticated
  USING (( SELECT is_admin() AS is_admin))
  WITH CHECK (( SELECT is_admin() AS is_admin));
CREATE POLICY "emp_dept_access_admin_write_delete" ON public.employee_department_access
  FOR DELETE TO authenticated
  USING (( SELECT is_admin() AS is_admin));

-- --- employee_site_access ---
DROP POLICY IF EXISTS "emp_site_access_admin_write" ON public.employee_site_access;
DROP POLICY IF EXISTS "emp_site_access_select" ON public.employee_site_access;
CREATE POLICY "emp_site_access_select" ON public.employee_site_access
  FOR SELECT TO authenticated
  USING ((((employee_id IN ( SELECT employees.id
   FROM employees
  WHERE (employees.auth_id = ( SELECT (SELECT auth.uid()) AS uid)))) OR ( SELECT is_admin() AS is_admin))) OR (( SELECT is_admin() AS is_admin)));
CREATE POLICY "emp_site_access_admin_write_insert" ON public.employee_site_access
  FOR INSERT TO authenticated
  WITH CHECK (( SELECT is_admin() AS is_admin));
CREATE POLICY "emp_site_access_admin_write_update" ON public.employee_site_access
  FOR UPDATE TO authenticated
  USING (( SELECT is_admin() AS is_admin))
  WITH CHECK (( SELECT is_admin() AS is_admin));
CREATE POLICY "emp_site_access_admin_write_delete" ON public.employee_site_access
  FOR DELETE TO authenticated
  USING (( SELECT is_admin() AS is_admin));

-- --- excavator_haul_logs ---
DROP POLICY IF EXISTS "Authenticated users can insert/update excavator haul logs" ON public.excavator_haul_logs;
DROP POLICY IF EXISTS "Authenticated users can read excavator haul logs" ON public.excavator_haul_logs;
CREATE POLICY "Authenticated users can read excavator haul logs" ON public.excavator_haul_logs
  FOR SELECT TO authenticated
  USING (((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = excavator_haul_logs.department_id) OR (excavator_haul_logs.department_id = ANY (e.accessible_departments))))))));
CREATE POLICY "excavator_haul_logs_insert_policy" ON public.excavator_haul_logs
  FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = excavator_haul_logs.department_id) OR (excavator_haul_logs.department_id = ANY (e.accessible_departments)))))));
CREATE POLICY "excavator_haul_logs_update_policy" ON public.excavator_haul_logs
  FOR UPDATE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = excavator_haul_logs.department_id) OR (excavator_haul_logs.department_id = ANY (e.accessible_departments)))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = excavator_haul_logs.department_id) OR (excavator_haul_logs.department_id = ANY (e.accessible_departments)))))));
CREATE POLICY "excavator_haul_logs_delete_policy" ON public.excavator_haul_logs
  FOR DELETE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = (SELECT auth.uid())) AND ((e.role = 'admin'::text) OR (e.department_id = excavator_haul_logs.department_id) OR (excavator_haul_logs.department_id = ANY (e.accessible_departments)))))));

-- --- excavator_truck_tallies ---
DROP POLICY IF EXISTS "Authenticated users can insert/update excavator truck tallies" ON public.excavator_truck_tallies;
DROP POLICY IF EXISTS "Authenticated users can read excavator truck tallies" ON public.excavator_truck_tallies;
CREATE POLICY "Authenticated users can read excavator truck tallies" ON public.excavator_truck_tallies
  FOR SELECT TO authenticated
  USING (((EXISTS ( SELECT 1
   FROM (excavator_haul_logs ehl
     JOIN employees e ON ((e.auth_id = (SELECT auth.uid()))))
  WHERE ((ehl.id = excavator_truck_tallies.haul_log_id) AND ((e.role = 'admin'::text) OR (e.department_id = ehl.department_id) OR (ehl.department_id = ANY (e.accessible_departments))))))));
CREATE POLICY "excavator_truck_tallies_insert_policy" ON public.excavator_truck_tallies
  FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM (excavator_haul_logs ehl
     JOIN employees e ON ((e.auth_id = (SELECT auth.uid()))))
  WHERE ((ehl.id = excavator_truck_tallies.haul_log_id) AND ((e.role = 'admin'::text) OR (e.department_id = ehl.department_id) OR (ehl.department_id = ANY (e.accessible_departments)))))));
CREATE POLICY "excavator_truck_tallies_update_policy" ON public.excavator_truck_tallies
  FOR UPDATE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM (excavator_haul_logs ehl
     JOIN employees e ON ((e.auth_id = (SELECT auth.uid()))))
  WHERE ((ehl.id = excavator_truck_tallies.haul_log_id) AND ((e.role = 'admin'::text) OR (e.department_id = ehl.department_id) OR (ehl.department_id = ANY (e.accessible_departments)))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM (excavator_haul_logs ehl
     JOIN employees e ON ((e.auth_id = (SELECT auth.uid()))))
  WHERE ((ehl.id = excavator_truck_tallies.haul_log_id) AND ((e.role = 'admin'::text) OR (e.department_id = ehl.department_id) OR (ehl.department_id = ANY (e.accessible_departments)))))));
CREATE POLICY "excavator_truck_tallies_delete_policy" ON public.excavator_truck_tallies
  FOR DELETE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM (excavator_haul_logs ehl
     JOIN employees e ON ((e.auth_id = (SELECT auth.uid()))))
  WHERE ((ehl.id = excavator_truck_tallies.haul_log_id) AND ((e.role = 'admin'::text) OR (e.department_id = ehl.department_id) OR (ehl.department_id = ANY (e.accessible_departments)))))));

-- --- integration_catalog ---
DROP POLICY IF EXISTS "admins_manage_integration_catalog" ON public.integration_catalog;
DROP POLICY IF EXISTS "employees_read_integration_catalog" ON public.integration_catalog;
CREATE POLICY "employees_read_integration_catalog" ON public.integration_catalog
  FOR SELECT TO authenticated
  USING ((((SELECT auth.uid()) IS NOT NULL)) OR (((SELECT auth.uid()) IN ( SELECT e.auth_id
   FROM employees e
  WHERE (e.role = 'admin'::text)))));
CREATE POLICY "admins_manage_integration_catalog_insert" ON public.integration_catalog
  FOR INSERT TO authenticated
  WITH CHECK (((SELECT auth.uid()) IN ( SELECT e.auth_id
   FROM employees e
  WHERE (e.role = 'admin'::text))));
CREATE POLICY "admins_manage_integration_catalog_update" ON public.integration_catalog
  FOR UPDATE TO authenticated
  USING (((SELECT auth.uid()) IN ( SELECT e.auth_id
   FROM employees e
  WHERE (e.role = 'admin'::text))))
  WITH CHECK (((SELECT auth.uid()) IN ( SELECT e.auth_id
   FROM employees e
  WHERE (e.role = 'admin'::text))));
CREATE POLICY "admins_manage_integration_catalog_delete" ON public.integration_catalog
  FOR DELETE TO authenticated
  USING (((SELECT auth.uid()) IN ( SELECT e.auth_id
   FROM employees e
  WHERE (e.role = 'admin'::text))));

-- --- integration_installations ---
DROP POLICY IF EXISTS "admins_manage_integration_installations" ON public.integration_installations;
DROP POLICY IF EXISTS "employees_view_scoped_installations" ON public.integration_installations;
CREATE POLICY "employees_view_scoped_installations" ON public.integration_installations
  FOR SELECT TO authenticated
  USING ((((SELECT auth.uid()) IN ( SELECT e.auth_id
   FROM employees e
  WHERE ((integration_installations.department_id IS NULL) OR (e.department_id = integration_installations.department_id) OR (integration_installations.department_id = ANY (e.accessible_departments)))))) OR (((SELECT auth.uid()) IN ( SELECT e.auth_id
   FROM employees e
  WHERE (e.role = 'admin'::text)))));
CREATE POLICY "admins_manage_integration_installations_insert" ON public.integration_installations
  FOR INSERT TO authenticated
  WITH CHECK (((SELECT auth.uid()) IN ( SELECT e.auth_id
   FROM employees e
  WHERE (e.role = 'admin'::text))));
CREATE POLICY "admins_manage_integration_installations_update" ON public.integration_installations
  FOR UPDATE TO authenticated
  USING (((SELECT auth.uid()) IN ( SELECT e.auth_id
   FROM employees e
  WHERE (e.role = 'admin'::text))))
  WITH CHECK (((SELECT auth.uid()) IN ( SELECT e.auth_id
   FROM employees e
  WHERE (e.role = 'admin'::text))));
CREATE POLICY "admins_manage_integration_installations_delete" ON public.integration_installations
  FOR DELETE TO authenticated
  USING (((SELECT auth.uid()) IN ( SELECT e.auth_id
   FROM employees e
  WHERE (e.role = 'admin'::text))));

-- --- material_density ---
DROP POLICY IF EXISTS "material_density_manage_admin" ON public.material_density;
DROP POLICY IF EXISTS "material_density_select_authenticated" ON public.material_density;
CREATE POLICY "material_density_select_authenticated" ON public.material_density
  FOR SELECT TO authenticated
  USING (((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL))))) OR (( SELECT is_admin() AS is_admin)));
CREATE POLICY "material_density_manage_admin_insert" ON public.material_density
  FOR INSERT TO authenticated
  WITH CHECK (( SELECT is_admin() AS is_admin));
CREATE POLICY "material_density_manage_admin_update" ON public.material_density
  FOR UPDATE TO authenticated
  USING (( SELECT is_admin() AS is_admin))
  WITH CHECK (( SELECT is_admin() AS is_admin));
CREATE POLICY "material_density_manage_admin_delete" ON public.material_density
  FOR DELETE TO authenticated
  USING (( SELECT is_admin() AS is_admin));

-- --- monthly_machine_snapshots ---
DROP POLICY IF EXISTS "Supervisors and admins can manage monthly machine snapshots" ON public.monthly_machine_snapshots;
DROP POLICY IF EXISTS "Employees can view monthly machine snapshots" ON public.monthly_machine_snapshots;
CREATE POLICY "Employees can view monthly machine snapshots" ON public.monthly_machine_snapshots
  FOR SELECT TO authenticated
  USING (((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND ((e.role = ANY (ARRAY['system_admin'::text, 'executive'::text, 'auditor'::text, 'admin'::text, 'super_admin'::text])) OR (e.department_id = monthly_machine_snapshots.department_id) OR (monthly_machine_snapshots.department_id = ANY (e.accessible_departments))))))) OR ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND ((e.role = ANY (ARRAY['system_admin'::text, 'executive'::text, 'admin'::text, 'super_admin'::text, 'supervisor'::text, 'manager'::text])) OR (((e.department_id = monthly_machine_snapshots.department_id) OR (monthly_machine_snapshots.department_id = ANY (e.accessible_departments))) AND (e.role = ANY (ARRAY['engineer'::text, 'shift_boss'::text])))))))));
CREATE POLICY "monthly_machine_snapshots_insert_policy" ON public.monthly_machine_snapshots
  FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND ((e.role = ANY (ARRAY['system_admin'::text, 'executive'::text, 'admin'::text, 'super_admin'::text, 'supervisor'::text, 'manager'::text])) OR (((e.department_id = monthly_machine_snapshots.department_id) OR (monthly_machine_snapshots.department_id = ANY (e.accessible_departments))) AND (e.role = ANY (ARRAY['engineer'::text, 'shift_boss'::text]))))))));
CREATE POLICY "monthly_machine_snapshots_update_policy" ON public.monthly_machine_snapshots
  FOR UPDATE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND ((e.role = ANY (ARRAY['system_admin'::text, 'executive'::text, 'admin'::text, 'super_admin'::text, 'supervisor'::text, 'manager'::text])) OR (((e.department_id = monthly_machine_snapshots.department_id) OR (monthly_machine_snapshots.department_id = ANY (e.accessible_departments))) AND (e.role = ANY (ARRAY['engineer'::text, 'shift_boss'::text]))))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND ((e.role = ANY (ARRAY['system_admin'::text, 'executive'::text, 'admin'::text, 'super_admin'::text, 'supervisor'::text, 'manager'::text])) OR (((e.department_id = monthly_machine_snapshots.department_id) OR (monthly_machine_snapshots.department_id = ANY (e.accessible_departments))) AND (e.role = ANY (ARRAY['engineer'::text, 'shift_boss'::text]))))))));
CREATE POLICY "monthly_machine_snapshots_delete_policy" ON public.monthly_machine_snapshots
  FOR DELETE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND ((e.role = ANY (ARRAY['system_admin'::text, 'executive'::text, 'admin'::text, 'super_admin'::text, 'supervisor'::text, 'manager'::text])) OR (((e.department_id = monthly_machine_snapshots.department_id) OR (monthly_machine_snapshots.department_id = ANY (e.accessible_departments))) AND (e.role = ANY (ARRAY['engineer'::text, 'shift_boss'::text]))))))));

-- --- production_monthly_targets ---
DROP POLICY IF EXISTS "production_monthly_targets_write_authorized" ON public.production_monthly_targets;
DROP POLICY IF EXISTS "production_monthly_targets_select_authenticated" ON public.production_monthly_targets;
CREATE POLICY "production_monthly_targets_select_authenticated" ON public.production_monthly_targets
  FOR SELECT TO authenticated
  USING (((( SELECT (SELECT auth.uid()) AS uid) IS NOT NULL)) OR ((( SELECT is_admin() AS is_admin) OR (EXISTS ( SELECT 1
   FROM (employees e
     JOIN departments d ON (((d.id = e.department_id) OR (d.id = ANY (COALESCE(e.accessible_departments, ARRAY[]::uuid[]))))))
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['admin'::text, 'supervisor'::text, 'control_room_operator'::text])) AND (d.name = ANY (ARRAY['production'::text, 'control-room'::text, 'drilling'::text]))))))));
CREATE POLICY "production_monthly_targets_write_authorized_insert" ON public.production_monthly_targets
  FOR INSERT TO authenticated
  WITH CHECK ((( SELECT is_admin() AS is_admin) OR (EXISTS ( SELECT 1
   FROM (employees e
     JOIN departments d ON (((d.id = e.department_id) OR (d.id = ANY (COALESCE(e.accessible_departments, ARRAY[]::uuid[]))))))
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['admin'::text, 'supervisor'::text, 'control_room_operator'::text])) AND (d.name = ANY (ARRAY['production'::text, 'control-room'::text, 'drilling'::text])))))));
CREATE POLICY "production_monthly_targets_write_authorized_update" ON public.production_monthly_targets
  FOR UPDATE TO authenticated
  USING ((( SELECT is_admin() AS is_admin) OR (EXISTS ( SELECT 1
   FROM (employees e
     JOIN departments d ON (((d.id = e.department_id) OR (d.id = ANY (COALESCE(e.accessible_departments, ARRAY[]::uuid[]))))))
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['admin'::text, 'supervisor'::text, 'control_room_operator'::text])) AND (d.name = ANY (ARRAY['production'::text, 'control-room'::text, 'drilling'::text])))))))
  WITH CHECK ((( SELECT is_admin() AS is_admin) OR (EXISTS ( SELECT 1
   FROM (employees e
     JOIN departments d ON (((d.id = e.department_id) OR (d.id = ANY (COALESCE(e.accessible_departments, ARRAY[]::uuid[]))))))
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['admin'::text, 'supervisor'::text, 'control_room_operator'::text])) AND (d.name = ANY (ARRAY['production'::text, 'control-room'::text, 'drilling'::text])))))));
CREATE POLICY "production_monthly_targets_write_authorized_delete" ON public.production_monthly_targets
  FOR DELETE TO authenticated
  USING ((( SELECT is_admin() AS is_admin) OR (EXISTS ( SELECT 1
   FROM (employees e
     JOIN departments d ON (((d.id = e.department_id) OR (d.id = ANY (COALESCE(e.accessible_departments, ARRAY[]::uuid[]))))))
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['admin'::text, 'supervisor'::text, 'control_room_operator'::text])) AND (d.name = ANY (ARRAY['production'::text, 'control-room'::text, 'drilling'::text])))))));

-- --- roles ---
DROP POLICY IF EXISTS "roles_admin_all" ON public.roles;
DROP POLICY IF EXISTS "roles_select_all" ON public.roles;
CREATE POLICY "roles_select_all" ON public.roles
  FOR SELECT TO authenticated
  USING ((true) OR (( SELECT is_admin() AS is_admin)));
CREATE POLICY "roles_admin_all_insert" ON public.roles
  FOR INSERT TO authenticated
  WITH CHECK (( SELECT is_admin() AS is_admin));
CREATE POLICY "roles_admin_all_update" ON public.roles
  FOR UPDATE TO authenticated
  USING (( SELECT is_admin() AS is_admin))
  WITH CHECK (( SELECT is_admin() AS is_admin));
CREATE POLICY "roles_admin_all_delete" ON public.roles
  FOR DELETE TO authenticated
  USING (( SELECT is_admin() AS is_admin));

-- --- scada_telemetry_tags ---
DROP POLICY IF EXISTS "scada_tags_write" ON public.scada_telemetry_tags;
DROP POLICY IF EXISTS "scada_tags_select" ON public.scada_telemetry_tags;
CREATE POLICY "scada_tags_select" ON public.scada_telemetry_tags
  FOR SELECT TO authenticated
  USING (((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND ((e.role = 'admin'::text) OR (e.department_id IS NULL) OR (e.department_id = scada_telemetry_tags.department_id) OR (scada_telemetry_tags.department_id = ANY (e.accessible_departments))))))) OR ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['admin'::text, 'supervisor'::text])))))));
CREATE POLICY "scada_tags_write_insert" ON public.scada_telemetry_tags
  FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['admin'::text, 'supervisor'::text]))))));
CREATE POLICY "scada_tags_write_update" ON public.scada_telemetry_tags
  FOR UPDATE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['admin'::text, 'supervisor'::text]))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['admin'::text, 'supervisor'::text]))))));
CREATE POLICY "scada_tags_write_delete" ON public.scada_telemetry_tags
  FOR DELETE TO authenticated
  USING ((EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['admin'::text, 'supervisor'::text]))))));

-- --- tire_inspections ---
DROP POLICY IF EXISTS "tire_inspections_write_engineering_admin" ON public.tire_inspections;
DROP POLICY IF EXISTS "tire_inspections_select_all" ON public.tire_inspections;
CREATE POLICY "tire_inspections_select_all" ON public.tire_inspections
  FOR SELECT TO authenticated
  USING ((true) OR ((( SELECT is_admin() AS is_admin) OR can_access_department(( SELECT departments.id
   FROM departments
  WHERE (departments.name = 'engineering'::text)
 LIMIT 1), 'operate'::department_access_level) OR (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['supervisor'::text, 'operator'::text, 'manager'::text])) AND (e.department_id = ( SELECT departments.id
           FROM departments
          WHERE (departments.name = 'engineering'::text)
         LIMIT 1))))))));
CREATE POLICY "tire_inspections_write_engineering_admin_insert" ON public.tire_inspections
  FOR INSERT TO authenticated
  WITH CHECK ((( SELECT is_admin() AS is_admin) OR can_access_department(( SELECT departments.id
   FROM departments
  WHERE (departments.name = 'engineering'::text)
 LIMIT 1), 'operate'::department_access_level) OR (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['supervisor'::text, 'operator'::text, 'manager'::text])) AND (e.department_id = ( SELECT departments.id
           FROM departments
          WHERE (departments.name = 'engineering'::text)
         LIMIT 1)))))));
CREATE POLICY "tire_inspections_write_engineering_admin_update" ON public.tire_inspections
  FOR UPDATE TO authenticated
  USING ((( SELECT is_admin() AS is_admin) OR can_access_department(( SELECT departments.id
   FROM departments
  WHERE (departments.name = 'engineering'::text)
 LIMIT 1), 'operate'::department_access_level) OR (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['supervisor'::text, 'operator'::text, 'manager'::text])) AND (e.department_id = ( SELECT departments.id
           FROM departments
          WHERE (departments.name = 'engineering'::text)
         LIMIT 1)))))))
  WITH CHECK ((( SELECT is_admin() AS is_admin) OR can_access_department(( SELECT departments.id
   FROM departments
  WHERE (departments.name = 'engineering'::text)
 LIMIT 1), 'operate'::department_access_level) OR (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['supervisor'::text, 'operator'::text, 'manager'::text])) AND (e.department_id = ( SELECT departments.id
           FROM departments
          WHERE (departments.name = 'engineering'::text)
         LIMIT 1)))))));
CREATE POLICY "tire_inspections_write_engineering_admin_delete" ON public.tire_inspections
  FOR DELETE TO authenticated
  USING ((( SELECT is_admin() AS is_admin) OR can_access_department(( SELECT departments.id
   FROM departments
  WHERE (departments.name = 'engineering'::text)
 LIMIT 1), 'operate'::department_access_level) OR (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['supervisor'::text, 'operator'::text, 'manager'::text])) AND (e.department_id = ( SELECT departments.id
           FROM departments
          WHERE (departments.name = 'engineering'::text)
         LIMIT 1)))))));

-- --- tires ---
DROP POLICY IF EXISTS "tires_write_engineering_admin" ON public.tires;
DROP POLICY IF EXISTS "tires_select_all" ON public.tires;
CREATE POLICY "tires_select_all" ON public.tires
  FOR SELECT TO authenticated
  USING ((true) OR ((( SELECT is_admin() AS is_admin) OR can_access_department(( SELECT departments.id
   FROM departments
  WHERE (departments.name = 'engineering'::text)
 LIMIT 1), 'operate'::department_access_level) OR (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['supervisor'::text, 'operator'::text, 'manager'::text])) AND (e.department_id = ( SELECT departments.id
           FROM departments
          WHERE (departments.name = 'engineering'::text)
         LIMIT 1))))))));
CREATE POLICY "tires_write_engineering_admin_insert" ON public.tires
  FOR INSERT TO authenticated
  WITH CHECK ((( SELECT is_admin() AS is_admin) OR can_access_department(( SELECT departments.id
   FROM departments
  WHERE (departments.name = 'engineering'::text)
 LIMIT 1), 'operate'::department_access_level) OR (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['supervisor'::text, 'operator'::text, 'manager'::text])) AND (e.department_id = ( SELECT departments.id
           FROM departments
          WHERE (departments.name = 'engineering'::text)
         LIMIT 1)))))));
CREATE POLICY "tires_write_engineering_admin_update" ON public.tires
  FOR UPDATE TO authenticated
  USING ((( SELECT is_admin() AS is_admin) OR can_access_department(( SELECT departments.id
   FROM departments
  WHERE (departments.name = 'engineering'::text)
 LIMIT 1), 'operate'::department_access_level) OR (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['supervisor'::text, 'operator'::text, 'manager'::text])) AND (e.department_id = ( SELECT departments.id
           FROM departments
          WHERE (departments.name = 'engineering'::text)
         LIMIT 1)))))))
  WITH CHECK ((( SELECT is_admin() AS is_admin) OR can_access_department(( SELECT departments.id
   FROM departments
  WHERE (departments.name = 'engineering'::text)
 LIMIT 1), 'operate'::department_access_level) OR (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['supervisor'::text, 'operator'::text, 'manager'::text])) AND (e.department_id = ( SELECT departments.id
           FROM departments
          WHERE (departments.name = 'engineering'::text)
         LIMIT 1)))))));
CREATE POLICY "tires_write_engineering_admin_delete" ON public.tires
  FOR DELETE TO authenticated
  USING ((( SELECT is_admin() AS is_admin) OR can_access_department(( SELECT departments.id
   FROM departments
  WHERE (departments.name = 'engineering'::text)
 LIMIT 1), 'operate'::department_access_level) OR (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL) AND (e.role = ANY (ARRAY['supervisor'::text, 'operator'::text, 'manager'::text])) AND (e.department_id = ( SELECT departments.id
           FROM departments
          WHERE (departments.name = 'engineering'::text)
         LIMIT 1)))))));

-- --- webhook_endpoints ---
DROP POLICY IF EXISTS "admins_full_access_webhook_endpoints" ON public.webhook_endpoints;
DROP POLICY IF EXISTS "supervisors_view_department_webhooks" ON public.webhook_endpoints;
CREATE POLICY "supervisors_view_department_webhooks" ON public.webhook_endpoints
  FOR SELECT TO authenticated
  USING (((( SELECT (SELECT auth.uid()) AS uid) IN ( SELECT e.auth_id
   FROM employees e
  WHERE ((e.role = ANY (ARRAY['supervisor'::text, 'admin'::text])) AND ((e.department_id = webhook_endpoints.department_id) OR (webhook_endpoints.department_id = ANY (e.accessible_departments))))))) OR ((( SELECT (SELECT auth.uid()) AS uid) IN ( SELECT e.auth_id
   FROM employees e
  WHERE (e.role = 'admin'::text)))));
DROP POLICY IF EXISTS "supervisors_create_department_webhooks" ON public.webhook_endpoints;
CREATE POLICY "supervisors_create_department_webhooks" ON public.webhook_endpoints
  FOR INSERT TO authenticated
  WITH CHECK (((( SELECT (SELECT auth.uid()) AS uid) IN ( SELECT e.auth_id
   FROM employees e
  WHERE ((e.role = ANY (ARRAY['supervisor'::text, 'admin'::text])) AND ((e.department_id = e.department_id) OR (e.department_id = ANY (e.accessible_departments))))))) OR ((( SELECT (SELECT auth.uid()) AS uid) IN ( SELECT e.auth_id
   FROM employees e
  WHERE (e.role = 'admin'::text)))));
DROP POLICY IF EXISTS "supervisors_update_department_webhooks" ON public.webhook_endpoints;
CREATE POLICY "supervisors_update_department_webhooks" ON public.webhook_endpoints
  FOR UPDATE TO authenticated
  USING (((( SELECT (SELECT auth.uid()) AS uid) IN ( SELECT e.auth_id
   FROM employees e
  WHERE ((e.role = ANY (ARRAY['supervisor'::text, 'admin'::text])) AND ((e.department_id = webhook_endpoints.department_id) OR (webhook_endpoints.department_id = ANY (e.accessible_departments))))))) OR ((( SELECT (SELECT auth.uid()) AS uid) IN ( SELECT e.auth_id
   FROM employees e
  WHERE (e.role = 'admin'::text)))))
  WITH CHECK (((( SELECT (SELECT auth.uid()) AS uid) IN ( SELECT e.auth_id
   FROM employees e
  WHERE (e.role = 'admin'::text)))));
CREATE POLICY "admins_full_access_webhook_endpoints_delete" ON public.webhook_endpoints
  FOR DELETE TO authenticated
  USING ((( SELECT (SELECT auth.uid()) AS uid) IN ( SELECT e.auth_id
   FROM employees e
  WHERE (e.role = 'admin'::text))));

-- --- ai_token_usage [SELECT] ---
DROP POLICY IF EXISTS "ai_token_usage_admin_select" ON public.ai_token_usage;
DROP POLICY IF EXISTS "ai_token_usage_user_select" ON public.ai_token_usage;
CREATE POLICY "ai_token_usage_select_consolidated" ON public.ai_token_usage
  FOR SELECT TO authenticated
  USING ((( SELECT is_admin() AS is_admin)) OR (((user_id = ( SELECT (SELECT auth.uid()) AS uid)) OR ( SELECT is_admin() AS is_admin))));

-- --- daily_logs [INSERT] ---
DROP POLICY IF EXISTS "daily_logs_insert" ON public.daily_logs;
DROP POLICY IF EXISTS "daily_logs_insert_department" ON public.daily_logs;
CREATE POLICY "daily_logs_insert_consolidated" ON public.daily_logs
  FOR INSERT TO authenticated
  WITH CHECK (((has_department_access(department_id) OR ( SELECT is_admin() AS is_admin))) OR ((( SELECT is_admin() AS is_admin) OR can_access_department(department_id, 'operate'::department_access_level))));

-- --- delay_entries [UPDATE] ---
DROP POLICY IF EXISTS "delay_entries_commit_supervisor" ON public.delay_entries;
DROP POLICY IF EXISTS "delay_entries_soft_delete" ON public.delay_entries;
DROP POLICY IF EXISTS "delay_entries_uncommit_supervisor" ON public.delay_entries;
DROP POLICY IF EXISTS "delay_entries_update_draft" ON public.delay_entries;
CREATE POLICY "delay_entries_update_consolidated" ON public.delay_entries
  FOR UPDATE TO authenticated
  USING ((((deleted_at IS NULL) AND (status = 'draft'::text) AND (EXISTS ( SELECT 1
   FROM (machine_operations mo
     JOIN employees e ON (((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL))))
  WHERE ((mo.id = delay_entries.machine_operation_id) AND (e.role = ANY (ARRAY['admin'::text, 'supervisor'::text]))))))) OR (((deleted_at IS NULL) AND (EXISTS ( SELECT 1
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.role = ANY (ARRAY['admin'::text, 'supervisor'::text])) AND (e.deleted_at IS NULL)))))) OR (((deleted_at IS NULL) AND (status = 'committed'::text) AND (EXISTS ( SELECT 1
   FROM (machine_operations mo
     JOIN employees e ON (((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL))))
  WHERE ((mo.id = delay_entries.machine_operation_id) AND (e.role = ANY (ARRAY['admin'::text, 'supervisor'::text]))))))) OR (((deleted_at IS NULL) AND (status = 'draft'::text) AND (EXISTS ( SELECT 1
   FROM (machine_operations mo
     JOIN employees e ON (((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL))))
  WHERE ((mo.id = delay_entries.machine_operation_id) AND ((e.role = 'admin'::text) OR (has_department_access(mo.department_id) AND (e.role = ANY (ARRAY['supervisor'::text, 'operator'::text, 'control_room_operator'::text]))))))))))
  WITH CHECK ((((status = 'committed'::text) AND (committed_by = ( SELECT e.id
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL))
 LIMIT 1)))) OR (((deleted_at IS NOT NULL) AND (deleted_by = ( SELECT e.id
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL))
 LIMIT 1)))) OR (((status = 'draft'::text) AND (uncommitted_by = ( SELECT e.id
   FROM employees e
  WHERE ((e.auth_id = ( SELECT (SELECT auth.uid()) AS uid)) AND (e.deleted_at IS NULL))
 LIMIT 1)) AND (uncommit_reason IS NOT NULL))) OR ((status = 'draft'::text)));

-- --- employees [SELECT] ---
DROP POLICY IF EXISTS "employees_select_access_control" ON public.employees;
DROP POLICY IF EXISTS "employees_select_active" ON public.employees;
CREATE POLICY "employees_select_consolidated" ON public.employees
  FOR SELECT TO authenticated
  USING ((is_access_control()) OR (((auth_id = ( SELECT (SELECT auth.uid()) AS uid)) OR ( SELECT is_admin() AS is_admin) OR has_department_access(department_id))));

-- --- shift_completeness_alerts [SELECT] ---
DROP POLICY IF EXISTS "Admins can read shift_completeness_alerts" ON public.shift_completeness_alerts;
DROP POLICY IF EXISTS "Department members can read their shift_completeness_alerts" ON public.shift_completeness_alerts;
CREATE POLICY "shift_completeness_alerts_select_consolidated" ON public.shift_completeness_alerts
  FOR SELECT TO authenticated
  USING ((( SELECT is_admin() AS is_admin)) OR ((( SELECT is_admin() AS is_admin) OR ((department_id IS NOT NULL) AND has_department_access(department_id)))));

-- --- webhook_delivery_logs [SELECT] ---
DROP POLICY IF EXISTS "admins_view_all_delivery_logs" ON public.webhook_delivery_logs;
DROP POLICY IF EXISTS "supervisors_view_department_delivery_logs" ON public.webhook_delivery_logs;
CREATE POLICY "webhook_delivery_logs_select_consolidated" ON public.webhook_delivery_logs
  FOR SELECT TO authenticated
  USING (((( SELECT (SELECT auth.uid()) AS uid) IN ( SELECT e.auth_id
   FROM employees e
  WHERE (e.role = 'admin'::text)))) OR ((( SELECT (SELECT auth.uid()) AS uid) IN ( SELECT e.auth_id
   FROM employees e
  WHERE ((e.role = ANY (ARRAY['supervisor'::text, 'admin'::text])) AND ((e.department_id = ( SELECT we.department_id
           FROM webhook_endpoints we
          WHERE (we.id = webhook_delivery_logs.webhook_endpoint_id))) OR (( SELECT we.department_id
           FROM webhook_endpoints we
          WHERE (we.id = webhook_delivery_logs.webhook_endpoint_id)) = ANY (e.accessible_departments))))))));
