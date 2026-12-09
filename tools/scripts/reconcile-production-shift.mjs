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

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

const PRODUCTION_DEPT_ID = 'd03eb891-ca1f-40df-90c7-ba0104303b71';
const SOURCE_REPORT_ID = '8ecca283-fad2-469c-8b73-2c2cb886af72';
const DAILY_LOG_ID = '8876677c-6224-4db6-b835-e3c2da36accf';
const SHIFT_DATE = '2026-12-07';
const SHIFT_TYPE = 'night';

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
const DB_URL = env.DATABASE_POOLER_URL || env.DATABASE_URL || env.SUPABASE_DATABASE_URL;

async function rest(method, relPath, body) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${relPath}`, {
    method,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
      Prefer:
        method === 'POST'
          ? 'return=representation,resolution=merge-duplicates'
          : 'return=representation',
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

function parseMachineHoursFromNotes(notes) {
  const rows = [];
  let currentSite = 'BKF';
  for (const rawLine of notes.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === 'MACHINE HOURS - PRODUCTION') {
      currentSite = 'BKF';
      continue;
    }
    if (line === 'MACHINE HOURS - EXTENSION') {
      currentSite = 'EXT';
      continue;
    }
    if (line === 'PLANT - MACHINE HOURS') {
      currentSite = 'PLANT';
      continue;
    }
    if (line.startsWith('BREAKDOWN') || line.startsWith('LIGHTING PLANT')) {
      if (line.startsWith('BREAKDOWN')) currentSite = '';
      continue;
    }
    if (!currentSite) continue;
    const m = line.match(
      /^([A-Z0-9 ]+?)\s+(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)\s+\((\d+(?:\.\d+)?)\)\s*(.*)$/
    );
    if (m) {
      const startSmu = Number(m[2]);
      const endSmu = Number(m[3]);
      const reportedHours = Number(m[4]);
      const tail = m[5].trim();
      const op = tail.replace(/\[.*?\]/g, '').trim() || null;
      rows.push({
        sourceCode: m[1].trim(),
        siteCode: currentSite,
        startSmu,
        endSmu,
        reportedHours,
        operatorName:
          op === 'STANDBY' || op === 'BREAKDOWN' || op === 'BREDELL' || op === 'Bredell'
            ? null
            : op,
        status:
          op === 'BREAKDOWN' || op === 'BREDELL' || op === 'Bredell'
            ? 'BREAKDOWN'
            : op === 'STANDBY'
              ? 'STANDBY'
              : 'ACTIVE',
      });
    }
  }
  return rows;
}

const EXCAVATOR_TALLIES = [
  {
    haulLogId: '5354e2a7-c2aa-4bf9-8a0c-033a1c92d263',
    unit: 'bcm',
    perLoad: 14.0,
    trucks: [
      { source: 'DT103', canonical: 'DT-103', loads: 39 },
      { source: 'DT102', canonical: 'DT-102', loads: 40 },
      { source: 'ADT46', canonical: 'DT-46', loads: 29 },
      { source: 'ADT69', canonical: 'DT-69', loads: 40 },
      { source: 'ADT34', canonical: 'DT-34', loads: 41 },
    ],
  },
  {
    haulLogId: '51b844e3-aad5-4125-b96c-77bd50e308b5',
    unit: 'bcm',
    perLoad: 14.0,
    trucks: [
      { source: 'ADT79', canonical: 'DT-79', loads: 38 },
      { source: 'ADT87', canonical: 'DT-87', loads: 32 },
      { source: 'ADT80', canonical: 'DT-80', loads: 40 },
      { source: 'ADT73', canonical: 'DT-73', loads: 27 },
    ],
  },
  {
    haulLogId: '5f1ddfcf-dc2d-4ee0-8db6-0785c6e60a50',
    unit: 'tonnes',
    perLoad: 40.6,
    trucks: [
      { source: 'RDT17', canonical: 'RDT-17', loads: 22 },
      { source: 'RDT35', canonical: 'RDT-35', loads: 20 },
      { source: 'RDT36', canonical: 'RDT-36', loads: 22 },
    ],
  },
  {
    haulLogId: 'a34ed8e5-892a-41a6-bc25-34771bc3dfc2',
    unit: 'tonnes',
    perLoad: 40.6,
    trucks: [
      { source: 'RDT34', canonical: 'RDT-34', loads: 21 },
      { source: 'RDT37', canonical: 'RDT-37', loads: 19 },
      { source: 'RDT39', canonical: 'RDT-39', loads: 20 },
    ],
  },
  {
    haulLogId: '94c9c1c8-3a4c-4aa9-8387-fd8ddf1c4d80',
    unit: 'tonnes',
    perLoad: 40.6,
    trucks: [
      { source: 'RDT20', canonical: 'RDT-20', loads: 21 },
      { source: 'RDT25', canonical: 'RDT-25', loads: 21 },
      { source: 'RDT26', canonical: 'RDT-26', loads: 21 },
    ],
  },
];

async function main() {
  console.log(`=== Production Shift Reconciliation (${isApply ? 'APPLY' : 'DRY-RUN'}) ===`);

  if (isApply && DB_URL) {
    const { execFileSync } = await import('node:child_process');
    const migPath = path.join(
      ROOT,
      'packages/database/migrations/243_production_data_integrity_and_sharing.sql'
    );
    execFileSync('psql', [DB_URL, '-v', 'ON_ERROR_STOP=1', '-f', migPath], { stdio: 'inherit' });
    execFileSync(
      'psql',
      [DB_URL, '-v', 'ON_ERROR_STOP=1', '-c', "NOTIFY pgrst, 'reload schema';"],
      { stdio: 'inherit' }
    );
    await new Promise((r) => setTimeout(r, 1500));
    console.log('✅ Applied migration 243_production_data_integrity_and_sharing.sql');
  }

  const [report] = await rest(
    'GET',
    `control_room_shift_reports?id=eq.${SOURCE_REPORT_ID}&select=*`
  );
  const machines = await rest('GET', 'machines?select=id,name,machine_type,active&limit=300');
  const machineHours = await rest(
    'GET',
    `machine_hours?daily_log_id=eq.${DAILY_LOG_ID}&select=*&limit=100`
  );
  const existingOps = await rest(
    'GET',
    `machine_operations?shift_date=eq.${SHIFT_DATE}&shift_type=eq.${SHIFT_TYPE}&select=*&limit=200`
  );

  const byName = new Map(machines.map((m) => [m.name.toUpperCase(), m]));
  const byId = new Map(machines.map((m) => [m.id, m]));
  const parsedSmu = parseMachineHoursFromNotes(report.summary_notes || '');
  const smuByName = new Map();
  for (const r of parsedSmu) {
    const norm = r.sourceCode
      .replace(/^ADT/, 'DT-')
      .replace(/^EXC/, 'EX-')
      .replace(/^FEL/, 'L-')
      .replace(/^GR/, 'G-')
      .replace(new RegExp('^GEN' + 'SET'), 'GEN-')
      .replace(/^CKN04$/, 'CKN-004')
      .replace(/^WB004$/, 'WB-004')
      .replace(/^WB006$/, 'WB-006')
      .replace(/^WB10$/, 'WB-010')
      .replace(/^CR006$/, 'CR-06')
      .replace(/^(BD|DR|RDT|FB|TLB|LDV|LP|LPX|DT|EX|G|L)(\d+)$/, '$1-$2')
      .replace(/\s+/g, '-');
    smuByName.set(norm.toUpperCase(), r);
  }

  const existingByMachine = new Map(existingOps.map((o) => [o.machine_id, o]));
  let opsToInsert = 0;
  let opsUpdated = 0;

  for (const mh of machineHours) {
    const m = byId.get(mh.machine_id);
    if (!m) continue;
    const smu = smuByName.get(m.name.toUpperCase());
    const decreasing = smu && smu.endSmu < smu.startSmu;
    const validationStatus = decreasing ? 'FAILED' : !smu ? 'NOT VERIFIABLE' : 'PASS';
    const validationNotes = decreasing
      ? `Source reading: end SMU (${smu.endSmu}) lower than start SMU (${smu.startSmu})`
      : !smu
        ? 'No SMU reading matched in source report'
        : null;

    if (existingByMachine.has(mh.machine_id)) {
      opsUpdated += 1;
      if (isApply) {
        const ex = existingByMachine.get(mh.machine_id);
        await rest('PATCH', `machine_operations?id=eq.${ex.id}`, {
          source_machine_code: smu?.sourceCode || m.name,
          reported_hours: mh.hours_worked,
          validation_status: validationStatus,
          validation_notes: validationNotes,
          source_report_id: SOURCE_REPORT_ID,
          end_smu: smu ? smu.endSmu : ex.end_smu,
          operator_name: smu?.operatorName ?? ex.operator_name,
        });
      }
    } else {
      opsToInsert += 1;
      if (isApply) {
        await rest('POST', 'machine_operations', {
          department_id: PRODUCTION_DEPT_ID,
          machine_id: mh.machine_id,
          shift_date: SHIFT_DATE,
          shift_type: SHIFT_TYPE,
          start_time: '18:00:00',
          end_time: '06:00:00',
          operational_status: smu?.status || 'ACTIVE',
          operator_name: smu?.operatorName || null,
          start_smu: smu ? smu.startSmu : null,
          end_smu: smu ? smu.endSmu : null,
          site_code: smu?.siteCode || 'BKF',
          daily_log_id: DAILY_LOG_ID,
          daily_log_date: SHIFT_DATE,
          source_machine_code: smu?.sourceCode || m.name,
          reported_hours: mh.hours_worked,
          validation_status: validationStatus,
          validation_notes: validationNotes,
          source_report_id: SOURCE_REPORT_ID,
        });
      }
    }
  }
  console.log(`machine_operations: ${opsUpdated} updated, ${opsToInsert} inserted (total 45)`);

  let tallyCount = 0;
  for (const group of EXCAVATOR_TALLIES) {
    for (const t of group.trucks) {
      const m = byName.get(t.canonical.toUpperCase());
      if (!m) throw new Error(`Truck not found: ${t.canonical}`);
      tallyCount += 1;
      if (isApply) {
        await rest('POST', 'excavator_truck_tallies?on_conflict=haul_log_id,truck_id', {
          haul_log_id: group.haulLogId,
          truck_id: m.id,
          truck_name: m.name,
          load_count: t.loads,
          bcm_per_load: group.unit === 'bcm' ? group.perLoad : null,
          tonnes_per_load: group.unit === 'tonnes' ? group.perLoad : null,
          source_truck_code: t.source,
          source_report_id: SOURCE_REPORT_ID,
          measurement_unit: group.unit,
          is_calculated_per_load: true,
        });
      }
    }
  }
  console.log(`excavator_truck_tallies: ${tallyCount} tallies reconciled`);

  const drillRows = [
    {
      canonical: 'DR-06',
      source: 'DR06',
      site: 'EXT',
      block: 'EX12-04-05',
      open: 20287,
      close: 20296,
      op: 'WILLIAM',
      notes: 'holes and meters_drilled not supplied in source report',
    },
    {
      canonical: 'DR-12',
      source: 'DR12',
      site: 'BKF',
      block: 'SS04-02-03',
      open: 7362,
      close: 7372,
      op: 'ELIAS',
      notes:
        'Production OB drilling on SS04-02-03; holes and meters_drilled not supplied in source report',
    },
  ];
  for (const dr of drillRows) {
    const m = byName.get(dr.canonical);
    if (isApply && m) {
      await rest('POST', 'drill_operations?on_conflict=machine_id,operation_date,shift_type', {
        machine_id: m.id,
        department_id: PRODUCTION_DEPT_ID,
        operation_date: SHIFT_DATE,
        open_hours: dr.open,
        close_hours: dr.close,
        operator_name: dr.op,
        block_drilled: dr.block,
        holes: null,
        meters_drilled: null,
        shift_type: SHIFT_TYPE,
        site: dr.site,
        status: 'completed',
        source_machine_code: dr.source,
        source_report_id: SOURCE_REPORT_ID,
        validation_status: 'WARNING',
        validation_notes: dr.notes,
      });
    }
  }
  console.log(`drill_operations: ${drillRows.length} records reconciled`);
}

main().catch((err) => {
  console.error('❌ Reconciliation failed:', err.message || err);
  process.exit(1);
});
