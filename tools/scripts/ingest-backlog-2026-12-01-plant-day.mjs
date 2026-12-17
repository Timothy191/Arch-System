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
 * Idempotent backlog ingestion for Brakfontein Wash Plant — 2026-12-01 Day Shift.
 *
 * Usage:
 *   node tools/scripts/ingest-backlog-2026-12-01-plant-day.mjs          # dry-run
 *   node tools/scripts/ingest-backlog-2026-12-01-plant-day.mjs --apply  # apply to Supabase
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

const OPERATION_DATE = '2026-12-01';
const SHIFT_TYPE = 'day';
const MODULE_ID = 'DMS-MOD-1';
const OPERATOR_NAME = 'THOKOZANI';
const PLANT_DEPARTMENT_NAME = 'plant-processing';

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

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('❌ Missing SUPABASE_URL or SUPABASE_SERVICE_KEY in .env');
  process.exit(1);
}

async function rest(method, relPath, body, preferExtra) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${relPath}`, {
    method,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
      Prefer:
        preferExtra ||
        (method === 'POST'
          ? 'return=representation,resolution=merge-duplicates'
          : 'return=representation'),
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

function calculateRowYield(romFeedTonnes, cleanCoalTonnes) {
  if (romFeedTonnes <= 0) return 0;
  return Number(Math.min(100, Math.max(0, (cleanCoalTonnes / romFeedTonnes) * 100)).toFixed(1));
}

const HOURLY_REPORTS = [
  {
    rowNumber: 1,
    hourSlot: '05:00 - 06:00',
    seamSource: '2#Upper',
    romFeedTonnes: 103,
    plantFeedTonnes: 103,
    cycloneFeedTonnes: 115,
    newProductScaleTonnes: 49,
    cleanCoalTonnes: 49,
    discardTonnes: 54,
    yieldPct: calculateRowYield(103, 49),
    productAshPct: 19.6,
    cycloneRd: 1.54,
    moisturePct: 0,
    runMinutes: 60,
    magnetiteStockBags: 221,
    magnetiteUsedBags: 0,
    thickenerDensity: 1.12,
    incomingDensity: 1.02,
    reportStatus: 'UPDATED – 06:00',
    sourceReportedYieldPct: 0,
    sourceReportedShiftYieldPct: 4.9,
    notes:
      'Brakfontein Wash Plant 06:00 report (Reporter: THOKOZANI, Source: 2#UPPER, Status: UPDATED – 06:00). ' +
      'Running: 1:00h, Delay: 0:00 (No recorded delay). ' +
      'Magnetite Stock: 221 bags (0 used). Thickener RD: 1.12, Incoming RD: 1.02. ' +
      'Source anomalies: reported yield 0% / shift 4,9% vs calculated 47.6% (49/103t); ' +
      'cyclone RD unit typo "1.54%" normalized to 1.54 g/cm³; Cyclone Feed 115t > Plant Feed 103t.',
  },
  {
    rowNumber: 2,
    hourSlot: '06:00 - 07:00',
    seamSource: '2#Upper',
    romFeedTonnes: 115,
    plantFeedTonnes: 115,
    cycloneFeedTonnes: 127,
    newProductScaleTonnes: 64,
    cleanCoalTonnes: 64,
    discardTonnes: 51,
    yieldPct: calculateRowYield(115, 64),
    productAshPct: 19.6,
    cycloneRd: 1.52,
    moisturePct: 0,
    runMinutes: 58,
    magnetiteStockBags: 221,
    magnetiteUsedBags: 0,
    thickenerDensity: 1.14,
    incomingDensity: 1.02,
    reportStatus: 'UPDATED – 07:00',
    sourceReportedYieldPct: 6.1,
    sourceReportedShiftYieldPct: 5.5,
    notes:
      'Brakfontein Wash Plant 07:00 report (Reporter: THOKOZANI, Source: 2#UPPER, Status: UPDATED – 07:00). ' +
      'Running: 1:58h cumulative (58 min), Delay: 0:02 (06:56–06:58 Desliming screen – Trips | Processing: Tripped with E-stop). ' +
      'Magnetite Stock: 221 bags (0 used). Thickener RD: 1.14, Incoming RD: 1.02. ' +
      'Source anomalies: reported yield 6,1% / shift 5,5% vs calculated 55.7% (64/115t) / shift 51.83% (113/218t); ' +
      'cyclone RD unit typo "1.52%" normalized to 1.52 g/cm³; Cyclone Feed 127t > Plant Feed 115t.',
  },
];

const PLANT_DELAYS = [
  {
    delay_date: OPERATION_DATE,
    shift: SHIFT_TYPE,
    circuit: 'Desliming Screen',
    category: 'Electrical & PLC',
    impact_type: 'Full Plant Stoppage',
    start_time: '06:56',
    end_time: '06:58',
    duration_minutes: 2,
    reason: 'Desliming screen – Trips | Processing: Tripped with E-stop',
    corrective_action: 'Reset E-stop and resumed plant feed at 06:58',
    logged_by: OPERATOR_NAME,
    status: 'Resolved',
  },
];

async function main() {
  console.log(
    `=== Brakfontein Wash Plant Backlog Ingestion ${OPERATION_DATE} (${SHIFT_TYPE.toUpperCase()} / ${MODULE_ID}) [${isApply ? 'APPLY' : 'DRY-RUN'}] ===`
  );

  const depts = await rest(
    'GET',
    `departments?name=eq.${encodeURIComponent(PLANT_DEPARTMENT_NAME)}&select=id,name,display_name`
  );
  if (!Array.isArray(depts) || depts.length === 0) {
    throw new Error(`Department "${PLANT_DEPARTMENT_NAME}" not found in public.departments`);
  }
  const departmentId = depts[0].id;
  console.log(`Department: ${depts[0].display_name} (${departmentId})`);

  if (!isApply) {
    const previewRom = HOURLY_REPORTS.reduce((s, r) => s + r.romFeedTonnes, 0);
    const previewClean = HOURLY_REPORTS.reduce((s, r) => s + r.cleanCoalTonnes, 0);
    const previewDiscard = HOURLY_REPORTS.reduce((s, r) => s + r.discardTonnes, 0);
    const previewYield =
      previewRom > 0 ? Number(((previewClean / previewRom) * 100).toFixed(2)) : 0;
    console.log(
      `Dry-run summary: ${HOURLY_REPORTS.length} hour row(s), ROM=${previewRom}t, Clean=${previewClean}t, Discard=${previewDiscard}t, AvgYield=${previewYield}%, Delays=${PLANT_DELAYS.length}. Pass --apply to execute.`
    );
    return;
  }

  // 1. Merge incoming hourly rows with any existing rows for (operation_date, shift, module_id)
  const existingSheets = await rest(
    'GET',
    `plant_hourly_logs?operation_date=eq.${OPERATION_DATE}&shift=eq.${SHIFT_TYPE}&module_id=eq.${encodeURIComponent(MODULE_ID)}&select=id,rows`
  );
  const existingRows =
    Array.isArray(existingSheets) &&
    existingSheets.length > 0 &&
    Array.isArray(existingSheets[0].rows)
      ? existingSheets[0].rows
      : [];

  const mergedBySlot = new Map(existingRows.map((r) => [r.hourSlot, r]));
  for (const row of HOURLY_REPORTS) {
    mergedBySlot.set(row.hourSlot, row);
  }
  const mergedRows = Array.from(mergedBySlot.values()).sort(
    (a, b) => (a.rowNumber ?? 0) - (b.rowNumber ?? 0)
  );

  const totalRom = mergedRows.reduce((s, r) => s + (Number(r.romFeedTonnes) || 0), 0);
  const totalCleanCoal = mergedRows.reduce((s, r) => s + (Number(r.cleanCoalTonnes) || 0), 0);
  const totalDiscard = mergedRows.reduce((s, r) => s + (Number(r.discardTonnes) || 0), 0);
  const avgYield = totalRom > 0 ? Number(((totalCleanCoal / totalRom) * 100).toFixed(2)) : 0;

  const [hourlyLog] = await rest(
    'POST',
    'plant_hourly_logs?on_conflict=operation_date,shift,module_id',
    {
      department_id: departmentId,
      operation_date: OPERATION_DATE,
      shift: SHIFT_TYPE,
      module_id: MODULE_ID,
      operator_name: OPERATOR_NAME,
      rows: mergedRows,
      total_rom_tonnes: totalRom,
      total_clean_coal_tonnes: totalCleanCoal,
      total_discard_tonnes: totalDiscard,
      avg_yield_pct: avgYield,
      updated_at: new Date().toISOString(),
    }
  );
  console.log(
    `1. plant_hourly_logs: ${hourlyLog.id} (${mergedRows.length} row(s), ROM=${totalRom}t, Clean=${totalCleanCoal}t, Discard=${totalDiscard}t, Yield=${avgYield}%)`
  );

  // 2. Upsert daily_logs
  const [dailyLog] = await rest('POST', 'daily_logs?on_conflict=department_id,log_date,shift', {
    department_id: departmentId,
    log_date: OPERATION_DATE,
    shift: SHIFT_TYPE,
    sync_status: 'synced',
    notes: `Brakfontein Wash Plant ${OPERATION_DATE} Day Shift (${MODULE_ID}): ROM ${totalRom}t, Product ${totalCleanCoal}t, Discard ${totalDiscard}t (${avgYield}% yield). Reporter: ${OPERATOR_NAME}.`,
  });
  console.log(`2. daily_logs: ${dailyLog.id}`);

  // 3. Sync production_logs
  const existingProd = await rest(
    'GET',
    `production_logs?daily_log_id=eq.${dailyLog.id}&select=id`
  );
  let prodLog;
  if (Array.isArray(existingProd) && existingProd.length > 0) {
    [prodLog] = await rest('PATCH', `production_logs?id=eq.${existingProd[0].id}`, {
      daily_log_date: OPERATION_DATE,
      coal_tonnes: totalCleanCoal,
      waste_tonnes: totalDiscard,
    });
  } else {
    [prodLog] = await rest('POST', 'production_logs', {
      daily_log_id: dailyLog.id,
      daily_log_date: OPERATION_DATE,
      coal_tonnes: totalCleanCoal,
      waste_tonnes: totalDiscard,
    });
  }
  console.log(
    `3. production_logs: ${prodLog.id} (coal_tonnes=${totalCleanCoal}, waste_tonnes=${totalDiscard})`
  );

  // 4. Sync plant_delays idempotently by (start_time, circuit)
  const existingDelays = await rest(
    'GET',
    `plant_delays?department_id=eq.${departmentId}&delay_date=eq.${OPERATION_DATE}&shift=eq.${SHIFT_TYPE}&select=id,start_time,circuit`
  );
  const delayByKey = new Map(
    (Array.isArray(existingDelays) ? existingDelays : []).map((d) => [
      `${d.start_time}|${d.circuit}`,
      d.id,
    ])
  );
  for (const d of PLANT_DELAYS) {
    const key = `${d.start_time}|${d.circuit}`;
    const payload = { department_id: departmentId, ...d, updated_at: new Date().toISOString() };
    const existingId = delayByKey.get(key);
    if (existingId) {
      const [updated] = await rest('PATCH', `plant_delays?id=eq.${existingId}`, payload);
      console.log(
        `4. plant_delays: ${updated.id} (updated ${d.start_time}–${d.end_time}, ${d.duration_minutes}m, ${d.circuit})`
      );
    } else {
      const [inserted] = await rest('POST', 'plant_delays', payload);
      console.log(
        `4. plant_delays: ${inserted.id} (inserted ${d.start_time}–${d.end_time}, ${d.duration_minutes}m, ${d.circuit})`
      );
    }
  }
}

main().catch((err) => {
  console.error('❌ Ingestion failed:', err);
  process.exit(1);
});
