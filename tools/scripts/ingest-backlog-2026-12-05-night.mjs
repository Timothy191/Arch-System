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
 * Idempotent backlog ingestion for 2026-12-05 Night Shift (Crew C, 17:45-06:00)
 * Production Report + Drilling End-of-Shift Report.
 *
 * Usage:
 *   node tools/scripts/ingest-backlog-2026-12-05-night.mjs          # dry-run
 *   node tools/scripts/ingest-backlog-2026-12-05-night.mjs --apply  # apply + refresh_production_summary()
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
  'SS02-03-02': '2d89bbba-8784-4248-9de2-4242577aa6b0',
  'EX11-04': '69a73922-161c-48e3-9199-57fe0c96e229',
  'EX12-04-05': 'b61a2980-702d-4d43-b240-e0ad983452da',
};

const SHIFT_DATE = '2026-12-05';
const SHIFT_TYPE = 'night';
const START_TIME = '17:45:00';
const END_TIME = '06:00:00';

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
  DT42: 'DT-42',
  DT14: 'DT-14',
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

const SOURCE_REPORT_NARRATIVE = `05/12/2026 | 17:45-06:00 | NIGHT SHIFT / C
BKF: EXC22 OB 2ADTs (SS02-03-02, MOHAPI) 74 loads = 1,036m³ (11h); EXC48 RH 4ADTs (SS02/05/06, MOHAPI) 36 loads = 504m³ (2h); EXC48 IB 4ADTs (SS02/05/06, MOHAPI) 108 loads = 1,512m³ (10h); EXC53 OB 4ADTs (SS02/03/02, MUDUWANA) 84 loads = 1,176m³ (10h). NO ROLLOVER. DR12 drilling OB SS04/02/03.
EXTENSION: EXC21 RH 2RDTs (EX14-05, MABILISO) 71 loads = 1,988m³ (10h); EXC24 RH 2RDTs (EX11-04, MOHAPI) 35 loads = 980m³ (5h); EXC24 2#UPPER 2RDTs (EX11-04, MOHAPI) 24 loads = 974.4t (3h); EXC39 RH 3RDTs (EX11-04, JOSIA) 55 loads = 1,540m³ (5h); EXC39 2#UPPER 3RDTs (EX11-04, JOSIA) 33 loads = 1,339.8t (5h).
ROLLOVER: BD29 9h x 250 = 2,250; BD33 9h x 250 = 2,250; BD34 5h x 250 = 1,250; BD39 8h x 250 = 2,000.
PLANT: ADT12-15, ADT30, ADT42, ADT61, FEL17, FEL22, FEL31, FEL35, FEL36, FEL41, FEL48, FEL50, FEL58, FEL59, FEL60, EXC12, CR006, LP01, LP08, GEN006, GEN007.
DRILLING END OF SHIFT: DR06 (Khoza, EX12-04-05, cut off line, 10 holes, 288.2m, 9h worked, 1h diesel/water); DR02 (Mkhonto, Ex12-04-05, Pre-Split, 10 holes, 329.9m, 9h worked, 1h diesel/water); DR12 (Sizwe, SS04-03/04, O/B, 19 holes, 242.5m, 10h worked, 30m diesel); DR07 (waiting for final drive from H.O).`;

// 82 registered machines (27 BKF + 31 EXT + 24 PLANT)
const MACHINE_HOURS_DATA = [
  // BKF (27)
  { src: 'ADT34', site: 'BKF', op: 'ZAKHE', start: 38793, end: 38803, hrs: 10, status: 'ACTIVE' },
  { src: 'ADT35', site: 'BKF', op: 'BONGANI', start: 32921, end: 32921, hrs: 0, status: 'STANDBY' },
  { src: 'ADT46', site: 'BKF', op: 'FANKIE', start: 36042, end: 36053, hrs: 11, status: 'ACTIVE' },
  { src: 'ADT69', site: 'BKF', op: 'BONGANI', start: 38657, end: 38666, hrs: 9, status: 'ACTIVE' },
  { src: 'ADT73', site: 'BKF', op: 'VUSI', start: 31569, end: 31580, hrs: 11, status: 'ACTIVE' },
  { src: 'ADT77', site: 'BKF', op: null, start: 11, end: 11, hrs: 0, status: 'BREAKDOWN' },
  { src: 'ADT79', site: 'BKF', op: 'THABO', start: 29521, end: 29532, hrs: 11, status: 'ACTIVE' },
  { src: 'ADT80', site: 'BKF', op: 'THABO', start: 32052, end: 32061, hrs: 9, status: 'ACTIVE' },
  {
    src: 'ADT87',
    site: 'BKF',
    op: 'MOLEBOHENG',
    start: 31473,
    end: 31484,
    hrs: 11,
    status: 'ACTIVE',
  },
  { src: 'ADT91', site: 'BKF', op: null, start: 27797, end: 27797, hrs: 0, status: 'BREAKDOWN' },
  { src: 'DT102', site: 'BKF', op: 'NELL', start: 15869, end: 15880, hrs: 11, status: 'ACTIVE' },
  {
    src: 'DT103',
    site: 'BKF',
    op: 'ZAMOKUHLE',
    start: 15645,
    end: 15649,
    hrs: 4,
    status: 'ACTIVE',
  },
  { src: 'EXC22', site: 'BKF', op: 'MOHAPI', start: 47579, end: 47590, hrs: 11, status: 'ACTIVE' },
  { src: 'EXC48', site: 'BKF', op: 'XHAKAZA', start: 15943, end: 15953, hrs: 10, status: 'ACTIVE' },
  {
    src: 'EXC53',
    site: 'BKF',
    op: 'MUDUWANA',
    start: 50873,
    end: 50883,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'BD26', site: 'BKF', op: null, start: 29052, end: 29052, hrs: 0, status: 'BREAKDOWN' },
  { src: 'BD24', site: 'BKF', op: 'MANDLA', start: 38950, end: 38960, hrs: 10, status: 'ACTIVE' },
  { src: 'BD35', site: 'BKF', op: 'BLESSING', start: 19156, end: 19166, hrs: 10, status: 'ACTIVE' },
  { src: 'G24', site: 'BKF', op: 'PALEDI', start: 13899, end: 13908, hrs: 9, status: 'ACTIVE' },
  {
    src: 'DR12',
    site: 'BKF',
    op: 'SIZWE',
    start: 7334,
    end: 7344,
    hrs: 10,
    status: 'ACTIVE',
    blockDrilled: 'SS04-03/04',
    holesDrilled: 19,
    metersDrilled: 242.5,
  },
  { src: 'ROLLER', site: 'BKF', op: null, start: 1345, end: 1345, hrs: 0, status: 'STANDBY' },
  { src: 'TLB04', site: 'BKF', op: null, start: 21131, end: 21131, hrs: 0, status: 'BREAKDOWN' },
  { src: 'W10', site: 'BKF', op: 'PHILLIP', start: 30680, end: 30686, hrs: 6, status: 'ACTIVE' },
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
    start: 7827.6,
    end: 7837.6,
    hrs: 10.3,
    status: 'ACTIVE',
  },
  {
    src: 'CMH LPX278',
    site: 'BKF',
    op: null,
    start: 6799.2,
    end: 6809.5,
    hrs: 10.3,
    status: 'ACTIVE',
  },

  // EXT (31)
  { src: 'RDT17', site: 'EXT', op: 'LUNGA', start: 22493, end: 22502, hrs: 9, status: 'ACTIVE' },
  { src: 'RDT20', site: 'EXT', op: null, start: 21051, end: 21051, hrs: 0, status: 'BREAKDOWN' },
  { src: 'RDT25', site: 'EXT', op: 'SONTO', start: 15256, end: 15266, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT26', site: 'EXT', op: null, start: 15511, end: 15511, hrs: 0, status: 'BREAKDOWN' },
  { src: 'RDT34', site: 'EXT', op: 'MASILELA', start: 25041, end: 25050, hrs: 9, status: 'ACTIVE' },
  { src: 'RDT35', site: 'EXT', op: 'EVANS', start: 25362, end: 25372, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT36', site: 'EXT', op: 'TEBOGO', start: 25582, end: 25592, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT37', site: 'EXT', op: 'LEFA', start: 24409, end: 24418, hrs: 9, status: 'ACTIVE' },
  { src: 'RDT39', site: 'EXT', op: 'MNGUNI', start: 24905, end: 24914, hrs: 9, status: 'ACTIVE' },
  {
    src: 'EXC21',
    site: 'EXT',
    op: 'MABILISO',
    start: 52695,
    end: 52705,
    hrs: 10,
    status: 'ACTIVE',
  },
  {
    src: 'EXC24',
    site: 'EXT',
    op: 'MURETSELE',
    start: 43146,
    end: 43154,
    hrs: 8,
    status: 'ACTIVE',
  },
  { src: 'EXC39', site: 'EXT', op: 'JOSIA', start: 25667, end: 25677, hrs: 10, status: 'ACTIVE' },
  { src: 'BD33', site: 'EXT', op: 'VICTOR', start: 17200, end: 17209, hrs: 9, status: 'ACTIVE' },
  { src: 'BD34', site: 'EXT', op: 'BIGBOY', start: 35008, end: 35013, hrs: 5, status: 'ACTIVE' },
  { src: 'BD29', site: 'EXT', op: 'LUCKY', start: 34061, end: 34070, hrs: 9, status: 'ACTIVE' },
  { src: 'BD39', site: 'EXT', op: 'AMOS', start: 25507, end: 25515, hrs: 8, status: 'ACTIVE' },
  { src: 'BD43', site: 'EXT', op: 'GODFREY', start: 15146, end: 15156, hrs: 10, status: 'ACTIVE' },
  { src: 'G25', site: 'EXT', op: 'SIPHO', start: 6093, end: 6102, hrs: 9, status: 'ACTIVE' },
  { src: 'FB18', site: 'EXT', op: 'LEBONE', start: 36030, end: 36034, hrs: 4, status: 'ACTIVE' },
  { src: 'FB25', site: 'EXT', op: 'HAPPINES', start: 337, end: 345, hrs: 8, status: 'ACTIVE' },
  { src: 'WB04', site: 'EXT', op: 'MPOFU', start: 29912, end: 29915, hrs: 3, status: 'ACTIVE' },
  { src: 'WB06', site: 'EXT', op: 'LEBO', start: 43919, end: 43922, hrs: 3, status: 'ACTIVE' },
  {
    src: 'DR02',
    site: 'EXT',
    op: 'MKHONTO',
    start: 22462,
    end: 22471,
    hrs: 9,
    status: 'ACTIVE',
    blockDrilled: 'EX12-04-05',
    holesDrilled: 10,
    metersDrilled: 329.9,
  },
  {
    src: 'DR06',
    site: 'EXT',
    op: 'KHOZA',
    start: 20259,
    end: 20268,
    hrs: 9,
    status: 'ACTIVE',
    blockDrilled: 'EX12-04-05',
    holesDrilled: 10,
    metersDrilled: 288.2,
  },
  { src: 'DR07', site: 'EXT', op: null, start: 19534, end: 19534, hrs: 0, status: 'BREAKDOWN' },
  { src: 'DR08', site: 'EXT', op: null, start: 530, end: 530, hrs: 0, status: 'STANDBY' },
  { src: 'CPC LP05', site: 'EXT', op: null, start: 5362, end: 5362, hrs: 0, status: 'STANDBY' },
  { src: 'LPX105', site: 'EXT', op: null, start: 6488.0, end: 6488.0, hrs: 0, status: 'STANDBY' },
  { src: 'LPX59', site: 'EXT', op: null, start: 2476.4, end: 2476.4, hrs: 0, status: 'STANDBY' },
  { src: 'LPX107', site: 'EXT', op: null, start: 17299, end: 17299, hrs: 0, status: 'STANDBY' },
  { src: 'LPX144', site: 'EXT', op: null, start: 7800, end: 7811, hrs: 11, status: 'ACTIVE' },

  // PLANT (24)
  { src: 'ADT12', site: 'PLANT', op: null, start: 44615, end: 44615, hrs: 0, status: 'STANDBY' },
  { src: 'ADT13', site: 'PLANT', op: null, start: 41581, end: 41581, hrs: 0, status: 'STANDBY' },
  { src: 'ADT14', site: 'PLANT', op: 'BONGI', start: 29767, end: 29777, hrs: 10, status: 'ACTIVE' },
  { src: 'ADT15', site: 'PLANT', op: 'HAPPY', start: 44317, end: 44323, hrs: 6, status: 'ACTIVE' },
  { src: 'ADT30', site: 'PLANT', op: 'NTANDO', start: 40445, end: 40451, hrs: 6, status: 'ACTIVE' },
  { src: 'ADT42', site: 'PLANT', op: 'NTHABI', start: 46845, end: 46850, hrs: 5, status: 'ACTIVE' },
  {
    src: 'ADT61',
    site: 'PLANT',
    op: 'WELCOME',
    start: 50717,
    end: 50723,
    hrs: 6,
    status: 'ACTIVE',
  },
  { src: 'FEL17', site: 'PLANT', op: null, start: 48728, end: 48728, hrs: 0, status: 'BREAKDOWN' },
  { src: 'FEL22', site: 'PLANT', op: null, start: 44727, end: 44727, hrs: 0, status: 'STANDBY' },
  { src: 'FEL31', site: 'PLANT', op: 'XABA', start: 33760, end: 33766, hrs: 6, status: 'ACTIVE' },
  {
    src: 'FEL35',
    site: 'PLANT',
    op: 'BERNARD',
    start: 22938,
    end: 22949,
    hrs: 11,
    status: 'ACTIVE',
  },
  {
    src: 'FEL36',
    site: 'PLANT',
    op: 'THABO',
    start: 22905,
    end: 22914,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Reported hours (10) differ from SMU delta (9: 22905-22914)',
  },
  {
    src: 'FEL41',
    site: 'PLANT',
    op: 'DANIEL',
    start: 16003,
    end: 16013,
    hrs: 10,
    status: 'ACTIVE',
  },
  {
    src: 'FEL48',
    site: 'PLANT',
    op: 'FRANCISCO',
    start: 23111,
    end: 23118,
    hrs: 7,
    status: 'ACTIVE',
  },
  {
    src: 'FEL50',
    site: 'PLANT',
    op: 'THEMBINKOS',
    start: 8419,
    end: 8430,
    hrs: 11,
    status: 'ACTIVE',
  },
  { src: 'FEL58', site: 'PLANT', op: 'ABEL', start: 2690, end: 2699, hrs: 9, status: 'ACTIVE' },
  { src: 'FEL59', site: 'PLANT', op: 'PATRICK', start: 1739, end: 1748, hrs: 9, status: 'ACTIVE' },
  { src: 'FEL60', site: 'PLANT', op: null, start: 27, end: 27, hrs: 0, status: 'STANDBY' },
  { src: 'EXC12', site: 'PLANT', op: 'CLARA', start: 44360, end: 44369, hrs: 9, status: 'ACTIVE' },
  { src: 'CR006', site: 'PLANT', op: 'DIPUO', start: 7281, end: 7290, hrs: 9, status: 'ACTIVE' },
  { src: 'LP01', site: 'PLANT', op: null, start: 7705.3, end: 7705.3, hrs: 0, status: 'STANDBY' },
  { src: 'LP08', site: 'PLANT', op: null, start: 12778.1, end: 12778.1, hrs: 0, status: 'STANDBY' },
  { src: 'GEN006', site: 'PLANT', op: null, start: 576, end: 576, hrs: 0, status: 'STANDBY' },
  { src: 'GEN007', site: 'PLANT', op: null, start: 603, end: 603, hrs: 0, status: 'STANDBY' },
];

const EXCAVATOR_GROUPS = [
  {
    src: 'EXC22',
    site: 'BKF',
    block: 'SS02-03-02',
    blockKey: 'SS02-03-02',
    material: 'OB',
    actMaterial: 'Waste',
    op: 'MOHAPI',
    hrs: 11,
    unit: 'bcm',
    perLoad: 14.0,
    trucks: [
      { src: 'ADT69', loads: 38 },
      { src: 'ADT73', loads: 36 },
    ],
  },
  {
    src: 'EXC48',
    site: 'BKF',
    block: 'SS02/05/06 (RH)',
    blockKey: 'SS02/05/06',
    material: 'RH',
    actMaterial: 'Waste',
    op: 'MOHAPI',
    hrs: 2,
    unit: 'bcm',
    perLoad: 14.0,
    trucks: [
      { src: 'ADT80', loads: 8 },
      { src: 'DT102', loads: 9 },
      { src: 'DT103', loads: 10 },
      { src: 'ADT46', loads: 9 },
    ],
  },
  {
    src: 'EXC48',
    site: 'BKF',
    block: 'SS02/05/06 (IB)',
    blockKey: 'SS02/05/06',
    material: 'IB',
    actMaterial: 'Waste',
    op: 'MOHAPI',
    hrs: 10,
    unit: 'bcm',
    perLoad: 14.0,
    trucks: [
      { src: 'ADT80', loads: 29 },
      { src: 'DT102', loads: 27 },
      { src: 'DT103', loads: 25 },
      { src: 'ADT46', loads: 27 },
    ],
  },
  {
    src: 'EXC53',
    site: 'BKF',
    block: 'SS02/03/02',
    blockKey: 'SS02-03-02',
    material: 'OB',
    actMaterial: 'Waste',
    op: 'MUDUWANA',
    hrs: 10,
    unit: 'bcm',
    perLoad: 14.0,
    trucks: [
      { src: 'ADT34', loads: 14 },
      { src: 'ADT79', loads: 35 },
      { src: 'ADT87', loads: 35 },
    ],
  },
  {
    src: 'EXC21',
    site: 'EXT',
    block: 'EX14-05',
    blockKey: 'EX11-04',
    material: 'RH',
    actMaterial: 'Waste',
    op: 'MABILISO',
    hrs: 10,
    unit: 'bcm',
    perLoad: 28.0,
    trucks: [
      { src: 'RDT25', loads: 36 },
      { src: 'RDT39', loads: 35 },
    ],
  },
  {
    src: 'EXC24',
    site: 'EXT',
    block: 'EX11-04 (RH)',
    blockKey: 'EX11-04',
    material: 'RH',
    actMaterial: 'Waste',
    op: 'MOHAPI',
    hrs: 5,
    unit: 'bcm',
    perLoad: 28.0,
    trucks: [
      { src: 'RDT17', loads: 18 },
      { src: 'RDT36', loads: 17 },
    ],
  },
  {
    src: 'EXC24',
    site: 'EXT',
    block: 'EX11-04 (2#UPPER)',
    blockKey: 'EX11-04',
    material: '2#UPPER',
    actMaterial: 'Coal',
    op: 'MOHAPI',
    hrs: 3,
    unit: 'tonnes',
    perLoad: 40.6,
    trucks: [
      { src: 'RDT17', loads: 12 },
      { src: 'RDT36', loads: 12 },
    ],
  },
  {
    src: 'EXC39',
    site: 'EXT',
    block: 'EX11-04 (RH)',
    blockKey: 'EX11-04',
    material: 'RH',
    actMaterial: 'Waste',
    op: 'JOSIA',
    hrs: 5,
    unit: 'bcm',
    perLoad: 28.0,
    trucks: [
      { src: 'RDT34', loads: 18 },
      { src: 'RDT35', loads: 18 },
      { src: 'RDT37', loads: 19 },
    ],
  },
  {
    src: 'EXC39',
    site: 'EXT',
    block: 'EX11-04 (2#UPPER)',
    blockKey: 'EX11-04',
    material: '2#UPPER',
    actMaterial: 'Coal',
    op: 'JOSIA',
    hrs: 5,
    unit: 'tonnes',
    perLoad: 40.6,
    trucks: [
      { src: 'RDT34', loads: 11 },
      { src: 'RDT35', loads: 11 },
      { src: 'RDT37', loads: 11 },
    ],
  },
];

const ROLLOVER_ROWS = [
  {
    src: 'BD29',
    site: 'EXT',
    op: 'LUCKY',
    start: 34061,
    end: 34070,
    hrs: 9,
    factor: 250,
    bcm: 2250,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD33',
    site: 'EXT',
    op: 'VICTOR',
    start: 17200,
    end: 17209,
    hrs: 9,
    factor: 250,
    bcm: 2250,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD34',
    site: 'EXT',
    op: 'BIGBOY',
    start: 35008,
    end: 35013,
    hrs: 5,
    factor: 250,
    bcm: 1250,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD39',
    site: 'EXT',
    op: 'AMOS',
    start: 25507,
    end: 25515,
    hrs: 8,
    factor: 250,
    bcm: 2000,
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
  {
    src: 'DR12',
    site: 'BKF',
    type: 'drilling_ob',
    notes: 'DRILLING OB (SS04-03/04, 19 holes, 242.5m, 30m diesel)',
  },
  {
    src: 'BD43',
    site: 'EXT',
    type: 'dump_area_pushing',
    notes: 'PUSHING TIPPING AREA OF REHANDLE',
  },
  { src: 'BD29', site: 'EXT', type: 'DOZER_SUPPORT', notes: 'PUSHING ROLLOVER ON OLD STOCKPILE' },
  { src: 'BD33', site: 'EXT', type: 'DOZER_SUPPORT', notes: 'PUSHING ROLLOVER ON OLD STOCKPILE' },
  { src: 'BD34', site: 'EXT', type: 'DOZER_SUPPORT', notes: 'PUSHING ROLLOVER ON OLD STOCKPILE' },
  { src: 'BD39', site: 'EXT', type: 'DOZER_SUPPORT', notes: 'PUSHING ROLLOVER ON OLD STOCKPILE' },
  { src: 'FB18', site: 'EXT', type: 'diesel_refuelling', notes: 'REFILLING DIESEL' },
  { src: 'FB25', site: 'EXT', type: 'diesel_refuelling', notes: 'REFILLING DIESEL' },
  { src: 'WB04', site: 'EXT', type: 'WATER_BOWSER', notes: 'DUST SUPPRESSION' },
  { src: 'WB06', site: 'EXT', type: 'WATER_BOWSER', notes: 'DUST SUPPRESSION' },
  {
    src: 'DR02',
    site: 'EXT',
    type: 'drilling_ob',
    notes: 'DRILLING PRE-SPLIT (EX12-04-05, 10 holes, 329.9m, 1h delay)',
  },
  {
    src: 'DR06',
    site: 'EXT',
    type: 'drilling_ob',
    notes: 'DRILLING CUT OFF LINE (EX12-04-05, 10 holes, 288.2m, 1h delay)',
  },
];

const BREAKDOWN_ROWS = [
  { src: 'DT103', site: 'BKF', mins: 480, reason: '8HRS LEAKING HYDRAULIC OIL', sev: 'high' },
  { src: 'ADT91', site: 'BKF', mins: 720, reason: '12HRS NO 5 PROPSHAFT', sev: 'critical' },
  {
    src: 'FB25',
    site: 'BKF',
    mins: 540,
    reason: '09HRS CUT ITSELF WHEN REFILLING DIESEL',
    sev: 'high',
  },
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
  { src: 'LDV28', site: 'BKF', mins: 720, reason: '12HRS ENGINE FAILURE', sev: 'critical' },
  {
    src: 'ADT77',
    site: 'BREDELL',
    mins: 720,
    reason: 'ARTICULATION BUSH BOLTS BROKEN (AT BREDELL)',
    sev: 'critical',
  },
  { src: 'BD34', site: 'EXT', mins: 180, reason: '3HRS HIGH ENGINE TEMPERATURE', sev: 'high' },
  { src: 'RDT20', site: 'EXT', mins: 720, reason: '12HRS ARRIVED', sev: 'medium' },
  { src: 'RDT26', site: 'EXT', mins: 720, reason: '12HRS PUNCTURE', sev: 'high' },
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
  { src: 'DT42', site: 'PLANT', mins: 60, reason: '1HR COOLANT LEVEL LOW', sev: 'medium' },
  { src: 'DT14', site: 'PLANT', mins: 60, reason: '1HR HOOTER NOT WORKING', sev: 'low' },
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
];

const DRILL_OPERATIONS_DATA = [
  {
    src: 'DR06',
    site: 'EXT',
    block: 'EX12-04-05',
    open: 20259,
    close: 20268,
    op: 'KHOZA',
    holes: 10,
    meters: 288.2,
    prodDelaysHrs: 1,
    prodDelaysMins: 60,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes:
      'Cut off line drilling EX12-04-05 (9h worked, 1h refueling diesel & water for suppression)',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR02',
    site: 'EXT',
    block: 'EX12-04-05',
    open: 22462,
    close: 22471,
    op: 'MKHONTO',
    holes: 10,
    meters: 329.9,
    prodDelaysHrs: 1,
    prodDelaysMins: 60,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'Pre-Split drilling EX12-04-05 (9h worked, 1h refueling diesel & water for suppression)',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR12',
    site: 'BKF',
    block: 'SS04-03/04',
    open: 7334,
    close: 7344,
    op: 'SIZWE',
    holes: 19,
    meters: 242.5,
    prodDelaysHrs: 0.5,
    prodDelaysMins: 30,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'O/B drilling SS04-03/04 (10h worked, 30m refueling diesel)',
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
    open: 530,
    close: 530,
    op: null,
    holes: null,
    meters: null,
    prodDelaysHrs: 0,
    prodDelaysMins: 0,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'STANDBY (0h worked)',
    valStatus: 'PASS',
    valNotes: null,
  },
];

async function main() {
  console.log(
    `=== Backlog Ingestion 2026-12-05 Night Shift C (${isApply ? 'APPLY' : 'DRY-RUN'}) ===`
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
  console.log(`✅ All ${MACHINE_HOURS_DATA.length} registered machines resolved`);

  if (!isApply) {
    console.log(
      `Dry-run summary: ${totalLoads} loads, ${totalBcm} BCM waste, ${totalTonnes.toFixed(1)} t coal, 7750 BCM rollover.`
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
      notes: `Production Report 05/12/2026 Night Shift C (17:45-06:00). Source report ${SOURCE_REPORT_ID}.`,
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
      coal_tonnes: 2314.2,
      waste_tonnes: 0,
    });
  }
  console.log(`2. daily_logs (${DAILY_LOG_ID}) + production_logs (2314.2t coal)`);

  // 3. machine_hours (82, chunked)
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

  // 4. machine_operations (82, chunked)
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

  // 5. excavator_haul_logs (9) + excavator_truck_tallies (25)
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
  console.log(`5. excavator_haul_logs (9) + excavator_truck_tallies (25) synced`);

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
      material_type:
        groups.some((g) => g.actMaterial === 'Coal') &&
        groups.some((g) => g.actMaterial === 'Waste')
          ? 'Waste / Coal'
          : first.actMaterial,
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
      notes: 'Plant ROM Feed 9h (CLARA)',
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
  console.log(`7. dozer_rollover_logs (4) + dozer_rolls (4) synced (7,750 BCM)`);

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

  // 9. breakdowns (17) + engineering_notes (17)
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
      action_taken: `Logged from 05/12/2026 Night Shift C report (${b.site})`,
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
