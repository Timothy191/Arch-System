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

// cspell:disable — data-ingestion script with personnel names and table shorthand
import { execSync } from 'node:child_process';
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

const PRODUCTION_DEPT_ID = 'd03eb891-ca1f-40df-90c7-ba0104303b71';
const _DRILLING_DEPT_ID = '2a8151c6-4d4f-4e2b-b8a8-ba765eb342d9';
const SITES = {
  BKF: 'c7da20ef-39d7-4a32-a239-04bca0030172',
  EXT: 'c7bfe7a7-6917-45cc-a1d1-37bc5b6cb9de',
  PLANT: '1f554529-bd29-4d6f-9c0a-3901e06910ac',
};

async function rest(endpoint, { method = 'GET', body, prefer } = {}) {
  const headers = {
    apikey: SERVICE_KEY,
    Authorization: `Bearer ${SERVICE_KEY}`,
    'Content-Type': 'application/json',
  };
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${endpoint} -> ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

const NEW_MACHINES = [
  {
    department_id: PRODUCTION_DEPT_ID,
    name: 'TLB-12',
    machine_type: 'Other',
    serial_number: 'Tractor Loader Backhoe (TLB-12)',
    active: true,
    site_id: SITES.PLANT,
    machine_type_id: '14c6ffe4-b04e-4ec6-96bd-4cf24c9587fb',
    manufacturer: 'Caterpillar',
    starting_smr: 253,
    report_exempt: false,
    image_url: '/images/fleet/caterpillar-loader.webp',
  },
  {
    department_id: PRODUCTION_DEPT_ID,
    name: 'LDV-60',
    machine_type: 'Other',
    serial_number: 'Light Delivery Vehicle (LDV-60)',
    active: true,
    site_id: SITES.BKF,
    machine_type_id: '14c6ffe4-b04e-4ec6-96bd-4cf24c9587fb',
    manufacturer: 'Toyota',
    starting_smr: 0,
    report_exempt: false,
    image_url: '/images/fleet/service-bowser.webp',
  },
  {
    department_id: PRODUCTION_DEPT_ID,
    name: 'LP-12',
    machine_type: 'Other',
    serial_number: 'Lighting Plant (LP-12)',
    active: true,
    site_id: SITES.PLANT,
    machine_type_id: '14c6ffe4-b04e-4ec6-96bd-4cf24c9587fb',
    manufacturer: 'Heavy Fleet',
    starting_smr: 5595.6,
    report_exempt: false,
    image_url: '/images/fleet/service-bowser.webp',
  },
];

const LP12_SHIFTS = [
  { date: '2026-12-01', shift: 'night', start: 5595.6, end: 5604.2, hrs: 8.6, status: 'ACTIVE' },
  { date: '2026-12-02', shift: 'night', start: 5604.2, end: 5604.2, hrs: 0, status: 'STANDBY' },
  { date: '2026-12-03', shift: 'night', start: 5615.8, end: 5625.0, hrs: 9.2, status: 'ACTIVE' },
  { date: '2026-12-07', shift: 'day', start: 5615.8, end: 5625.0, hrs: 9.2, status: 'ACTIVE' },
  { date: '2026-12-08', shift: 'day', start: 5615.8, end: 5625.0, hrs: 9.2, status: 'ACTIVE' },
];

const TLB12_SHIFTS = [
  { date: '2026-12-01', shift: 'night' },
  { date: '2026-12-02', shift: 'night' },
  { date: '2026-12-03', shift: 'night' },
  { date: '2026-12-05', shift: 'day' },
  { date: '2026-12-06', shift: 'day' },
  { date: '2026-12-07', shift: 'night' },
  { date: '2026-12-08', shift: 'night' },
];

async function main() {
  console.log(`=== Dec 1-8 Audit Resolutions [${APPLY ? 'APPLY' : 'DRY-RUN'}] ===`);
  if (!APPLY) {
    console.log(
      'Dry-run: 3 machines, LDV-60 breakdown, 5 LP-12 + 7 TLB-12 shifts, 05/12 Drilling EOS, 2 SMU fixes, EXC21 10190.6t, EXC39 RDT-20/25/26.'
    );
    return;
  }

  // 1. Register 3 machines
  const machineByName = new Map();
  const existingMachines = await rest('machines?select=id,name');
  for (const m of existingMachines) machineByName.set(m.name, m.id);

  for (const nm of NEW_MACHINES) {
    if (!machineByName.has(nm.name)) {
      const [created] = await rest('machines', {
        method: 'POST',
        body: nm,
        prefer: 'return=representation',
      });
      machineByName.set(nm.name, created.id);
      console.log(`1. Registered machine ${nm.name}: ${created.id}`);
    } else {
      console.log(`1. Machine ${nm.name} already exists: ${machineByName.get(nm.name)}`);
    }
  }

  const ldv60Id = machineByName.get('LDV-60');
  const lp12Id = machineByName.get('LP-12');
  const tlb12Id = machineByName.get('TLB-12');

  // 2a. LDV-60 breakdown on 2026-12-08 day
  const existingLdvBd = await rest(
    `breakdowns?machine_id=eq.${ldv60Id}&date_in=eq.2026-12-08&shift_type=eq.day&select=id`
  );
  if (existingLdvBd.length === 0) {
    await rest('breakdowns', {
      method: 'POST',
      body: {
        department_id: PRODUCTION_DEPT_ID,
        machine_id: ldv60Id,
        fleet_id: 'LDV-60',
        machine_name: 'LDV-60',
        machine_type: 'Other',
        site_code: 'BKF',
        date_in: '2026-12-08',
        time_in: '06:45:00',
        shift_type: 'day',
        duration_minutes: 720,
        delay_hours: 12,
        reason: '12HRS REAR AXLE SIDE SHAFTS AND CLUTCH CABLE TO INSTALL',
        shared_with_departments: ['control-room', 'engineering'],
      },
    });
  }
  console.log('2a. LDV-60 breakdown synced for 2026-12-08 day');

  // Helper to get daily_log & crsr
  const dlogs = await rest(
    'daily_logs?log_date=gte.2026-12-01&log_date=lte.2026-12-08&select=id,log_date,shift'
  );
  const dlMap = new Map(dlogs.map((d) => [`${d.log_date}|${d.shift}`, d.id]));
  const crsrList = await rest(
    'control_room_shift_reports?report_date=gte.2026-12-01&report_date=lte.2026-12-08&select=id,report_date,shift_type'
  );
  const crMap = new Map(crsrList.map((c) => [`${c.report_date}|${c.shift_type}`, c.id]));

  async function upsertMachineShift(machineId, code, siteId, siteCode, row) {
    const dlId = dlMap.get(`${row.date}|${row.shift}`);
    const crId = crMap.get(`${row.date}|${row.shift}`);
    const exMh = await rest(
      `machine_hours?daily_log_id=eq.${dlId}&machine_id=eq.${machineId}&select=id`
    );
    if (exMh.length === 0) {
      await rest('machine_hours', {
        method: 'POST',
        body: {
          daily_log_id: dlId,
          daily_log_date: row.date,
          machine_id: machineId,
          hours_worked: row.hrs,
        },
      });
    } else {
      await rest(`machine_hours?id=eq.${exMh[0].id}`, {
        method: 'PATCH',
        body: { hours_worked: row.hrs },
      });
    }
    const exMop = await rest(
      `machine_operations?shift_date=eq.${row.date}&shift_type=eq.${row.shift}&machine_id=eq.${machineId}&select=id`
    );
    const mopPayload = {
      department_id: PRODUCTION_DEPT_ID,
      machine_id: machineId,
      site_id: siteId,
      site_code: siteCode,
      shift_date: row.date,
      shift_type: row.shift,
      start_time: row.shift === 'day' ? '06:00:00' : '18:00:00',
      end_time: row.shift === 'day' ? '18:00:00' : '06:00:00',
      operational_status: row.status,
      start_smu: row.start,
      end_smu: row.end,
      reported_hours: row.hrs,
      source_machine_code: code,
      daily_log_id: dlId,
      daily_log_date: row.date,
      source_report_id: crId,
      validation_status: 'PASS',
    };
    if (exMop.length === 0) {
      await rest('machine_operations', { method: 'POST', body: mopPayload });
    } else {
      await rest(`machine_operations?id=eq.${exMop[0].id}`, { method: 'PATCH', body: mopPayload });
    }
  }

  for (const r of LP12_SHIFTS) await upsertMachineShift(lp12Id, 'LP12', SITES.PLANT, 'PLANT', r);
  for (const r of TLB12_SHIFTS)
    await upsertMachineShift(tlb12Id, 'TLB12', SITES.PLANT, 'PLANT', {
      ...r,
      start: 253,
      end: 253,
      hrs: 0,
      status: 'STANDBY',
    });
  console.log(
    `2b. Backfilled LP-12 (${LP12_SHIFTS.length} shifts) & TLB-12 (${TLB12_SHIFTS.length} shifts)`
  );

  // 3. Backfill 2026-12-05 day drill_operations
  const drills05 = await rest(
    'drill_operations?operation_date=eq.2026-12-05&shift_type=eq.day&select=id,machine_id'
  );
  const dr02Id = machineByName.get('DR-02');
  const dr06Id = machineByName.get('DR-06');
  const dr07Id = machineByName.get('DR-07');
  const dr12Id = machineByName.get('DR-12');
  for (const d of drills05) {
    if (d.machine_id === dr02Id) {
      await rest(`drill_operations?id=eq.${d.id}`, {
        method: 'PATCH',
        body: {
          holes: 17,
          meters_drilled: 192.2,
          notes: '2# & overburden (05/12 Day Shift A EOS)',
        },
      });
    } else if (d.machine_id === dr06Id) {
      await rest(`drill_operations?id=eq.${d.id}`, {
        method: 'PATCH',
        body: { holes: 30, meters_drilled: 262.3, notes: '2# overburden (05/12 Day Shift A EOS)' },
      });
    } else if (d.machine_id === dr07Id) {
      await rest(`drill_operations?id=eq.${d.id}`, {
        method: 'PATCH',
        body: { notes: 'Waiting for final drives from head office' },
      });
    } else if (d.machine_id === dr12Id) {
      await rest(`drill_operations?id=eq.${d.id}`, {
        method: 'PATCH',
        body: { notes: 'Waiting for spares' },
      });
    }
  }
  console.log('3. Backfilled 2026-12-05 day Drilling EOS (DR-02 17h/192.2m, DR-06 30h/262.3m)');

  // 4a. Fix 2 remaining SMU typos on 2026-12-05 day
  await rest('machine_operations?id=eq.8f505b87-28c5-4ae1-bd6d-515773e18a25', {
    method: 'PATCH',
    body: { start_smu: 41581 },
  });
  await rest('machine_operations?id=eq.b8b95291-8611-49b4-9684-af105cb2d70b', {
    method: 'PATCH',
    body: { end_smu: 22903 },
  });

  // 4b. Fix 2026-12-06 day production_logs coal_tonnes -> 10190.6
  const dl06Day = dlMap.get('2026-12-06|day');
  await rest(`production_logs?daily_log_id=eq.${dl06Day}`, {
    method: 'PATCH',
    body: { coal_tonnes: 10190.6 },
  });

  // 4c. Fix 2026-12-07 day EXC39 tallies/assignments RDT-17/37/39 -> RDT-20/25/26
  const exc39Id = machineByName.get('EX-39');
  const rdtMap = [
    {
      oldId: machineByName.get('RDT-17'),
      newId: machineByName.get('RDT-20'),
      newCode: 'RDT-20',
      src: 'RDT20',
    },
    {
      oldId: machineByName.get('RDT-37'),
      newId: machineByName.get('RDT-25'),
      newCode: 'RDT-25',
      src: 'RDT25',
    },
    {
      oldId: machineByName.get('RDT-39'),
      newId: machineByName.get('RDT-26'),
      newCode: 'RDT-26',
      src: 'RDT26',
    },
  ];
  const [ehl39] = await rest(
    `excavator_haul_logs?shift_date=eq.2026-12-07&shift_type=eq.day&excavator_id=eq.${exc39Id}&select=id`
  );
  if (ehl39) {
    for (const m of rdtMap) {
      await rest(`excavator_truck_tallies?haul_log_id=eq.${ehl39.id}&truck_id=eq.${m.oldId}`, {
        method: 'PATCH',
        body: { truck_id: m.newId, source_truck_code: m.src },
      });
    }
  }
  const [act39] = await rest(
    `excavator_activity?activity_date=eq.2026-12-07&shift_type=eq.day&machine_id=eq.${exc39Id}&select=id`
  );
  if (act39) {
    for (const m of rdtMap) {
      await rest(
        `excavator_dumper_assignments?excavator_activity_id=eq.${act39.id}&dumper_machine_id=eq.${m.oldId}`,
        {
          method: 'PATCH',
          body: { dumper_machine_id: m.newId },
        }
      );
    }
  }
  console.log(
    '4. Fixed 2 SMU typos, 2026-12-06 day coal_tonnes (10190.6t), and 2026-12-07 day EXC39 RDT-20/25/26'
  );

  if (DB_URL) {
    execSync(`psql "${DB_URL}" -c "SELECT public.refresh_production_summary();"`, {
      stdio: 'inherit',
    });
    console.log('5. Refreshed public.view_production_summary');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
