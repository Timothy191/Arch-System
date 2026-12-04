/**
 * @jest-environment node
 *
 * Real-infrastructure integration verification for P0 hardening:
 * - Suite 1 (REDIS_INTEGRATION=1): real TCP Redis draft autosave + TTL + delete
 * - Suite 2 (SUPABASE_INTEGRATION=1): real Cloud Supabase shift report write/update
 *   preserving created_by, Migration 240 audit_logs immutability trigger, and
 *   Migration 241 view_hourly_production queryability.
 */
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

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { closeRedis, getRedisClient } from '@repo/redis';
import { createClient, type SupabaseClient } from '@repo/supabase/server';

jest.setTimeout(30_000);

const REDIS_ENABLED = process.env.REDIS_INTEGRATION === '1';
const SUPABASE_ENABLED = process.env.SUPABASE_INTEGRATION === '1';

const describeRedis = REDIS_ENABLED ? describe : describe.skip;
const describeSupabase = SUPABASE_ENABLED ? describe : describe.skip;

function parseDotEnvFile(filePath: string): Record<string, string> {
  if (!existsSync(filePath)) return {};
  const result: Record<string, string> = {};
  const content = readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && value) {
      result[key] = value;
    }
  }
  return result;
}

function resolveSupabaseCredentials(): { url: string; serviceKey: string } {
  const candidateEnvFiles = [
    path.resolve(process.cwd(), 'apps/portal/.env'),
    path.resolve(process.cwd(), '.env'),
    path.resolve(__dirname, '../../.env'),
    path.resolve(__dirname, '../../../../.env'),
  ];

  const merged: Record<string, string> = {};
  for (const file of candidateEnvFiles) {
    for (const [k, v] of Object.entries(parseDotEnvFile(file))) {
      if (!merged[k]) {
        merged[k] = v;
      }
    }
  }

  const url =
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    merged.SUPABASE_URL ||
    merged.NEXT_PUBLIC_SUPABASE_URL ||
    '';

  const serviceKey =
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    merged.SUPABASE_SERVICE_KEY ||
    merged.SUPABASE_SERVICE_ROLE_KEY ||
    '';

  if (!url || !serviceKey) {
    throw new Error(
      'SUPABASE_URL and SUPABASE_SERVICE_KEY must be set in environment or .env for SUPABASE_INTEGRATION=1'
    );
  }

  return { url, serviceKey };
}

describeRedis('P0 Hardening — Real TCP Redis integration', () => {
  type RedisClient = Awaited<ReturnType<typeof getRedisClient>>;
  let redis: RedisClient;

  beforeAll(async () => {
    redis = await getRedisClient();
    const pong = await redis.ping();
    expect(pong).toBe('PONG');
  });

  afterAll(async () => {
    await closeRedis();
  });

  it('sets, reads, verifies TTL, and deletes a shift closeout draft key', async () => {
    const draftKey = `arch:autosave:shift:test:${process.pid}:${Date.now()}`;
    const payload = JSON.stringify({
      operatorName: 'Integration Test Operator',
      summaryNotes: 'Real TCP Redis draft persistence check',
      _updatedAt: new Date().toISOString(),
    });

    try {
      const setRes = await redis.set(draftKey, payload, { EX: 86_400 });
      expect(setRes).toBe('OK');

      const stored = await redis.get(draftKey);
      expect(stored).toBe(payload);

      const ttl = await redis.ttl(draftKey);
      expect(ttl).toBeGreaterThan(86_000);
      expect(ttl).toBeLessThanOrEqual(86_400);

      const deleted = await redis.del(draftKey);
      expect(deleted).toBe(1);
      expect(await redis.get(draftKey)).toBeNull();
    } finally {
      await redis.del(draftKey).catch(() => undefined);
    }
  });
});

describeSupabase('P0 Hardening — Real Cloud Supabase integration', () => {
  let client: SupabaseClient;
  const createdReportIds: string[] = [];

  beforeAll(() => {
    const { url, serviceKey } = resolveSupabaseCredentials();
    client = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  });

  afterAll(async () => {
    if (createdReportIds.length > 0) {
      await client.from('control_room_shift_reports').delete().in('id', createdReportIds);
    }
  });

  it('inserts, reads, updates (preserving created_by), and cleans up a synthetic control_room_shift_reports row', async () => {
    const { data: dept, error: deptErr } = await client
      .from('departments')
      .select('id, name')
      .eq('name', 'control-room')
      .single();

    expect(deptErr).toBeNull();
    expect(dept?.id).toBeTruthy();

    const { data: employee, error: empErr } = await client
      .from('employees')
      .select('id')
      .is('deleted_at', null)
      .limit(1)
      .single();

    expect(empErr).toBeNull();
    expect(employee?.id).toBeTruthy();

    const syntheticDate = '1999-12-31';
    const syntheticShift = 'day';

    // Clean up any stale synthetic row from an interrupted prior run
    await client
      .from('control_room_shift_reports')
      .delete()
      .eq('department_id', dept!.id)
      .eq('report_date', syntheticDate)
      .eq('shift_type', syntheticShift);

    let insertedId: string | null = null;
    try {
      const { data: inserted, error: insertErr } = await client
        .from('control_room_shift_reports')
        .insert({
          department_id: dept!.id,
          report_date: syntheticDate,
          shift_type: syntheticShift,
          operator_name: 'P0 Integration Test',
          alarm_response_avg_seconds: 12,
          incident_ack_avg_seconds: 6,
          system_uptime_percent: 99.95,
          missed_incidents_count: 0,
          summary_notes: 'Initial integration check',
          checklist_items: [],
          completed_checklist_count: 1,
          total_checklist_count: 1,
          created_by: employee!.id,
          submitter_id: employee!.id,
          status: 'submitted',
        })
        .select('id, created_by, summary_notes')
        .single();

      expect(insertErr).toBeNull();
      expect(inserted?.id).toBeTruthy();
      expect(inserted?.created_by).toBe(employee!.id);
      insertedId = inserted!.id;
      createdReportIds.push(insertedId);

      const { data: readBack, error: readErr } = await client
        .from('control_room_shift_reports')
        .select('id, created_by, summary_notes')
        .eq('id', insertedId)
        .single();

      expect(readErr).toBeNull();
      expect(readBack).toMatchObject({
        id: insertedId,
        created_by: employee!.id,
        summary_notes: 'Initial integration check',
      });

      const { data: updated, error: updateErr } = await client
        .from('control_room_shift_reports')
        .update({
          summary_notes: 'Updated integration check',
        })
        .eq('id', insertedId)
        .select('id, created_by, summary_notes')
        .single();

      expect(updateErr).toBeNull();
      expect(updated).toMatchObject({
        id: insertedId,
        created_by: employee!.id,
        summary_notes: 'Updated integration check',
      });
    } finally {
      if (insertedId) {
        await client.from('control_room_shift_reports').delete().eq('id', insertedId);
      }
    }
  });

  it('enforces Migration 240 audit_logs immutability trigger on UPDATE', async () => {
    const { data: existing, error: selectErr } = await client
      .from('audit_logs')
      .select('id, action')
      .limit(1)
      .single();

    expect(selectErr).toBeNull();
    expect(existing?.id).toBeTruthy();

    const { error: updateErr } = await client
      .from('audit_logs')
      .update({ action: existing!.action })
      .eq('id', existing!.id);

    expect(updateErr).not.toBeNull();
    expect(updateErr?.message).toMatch(/append-only|immutable|cannot be modified/i);
  });

  it('queries Migration 241 view_hourly_production without error', async () => {
    const { data, error } = await client.from('view_hourly_production').select('*').limit(5);

    expect(error).toBeNull();
    expect(Array.isArray(data)).toBe(true);
  });
});
