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

import { execSync } from 'node:child_process';
// cspell:disable — data-ingestion script with personnel names
import fs from 'node:fs';
import path from 'node:path';

function loadEnv() {
  for (const rel of ['apps/portal/.env', '.env']) {
    const p = path.resolve(process.cwd(), rel);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) {
        process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
      }
    }
  }
}

loadEnv();

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;
const DB_URL = process.env.DATABASE_POOLER_URL;
const APPLY = process.argv.includes('--apply');

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_KEY');
  process.exit(1);
}

async function rest(endpoint, { method = 'GET', body } = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${endpoint}`, {
    method,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${endpoint} -> ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

const EMPTY_DAILY_LOGS = [
  'a4b5032a-9ad4-4d21-a500-4491a67c0578', // 2026-12-01 day
  'c524c995-28e3-4d7e-b1c4-48be2bb31a02', // 2026-12-02 day
  '74a73728-3fac-4dd1-8775-b3ea8c83e232', // 2026-12-06 night
];

const STALE_CRSR = ['53304207-817a-4c68-8ee3-88b262bd1e23']; // 2026-12-04 day Codepify QA

const DUP_EHL = [
  '51b844e3-aad5-4125-b96c-77bd50e308b5',
  '5354e2a7-c2aa-4bf9-8a0c-033a1c92d263',
  '662776e5-ccc3-4e83-9fe9-36e546213db3',
  '5b433af4-1835-436f-b7b5-7d72af332cc5',
  '769db127-bcfe-4ac0-ad40-6a7ce891d368',
  '6b231acb-4dcb-490d-9ea1-96a7ec3da6cb',
  'f557da72-9a3f-44f3-ab6b-257cab832748',
];

const DUP_BREAKDOWNS = [
  'c1b7fc69-9c29-44f0-b7cb-4bf5662f0536', // 2026-12-07 night DT-46
  '762cc018-8a9d-492b-84a1-4001a9651d15', // 2026-12-07 night DR-02
  '87258fc3-ac06-4d64-a3e8-af82a010af6e', // 2026-12-03 day L-17
];

const SMU_FIXES = [
  { date: '2026-12-01', shift: 'day', code: 'ADT69', body: { start_smu: 38583 } },
  { date: '2026-12-01', shift: 'day', code: 'RDT36', body: { end_smu: 25519 } },
  { date: '2026-12-01', shift: 'night', code: 'BD34', body: { end_smu: 34958 } },
  { date: '2026-12-01', shift: 'night', code: 'FB18', body: { start_smu: 35993 } },
  { date: '2026-12-02', shift: 'day', code: 'ADT46', body: { end_smu: 35998 } },
  { date: '2026-12-02', shift: 'day', code: 'RDT34', body: { end_smu: 24997 } },
  { date: '2026-12-02', shift: 'day', code: 'RDT36', body: { end_smu: 25536 } },
  { date: '2026-12-02', shift: 'night', code: 'RDT34', body: { end_smu: 25003 } },
  { date: '2026-12-03', shift: 'day', code: 'RDT36', body: { end_smu: 25553 } },
  { date: '2026-12-03', shift: 'night', code: 'FB25', body: { end_smu: 321 } },
  { date: '2026-12-04', shift: 'day', code: 'G24', body: { start_smu: 13873, end_smu: 13882 } },
  { date: '2026-12-04', shift: 'day', code: 'ADT79', body: { end_smu: 29503 } },
  { date: '2026-12-04', shift: 'day', code: 'FEL50', body: { end_smu: 8402 } },
  { date: '2026-12-04', shift: 'day', code: 'LP08', body: { end_smu: 12778.1 } },
  { date: '2026-12-05', shift: 'day', code: 'G24', body: { end_smu: 13899 } },
  { date: '2026-12-05', shift: 'day', code: 'LP08', body: { end_smu: 12778.1 } },
  { date: '2026-12-06', shift: 'day', code: 'LP08', body: { end_smu: 12778.1 } },
];

async function main() {
  console.log(`=== Dec 1-8 Backlog Remediation [${APPLY ? 'APPLY' : 'DRY-RUN'}] ===`);
  console.log(
    `Planned: ${EMPTY_DAILY_LOGS.length} empty daily_logs, ${STALE_CRSR.length} stale crsr, ${DUP_EHL.length} dup EHL, ${DUP_BREAKDOWNS.length} dup breakdowns, ${SMU_FIXES.length} SMU fixes.`
  );
  if (!APPLY) return;

  for (const id of EMPTY_DAILY_LOGS) {
    await rest(`daily_logs?id=eq.${id}`, { method: 'DELETE' });
  }
  await rest('daily_logs?id=eq.8d23bab1-1a6b-4567-a5fc-5f407735211d', {
    method: 'PATCH',
    body: {
      notes:
        'Production Report 06/12/2026 Night Shift C (17:45-06:00). Source report 6ce79ffb-c7ad-4a97-a383-b206523ee38c.',
    },
  });
  console.log('1. Cleaned 3 empty daily_logs + normalized 2026-12-06 night notes');

  for (const id of STALE_CRSR) {
    await rest(`control_room_shift_reports?id=eq.${id}`, { method: 'DELETE' });
  }
  console.log('2. Deleted 1 stale QA control_room_shift_reports row');

  for (const id of DUP_EHL) {
    await rest(`excavator_haul_logs?id=eq.${id}`, { method: 'DELETE' });
  }
  console.log('3. Deleted 7 duplicate excavator_haul_logs rows');

  for (const id of DUP_BREAKDOWNS) {
    await rest(`breakdowns?id=eq.${id}`, { method: 'DELETE' });
  }
  console.log('4. Deleted 3 duplicate breakdowns rows');

  for (const fix of SMU_FIXES) {
    await rest(
      `machine_operations?shift_date=eq.${fix.date}&shift_type=eq.${fix.shift}&source_machine_code=eq.${encodeURIComponent(fix.code)}`,
      { method: 'PATCH', body: fix.body }
    );
  }
  console.log(`5. Patched ${SMU_FIXES.length} SMU digit typos in machine_operations`);

  if (DB_URL) {
    execSync(`psql "${DB_URL}" -c "SELECT public.refresh_production_summary();"`, {
      stdio: 'inherit',
    });
    console.log('6. Refreshed public.view_production_summary');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
