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
 * Idempotent backlog ingestion for 2026-12-03 Night Shift (Shift B, 18:45-05:45)
 * Production Report + Drilling End-of-Shift Report.
 *
 * Usage:
 *   node tools/scripts/ingest-backlog-2026-12-03-night.mjs          # dry-run
 *   node tools/scripts/ingest-backlog-2026-12-03-night.mjs --apply  # apply + refresh_production_summary()
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

const PRODUCTION_DEPT_ID = 'd03eb891-ca1f-40df-90c7-ba0104303b71';
const DRILLING_DEPT_ID = '2a8151c6-4d4f-4e2b-b8a8-ba765eb342d9';

const SITES = {
  BKF: 'c7da20ef-39d7-4a32-a239-04bca0030172',
  EXT: 'c7bfe7a7-6917-45cc-a1d1-37bc5b6cb9de',
  PLANT: '1f554529-bd29-4d6f-9c0a-3901e06910ac',
};

const BLOCKS = {
  'SS02-05/06': '5e9b3f25-90bf-4c0f-94b6-4658db06affa',
  'SS02-03/02': '2d89bbba-8784-4248-9de2-4242577aa6b0',
  'EX11-04': '69a73922-161c-48e3-9199-57fe0c96e229',
  'EX12-04/05': 'b61a2980-702d-4d43-b240-e0ad983452da',
};

const SHIFT_DATE = '2026-12-03';
const SHIFT_TYPE = 'night';
const START_TIME = '18:45:00';
const END_TIME = '05:45:00';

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

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('❌ Missing SUPABASE_URL or SUPABASE_SERVICE_KEY in .env');
  process.exit(1);
}

async function rest(method, relPath, body, preferExtra) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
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
    } catch (err) {
      lastErr = err;
      if (attempt < 3 && (err.message === 'fetch failed' || err.cause)) {
        await new Promise((r) => setTimeout(r, attempt * 500));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

async function runChunked(items, size, fn) {
  for (let i = 0; i < items.length; i += size) {
    await Promise.all(items.slice(i, i + size).map(fn));
  }
}

const ALIAS_OVERRIDES = {
  W10: 'WB-010',
  WB10: 'WB-010',
  WB04: 'WB-004',
  WB004: 'WB-004',
  WB06: 'WB-006',
  WB006: 'WB-006',
  CKN04: 'CKN-004',
  'CMH LPX05': 'CMH-LPX05',
  'CMH LPX012': 'CMH-LPX012',
  'CMH LPX105': 'LPX-105',
  'CMH LPX278': 'CMH-LPX278',
  'CPC LP05': 'CPC-LP05',
  CR006: 'CR-06',
  DR012: 'DR-12',
  DT77: 'DT-77',
  L17: 'L-17',
  GENSET006: 'GEN-006',
  GENSET007: 'GEN-007',
};

function canonicalize(raw) {
  const upper = raw.trim().toUpperCase().replace(/\s+/g, ' ');
  if (ALIAS_OVERRIDES[upper]) return ALIAS_OVERRIDES[upper];
  if (/^ADT-?(\d+)$/.test(upper)) return `DT-${upper.match(/^ADT-?(\d+)$/)[1]}`;
  if (/^EXC-?(\d+)$/.test(upper)) return `EX-${upper.match(/^EXC-?(\d+)$/)[1]}`;
  if (/^FEL-?(\d+)$/.test(upper)) return `L-${upper.match(/^FEL-?(\d+)$/)[1]}`;
  if (/^GR-?(\d+)$/.test(upper)) return `G-${upper.match(/^GR-?(\d+)$/)[1]}`;
  if (/^(BD|DR|RDT|FB|TLB|LDV|LP|LPX|DT|EX|G|L)-?(\d+)$/.test(upper)) {
    const m = upper.match(/^(BD|DR|RDT|FB|TLB|LDV|LP|LPX|DT|EX|G|L)-?(\d+)$/);
    return `${m[1]}-${m[2]}`;
  }
  return upper.replace(/\s+/g, '-');
}

const SOURCE_REPORT_NARRATIVE = `03/12/2026 | 18:45-05:45 | NIGHT SHIFT B
BKF: EXC48 2#UPPER 5ADTs (SS02-05/06, ADRIAN) 87 loads = 1,766.1t (5h, delay: change of lineup); EXC48 2#LOWER 5ADTs (SS02-05/06, ADRIAN) 66 loads = 1,339.8t (5h); EXC53 OB 4ADTs (SS02-03/02, MTHETHWA) 156 loads = 2,184m³ (10h). NO ROLLOVER. DR12 drilling OB SS04-02-03. Unregistered breakdown: LDV53 (12HRS TURBO NEEDS TO BE REPLACED).
EXTENSION: EXC21 2#UPPER 3RDTs (EX11-04, PHIRI) 22 loads = 893.2t (5h, 5h breakdown); EXC22 RH 4RDTs (EX11-04, KUPONG) 81 loads = 2,268m³ (10h); EXC24 2#UPPER 4RDTs (EX11-04, MFANAFUTHI) 90 loads = 3,654t (10h); EXC39 9h sidecasting.
ROLLOVER (OLD STOCKPILE): BD29 10h x 250 = 2,500; BD33 8h x 250 = 2,000; BD34 9h x 250 = 2,250; BD39 10h x 250 = 2,500.
PLANT: ADT12-15, ADT30, ADT42, ADT61, FEL17, FEL22, FEL31, FEL35, FEL36, FEL41, FEL48, FEL50, FEL58, FEL59, EXC12, CR006, TLB04, TLB12 (unregistered), GENSET006, GENSET007, LP12 (unregistered).
DRILLING END OF SHIFT: DR06 (Given Khoza, EX12-04/05, 9 holes, 304.5m, 9h worked, 1h35m delay); DR02 (Banele, EX12-04/05, 8 holes, 253m, 8h worked); DR12 (Achieve, SS04-03/04, 17 holes, 244.8m, 7h worked, 3h delay); DR07 (waiting for final drive from H.O).`;

// 76 registered machines (BKF 24 + EXT 30 + PLANT 22; TLB12 & LP12 unregistered)
const MACHINE_HOURS_DATA = [
  // BKF (24)
  { src: 'EXC48', site: 'BKF', op: 'ADRIAN', start: 15908, end: 15918, hrs: 10, status: 'ACTIVE' },
  {
    src: 'EXC53',
    site: 'BKF',
    op: 'MTHETHWA',
    start: 50838,
    end: 50848,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'BD24', site: 'BKF', op: 'THULANI', start: 38922, end: 38926, hrs: 4, status: 'ACTIVE' },
  { src: 'BD26', site: 'BKF', op: null, start: 29052, end: 29052, hrs: 0, status: 'BREAKDOWN' },
  { src: 'BD35', site: 'BKF', op: 'JABULANI', start: 19122, end: 19130, hrs: 8, status: 'ACTIVE' },
  { src: 'G24', site: 'BKF', op: 'THABO', start: 13866, end: 13873, hrs: 7, status: 'ACTIVE' },
  {
    src: 'DR012',
    site: 'BKF',
    op: 'ACHIEVE',
    start: 7318,
    end: 7324,
    hrs: 6,
    status: 'ACTIVE',
    blockDrilled: 'SS04-03/04',
    holesDrilled: 17,
    metersDrilled: 244.8,
  },
  {
    src: 'ADT34',
    site: 'BKF',
    op: 'SKHUMBUZO',
    start: 38760,
    end: 38768,
    hrs: 8,
    status: 'ACTIVE',
  },
  { src: 'ADT35', site: 'BKF', op: null, start: 32909, end: 32909, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'ADT46',
    site: 'BKF',
    op: 'CHRISTINE',
    start: 36013,
    end: 36019,
    hrs: 6,
    status: 'ACTIVE',
  },
  { src: 'ADT69', site: 'BKF', op: 'THABO', start: 38625, end: 38633, hrs: 8, status: 'ACTIVE' },
  { src: 'ADT73', site: 'BKF', op: 'LINDO', start: 31533, end: 31542, hrs: 9, status: 'ACTIVE' },
  { src: 'ADT77', site: 'BKF', op: null, start: 11, end: 11, hrs: 0, status: 'BREAKDOWN' },
  { src: 'ADT79', site: 'BKF', op: 'AARON', start: 29489, end: 29498, hrs: 9, status: 'ACTIVE' },
  { src: 'ADT80', site: 'BKF', op: 'ZINHLE', start: 32017, end: 32026, hrs: 9, status: 'ACTIVE' },
  { src: 'ADT87', site: 'BKF', op: 'DAVID', start: 31434, end: 31443, hrs: 9, status: 'ACTIVE' },
  { src: 'ADT91', site: 'BKF', op: null, start: 27797, end: 27797, hrs: 0, status: 'BREAKDOWN' },
  { src: 'DT102', site: 'BKF', op: 'THOKO', start: 16834, end: 16843, hrs: 9, status: 'ACTIVE' },
  {
    src: 'DT103',
    site: 'BKF',
    op: 'NTOMBIZODWA',
    start: 15611,
    end: 15620,
    hrs: 9,
    status: 'ACTIVE',
  },
  { src: 'CKN04', site: 'BKF', op: null, start: 1327, end: 1327, hrs: 0, status: 'STANDBY' },
  { src: 'WB10', site: 'BKF', op: 'GIFT', start: 30669, end: 30673, hrs: 4, status: 'ACTIVE' },
  {
    src: 'CMH LPX105',
    site: 'BKF',
    op: null,
    start: 6467.9,
    end: 6467.9,
    hrs: 0,
    status: 'STANDBY',
  },
  {
    src: 'CMH LPX012',
    site: 'BKF',
    op: null,
    start: 7807.6,
    end: 7817.9,
    hrs: 10.3,
    status: 'ACTIVE',
  },
  {
    src: 'CMH LPX278',
    site: 'BKF',
    op: null,
    start: 6778.6,
    end: 6789.2,
    hrs: 10.6,
    status: 'ACTIVE',
  },

  // EXT (30)
  { src: 'EXC21', site: 'EXT', op: 'PHIRI', start: 52677, end: 52682, hrs: 5, status: 'ACTIVE' },
  { src: 'EXC22', site: 'EXT', op: 'KUPONG', start: 47546, end: 47556, hrs: 10, status: 'ACTIVE' },
  {
    src: 'EXC24',
    site: 'EXT',
    op: 'MFANAFUTHI',
    start: 43112,
    end: 43122,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'EXC39', site: 'EXT', op: 'THABANG', start: 25637, end: 25646, hrs: 9, status: 'ACTIVE' },
  { src: 'BD33', site: 'EXT', op: 'MABUNDA', start: 17168, end: 17176, hrs: 8, status: 'ACTIVE' },
  { src: 'BD34', site: 'EXT', op: 'SILAS', start: 34974, end: 34983, hrs: 9, status: 'ACTIVE' },
  {
    src: 'BD29',
    site: 'EXT',
    op: 'MNTAKWENDE',
    start: 34028,
    end: 34038,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'BD39', site: 'EXT', op: 'ABRAM', start: 25475, end: 25485, hrs: 10, status: 'ACTIVE' },
  { src: 'BD43', site: 'EXT', op: 'IAN', start: 15115, end: 15122, hrs: 7, status: 'ACTIVE' },
  {
    src: 'RDT17',
    site: 'EXT',
    op: 'SHADRACK',
    start: 22461,
    end: 22471,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'RDT20', site: 'EXT', op: null, start: 21051, end: 21051, hrs: 0, status: 'BREAKDOWN' },
  { src: 'RDT25', site: 'EXT', op: 'ZWELI', start: 15221, end: 15230, hrs: 9, status: 'ACTIVE' },
  {
    src: 'RDT26',
    site: 'EXT',
    op: 'EMMANUEL',
    start: 15479,
    end: 15489,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'RDT34', site: 'EXT', op: 'STANLEY', start: 25011, end: 25020, hrs: 9, status: 'ACTIVE' },
  { src: 'RDT35', site: 'EXT', op: 'MAHLATSI', start: 25338, end: 25347, hrs: 9, status: 'ACTIVE' },
  { src: 'RDT36', site: 'EXT', op: 'MARTIN', start: 25553, end: 25563, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT37', site: 'EXT', op: 'CLIFFORD', start: 24385, end: 24394, hrs: 9, status: 'ACTIVE' },
  { src: 'RDT39', site: 'EXT', op: 'ABRAM', start: 24879, end: 24888, hrs: 9, status: 'ACTIVE' },
  { src: 'G25', site: 'EXT', op: 'SIYABONGA', start: 6059, end: 6069, hrs: 10, status: 'ACTIVE' },
  {
    src: 'DR02',
    site: 'EXT',
    op: 'BANELE',
    start: 22438,
    end: 22445,
    hrs: 7,
    status: 'ACTIVE',
    blockDrilled: 'EX12-04/05',
    holesDrilled: 8,
    metersDrilled: 253,
  },
  {
    src: 'DR06',
    site: 'EXT',
    op: 'GIVEN',
    start: 20227,
    end: 20236,
    hrs: 9,
    status: 'ACTIVE',
    blockDrilled: 'EX12-04/05',
    holesDrilled: 9,
    metersDrilled: 304.5,
  },
  { src: 'DR07', site: 'EXT', op: null, start: 19534, end: 19534, hrs: 0, status: 'BREAKDOWN' },
  { src: 'FB18', site: 'EXT', op: 'THULANI', start: 36013, end: 36019, hrs: 6, status: 'ACTIVE' },
  {
    src: 'FB25',
    site: 'EXT',
    op: 'SIZWE',
    start: 318,
    end: 315,
    hrs: 3,
    status: 'ACTIVE',
    valStatus: 'FAILED',
    valNotes: 'Source reading: end SMU (315) lower than start SMU (318)',
  },
  { src: 'WB004', site: 'EXT', op: 'TEBOHO', start: 29909, end: 29911, hrs: 2, status: 'ACTIVE' },
  { src: 'WB006', site: 'EXT', op: 'CALVIN', start: 43916, end: 43918, hrs: 2, status: 'ACTIVE' },
  { src: 'CPC LP05', site: 'EXT', op: null, start: 5362, end: 5362, hrs: 0, status: 'STANDBY' },
  {
    src: 'LPX59',
    site: 'EXT',
    op: null,
    start: 2467.4,
    end: 2476.4,
    hrs: 0,
    status: 'STANDBY',
    valStatus: 'WARNING',
    valNotes: 'Reported 0 STANDBY but SMU increased by 9.0 (2467.4-2476.4)',
  },
  { src: 'LPX107', site: 'EXT', op: null, start: 17299, end: 17299, hrs: 0, status: 'STANDBY' },
  { src: 'LPX144', site: 'EXT', op: null, start: 7783.9, end: 7792.7, hrs: 8.8, status: 'ACTIVE' },

  // PLANT (22 registered; TLB12 & LP12 unregistered)
  { src: 'ADT12', site: 'PLANT', op: null, start: 40397, end: 40397, hrs: 0, status: 'STANDBY' },
  { src: 'ADT13', site: 'PLANT', op: null, start: 41569, end: 41569, hrs: 0, status: 'STANDBY' },
  { src: 'ADT14', site: 'PLANT', op: 'JANE', start: 29749, end: 29758, hrs: 9, status: 'ACTIVE' },
  {
    src: 'ADT15',
    site: 'PLANT',
    op: 'THEMBELIHLE',
    start: 44290,
    end: 44297,
    hrs: 7,
    status: 'ACTIVE',
  },
  { src: 'ADT30', site: 'PLANT', op: 'GRANNY', start: 40418, end: 40425, hrs: 7, status: 'ACTIVE' },
  {
    src: 'ADT42',
    site: 'PLANT',
    op: 'BUSISIWE',
    start: 46832,
    end: 46838,
    hrs: 6,
    status: 'ACTIVE',
  },
  { src: 'ADT61', site: 'PLANT', op: 'SOPHY', start: 50689, end: 50694, hrs: 5, status: 'ACTIVE' },
  { src: 'FEL17', site: 'PLANT', op: null, start: 48728, end: 48728, hrs: 0, status: 'BREAKDOWN' },
  { src: 'FEL22', site: 'PLANT', op: 'JAN', start: 44718, end: 44720, hrs: 2, status: 'ACTIVE' },
  { src: 'FEL31', site: 'PLANT', op: null, start: 33720, end: 33720, hrs: 0, status: 'STANDBY' },
  { src: 'FEL35', site: 'PLANT', op: 'SFISO', start: 22911, end: 22918, hrs: 7, status: 'ACTIVE' },
  {
    src: 'FEL36',
    site: 'PLANT',
    op: 'KHOLWANE',
    start: 22884,
    end: 22888,
    hrs: 4,
    status: 'ACTIVE',
  },
  { src: 'FEL41', site: 'PLANT', op: 'CLASS', start: 15970, end: 15980, hrs: 10, status: 'ACTIVE' },
  { src: 'FEL48', site: 'PLANT', op: 'BAFANA', start: 23077, end: 23084, hrs: 7, status: 'ACTIVE' },
  { src: 'FEL50', site: 'PLANT', op: 'SPHIWE', start: 8385, end: 8392, hrs: 7, status: 'ACTIVE' },
  { src: 'FEL58', site: 'PLANT', op: 'SFISO', start: 2663, end: 2670, hrs: 7, status: 'ACTIVE' },
  { src: 'FEL59', site: 'PLANT', op: 'SOLLY', start: 1706, end: 1714, hrs: 8, status: 'ACTIVE' },
  { src: 'EXC12', site: 'PLANT', op: 'VUSI', start: 44332, end: 44341, hrs: 9, status: 'ACTIVE' },
  { src: 'CR006', site: 'PLANT', op: 'THULANI', start: 7255, end: 7263, hrs: 8, status: 'ACTIVE' },
  { src: 'TLB04', site: 'PLANT', op: null, start: 21131, end: 21131, hrs: 0, status: 'BREAKDOWN' },
  { src: 'GENSET006', site: 'PLANT', op: null, start: 592, end: 592, hrs: 0, status: 'STANDBY' },
  { src: 'GENSET007', site: 'PLANT', op: null, start: 620, end: 620, hrs: 0, status: 'STANDBY' },
];

const EXCAVATOR_GROUPS = [
  {
    src: 'EXC48',
    site: 'BKF',
    block: 'SS02-05/06 (2#UPPER)',
    blockKey: 'SS02-05/06',
    material: '2#UPPER',
    actMaterial: 'Coal',
    op: 'ADRIAN',
    hrs: 5,
    delaysText: 'CHANGE OF LINEUP',
    unit: 'tonnes',
    perLoad: 20.3,
    trucks: [
      { src: 'ADT69', loads: 17 },
      { src: 'ADT73', loads: 18 },
      { src: 'ADT79', loads: 18 },
      { src: 'DT102', loads: 17 },
      { src: 'DT103', loads: 17 },
    ],
  },
  {
    src: 'EXC48',
    site: 'BKF',
    block: 'SS02-05/06 (2#LOWER)',
    blockKey: 'SS02-05/06',
    material: '2#LOWER',
    actMaterial: 'Coal',
    op: 'ADRIAN',
    hrs: 5,
    unit: 'tonnes',
    perLoad: 20.3,
    trucks: [
      { src: 'ADT69', loads: 13 },
      { src: 'ADT73', loads: 13 },
      { src: 'ADT79', loads: 14 },
      { src: 'DT102', loads: 13 },
      { src: 'DT103', loads: 13 },
    ],
  },
  {
    src: 'EXC53',
    site: 'BKF',
    block: 'SS02-03/02',
    blockKey: 'SS02-03/02',
    material: 'OB',
    actMaterial: 'Waste',
    op: 'MTHETHWA',
    hrs: 10,
    unit: 'bcm',
    perLoad: 14.0,
    trucks: [
      { src: 'ADT34', loads: 36 },
      { src: 'ADT46', loads: 35 },
      { src: 'ADT80', loads: 45 },
      { src: 'ADT87', loads: 40 },
    ],
  },
  {
    src: 'EXC21',
    site: 'EXT',
    block: 'EX11-04',
    blockKey: 'EX11-04',
    material: '2#UPPER',
    actMaterial: 'Coal',
    op: 'PHIRI',
    hrs: 5,
    delaysText: 'BREAKDOWN FOR 05HRS',
    unit: 'tonnes',
    perLoad: 40.6,
    trucks: [
      { src: 'RDT35', loads: 13 },
      { src: 'RDT36', loads: 9 },
    ],
  },
  {
    src: 'EXC22',
    site: 'EXT',
    block: 'EX11-04',
    blockKey: 'EX11-04',
    material: 'RH',
    actMaterial: 'Waste',
    op: 'KUPONG',
    hrs: 10,
    unit: 'bcm',
    perLoad: 28.0,
    trucks: [
      { src: 'RDT17', loads: 26 },
      { src: 'RDT36', loads: 9 },
      { src: 'RDT37', loads: 22 },
      { src: 'RDT39', loads: 24 },
    ],
  },
  {
    src: 'EXC24',
    site: 'EXT',
    block: 'EX11-04',
    blockKey: 'EX11-04',
    material: '2#UPPER',
    actMaterial: 'Coal',
    op: 'MFANAFUTHI',
    hrs: 10,
    unit: 'tonnes',
    perLoad: 40.6,
    trucks: [
      { src: 'RDT25', loads: 25 },
      { src: 'RDT26', loads: 26 },
      { src: 'RDT34', loads: 26 },
      { src: 'RDT35', loads: 13 },
    ],
  },
];

const ROLLOVER_ROWS = [
  {
    src: 'BD29',
    site: 'EXT',
    op: 'MNTAKWENDE',
    start: 34028,
    end: 34038,
    hrs: 10,
    factor: 250,
    bcm: 2500,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD33',
    site: 'EXT',
    op: 'MABUNDA',
    start: 17168,
    end: 17176,
    hrs: 8,
    factor: 250,
    bcm: 2000,
    note: 'Old stockpile rollover (source typo 37176 -> 17176)',
  },
  {
    src: 'BD34',
    site: 'EXT',
    op: 'SILAS',
    start: 34974,
    end: 34983,
    hrs: 9,
    factor: 250,
    bcm: 2250,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD39',
    site: 'EXT',
    op: 'ABRAM',
    start: 25475,
    end: 25485,
    hrs: 10,
    factor: 250,
    bcm: 2500,
    note: 'Old stockpile rollover',
  },
];

const ANCILLARY_ROWS = [
  { src: 'BD24', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING DUMPING AREA' },
  { src: 'BD35', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING DUMPING AREA' },
  {
    src: 'WB10',
    site: 'BKF',
    type: 'dust_suppression',
    loads: 4,
    notes: 'DUST SUPPRESSION (4 LOADS)',
  },
  { src: 'G24', site: 'BKF', type: 'haul_road_maintenance', notes: 'MAINTAINING HAUL ROADS' },
  {
    src: 'DR012',
    site: 'BKF',
    type: 'drilling_ob',
    notes: 'DRILLING OVERBURDEN (SS04-03/04, 17 holes, 244.8m, 3h delay)',
  },
  { src: 'EXC39', site: 'EXT', type: 'SIDECASTING', notes: 'SIDECASTING (9h)' },
  { src: 'BD43', site: 'EXT', type: 'dump_area_pushing', notes: 'PUSHING IB DUMPING AREA' },
  {
    src: 'FB18',
    site: 'EXT',
    type: 'diesel_refuelling',
    notes: 'REFILLING DIESEL (EXT/BKF/PLANT)',
  },
  {
    src: 'FB25',
    site: 'EXT',
    type: 'diesel_refuelling',
    notes: 'REFILLING DIESEL (EXT/BKF/PLANT)',
  },
  { src: 'WB004', site: 'EXT', type: 'WATER_BOWSER', loads: 1, notes: 'DUST SUPPRESSION (1 LOAD)' },
  {
    src: 'WB006',
    site: 'EXT',
    type: 'water_bowser_gooseneck',
    loads: 2,
    notes: 'DUST SUPPRESSION (2 GOOSENECK LOADS)',
  },
  { src: 'BD29', site: 'EXT', type: 'DOZER_SUPPORT', notes: 'OLD STOCKPILE ROLLOVER' },
  { src: 'BD33', site: 'EXT', type: 'DOZER_SUPPORT', notes: 'OLD STOCKPILE ROLLOVER' },
  { src: 'BD34', site: 'EXT', type: 'DOZER_SUPPORT', notes: 'OLD STOCKPILE ROLLOVER' },
  { src: 'BD39', site: 'EXT', type: 'DOZER_SUPPORT', notes: 'OLD STOCKPILE ROLLOVER' },
  {
    src: 'DR02',
    site: 'EXT',
    type: 'drilling_ob',
    notes: 'DRILLING OB (EX12-04/05, 8 holes, 253m)',
  },
  {
    src: 'DR06',
    site: 'EXT',
    type: 'drilling_ob',
    notes: 'DRILLING OB (EX12-04/05, 9 holes, 304.5m, 1h35m delay)',
  },
];

const BREAKDOWN_ROWS = [
  {
    src: 'ADT35',
    site: 'BKF',
    mins: 720,
    reason: '12HRS REAR CRANK SEAL LEAKING',
    sev: 'critical',
  },
  { src: 'ADT46', site: 'BKF', mins: 180, reason: '03HRS HEATER NOT WORKING', sev: 'low' },
  { src: 'ADT91', site: 'BKF', mins: 720, reason: '12HRS MIDDLE AXLE FAILURE', sev: 'critical' },
  { src: 'LDV28', site: 'BKF', mins: 720, reason: '12HRS ENGINE FAILURE', sev: 'critical' },
  {
    src: 'BD26',
    site: 'BREDELL',
    mins: 720,
    reason: '12HRS ENGINE FAILURE (AT BREDELL)',
    sev: 'critical',
  },
  {
    src: 'DT77',
    site: 'BREDELL',
    mins: 720,
    reason: 'ARTICULATION BUSH BOLTS BROKEN (AT BREDELL)',
    sev: 'critical',
  },
  { src: 'RDT36', site: 'EXT', mins: 11, reason: '11MINS ROCK STUCK BETWEEN TYRES', sev: 'low' },
  { src: 'EXC21', site: 'EXT', mins: 300, reason: '05HRS HYDRAULIC', sev: 'high' },
  {
    src: 'DR07',
    site: 'EXT',
    mins: 720,
    reason: '12HRS WAITING FOR FINAL DRIVE FROM H.O',
    sev: 'critical',
  },
  { src: 'BD33', site: 'EXT', mins: 180, reason: '03HRS HYDRAULIC OIL LEAKS', sev: 'medium' },
  { src: 'RDT20', site: 'EXT', mins: 720, reason: '12HRS FRAME BUSH WORN', sev: 'high' },
  { src: 'TLB04', site: 'PLANT', mins: 720, reason: '12HRS ENGINE FAILURE', sev: 'critical' },
  {
    src: 'L17',
    site: 'BREDELL',
    mins: 720,
    reason: 'THROUGH SHAFT BEARING FAILURE (AT BREDELL)',
    sev: 'critical',
  },
];

const DRILL_OPERATIONS_DATA = [
  {
    src: 'DR06',
    site: 'EXT',
    block: 'EX12-04/05',
    open: 20227,
    close: 20236,
    op: 'GIVEN KHOZA',
    holes: 9,
    meters: 304.5,
    prodDelaysHrs: 1.58,
    prodDelaysMins: 95,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'O/B drilling EX12-04/05 (9h worked, 1h35m refilling diesel & lightning)',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR02',
    site: 'EXT',
    block: 'EX12-04/05',
    open: 22438,
    close: 22445,
    op: 'BANELE',
    holes: 8,
    meters: 253,
    prodDelaysHrs: 0,
    prodDelaysMins: 0,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'O/B drilling EX12-04/05 (8h worked; refilling diesel, lightning & start issue)',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR012',
    site: 'BKF',
    block: 'SS04-03/04',
    open: 7318,
    close: 7324,
    op: 'ACHIEVE',
    holes: 17,
    meters: 244.8,
    prodDelaysHrs: 3,
    prodDelaysMins: 180,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes:
      'O/B drilling SS04-03/04 (7h worked, 3h refilling diesel, lightning & no drilling space)',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR07',
    site: 'EXT',
    block: null,
    open: 19534,
    close: 19534,
    op: null,
    holes: null,
    meters: null,
    prodDelaysHrs: 0,
    prodDelaysMins: 0,
    engDelaysHrs: 12,
    engDelaysMins: 720,
    notes: 'Waiting for final drive from head office',
    valStatus: 'PASS',
    valNotes: null,
  },
];

async function main() {
  console.log(
    `=== Backlog Ingestion 2026-12-03 Night Shift B (${isApply ? 'APPLY' : 'DRY-RUN'}) ===`
  );
  const [machines, operators] = await Promise.all([
    rest('GET', 'machines?select=id,name,machine_type,active&limit=300'),
    rest('GET', 'operators?select=id,full_name,active&limit=300'),
  ]);
  const byName = new Map(machines.map((m) => [m.name.toUpperCase(), m]));
  const resolveMachine = (src) => {
    const canon = canonicalize(src);
    const m = byName.get(canon.toUpperCase());
    if (!m) throw new Error(`Unresolved machine: "${src}" -> "${canon}"`);
    return m;
  };
  const resolveOperatorId = (name) => {
    if (!name) return null;
    const upper = name.trim().toUpperCase();
    const matches = operators.filter((o) => o.full_name?.toUpperCase().includes(upper));
    return matches.length === 1 ? matches[0].id : null;
  };

  for (const mh of MACHINE_HOURS_DATA) resolveMachine(mh.src);
  for (const g of EXCAVATOR_GROUPS) {
    resolveMachine(g.src);
    for (const t of g.trucks) resolveMachine(t.src);
  }
  for (const r of ROLLOVER_ROWS) resolveMachine(r.src);
  for (const a of ANCILLARY_ROWS) resolveMachine(a.src);
  for (const b of BREAKDOWN_ROWS) resolveMachine(b.src);
  for (const d of DRILL_OPERATIONS_DATA) resolveMachine(d.src);
  resolveMachine('EXC12');
  resolveMachine('EXC39');

  const totalLoads = EXCAVATOR_GROUPS.reduce(
    (s, g) => s + g.trucks.reduce((a, t) => a + t.loads, 0),
    0
  );
  const totalBcm = EXCAVATOR_GROUPS.filter((g) => g.unit === 'bcm').reduce(
    (s, g) => s + g.trucks.reduce((a, t) => a + t.loads * g.perLoad, 0),
    0
  );
  const totalTonnes = EXCAVATOR_GROUPS.filter((g) => g.unit === 'tonnes').reduce(
    (s, g) => s + g.trucks.reduce((a, t) => a + t.loads * g.perLoad, 0),
    0
  );
  console.log(
    `✅ All ${MACHINE_HOURS_DATA.length} registered machines resolved (unregistered skipped: TLB12, LP12, LDV53)`
  );

  if (!isApply) {
    console.log(
      `Dry-run summary: ${totalLoads} loads, ${totalBcm} BCM waste, ${totalTonnes.toFixed(1)} t coal, 9250 BCM rollover.`
    );
    return;
  }

  // 1. control_room_shift_reports
  let [crsr] = await rest(
    'GET',
    `control_room_shift_reports?department_id=eq.${PRODUCTION_DEPT_ID}&report_date=eq.${SHIFT_DATE}&shift_type=eq.${SHIFT_TYPE}&select=*`
  );
  if (!crsr) {
    [crsr] = await rest('POST', 'control_room_shift_reports', {
      department_id: PRODUCTION_DEPT_ID,
      report_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      operator_name: 'Shift B Control Room',
      alarm_response_avg_seconds: 0,
      incident_ack_avg_seconds: 0,
      system_uptime_percent: 100,
      missed_incidents_count: 0,
      summary_notes: SOURCE_REPORT_NARRATIVE,
      checklist_items: [],
      completed_checklist_count: 0,
      total_checklist_count: 0,
      status: 'submitted',
      shared_with_departments: ['control-room'],
    });
  } else {
    [crsr] = await rest('PATCH', `control_room_shift_reports?id=eq.${crsr.id}`, {
      summary_notes: SOURCE_REPORT_NARRATIVE,
      status: 'submitted',
      shared_with_departments: ['control-room'],
    });
  }
  const SOURCE_REPORT_ID = crsr.id;
  console.log(`1. control_room_shift_reports: ${SOURCE_REPORT_ID}`);

  // 2. daily_logs + production_logs
  let [dailyLog] = await rest(
    'GET',
    `daily_logs?department_id=eq.${PRODUCTION_DEPT_ID}&log_date=eq.${SHIFT_DATE}&shift=eq.${SHIFT_TYPE}&select=*`
  );
  if (!dailyLog) {
    [dailyLog] = await rest('POST', 'daily_logs', {
      department_id: PRODUCTION_DEPT_ID,
      log_date: SHIFT_DATE,
      shift: SHIFT_TYPE,
      notes: `Production Report 03/12/2026 Night Shift B (18:45-05:45). Source report ${SOURCE_REPORT_ID}.`,
      sync_status: 'synced',
    });
  }
  const DAILY_LOG_ID = dailyLog.id;
  const existingProdLogs = await rest(
    'GET',
    `production_logs?daily_log_id=eq.${DAILY_LOG_ID}&select=id`
  );
  if (existingProdLogs.length === 0) {
    await rest('POST', 'production_logs', {
      daily_log_id: DAILY_LOG_ID,
      daily_log_date: SHIFT_DATE,
      coal_tonnes: 7653.1,
      waste_tonnes: 0,
    });
  }
  console.log(`2. daily_logs (${DAILY_LOG_ID}) + production_logs (7653.1t coal)`);

  // 3. machine_hours (76, chunked)
  const existingMh = await rest(
    'GET',
    `machine_hours?daily_log_id=eq.${DAILY_LOG_ID}&select=id,machine_id`
  );
  const mhByMachine = new Map(existingMh.map((r) => [r.machine_id, r]));
  await runChunked(MACHINE_HOURS_DATA, 4, async (row) => {
    const m = resolveMachine(row.src);
    if (mhByMachine.has(m.id)) {
      await rest('PATCH', `machine_hours?id=eq.${mhByMachine.get(m.id).id}`, {
        hours_worked: row.hrs,
      });
    } else {
      await rest('POST', 'machine_hours', {
        daily_log_id: DAILY_LOG_ID,
        daily_log_date: SHIFT_DATE,
        machine_id: m.id,
        hours_worked: row.hrs,
      });
    }
  });
  console.log(`3. machine_hours: ${MACHINE_HOURS_DATA.length} synced`);

  // 4. machine_operations (76, chunked)
  const existingOps = await rest(
    'GET',
    `machine_operations?shift_date=eq.${SHIFT_DATE}&shift_type=eq.${SHIFT_TYPE}&select=id,machine_id`
  );
  const opsByMachine = new Map(existingOps.map((r) => [r.machine_id, r]));
  await runChunked(MACHINE_HOURS_DATA, 4, async (row) => {
    const m = resolveMachine(row.src);
    const payload = {
      department_id: PRODUCTION_DEPT_ID,
      machine_id: m.id,
      operator_id: null,
      site_id: SITES[row.site],
      shift_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      start_time: START_TIME,
      end_time: END_TIME,
      operational_status: row.status,
      operator_name: row.op,
      start_smu: row.start,
      end_smu: row.end,
      site_code: row.site,
      daily_log_id: DAILY_LOG_ID,
      daily_log_date: SHIFT_DATE,
      source_machine_code: row.src,
      reported_hours: row.hrs,
      validation_status: row.valStatus || 'PASS',
      validation_notes: row.valNotes || null,
      source_report_id: SOURCE_REPORT_ID,
      block_drilled: row.blockDrilled || null,
      holes_drilled: row.holesDrilled ?? null,
      meters_drilled: row.metersDrilled ?? null,
    };
    if (opsByMachine.has(m.id)) {
      await rest('PATCH', `machine_operations?id=eq.${opsByMachine.get(m.id).id}`, payload);
    } else {
      await rest('POST', 'machine_operations', payload);
    }
  });
  console.log(`4. machine_operations: ${MACHINE_HOURS_DATA.length} synced`);

  // 5. excavator_haul_logs (6) + excavator_truck_tallies (24)
  const existingHaul = await rest(
    'GET',
    `excavator_haul_logs?shift_date=eq.${SHIFT_DATE}&shift_type=eq.${SHIFT_TYPE}&select=id,excavator_id,block_id`
  );
  const haulByKey = new Map(existingHaul.map((r) => [`${r.excavator_id}:${r.block_id}`, r]));
  for (const g of EXCAVATOR_GROUPS) {
    const exc = resolveMachine(g.src);
    const key = `${exc.id}:${g.block}`;
    const haulPayload = {
      department_id: PRODUCTION_DEPT_ID,
      shift_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      site_code: g.site,
      excavator_id: exc.id,
      operator_name: g.op,
      material_type: g.material,
      block_id: g.block,
      operating_hours: g.hrs,
      delays_text: g.delaysText || null,
    };
    let haulId;
    if (haulByKey.has(key)) {
      haulId = haulByKey.get(key).id;
      await rest('PATCH', `excavator_haul_logs?id=eq.${haulId}`, haulPayload);
    } else {
      const [created] = await rest('POST', 'excavator_haul_logs', haulPayload);
      haulId = created.id;
    }
    for (const t of g.trucks) {
      const trk = resolveMachine(t.src);
      await rest('POST', 'excavator_truck_tallies?on_conflict=haul_log_id,truck_id', {
        haul_log_id: haulId,
        truck_id: trk.id,
        truck_name: trk.name,
        load_count: t.loads,
        bcm_per_load: g.unit === 'bcm' ? g.perLoad : null,
        tonnes_per_load: g.unit === 'tonnes' ? g.perLoad : null,
        source_truck_code: t.src,
        source_report_id: SOURCE_REPORT_ID,
        measurement_unit: g.unit,
        is_calculated_per_load: true,
      });
    }
  }
  console.log(`5. excavator_haul_logs (6) + excavator_truck_tallies (24) synced`);

  // 6. excavator_activity (7) + excavator_dumper_assignments
  const existingAct = await rest(
    'GET',
    `excavator_activity?activity_date=eq.${SHIFT_DATE}&shift_type=eq.${SHIFT_TYPE}&select=id,machine_id`
  );
  const actByExc = new Map(existingAct.map((r) => [r.machine_id, r]));
  const groupedByExc = new Map();
  for (const g of EXCAVATOR_GROUPS) {
    const exc = resolveMachine(g.src);
    if (!groupedByExc.has(exc.id)) groupedByExc.set(exc.id, []);
    groupedByExc.get(exc.id).push(g);
  }
  for (const [excId, groups] of groupedByExc.entries()) {
    const first = groups[0];
    const totalLoads = groups.reduce((s, g) => s + g.trucks.reduce((a, t) => a + t.loads, 0), 0);
    const coalTonnes = groups
      .filter((g) => g.unit === 'tonnes')
      .reduce((s, g) => s + g.trucks.reduce((a, t) => a + t.loads * g.perLoad, 0), 0);
    const actPayload = {
      department_id: PRODUCTION_DEPT_ID,
      machine_id: excId,
      operator_id: resolveOperatorId(first.op),
      activity_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      passes: 0,
      loads: totalLoads,
      material_type: first.actMaterial,
      estimated_tonnes: coalTonnes > 0 ? Number(coalTonnes.toFixed(2)) : null,
      site_id: SITES[first.site],
      block_mined_id: BLOCKS[first.blockKey] || null,
      daily_log_id: DAILY_LOG_ID,
      daily_log_date: SHIFT_DATE,
      notes: groups.map((g) => `${g.block} (${g.material}, ${g.hrs}h)`).join('; '),
    };
    let actId;
    if (actByExc.has(excId)) {
      actId = actByExc.get(excId).id;
      await rest('PATCH', `excavator_activity?id=eq.${actId}`, actPayload);
    } else {
      const [created] = await rest('POST', 'excavator_activity', actPayload);
      actId = created.id;
    }

    const existingAssign = await rest(
      'GET',
      `excavator_dumper_assignments?excavator_activity_id=eq.${actId}&select=id,dumper_machine_id,material_type`
    );
    const assignByKey = new Map(
      existingAssign.map((r) => [`${r.dumper_machine_id}:${r.material_type}`, r])
    );
    const aggAssign = new Map();
    for (const g of groups) {
      for (const t of g.trucks) {
        const trk = resolveMachine(t.src);
        const key = `${trk.id}:${g.actMaterial}`;
        const prev = aggAssign.get(key) || { trkId: trk.id, mat: g.actMaterial, loads: 0, bcm: 0 };
        prev.loads += t.loads;
        prev.bcm = Number((prev.bcm + t.loads * g.perLoad).toFixed(2));
        aggAssign.set(key, prev);
      }
    }
    for (const [key, item] of aggAssign.entries()) {
      const payload = {
        excavator_activity_id: actId,
        dumper_machine_id: item.trkId,
        material_type: item.mat,
        total_loads: item.loads,
        total_bcm: item.bcm,
      };
      if (assignByKey.has(key)) {
        await rest(
          'PATCH',
          `excavator_dumper_assignments?id=eq.${assignByKey.get(key).id}`,
          payload
        );
      } else {
        await rest('POST', 'excavator_dumper_assignments', payload);
      }
    }
  }
  const ex39 = resolveMachine('EXC39');
  if (!actByExc.has(ex39.id)) {
    await rest('POST', 'excavator_activity', {
      department_id: PRODUCTION_DEPT_ID,
      machine_id: ex39.id,
      operator_id: resolveOperatorId('THABANG'),
      activity_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      passes: 0,
      loads: 0,
      material_type: 'Sidecasting',
      site_id: SITES.EXT,
      daily_log_id: DAILY_LOG_ID,
      daily_log_date: SHIFT_DATE,
      notes: 'Sidecasting 9h (THABANG)',
    });
  }
  const ex12 = resolveMachine('EXC12');
  if (!actByExc.has(ex12.id)) {
    await rest('POST', 'excavator_activity', {
      department_id: PRODUCTION_DEPT_ID,
      machine_id: ex12.id,
      operator_id: resolveOperatorId('VUSI'),
      activity_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      passes: 0,
      loads: 0,
      material_type: 'Plant - ROM Feed',
      site_id: SITES.PLANT,
      daily_log_id: DAILY_LOG_ID,
      daily_log_date: SHIFT_DATE,
      notes: 'Plant ROM Feed 9h (VUSI)',
    });
  }
  console.log(`6. excavator_activity (7) + excavator_dumper_assignments synced`);

  // 7. dozer_rollover_logs (4) + dozer_rolls (4)
  const existingRollover = await rest(
    'GET',
    `dozer_rollover_logs?shift_date=eq.${SHIFT_DATE}&shift_type=eq.${SHIFT_TYPE}&select=id,machine_id`
  );
  const roByMachine = new Map(existingRollover.map((r) => [r.machine_id, r]));
  const existingDozerRolls = await rest(
    'GET',
    `dozer_rolls?roll_date=eq.${SHIFT_DATE}&shift_type=eq.${SHIFT_TYPE}&select=id,machine_id`
  );
  const drByMachine = new Map(existingDozerRolls.map((r) => [r.machine_id, r]));
  for (const r of ROLLOVER_ROWS) {
    const m = resolveMachine(r.src);
    const roPayload = {
      department_id: PRODUCTION_DEPT_ID,
      shift_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      site_code: r.site,
      machine_id: m.id,
      operator_name: r.op,
      start_smu: r.start,
      end_smu: r.end,
      push_factor_bcm_per_hour: r.factor,
    };
    if (roByMachine.has(m.id)) {
      await rest('PATCH', `dozer_rollover_logs?id=eq.${roByMachine.get(m.id).id}`, roPayload);
    } else {
      await rest('POST', 'dozer_rollover_logs', roPayload);
    }
    const drPayload = {
      department_id: PRODUCTION_DEPT_ID,
      machine_id: m.id,
      operator_id: resolveOperatorId(r.op),
      roll_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      blade_passes: 0,
      push_count: 0,
      material_moved_tonnes: r.bcm,
      hours_operated: r.hrs,
      notes: r.note,
      daily_log_id: DAILY_LOG_ID,
      daily_log_date: SHIFT_DATE,
    };
    if (drByMachine.has(m.id)) {
      await rest('PATCH', `dozer_rolls?id=eq.${drByMachine.get(m.id).id}`, drPayload);
    } else {
      await rest('POST', 'dozer_rolls', drPayload);
    }
  }
  console.log(`7. dozer_rollover_logs (4) + dozer_rolls (4) synced (9,250 BCM)`);

  // 8. ancillary_shift_logs (17)
  const existingAnc = await rest(
    'GET',
    `ancillary_shift_logs?shift_date=eq.${SHIFT_DATE}&shift_type=eq.${SHIFT_TYPE}&select=id,machine_id,site_code,activity_type`
  );
  const ancMap = new Map(
    existingAnc.map((r) => [`${r.machine_id}:${r.site_code}:${r.activity_type}`, r])
  );
  for (const a of ANCILLARY_ROWS) {
    const m = resolveMachine(a.src);
    const key = `${m.id}:${a.site}:${a.type}`;
    if (!ancMap.has(key)) {
      await rest('POST', 'ancillary_shift_logs', {
        department_id: PRODUCTION_DEPT_ID,
        shift_date: SHIFT_DATE,
        shift_type: SHIFT_TYPE,
        site_code: a.site,
        machine_id: m.id,
        activity_type: a.type,
        trip_loads: a.loads ?? null,
        activity_notes: a.notes,
      });
    }
  }
  console.log(`8. ancillary_shift_logs: ${ANCILLARY_ROWS.length} synced`);

  // 9. breakdowns (13) + engineering_notes (13)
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
  await runChunked(BREAKDOWN_ROWS, 4, async (b) => {
    const m = resolveMachine(b.src);
    const brkPayload = {
      department_id: PRODUCTION_DEPT_ID,
      fleet_id: m.name,
      machine_name: m.name,
      machine_id: m.id,
      machine_type: m.machine_type || 'Other',
      date_in: SHIFT_DATE,
      time_in: START_TIME,
      reason: b.reason,
      status: 'active',
      site_code: b.site,
      duration_minutes: b.mins,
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
      action_taken: `Logged from 03/12/2026 Night Shift B report (${b.site})`,
      requires_follow_up: true,
      status: 'open',
    };
    if (notesByMachine.has(m.id)) {
      await rest('PATCH', `engineering_notes?id=eq.${notesByMachine.get(m.id).id}`, notePayload);
    } else {
      await rest('POST', 'engineering_notes', notePayload);
    }
  });
  console.log(
    `9. breakdowns (${BREAKDOWN_ROWS.length}) + engineering_notes (${BREAKDOWN_ROWS.length}) synced`
  );

  // 10. drill_operations (4) -> DRILLING_DEPT_ID
  for (const d of DRILL_OPERATIONS_DATA) {
    const m = resolveMachine(d.src);
    await rest('POST', 'drill_operations?on_conflict=machine_id,operation_date,shift_type', {
      machine_id: m.id,
      department_id: DRILLING_DEPT_ID,
      operation_date: SHIFT_DATE,
      open_hours: d.open,
      close_hours: d.close,
      operator_id: null,
      operator_name: d.op,
      block_drilled: d.block,
      holes: d.holes,
      meters_drilled: d.meters,
      shift_type: SHIFT_TYPE,
      site: d.site,
      status: 'completed',
      production_delays: d.prodDelaysHrs,
      production_delays_minutes: d.prodDelaysMins,
      engineering_delays: d.engDelaysHrs,
      engineering_delays_minutes: d.engDelaysMins,
      notes: d.notes,
      source_machine_code: d.src,
      source_report_id: SOURCE_REPORT_ID,
      validation_status: d.valStatus,
      validation_notes: d.valNotes,
    });
  }
  console.log(
    `10. drill_operations: ${DRILL_OPERATIONS_DATA.length} synced to Drilling department`
  );

  // 11. Refresh materialized view
  if (DB_URL) {
    const { execFileSync } = await import('node:child_process');
    execFileSync(
      'psql',
      [DB_URL, '-v', 'ON_ERROR_STOP=1', '-c', 'SELECT public.refresh_production_summary();'],
      { stdio: 'inherit' }
    );
    console.log('11. ✅ Refreshed public.view_production_summary');
  }
}

main().catch((err) => {
  console.error('❌ Ingestion failed:', err.message || err);
  process.exit(1);
});
