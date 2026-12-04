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

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { extractCreateFunction } from './sql-extract.mjs';

const MIGRATIONS = new URL('../migrations/', import.meta.url);

const migration073 = readFileSync(new URL('073_production_summary_view.sql', MIGRATIONS), 'utf8');
const migration194 = readFileSync(
  new URL('194_fix_production_summary_rpc.sql', MIGRATIONS),
  'utf8'
);
const migration224 = readFileSync(
  new URL('224_control_room_security_hardening.sql', MIGRATIONS),
  'utf8'
);
const migration241 = readFileSync(
  new URL('241_remediate_production_rls_and_partition_date.sql', MIGRATIONS),
  'utf8'
);

const UNQUALIFIED_VIEW = /(?<!public\.)\bview_production_summary\b/;

test('Given migration 073, When the RPC is extracted, Then the view is schema-qualified', () => {
  const definition = extractCreateFunction(migration073, 'public.get_production_summary');
  assert.ok(definition, 'get_production_summary is missing from 073');
  assert.match(definition, /RETURNS SETOF public\.view_production_summary/);
  assert.match(definition, /FROM public\.view_production_summary/);
  assert.doesNotMatch(definition, UNQUALIFIED_VIEW);
  assert.match(definition, /SECURITY DEFINER/);
  assert.match(definition, /SET search_path = ''/);
});

test('Given migration 073, When the refresh function is extracted, Then the view is schema-qualified', () => {
  const definition = extractCreateFunction(migration073, 'refresh_production_summary');
  assert.ok(definition, 'refresh_production_summary is missing from 073');
  assert.match(definition, /REFRESH MATERIALIZED VIEW public\.view_production_summary/);
  assert.doesNotMatch(definition, UNQUALIFIED_VIEW);
});

test('Given migration 194, When both functions are extracted, Then they repair the qualified references', () => {
  const rpc = extractCreateFunction(migration194, 'public.get_production_summary');
  assert.ok(rpc, 'get_production_summary is missing from 194');
  assert.match(rpc, /RETURNS SETOF public\.view_production_summary/);
  assert.match(rpc, /FROM public\.view_production_summary/);
  assert.doesNotMatch(rpc, UNQUALIFIED_VIEW);
  assert.match(rpc, /SECURITY DEFINER/);
  assert.match(rpc, /SET search_path = ''/);

  const refresh = extractCreateFunction(migration194, 'refresh_production_summary');
  assert.ok(refresh, 'refresh_production_summary is missing from 194');
  assert.match(refresh, /REFRESH MATERIALIZED VIEW public\.view_production_summary/);
  assert.doesNotMatch(refresh, UNQUALIFIED_VIEW);
});

test('Given migration 224, When department policies are checked, Then d.slug is absent and d.name is used', () => {
  assert.doesNotMatch(migration224, /\bd\.slug\b/);
  assert.match(migration224, /d\.name IN \('production', 'control-room', 'drilling'\)/);
  assert.match(migration224, /JOIN public\.departments d ON d\.name = 'control-room'/);
});

test('Given migration 241, When production RLS, partition trigger, and hourly view are checked, Then all remediations are present', () => {
  assert.match(
    migration241,
    /CREATE POLICY "production_monthly_targets_write_authorized"[\s\S]*?d\.name IN \('production', 'control-room', 'drilling'\)/
  );
  assert.match(
    migration241,
    /CREATE POLICY "report_templates_insert_admin"[\s\S]*?report_type = 'production_platform_targets'/
  );
  assert.match(
    migration241,
    /CREATE POLICY "report_templates_update_admin"[\s\S]*?report_type = 'production_platform_targets'/
  );
  assert.match(
    migration241,
    /CREATE TRIGGER trg_populate_production_logs_daily_log_date[\s\S]*?BEFORE INSERT ON public\.production_logs[\s\S]*?EXECUTE FUNCTION public\.populate_production_logs_daily_log_date\(\)/
  );
  assert.match(
    migration241,
    /CREATE MATERIALIZED VIEW public\.view_hourly_production[\s\S]*?COALESCE\(m\.bin_factor,\s*1\)\s*\*\s*COALESCE\(md\.density_factor,\s*2\.00\)/
  );
});
