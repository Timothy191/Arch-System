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

// cspell:disable — data-ingestion script with personnel names
/**
 * Idempotent backlog ingestion for 2026-12-01 Night Shift — Extension Breakdown List.
 * Usage:
 *   node tools/scripts/ingest-backlog-2026-12-01-night-ext-breakdowns.mjs --apply
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

const PRODUCTION_DEPT_ID = 'd03eb891-ca1f-40df-90c7-ba0104303b71';
const SHIFT_DATE = '2026-12-01';
const SHIFT_TYPE = 'night';
const TIME_IN = '18:00:00';

const isApply = process.argv.includes('--apply');

function loadEnv() {
  const env = {};
  for (const rel of ['.env', 'apps/portal/.env']) {
    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full)) continue;
    for (const line of fs.readFileSync(full, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
  return env;
}

const env = loadEnv();
const SUPABASE_URL = env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL;
const SERVICE_KEY = env.SUPABASE_SERVICE_KEY || env.SUPABASE_SERVICE_ROLE_KEY;

async function rest(method, relPath, body) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${relPath}`, {
    method,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  if (!res.ok) {
    throw new Error(`${method} ${relPath} failed (${res.status}): ${JSON.stringify(json)}`);
  }
  return json;
}

const NIGHT_EXT_BREAKDOWNS = [
  { canonical: 'BD-29', reason: 'stabilizer Link broken', sev: 'high' },
  { canonical: 'RDT-20', reason: 'Bearing Knock (source: "Bearing Knoxk")', sev: 'high' },
  { canonical: 'G-25', reason: 'front axle repairs', sev: 'critical' },
  {
    canonical: 'FB-25',
    reason: 'steering wheel doesn\'t want to turn (source: "steering wheel doesn\'t waht to turn")',
    sev: 'high',
  },
];

async function main() {
  console.log(
    `=== 2026-12-01 Night Shift Extension Breakdowns (${isApply ? 'APPLY' : 'DRY-RUN'}) ===`
  );
  const machines = await rest('GET', 'machines?select=id,name,machine_type&limit=300');
  const byName = new Map(machines.map((m) => [m.name.toUpperCase(), m]));

  for (const b of NIGHT_EXT_BREAKDOWNS) {
    if (!byName.has(b.canonical.toUpperCase())) {
      throw new Error(`Unresolved machine: ${b.canonical}`);
    }
  }

  if (!isApply) {
    console.log(
      `Dry-run: ${NIGHT_EXT_BREAKDOWNS.length} machines resolved. Pass --apply to execute.`
    );
    return;
  }

  const existingBrk = await rest(
    'GET',
    `breakdowns?date_in=eq.${SHIFT_DATE}&shift_type=eq.${SHIFT_TYPE}&select=id,machine_id`
  );
  const brkByMachine = new Map(existingBrk.map((r) => [r.machine_id, r]));

  const existingNotes = await rest(
    'GET',
    `engineering_notes?note_date=eq.${SHIFT_DATE}&shift_type=eq.${SHIFT_TYPE}&select=id,machine_id`
  );
  const notesByMachine = new Map(existingNotes.map((r) => [r.machine_id, r]));

  for (const b of NIGHT_EXT_BREAKDOWNS) {
    const m = byName.get(b.canonical.toUpperCase());
    const brkPayload = {
      department_id: PRODUCTION_DEPT_ID,
      fleet_id: m.name,
      machine_name: m.name,
      machine_id: m.id,
      machine_type: m.machine_type || 'Other',
      date_in: SHIFT_DATE,
      time_in: TIME_IN,
      reason: b.reason,
      status: 'active',
      site_code: 'EXT',
      duration_minutes: null,
      delay_hours: 0,
      shift_type: SHIFT_TYPE,
      shared_with_departments: ['control-room', 'engineering'],
    };
    if (brkByMachine.has(m.id)) {
      await rest('PATCH', `breakdowns?id=eq.${brkByMachine.get(m.id).id}`, brkPayload);
    } else {
      await rest('POST', 'breakdowns', brkPayload);
    }

    const notePayload = {
      department_id: PRODUCTION_DEPT_ID,
      note_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      issue_type: 'mechanical',
      severity: b.sev,
      machine_id: m.id,
      description: `[${m.name}] ${b.reason}`,
      action_taken: 'Logged from 01/12/2026 Night Shift Extension Breakdown List (EXT)',
      requires_follow_up: true,
      status: 'open',
    };
    if (notesByMachine.has(m.id)) {
      await rest('PATCH', `engineering_notes?id=eq.${notesByMachine.get(m.id).id}`, notePayload);
    } else {
      await rest('POST', 'engineering_notes', notePayload);
    }
  }
  console.log(
    `✅ Synced ${NIGHT_EXT_BREAKDOWNS.length} night-shift Extension breakdowns & engineering_notes`
  );
}

main().catch((err) => {
  console.error('❌ Failed:', err.message || err);
  process.exit(1);
});
