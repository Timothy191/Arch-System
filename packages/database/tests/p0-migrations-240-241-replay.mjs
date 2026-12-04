#!/usr/bin/env node
// Copyright (c) 2025 Timothy Angelo O'Neil. All rights reserved.
// This software is the original work of Timothy Angelo O'Neil. Timothy Angelo O'Neil is
// the original creator and sole owner of this design and system.
//
// All patent rights associated with this work belong exclusively to Timothy Angelo
// O'Neil, independent of any corporate entity affiliation.
//
// THIS SOFTWARE AND ALL ASSOCIATED DOCUMENTATION ARE THE SOLE PROPERTY OF TIMOTHY
// ANGELO O'NEIL. UNAUTHORIZED USE, REPRODUCTION, MODIFICATION, DISTRIBUTION, OR PUBLIC
// DISPLAY IS STRICTLY PROHIBITED AND MAY RESULT IN LEGAL ACTION.

/**
 * P0 Migrations 224, 240 & 241 Replay Test
 *
 * Replays the real DDL from migrations:
 *   - 224_control_room_security_hardening.sql
 *   - 240_audit_immutability_and_control_room_audit_coverage.sql
 *   - 241_remediate_production_rls_and_partition_date.sql
 * against a throwaway postgres:17-alpine container and verifies:
 *   1. audit_logs INSERT succeeds (including via operational triggers), while UPDATE and DELETE fail.
 *   2. production_logs INSERT without daily_log_date backfills daily_log_date via trigger.
 *   3. view_hourly_production computes exact loads * bin_factor * density_factor tonnes.
 *   4. RLS under SET LOCAL ROLE authenticated allows authorized roles/depts and rejects viewer/unauthorized depts.
 *
 * Requires Docker. Run: node tests/p0-migrations-240-241-replay.mjs
 */

import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

const IMAGE = process.env.MIGRATION_REPLAY_IMAGE ?? 'postgres:17-alpine';
const CONTAINER = `arch-p0-migration-replay-${randomUUID().slice(0, 8)}`;
const MIGRATIONS = new URL('../migrations/', import.meta.url);

const checks = [];
let fatal = false;

function run(command, args, input) {
  const result = spawnSync(command, args, {
    encoding: 'utf8',
    input,
    timeout: 300_000,
  });
  if (result.error) {
    return { status: 1, stdout: '', stderr: result.error.message };
  }
  return { status: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

function psql(sql) {
  return run(
    'docker',
    [
      'exec',
      '-i',
      CONTAINER,
      'psql',
      '-U',
      'postgres',
      '-d',
      'replay',
      '-X',
      '-q',
      '-t',
      '-A',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    sql
  );
}

function record(name, passed, detail = '') {
  checks.push({ name, passed });
  if (passed) {
    console.log(`  ✓ ${name}`);
    return;
  }
  console.error(`  ✗ ${name}`);
  if (detail) {
    console.error(
      detail
        .trim()
        .split('\n')
        .map((line) => `      ${line}`)
        .join('\n')
    );
  }
}

function expectSuccess(name, sql) {
  const result = psql(sql);
  const passed = result.status === 0;
  record(name, passed, passed ? '' : `${result.stderr}${result.stdout}`);
  return passed;
}

function expectFailure(name, sql, fragment) {
  const result = psql(sql);
  const output = `${result.stderr}${result.stdout}`;
  const passed = result.status !== 0 && output.includes(fragment);
  record(
    name,
    passed,
    passed ? '' : `expected a failure containing "${fragment}" (exit ${result.status})\n${output}`
  );
}

function expectValue(name, sql, expected) {
  const result = psql(sql);
  const actual = result.stdout.trim();
  const passed = result.status === 0 && actual === expected;
  record(
    name,
    passed,
    passed
      ? ''
      : `expected "${expected}", got "${actual}" (exit ${result.status})\n${result.stderr}`
  );
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForReady() {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline) {
    const state = run('docker', ['inspect', '-f', '{{.State.Running}}', CONTAINER]);
    if (state.status !== 0 || state.stdout.trim() !== 'true') {
      return { ready: false, reason: 'container exited during startup' };
    }

    const logs = run('docker', ['logs', CONTAINER]);
    const readyCount =
      `${logs.stdout}${logs.stderr}`.split('database system is ready to accept connections')
        .length - 1;
    if (readyCount >= 2 && psql('SELECT 1;').status === 0) {
      return { ready: true, reason: '' };
    }

    await sleep(500);
  }
  return { ready: false, reason: 'timed out waiting for PostgreSQL' };
}

const DEPT_PROD = '11111111-1111-4111-8111-111111111101';
const DEPT_CR = '0f160914-d92e-45d9-9547-d3d1a11ef6a1';
const DEPT_HR = '11111111-1111-4111-8111-111111111103';

const AUTH_PROD_SUP = '22222222-2222-4222-8222-222222222201';
const AUTH_CR_OP = '22222222-2222-4222-8222-222222222202';
const AUTH_VIEWER = '22222222-2222-4222-8222-222222222203';

const MACHINE_ID = '33333333-3333-4333-8333-333333333301';
const DAILY_LOG_ID = '44444444-4444-4444-8444-444444444401';

async function main() {
  const docker = run('docker', ['info', '--format', '{{.ServerVersion}}']);
  if (docker.status !== 0) {
    console.error('\nDocker is required for the P0 migration replay test.');
    console.error(docker.stderr.trim());
    process.exit(2);
  }

  console.log(`\nReplaying P0 migrations (224, 240, 241) against ${IMAGE}\n`);

  const started = run('docker', [
    'run',
    '--detach',
    '--rm',
    '--name',
    CONTAINER,
    '--env',
    'POSTGRES_PASSWORD=replay',
    '--env',
    'POSTGRES_DB=replay',
    IMAGE,
  ]);
  if (started.status !== 0) {
    console.error(`Failed to start ${IMAGE}:`);
    console.error(started.stderr.trim());
    process.exit(1);
  }

  try {
    const readiness = await waitForReady();
    if (!readiness.ready) {
      fatal = true;
      record('PostgreSQL container becomes ready', false, readiness.reason);
      return;
    }

    const setup = expectSuccess(
      'prerequisite auth schema, roles, tables, and helper functions are created',
      `
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
          CREATE ROLE anon NOLOGIN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
          CREATE ROLE authenticated NOLOGIN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
          CREATE ROLE service_role NOLOGIN;
        END IF;
      END
      $$;

      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE OR REPLACE FUNCTION auth.uid()
      RETURNS uuid
      LANGUAGE sql STABLE AS $$
        SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $$;

      CREATE TYPE public.shift_type AS ENUM ('day', 'night');
      CREATE TYPE public.shift_status_type AS ENUM ('open', 'closed');

      CREATE TABLE public.departments (
        id uuid PRIMARY KEY,
        name text NOT NULL UNIQUE,
        display_name text,
        type text
      );

      CREATE TABLE public.employees (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        auth_id uuid NOT NULL,
        role text NOT NULL,
        department_id uuid REFERENCES public.departments(id),
        accessible_departments uuid[] NOT NULL DEFAULT '{}'::uuid[],
        deleted_at timestamptz
      );

      CREATE TABLE public.employee_department_access (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        employee_id uuid NOT NULL,
        department_id uuid NOT NULL,
        access_level text,
        expires_at timestamptz
      );

      CREATE OR REPLACE FUNCTION public.is_admin()
      RETURNS boolean
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
        SELECT EXISTS (
          SELECT 1 FROM public.employees e
          WHERE e.auth_id = (SELECT auth.uid())
            AND e.deleted_at IS NULL
            AND e.role = 'admin'
        );
      $$;

      CREATE OR REPLACE FUNCTION public.has_department_access(p_department_id uuid)
      RETURNS boolean
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
        SELECT EXISTS (
          SELECT 1 FROM public.employees e
          WHERE e.auth_id = (SELECT auth.uid())
            AND e.deleted_at IS NULL
            AND (
              e.role = 'admin'
              OR e.department_id = p_department_id
              OR p_department_id = ANY(COALESCE(e.accessible_departments, ARRAY[]::uuid[]))
            )
        );
      $$;

      CREATE TABLE public.audit_logs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        action text NOT NULL,
        table_name text NOT NULL,
        record_id uuid,
        old_data jsonb,
        new_data jsonb,
        performed_by uuid,
        department_id uuid,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
      CREATE POLICY "audit_logs_delete_admin" ON public.audit_logs FOR DELETE TO authenticated USING (true);
      CREATE POLICY "audit_logs_select_all" ON public.audit_logs FOR SELECT TO authenticated, service_role USING (true);
      CREATE POLICY "audit_logs_insert_all" ON public.audit_logs FOR INSERT TO authenticated, service_role WITH CHECK (true);

      CREATE OR REPLACE FUNCTION public.process_audit_log()
      RETURNS TRIGGER
      LANGUAGE plpgsql
      SECURITY DEFINER
      SET search_path = ''
      AS $$
      BEGIN
        INSERT INTO public.audit_logs (action, table_name, record_id)
        VALUES (lower(TG_OP), TG_TABLE_NAME, COALESCE(NEW.id, OLD.id));
        RETURN COALESCE(NEW, OLD);
      END;
      $$;

      CREATE TABLE public.idempotency_keys (
        key text,
        user_id uuid,
        route text,
        request_hash text,
        response_json jsonb,
        status_code int
      );

      CREATE TABLE public.control_room_shift_reports (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        department_id uuid,
        report_date date,
        shift_type text,
        operator_name text,
        alarm_response_avg_seconds int,
        incident_ack_avg_seconds int,
        system_uptime_percent numeric,
        missed_incidents_count int,
        summary_notes text,
        checklist_items jsonb,
        completed_checklist_count int,
        total_checklist_count int,
        supervisor_signature text,
        created_by uuid,
        submitter_id uuid,
        status text,
        idempotency_key text
      );

      CREATE TABLE public.shift_status (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        department_id uuid,
        shift_date date,
        shift_type public.shift_type,
        status public.shift_status_type,
        closed_at timestamptz,
        closed_by uuid,
        UNIQUE (department_id, shift_date, shift_type)
      );
      ALTER TABLE public.shift_status ENABLE ROW LEVEL SECURITY;

      CREATE TABLE public.machine_types (
        id uuid PRIMARY KEY,
        requires_hourly_loads boolean,
        tracks_tonnage boolean,
        tracks_cycle_time boolean,
        tracks_fuel boolean,
        tracks_bench_clearance boolean,
        tracks_drill_depth boolean
      );

      CREATE TABLE public.machines (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name text NOT NULL,
        active boolean NOT NULL DEFAULT true,
        machine_type_id uuid,
        bin_factor numeric DEFAULT 1
      );

      CREATE TABLE public.operators (
        id uuid PRIMARY KEY,
        employee_code text,
        active boolean NOT NULL DEFAULT true
      );

      CREATE TABLE public.personnel (
        id uuid PRIMARY KEY,
        emp_code text,
        status text,
        medical_expiry date,
        induction_expiry date
      );

      CREATE TABLE public.machine_operations (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        department_id uuid,
        machine_id uuid,
        operator_id uuid,
        site_id uuid,
        shift_date date,
        shift_type text,
        start_time time,
        end_time time,
        start_smu numeric,
        end_smu numeric,
        created_by uuid
      );

      CREATE OR REPLACE FUNCTION public.get_machine_latest_closing_smr(p_machine_id uuid)
      RETURNS numeric
      LANGUAGE sql STABLE AS $$ SELECT 0::numeric $$;

      CREATE TABLE public.breakdowns (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        department_id uuid,
        machine_id uuid,
        status text
      );

      CREATE VIEW public.breakdowns_control_room_view AS
      SELECT id, department_id, machine_id, status FROM public.breakdowns;

      CREATE TABLE public.delay_entries (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        machine_operation_id uuid,
        status text DEFAULT 'draft',
        deleted_at timestamptz,
        deleted_by uuid,
        committed_by uuid,
        uncommitted_by uuid,
        uncommit_reason text
      );
      ALTER TABLE public.delay_entries ENABLE ROW LEVEL SECURITY;

      CREATE TABLE public.hourly_loads (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        department_id uuid NOT NULL,
        machine_id uuid NOT NULL,
        load_date date NOT NULL,
        shift_type text NOT NULL,
        material_type text NOT NULL,
        hour_01 int NOT NULL DEFAULT 0,
        hour_02 int NOT NULL DEFAULT 0,
        hour_03 int NOT NULL DEFAULT 0,
        hour_04 int NOT NULL DEFAULT 0,
        hour_05 int NOT NULL DEFAULT 0,
        hour_06 int NOT NULL DEFAULT 0,
        hour_07 int NOT NULL DEFAULT 0,
        hour_08 int NOT NULL DEFAULT 0,
        hour_09 int NOT NULL DEFAULT 0,
        hour_10 int NOT NULL DEFAULT 0,
        hour_11 int NOT NULL DEFAULT 0,
        hour_12 int NOT NULL DEFAULT 0
      );

      CREATE TABLE public.engineering_notes (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        note text
      );

      CREATE TABLE public.fuel_logs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        liters numeric
      );

      CREATE TABLE public.production_monthly_targets (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        target_month text NOT NULL,
        coal_target_tonnes numeric DEFAULT 125000,
        waste_target_tonnes numeric DEFAULT 350000,
        bcm_target numeric DEFAULT 160000
      );
      ALTER TABLE public.production_monthly_targets ENABLE ROW LEVEL SECURITY;

      CREATE TABLE public.control_room_outbox (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        department_id uuid,
        payload jsonb DEFAULT '{}'::jsonb
      );
      ALTER TABLE public.control_room_outbox ENABLE ROW LEVEL SECURITY;

      CREATE TABLE public.report_templates (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        report_type text NOT NULL,
        name text NOT NULL
      );
      ALTER TABLE public.report_templates ENABLE ROW LEVEL SECURITY;

      CREATE TABLE public.daily_logs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        log_date date NOT NULL
      );

      CREATE TABLE public.production_logs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        daily_log_id uuid REFERENCES public.daily_logs(id),
        daily_log_date date,
        tonnes numeric DEFAULT 0
      );

      CREATE TABLE public.material_density (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        material_type text NOT NULL,
        density_factor numeric NOT NULL
      );

      GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
      GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
      GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;
      GRANT EXECUTE ON FUNCTION public.has_department_access(uuid) TO authenticated, service_role;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
      `
    );
    if (!setup) {
      fatal = true;
      return;
    }

    const sql224 = readFileSync(
      new URL('224_control_room_security_hardening.sql', MIGRATIONS),
      'utf8'
    );
    const sql240 = readFileSync(
      new URL('240_audit_immutability_and_control_room_audit_coverage.sql', MIGRATIONS),
      'utf8'
    );
    const sql241 = readFileSync(
      new URL('241_remediate_production_rls_and_partition_date.sql', MIGRATIONS),
      'utf8'
    );

    if (!expectSuccess('replays 224_control_room_security_hardening.sql', sql224)) {
      fatal = true;
      return;
    }
    if (
      !expectSuccess('replays 240_audit_immutability_and_control_room_audit_coverage.sql', sql240)
    ) {
      fatal = true;
      return;
    }
    if (!expectSuccess('replays 241_remediate_production_rls_and_partition_date.sql', sql241)) {
      fatal = true;
      return;
    }

    // Seed departments, employees, daily_logs, machines, material_density, hourly_loads
    expectSuccess(
      'seeds departments, employees, daily_logs, machines, material_density, and hourly_loads',
      `
      INSERT INTO public.departments (id, name, display_name, type) VALUES
        ('${DEPT_PROD}', 'production', 'Production', 'operational'),
        ('${DEPT_CR}', 'control-room', 'Control Room', 'control_room'),
        ('${DEPT_HR}', 'hr', 'Human Resources', 'support');

      INSERT INTO public.employees (id, auth_id, role, department_id) VALUES
        ('55555555-5555-4555-8555-555555555501', '${AUTH_PROD_SUP}', 'supervisor', '${DEPT_PROD}'),
        ('55555555-5555-4555-8555-555555555502', '${AUTH_CR_OP}', 'control_room_operator', '${DEPT_CR}'),
        ('55555555-5555-4555-8555-555555555503', '${AUTH_VIEWER}', 'viewer', '${DEPT_HR}');

      INSERT INTO public.daily_logs (id, log_date)
      VALUES ('${DAILY_LOG_ID}', '2026-11-15');

      INSERT INTO public.machines (id, name, bin_factor)
      VALUES ('${MACHINE_ID}', 'EX-101', 12.5);

      INSERT INTO public.material_density (material_type, density_factor)
      VALUES ('coal', 1.45), ('waste', 2.10);

      INSERT INTO public.hourly_loads (
        department_id, machine_id, load_date, shift_type, material_type, hour_01, hour_02
      ) VALUES (
        '${DEPT_PROD}', '${MACHINE_ID}', '2026-11-15', 'day', 'ROM Coal', 4, 6
      );
      `
    );

    // 1. Migration 240: audit_logs INSERT succeeds; UPDATE & DELETE fail
    expectSuccess(
      '240: audit_logs INSERT succeeds (direct + operational trigger)',
      `
      INSERT INTO public.audit_logs (action, table_name)
      VALUES ('insert', 'manual_probe');

      INSERT INTO public.control_room_shift_reports (department_id, report_date, shift_type, operator_name)
      VALUES ('${DEPT_CR}', '2026-11-15', 'day', 'Test Operator');
      `
    );

    expectValue(
      '240: audit_control_room_shift_reports trigger recorded insert in audit_logs',
      `SELECT count(*) FROM public.audit_logs WHERE table_name = 'control_room_shift_reports' AND action = 'insert';`,
      '1'
    );

    expectFailure(
      '240: audit_logs UPDATE fails via prevent_audit_log_mutation',
      `UPDATE public.audit_logs SET action = 'delete' WHERE table_name = 'manual_probe';`,
      'audit_logs is append-only: UPDATE is not permitted'
    );

    expectFailure(
      '240: audit_logs DELETE fails via prevent_audit_log_mutation',
      `DELETE FROM public.audit_logs WHERE table_name = 'manual_probe';`,
      'audit_logs is append-only: DELETE is not permitted'
    );

    // 2. Migration 241: production_logs INSERT without daily_log_date populates via trigger
    expectValue(
      '241: production_logs INSERT auto-populates daily_log_date via trigger',
      `
      BEGIN;
      SET LOCAL ROLE authenticated;
      SET LOCAL "request.jwt.claim.sub" = '${AUTH_PROD_SUP}';
      WITH inserted AS (
        INSERT INTO public.production_logs (daily_log_id, tonnes)
        VALUES ('${DAILY_LOG_ID}', 181.25)
        RETURNING daily_log_date
      )
      SELECT daily_log_date::text FROM inserted;
      COMMIT;
      `,
      '2026-11-15'
    );

    // 3. Migration 241: view_hourly_production computes exact loads * bin_factor * density_factor tonnes
    expectSuccess(
      '241: REFRESH MATERIALIZED VIEW public.view_hourly_production succeeds',
      'REFRESH MATERIALIZED VIEW public.view_hourly_production;'
    );

    expectValue(
      '241: view_hourly_production computes exact loads * bin_factor * density_factor tonnes',
      `
      SELECT SUM(total_loads)::text || '|' || SUM(total_tonnes)::numeric(10,2)::text
      FROM public.view_hourly_production
      WHERE department_id = '${DEPT_PROD}';
      `,
      '10|181.25'
    );

    // 4. Migration 241: RLS under SET LOCAL ROLE authenticated
    expectSuccess(
      '241 RLS: production supervisor can INSERT into production_monthly_targets',
      `
      BEGIN;
      SET LOCAL ROLE authenticated;
      SELECT set_config('request.jwt.claim.sub', '${AUTH_PROD_SUP}', true);
      INSERT INTO public.production_monthly_targets (target_month) VALUES ('2026-11');
      COMMIT;
      `
    );

    expectSuccess(
      '241 RLS: control_room_operator can INSERT into production_monthly_targets and control_room_outbox',
      `
      BEGIN;
      SET LOCAL ROLE authenticated;
      SELECT set_config('request.jwt.claim.sub', '${AUTH_CR_OP}', true);
      INSERT INTO public.production_monthly_targets (target_month) VALUES ('2026-12');
      INSERT INTO public.control_room_outbox (department_id, payload) VALUES ('${DEPT_CR}', '{"ok":true}'::jsonb);
      COMMIT;
      `
    );

    expectFailure(
      '241 RLS: viewer in HR is rejected on production_monthly_targets INSERT',
      `
      BEGIN;
      SET LOCAL ROLE authenticated;
      SELECT set_config('request.jwt.claim.sub', '${AUTH_VIEWER}', true);
      INSERT INTO public.production_monthly_targets (target_month) VALUES ('2026-10');
      COMMIT;
      `,
      'row-level security policy'
    );

    expectFailure(
      '241 RLS: production supervisor (non-control-room) is rejected on control_room_outbox INSERT',
      `
      BEGIN;
      SET LOCAL ROLE authenticated;
      SELECT set_config('request.jwt.claim.sub', '${AUTH_PROD_SUP}', true);
      INSERT INTO public.control_room_outbox (department_id, payload) VALUES ('${DEPT_PROD}', '{}'::jsonb);
      COMMIT;
      `,
      'row-level security policy'
    );

    expectSuccess(
      '241 RLS: production supervisor can INSERT production_platform_targets into report_templates',
      `
      BEGIN;
      SET LOCAL ROLE authenticated;
      SELECT set_config('request.jwt.claim.sub', '${AUTH_PROD_SUP}', true);
      INSERT INTO public.report_templates (report_type, name)
      VALUES ('production_platform_targets', 'Nov Targets');
      COMMIT;
      `
    );

    expectFailure(
      '241 RLS: production supervisor cannot INSERT unrelated report_type into report_templates',
      `
      BEGIN;
      SET LOCAL ROLE authenticated;
      SELECT set_config('request.jwt.claim.sub', '${AUTH_PROD_SUP}', true);
      INSERT INTO public.report_templates (report_type, name)
      VALUES ('admin_system_template', 'Disallowed');
      COMMIT;
      `,
      'row-level security policy'
    );

    expectFailure(
      '241 RLS: viewer is rejected on report_templates INSERT',
      `
      BEGIN;
      SET LOCAL ROLE authenticated;
      SELECT set_config('request.jwt.claim.sub', '${AUTH_VIEWER}', true);
      INSERT INTO public.report_templates (report_type, name)
      VALUES ('production_platform_targets', 'Disallowed');
      COMMIT;
      `,
      'row-level security policy'
    );
  } finally {
    run('docker', ['rm', '--force', CONTAINER]);
  }
}

await main();

const failed = checks.filter((check) => !check.passed);
console.log(
  `\n${checks.length} checks — ${checks.length - failed.length} passed, ${failed.length} failed.\n`
);
process.exit(fatal || failed.length > 0 ? 1 : 0);
