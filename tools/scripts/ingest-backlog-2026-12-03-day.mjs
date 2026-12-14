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
 * Idempotent backlog ingestion for 2026-12-03 Day Shift (Crew C, 05:45-18:00)
 * Production Report + Drilling End-of-Shift Report.
 *
 * Usage:
 *   node tools/scripts/ingest-backlog-2026-12-03-day.mjs          # dry-run
 *   node tools/scripts/ingest-backlog-2026-12-03-day.mjs --apply  # apply + refresh_production_summary()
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
  'SS02/05/06': '5e9b3f25-90bf-4c0f-94b6-4658db06affa',
  'SS02/03/02': '2d89bbba-8784-4248-9de2-4242577aa6b0',
  'EX11-04': '69a73922-161c-48e3-9199-57fe0c96e229',
  'EX12-04/05': 'b61a2980-702d-4d43-b240-e0ad983452da',
};

const SHIFT_DATE = '2026-12-03';
const SHIFT_TYPE = 'day';
const START_TIME = '05:45:00';
const END_TIME = '18:00:00';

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
  'CMH LPX278': 'CMH-LPX278',
  'CPC LP05': 'CPC-LP05',
  CR006: 'CR-06',
  RDT87: 'DT-87',
  L17: 'L-17',
  GEN006: 'GEN-006',
  GEN007: 'GEN-007',
  ROLLER: 'ROLLER',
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

const SOURCE_REPORT_NARRATIVE = `03/12/2026 | 05:45-18:00 | DAY SHIFT / C
BKF: EXC48 2#UPPER 5ADTs (SS02/05/06, MOHAPI) 80 loads = 1,624t (8h); EXC53 OB 4ADTs (SS02/03/02, MUDUWANA) 140 loads = 1,960m³ (7h). NO ROLLOVER. DR12 drilling OB SS04/02/03. Unregistered breakdown: LDV53 (12HRS TURBO NEEDS TO BE REPLACED).
EXTENSION: EXC21 2#UPPER 4RDTs (EX11-04, MABILISO) 69 loads = 2,801.4t (8h); EXC22 RH 2RDTs (EX11-05, MOHAPI) 15 loads = 420m³ (source: 430m³, 3h); EXC24 2#UPPER 4RDTs (EX11-04, MURETSELE) 61 loads = 2,476.6t (7h); EXC39 2#UPPER 3RDTs (EX11-04, JOSIA) 14 loads = 568.4t (2h).
ROLLOVER: BD29 7h x 250 = 1,750; BD33 5h x 250 = 1,250; BD34 3h x 250 = 750; BD39 7h x 250 = 1,750.
PLANT: ADT12-15, ADT30, ADT42, ADT61, FEL17, FEL22, FEL31, FEL35, FEL36, FEL41, FEL48, FEL50, FEL58, FEL59, EXC12, CR006, LP01, LP08, GEN006, GEN007.
DRILLING END OF SHIFT: DR06 (Khoza, EX12-04/05, 6 holes, 150m, 4h worked, 4h rods & safety campaign); DR02 (Mkhonto, EX12-04/05, 2 holes, 55.2m, 3h worked, 5h rods/bit & safety campaign); DR12 (Sizwe, SS04-03/04, 16 holes, 219m, 6h worked, 3h mechanical startup & safety campaign); DR07 (waiting for final drive from H.O).`;

// 81 registered machines (26 BKF + 32 EXT + 23 PLANT)
const MACHINE_HOURS_DATA = [
  // BKF (26)
  { src: 'ADT34', site: 'BKF', op: null, start: 38753, end: 38753, hrs: 0, status: 'STANDBY' },
  { src: 'ADT35', site: 'BKF', op: 'BONGANI', start: 32910, end: 32921, hrs: 11, status: 'ACTIVE' },
  { src: 'ADT46', site: 'BKF', op: 'LEBO', start: 36005, end: 36012, hrs: 7, status: 'ACTIVE' },
  {
    src: 'ADT69',
    site: 'BKF',
    op: 'NKOSINATHI',
    start: 38616,
    end: 38624,
    hrs: 8,
    status: 'ACTIVE',
  },
  { src: 'ADT73', site: 'BKF', op: null, start: 31526, end: 31533, hrs: 7, status: 'ACTIVE' },
  { src: 'ADT77', site: 'BKF', op: null, start: 11, end: 11, hrs: 0, status: 'BREAKDOWN' },
  { src: 'ADT79', site: 'BKF', op: 'THABO', start: 29484, end: 29489, hrs: 5, status: 'ACTIVE' },
  { src: 'ADT80', site: 'BKF', op: null, start: 32017, end: 32017, hrs: 0, status: 'STANDBY' },
  {
    src: 'ADT87',
    site: 'BKF',
    op: 'MOLEBOHENG',
    start: 31427,
    end: 31434,
    hrs: 7,
    status: 'ACTIVE',
  },
  { src: 'ADT91', site: 'BKF', op: null, start: 27797, end: 27797, hrs: 0, status: 'BREAKDOWN' },
  { src: 'DT102', site: 'BKF', op: 'NELL', start: 15827, end: 15835, hrs: 8, status: 'ACTIVE' },
  {
    src: 'DT103',
    site: 'BKF',
    op: 'ZAMOKUHLE',
    start: 15602,
    end: 15610,
    hrs: 8,
    status: 'ACTIVE',
  },
  { src: 'EXC48', site: 'BKF', op: 'XHAKAZA', start: 15899, end: 15907, hrs: 8, status: 'ACTIVE' },
  { src: 'EXC53', site: 'BKF', op: 'MUDUWANA', start: 50831, end: 50838, hrs: 7, status: 'ACTIVE' },
  { src: 'BD26', site: 'BKF', op: null, start: 29052, end: 29052, hrs: 0, status: 'BREAKDOWN' },
  { src: 'BD24', site: 'BKF', op: 'BONGANI', start: 38916, end: 38921, hrs: 5, status: 'ACTIVE' },
  { src: 'BD35', site: 'BKF', op: 'MANDLA', start: 19116, end: 19121, hrs: 5, status: 'ACTIVE' },
  { src: 'G24', site: 'BKF', op: 'NKOSI', start: 13857, end: 13865, hrs: 8, status: 'ACTIVE' },
  {
    src: 'DR12',
    site: 'BKF',
    op: 'SIZWE',
    start: 7312,
    end: 7318,
    hrs: 6,
    status: 'ACTIVE',
    blockDrilled: 'SS04-03/04',
    holesDrilled: 16,
    metersDrilled: 219,
  },
  { src: 'ROLLER', site: 'BKF', op: null, start: 1345, end: 1345, hrs: 0, status: 'STANDBY' },
  { src: 'TLB04', site: 'BKF', op: null, start: 21131, end: 21131, hrs: 0, status: 'BREAKDOWN' },
  { src: 'W10', site: 'BKF', op: 'PHILLIP', start: 30666, end: 30668, hrs: 2, status: 'ACTIVE' },
  { src: 'CKN04', site: 'BKF', op: null, start: 1327, end: 1327, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'CMH LPX05',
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
    start: 7795.1,
    end: 7795.1,
    hrs: 0,
    status: 'STANDBY',
  },
  {
    src: 'CMH LPX278',
    site: 'BKF',
    op: null,
    start: 6766.9,
    end: 6766.9,
    hrs: 0,
    status: 'STANDBY',
  },

  // EXT (32)
  { src: 'RDT17', site: 'EXT', op: 'LUNGA', start: 22453, end: 22461, hrs: 8, status: 'ACTIVE' },
  { src: 'RDT20', site: 'EXT', op: null, start: 21051, end: 21051, hrs: 0, status: 'BREAKDOWN' },
  { src: 'RDT25', site: 'EXT', op: 'SONTO', start: 15213, end: 15221, hrs: 8, status: 'ACTIVE' },
  { src: 'RDT26', site: 'EXT', op: 'MTHETHWA', start: 15476, end: 15479, hrs: 3, status: 'ACTIVE' },
  { src: 'RDT34', site: 'EXT', op: 'MASILELA', start: 25003, end: 25011, hrs: 8, status: 'ACTIVE' },
  { src: 'RDT35', site: 'EXT', op: 'EVANS', start: 25332, end: 25338, hrs: 6, status: 'ACTIVE' },
  {
    src: 'RDT36',
    site: 'EXT',
    op: 'KABELO',
    start: 25545,
    end: 25453,
    hrs: 8,
    status: 'ACTIVE',
    valStatus: 'FAILED',
    valNotes: 'Source reading: end SMU (25453) lower than start SMU (25545)',
  },
  {
    src: 'RDT37',
    site: 'EXT',
    op: 'MTHOKOZISI',
    start: 24377,
    end: 24385,
    hrs: 8,
    status: 'ACTIVE',
  },
  { src: 'RDT39', site: 'EXT', op: 'MNGUNI', start: 24872, end: 24878, hrs: 6, status: 'ACTIVE' },
  {
    src: 'EXC21',
    site: 'EXT',
    op: 'MABILISO',
    start: 52670,
    end: 52677,
    hrs: 3,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Reported hours (3) differ from SMU delta (7: 52670-52677; haulage section shows 8h)',
  },
  { src: 'EXC22', site: 'EXT', op: 'MOHAPI', start: 47543, end: 47546, hrs: 3, status: 'ACTIVE' },
  {
    src: 'EXC24',
    site: 'EXT',
    op: 'MURETSELE',
    start: 43105,
    end: 43112,
    hrs: 7,
    status: 'ACTIVE',
  },
  { src: 'EXC39', site: 'EXT', op: 'JOSIA', start: 25630, end: 25637, hrs: 7, status: 'ACTIVE' },
  { src: 'BD33', site: 'EXT', op: 'VICTOR', start: 17163, end: 17168, hrs: 5, status: 'ACTIVE' },
  { src: 'BD34', site: 'EXT', op: 'SIPHO', start: 34971, end: 34974, hrs: 3, status: 'ACTIVE' },
  { src: 'BD29', site: 'EXT', op: 'BIGBOY', start: 34021, end: 34028, hrs: 7, status: 'ACTIVE' },
  { src: 'BD39', site: 'EXT', op: 'AMOS', start: 25468, end: 25475, hrs: 7, status: 'ACTIVE' },
  { src: 'BD43', site: 'EXT', op: 'GODFREY', start: 15107, end: 15115, hrs: 8, status: 'ACTIVE' },
  { src: 'G25', site: 'EXT', op: 'SIPHO', start: 6051, end: 6059, hrs: 8, status: 'ACTIVE' },
  { src: 'FB18', site: 'EXT', op: 'LEBONE', start: 36008, end: 36013, hrs: 5, status: 'ACTIVE' },
  { src: 'FB25', site: 'EXT', op: 'HAPPINES', start: 316, end: 318, hrs: 2, status: 'ACTIVE' },
  { src: 'WB04', site: 'EXT', op: 'MPOFU', start: 29904, end: 29909, hrs: 5, status: 'ACTIVE' },
  { src: 'WB06', site: 'EXT', op: 'LEBO', start: 43912, end: 43916, hrs: 4, status: 'ACTIVE' },
  {
    src: 'DR02',
    site: 'EXT',
    op: 'MKHONTO',
    start: 22435,
    end: 22438,
    hrs: 3,
    status: 'ACTIVE',
    blockDrilled: 'EX12-04/05',
    holesDrilled: 2,
    metersDrilled: 55.2,
  },
  {
    src: 'DR06',
    site: 'EXT',
    op: 'KHOZA',
    start: 20223,
    end: 20227,
    hrs: 4,
    status: 'ACTIVE',
    blockDrilled: 'EX12-04/05',
    holesDrilled: 6,
    metersDrilled: 150,
  },
  { src: 'DR07', site: 'EXT', op: null, start: 19534, end: 19534, hrs: 0, status: 'BREAKDOWN' },
  { src: 'DR08', site: 'EXT', op: 'ELIJAH', start: 525, end: 528, hrs: 3, status: 'ACTIVE' },
  { src: 'CPC LP05', site: 'EXT', op: null, start: 5362, end: 5362, hrs: 0, status: 'STANDBY' },
  { src: 'LPX105', site: 'EXT', op: null, start: 6488.0, end: 6488.0, hrs: 0, status: 'STANDBY' },
  { src: 'LPX59', site: 'EXT', op: null, start: 2476.4, end: 2476.4, hrs: 0, status: 'STANDBY' },
  { src: 'LPX107', site: 'EXT', op: null, start: 17299, end: 17299, hrs: 0, status: 'STANDBY' },
  { src: 'LPX144', site: 'EXT', op: null, start: 7783.9, end: 7783.9, hrs: 0, status: 'STANDBY' },

  // PLANT (23)
  { src: 'ADT12', site: 'PLANT', op: null, start: 44615, end: 44615, hrs: 0, status: 'STANDBY' },
  {
    src: 'ADT13',
    site: 'PLANT',
    op: null,
    start: 41554,
    end: 41561,
    hrs: 0,
    status: 'STANDBY',
    valStatus: 'WARNING',
    valNotes: 'Reported 0 STANDBY but SMU increased by 7 (41554-41561)',
  },
  { src: 'ADT14', site: 'PLANT', op: 'BONGI', start: 29716, end: 29722, hrs: 6, status: 'ACTIVE' },
  { src: 'ADT15', site: 'PLANT', op: 'HAPPY', start: 44283, end: 44289, hrs: 6, status: 'ACTIVE' },
  { src: 'ADT30', site: 'PLANT', op: 'NTANDO', start: 40411, end: 40417, hrs: 6, status: 'ACTIVE' },
  { src: 'ADT42', site: 'PLANT', op: 'NTHABI', start: 46824, end: 46831, hrs: 7, status: 'ACTIVE' },
  {
    src: 'ADT61',
    site: 'PLANT',
    op: 'WELCOME',
    start: 50679,
    end: 50684,
    hrs: 5,
    status: 'ACTIVE',
  },
  { src: 'FEL17', site: 'PLANT', op: null, start: 48728, end: 48728, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'FEL22',
    site: 'PLANT',
    op: null,
    start: 44712,
    end: 44718,
    hrs: 0,
    status: 'BREAKDOWN',
    valStatus: 'WARNING',
    valNotes: 'Reported 0 BREAKDOWN but SMU increased by 6 (44712-44718)',
  },
  { src: 'FEL31', site: 'PLANT', op: 'XABA', start: 33730, end: 33735, hrs: 5, status: 'ACTIVE' },
  {
    src: 'FEL35',
    site: 'PLANT',
    op: 'BERNARD',
    start: 22903,
    end: 22910,
    hrs: 7,
    status: 'ACTIVE',
  },
  { src: 'FEL36', site: 'PLANT', op: 'THABO', start: 22878, end: 22883, hrs: 5, status: 'ACTIVE' },
  { src: 'FEL41', site: 'PLANT', op: 'DANIEL', start: 15960, end: 15969, hrs: 9, status: 'ACTIVE' },
  {
    src: 'FEL48',
    site: 'PLANT',
    op: 'FRANCISCO',
    start: 23070,
    end: 23077,
    hrs: 7,
    status: 'ACTIVE',
  },
  {
    src: 'FEL50',
    site: 'PLANT',
    op: 'THEMBINKOS',
    start: 8375,
    end: 8384,
    hrs: 9,
    status: 'ACTIVE',
  },
  { src: 'FEL58', site: 'PLANT', op: 'ABEL', start: 2655, end: 2662, hrs: 7, status: 'ACTIVE' },
  { src: 'FEL59', site: 'PLANT', op: 'PATRICK', start: 1698, end: 1705, hrs: 7, status: 'ACTIVE' },
  { src: 'EXC12', site: 'PLANT', op: 'CLARA', start: 44326, end: 44332, hrs: 6, status: 'ACTIVE' },
  { src: 'CR006', site: 'PLANT', op: 'DIPUO', start: 7251, end: 7255, hrs: 4, status: 'ACTIVE' },
  { src: 'LP01', site: 'PLANT', op: null, start: 7705.3, end: 7705.3, hrs: 0, status: 'STANDBY' },
  { src: 'LP08', site: 'PLANT', op: null, start: 12778.1, end: 12778.1, hrs: 0, status: 'STANDBY' },
  { src: 'GEN006', site: 'PLANT', op: null, start: 576, end: 576, hrs: 0, status: 'STANDBY' },
  { src: 'GEN007', site: 'PLANT', op: null, start: 603, end: 603, hrs: 0, status: 'STANDBY' },
];

const EXCAVATOR_GROUPS = [
  {
    src: 'EXC48',
    site: 'BKF',
    block: 'SS02/05/06',
    blockKey: 'SS02/05/06',
    material: '2#UPPER',
    actMaterial: 'Coal',
    op: 'MOHAPI',
    hrs: 8,
    unit: 'tonnes',
    perLoad: 20.3,
    trucks: [
      { src: 'ADT79', loads: 18 },
      { src: 'ADT80', loads: 9 },
      { src: 'RDT87', loads: 18 },
      { src: 'DT102', loads: 18 },
      { src: 'DT103', loads: 17 },
    ],
  },
  {
    src: 'EXC53',
    site: 'BKF',
    block: 'SS02/03/02',
    blockKey: 'SS02/03/02',
    material: 'OB',
    actMaterial: 'Waste',
    op: 'MUDUWANA',
    hrs: 7,
    unit: 'bcm',
    perLoad: 14.0,
    trucks: [
      { src: 'ADT35', loads: 27 },
      { src: 'ADT46', loads: 38 },
      { src: 'ADT69', loads: 38 },
      { src: 'ADT73', loads: 37 },
    ],
  },
  {
    src: 'EXC21',
    site: 'EXT',
    block: 'EX11-04',
    blockKey: 'EX11-04',
    material: '2#UPPER',
    actMaterial: 'Coal',
    op: 'MABILISO',
    hrs: 8,
    unit: 'tonnes',
    perLoad: 40.6,
    trucks: [
      { src: 'RDT35', loads: 20 },
      { src: 'RDT36', loads: 23 },
      { src: 'RDT37', loads: 9 },
      { src: 'RDT34', loads: 17 },
    ],
  },
  {
    src: 'EXC22',
    site: 'EXT',
    block: 'EX11-05',
    blockKey: 'EX11-04',
    material: 'RH',
    actMaterial: 'Waste',
    op: 'MOHAPI',
    hrs: 3,
    unit: 'bcm',
    perLoad: 28.0,
    trucks: [
      { src: 'RDT26', loads: 8 },
      { src: 'RDT37', loads: 7 },
    ],
  },
  {
    src: 'EXC24',
    site: 'EXT',
    block: 'EX11-04',
    blockKey: 'EX11-04',
    material: '2#UPPER',
    actMaterial: 'Coal',
    op: 'MURETSELE',
    hrs: 7,
    unit: 'tonnes',
    perLoad: 40.6,
    trucks: [
      { src: 'RDT17', loads: 21 },
      { src: 'RDT26', loads: 3 },
      { src: 'RDT39', loads: 21 },
      { src: 'RDT25', loads: 16 },
    ],
  },
  {
    src: 'EXC39',
    site: 'EXT',
    block: 'EX11-04',
    blockKey: 'EX11-04',
    material: '2#UPPER',
    actMaterial: 'Coal',
    op: 'JOSIA',
    hrs: 2,
    unit: 'tonnes',
    perLoad: 40.6,
    trucks: [
      { src: 'RDT25', loads: 5 },
      { src: 'RDT34', loads: 5 },
      { src: 'RDT37', loads: 4 },
    ],
  },
];

const ROLLOVER_ROWS = [
  {
    src: 'BD29',
    site: 'EXT',
    op: 'BIGBOY',
    start: 34021,
    end: 34028,
    hrs: 7,
    factor: 250,
    bcm: 1750,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD33',
    site: 'EXT',
    op: 'VICTOR',
    start: 17163,
    end: 17168,
    hrs: 5,
    factor: 250,
    bcm: 1250,
    note: 'Old stockpile rollover (source typo 37163-37168 -> 17163-17168)',
  },
  {
    src: 'BD34',
    site: 'EXT',
    op: 'SIPHO',
    start: 34971,
    end: 34974,
    hrs: 3,
    factor: 250,
    bcm: 750,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD39',
    site: 'EXT',
    op: 'AMOS',
    start: 25468,
    end: 25475,
    hrs: 7,
    factor: 250,
    bcm: 1750,
    note: 'Old stockpile rollover',
  },
];

const ANCILLARY_ROWS = [
  { src: 'BD24', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING TIPPING AREA' },
  { src: 'BD35', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING TIPPING AREA' },
  {
    src: 'G24',
    site: 'BKF',
    type: 'haul_road_maintenance',
    notes: 'MAINTAINING HAUL ROADS, RAMPS AND LOADINGS',
  },
  { src: 'W10', site: 'BKF', type: 'dust_suppression', notes: 'DUST SUPPRESSION' },
  { src: 'FB18', site: 'BKF', type: 'diesel_refuelling', notes: 'REFILLING DIESEL' },
  { src: 'FB25', site: 'BKF', type: 'diesel_refuelling', notes: 'REFILLING DIESEL' },
  {
    src: 'DR12',
    site: 'BKF',
    type: 'drilling_ob',
    notes: 'DRILLING OB (BLOCK SS04/03/04, 16 holes, 219m, 3h delay)',
  },
  { src: 'BD43', site: 'EXT', type: 'dump_area_pushing', notes: 'PUSHING TIPPING AREA OF IB' },
  { src: 'BD29', site: 'EXT', type: 'DOZER_SUPPORT', notes: 'PUSHING ROLLOVER ON OLD STOCKPILE' },
  { src: 'BD33', site: 'EXT', type: 'DOZER_SUPPORT', notes: 'PUSHING ROLLOVER ON OLD STOCKPILE' },
  { src: 'BD34', site: 'EXT', type: 'DOZER_SUPPORT', notes: 'PUSHING ROLLOVER ON OLD STOCKPILE' },
  { src: 'BD39', site: 'EXT', type: 'DOZER_SUPPORT', notes: 'PUSHING ROLLOVER ON OLD STOCKPILE' },
  { src: 'WB04', site: 'EXT', type: 'WATER_BOWSER', notes: 'DUST SUPPRESSION' },
  { src: 'WB06', site: 'EXT', type: 'WATER_BOWSER', notes: 'DUST SUPPRESSION' },
  {
    src: 'DR02',
    site: 'EXT',
    type: 'drilling_ob',
    notes: 'DRILLING OB (EX12-04/05, 2 holes, 55.2m, 5h delay)',
  },
  {
    src: 'DR06',
    site: 'EXT',
    type: 'drilling_ob',
    notes: 'DRILLING OB (EX12-04/05, 6 holes, 150m, 4h delay)',
  },
];

const BREAKDOWN_ROWS = [
  { src: 'ADT91', site: 'BKF', mins: 720, reason: '12HRS NO 5 PROPSHAFT', sev: 'critical' },
  {
    src: 'LP01',
    site: 'PLANT',
    mins: 720,
    reason: '12HRS NO 220 VOLT GENERATOR NOT FUNCTIONING',
    sev: 'medium',
  },
  {
    src: 'LP08',
    site: 'PLANT',
    mins: 720,
    reason: '12HRS NO 220 VOLT GENERATOR NOT FUNCTIONING',
    sev: 'medium',
  },
  {
    src: 'ADT77',
    site: 'BREDELL',
    mins: 720,
    reason: 'ARTICULATION BUSH BOLTS BROKEN (AT BREDELL)',
    sev: 'critical',
  },
  { src: 'EXC22', site: 'EXT', mins: 720, reason: 'LEAKING HYDRAULIC OIL', sev: 'high' },
  { src: 'RDT20', site: 'EXT', mins: 720, reason: 'FRAME BUSH WORN', sev: 'high' },
  {
    src: 'DR07',
    site: 'EXT',
    mins: 720,
    reason: '12HRS WAITING FOR FINAL DRIVE FROM HEAD OFFICE',
    sev: 'critical',
  },
  {
    src: 'BD26',
    site: 'BREDELL',
    mins: 720,
    reason: '12HRS ENGINE FAILURE (AT BREDELL)',
    sev: 'critical',
  },
  {
    src: 'ADT61',
    site: 'PLANT',
    mins: 720,
    reason: '12HRS TRANSMISSION FAILURE PARTS ON ORDER',
    sev: 'critical',
  },
  {
    src: 'L17',
    site: 'BREDELL',
    mins: 720,
    reason: 'THROUGH SHAFT BEARING FAILURE (AT BREDELL)',
    sev: 'critical',
  },
  {
    src: 'TLB04',
    site: 'BKF',
    mins: 720,
    reason: 'BREAKDOWN (0h worked, SMU 21131)',
    sev: 'medium',
  },
  {
    src: 'CKN04',
    site: 'BKF',
    mins: 720,
    reason: 'BREAKDOWN (0h worked, SMU 01327)',
    sev: 'medium',
  },
  {
    src: 'FEL17',
    site: 'PLANT',
    mins: 720,
    reason: 'AT BREDELL (0h worked, SMU 48728)',
    sev: 'critical',
  },
  {
    src: 'FEL22',
    site: 'PLANT',
    mins: 720,
    reason: 'BREAKDOWN (0h worked, SMU 44712-44718)',
    sev: 'medium',
  },
];

const DRILL_OPERATIONS_DATA = [
  {
    src: 'DR06',
    site: 'EXT',
    block: 'EX12-04/05',
    open: 20223,
    close: 20227,
    op: 'KHOZA',
    holes: 6,
    meters: 150,
    prodDelaysHrs: 4,
    prodDelaysMins: 240,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'O/B drilling EX12-04/05 (4h worked, 4h changing rods & safety awareness campaign)',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR02',
    site: 'EXT',
    block: 'EX12-04/05',
    open: 22435,
    close: 22438,
    op: 'MKHONTO',
    holes: 2,
    meters: 55.2,
    prodDelaysHrs: 5,
    prodDelaysMins: 300,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes:
      'O/B drilling EX12-04/05 (3h worked, 5h replacement of 2 rods & drill bit + safety awareness campaign)',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR12',
    site: 'BKF',
    block: 'SS04-03/04',
    open: 7312,
    close: 7318,
    op: 'SIZWE',
    holes: 16,
    meters: 219,
    prodDelaysHrs: 3,
    prodDelaysMins: 180,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes:
      'O/B drilling SS04-03/04 (6h worked, 3h mechanical start up & safety awareness campaign)',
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
  {
    src: 'DR08',
    site: 'EXT',
    block: null,
    open: 525,
    close: 528,
    op: 'ELIJAH',
    holes: null,
    meters: null,
    prodDelaysHrs: 0,
    prodDelaysMins: 0,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: '3h worked; holes and meters_drilled not supplied in source report',
    valStatus: 'WARNING',
    valNotes: 'holes and meters_drilled not supplied in source report',
  },
];

async function main() {
  console.log(
    `=== Backlog Ingestion 2026-12-03 Day Shift C (${isApply ? 'APPLY' : 'DRY-RUN'}) ===`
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
    `✅ All ${MACHINE_HOURS_DATA.length} registered machines resolved (unregistered skipped: LDV53)`
  );

  if (!isApply) {
    console.log(
      `Dry-run summary: ${totalLoads} loads, ${totalBcm} BCM waste, ${totalTonnes.toFixed(1)} t coal, 5500 BCM rollover.`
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
      operator_name: 'Shift C Control Room',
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
      notes: `Production Report 03/12/2026 Day Shift C (05:45-18:00). Source report ${SOURCE_REPORT_ID}.`,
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
      coal_tonnes: 7470.4,
      waste_tonnes: 0,
    });
  }
  console.log(`2. daily_logs (${DAILY_LOG_ID}) + production_logs (7470.4t coal)`);

  // 3. machine_hours (81, chunked)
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

  // 4. machine_operations (81, chunked)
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

  // 5. excavator_haul_logs (6) + excavator_truck_tallies (21)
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
      delays_text: null,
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
  console.log(`5. excavator_haul_logs (6) + excavator_truck_tallies (21) synced`);

  // 6. excavator_activity (7) + excavator_dumper_assignments (21)
  const existingAct = await rest(
    'GET',
    `excavator_activity?activity_date=eq.${SHIFT_DATE}&shift_type=eq.${SHIFT_TYPE}&select=id,machine_id`
  );
  const actByExc = new Map(existingAct.map((r) => [r.machine_id, r]));
  for (const g of EXCAVATOR_GROUPS) {
    const exc = resolveMachine(g.src);
    const totalLoads = g.trucks.reduce((s, t) => s + t.loads, 0);
    const totalTonnes = g.unit === 'tonnes' ? Number((totalLoads * g.perLoad).toFixed(2)) : null;
    const actPayload = {
      department_id: PRODUCTION_DEPT_ID,
      machine_id: exc.id,
      operator_id: resolveOperatorId(g.op),
      activity_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      passes: 0,
      loads: totalLoads,
      material_type: g.actMaterial,
      estimated_tonnes: totalTonnes,
      site_id: SITES[g.site],
      block_mined_id: BLOCKS[g.blockKey] || null,
      daily_log_id: DAILY_LOG_ID,
      daily_log_date: SHIFT_DATE,
      notes: `${g.block} (${g.material}, ${g.hrs}h)`,
    };
    let actId;
    if (actByExc.has(exc.id)) {
      actId = actByExc.get(exc.id).id;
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
    for (const t of g.trucks) {
      const trk = resolveMachine(t.src);
      const key = `${trk.id}:${g.actMaterial}`;
      const payload = {
        excavator_activity_id: actId,
        dumper_machine_id: trk.id,
        material_type: g.actMaterial,
        total_loads: t.loads,
        total_bcm: Number((t.loads * g.perLoad).toFixed(2)),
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
  const ex12 = resolveMachine('EXC12');
  if (!actByExc.has(ex12.id)) {
    await rest('POST', 'excavator_activity', {
      department_id: PRODUCTION_DEPT_ID,
      machine_id: ex12.id,
      operator_id: resolveOperatorId('CLARA'),
      activity_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      passes: 0,
      loads: 0,
      material_type: 'Plant - ROM Feed',
      site_id: SITES.PLANT,
      daily_log_id: DAILY_LOG_ID,
      daily_log_date: SHIFT_DATE,
      notes: 'Plant ROM Feed 6h (CLARA)',
    });
  }
  console.log(`6. excavator_activity (7) + excavator_dumper_assignments (21) synced`);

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
  console.log(`7. dozer_rollover_logs (4) + dozer_rolls (4) synced (5,500 BCM)`);

  // 8. ancillary_shift_logs (16)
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
        activity_notes: a.notes,
      });
    }
  }
  console.log(`8. ancillary_shift_logs: ${ANCILLARY_ROWS.length} synced`);

  // 9. breakdowns (14) + engineering_notes (14)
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
      action_taken: `Logged from 03/12/2026 Day Shift C report (${b.site})`,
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

  // 10. drill_operations (5) -> DRILLING_DEPT_ID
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
