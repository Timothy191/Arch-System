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
 * Idempotent backlog ingestion for 2026-12-02 Day Shift (Crew C, 05:45-18:00)
 * Production Report + Drilling End-of-Shift Report.
 *
 * Usage:
 *   node tools/scripts/ingest-backlog-2026-12-02-day.mjs          # dry-run
 *   node tools/scripts/ingest-backlog-2026-12-02-day.mjs --apply  # apply + refresh_production_summary()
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
  'EX12/04/05': 'b61a2980-702d-4d43-b240-e0ad983452da',
};

const SHIFT_DATE = '2026-12-02';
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
  L22: 'L-22',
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

const SOURCE_REPORT_NARRATIVE = `02/12/2026 | 05:45-18:00 | DAY SHIFT / C
BKF: EXC48 RH 6ADTs (SS02/05/06, XHAKAZA) 108 loads = 1,512m³ (6h); EXC48 2#UPPER 5ADTs (SS02/05/06, XHAKAZA) 43 loads = 872.9t (4h); EXC53 OB 4ADTs (SS02/03/02, MUDUWANA) 134 loads = 1,876m³ (10h). NO ROLLOVER. DR12 drilling OB SS04/02/03.
EXTENSION: EXC21 RH 3RDTs (EX11-04, MABILISO) 40 loads = 1,120m³ (4h); EXC24 RH 3RDTs (EX11-04, MURETSELE) 44 loads = 1,232m³ (8h); EXC39 RH 3RDTs (EX11-04, JOSIA) 13 loads = 364m³ (1h); EXC39 2#UPPER 2RDTs (EX11/04, JOSIA) 22 loads = 893.2t (6h); EXC22 2#UPPER 5RDTs (EX11/04, JOSIA) 19 loads = 771.4t (3h).
ROLLOVER (OLD STOCKPILE): BD33 5h x 250 = 1,250; BD34 6h x 250 = 1,500; BD39 8h x 250 = 2,000.
PLANT: ADT12-15, ADT30, ADT42, ADT61, FEL17, FEL22, FEL31, FEL35, FEL36, FEL41, FEL48, FEL50, FEL58, FEL59, EXC12, CR006, LP01, LP08, GEN006, GEN007, LP12 (unregistered).
DRILLING END OF SHIFT: DR02 (Makabongwe, EX12-04-05, 4 holes, 107.8m, 4h worked, 4h diesel delay, 1h carousel swing breakdown); DR12 (Sizwe, SS04-03-04, 18 holes, 236.8m, 6h worked); DR06 (4h diesel delay, 7h 250h service); DR07 (waiting for final drives from H.O).`;

// 81 registered machines (26 BKF + 32 EXT + 23 PLANT; LP12 unregistered)
const MACHINE_HOURS_DATA = [
  // BKF (26)
  { src: 'ADT34', site: 'BKF', op: 'THABO', start: 38753, end: 38760, hrs: 7, status: 'ACTIVE' },
  { src: 'ADT35', site: 'BKF', op: 'BONGANI', start: 32893, end: 32902, hrs: 9, status: 'ACTIVE' },
  {
    src: 'ADT46',
    site: 'BKF',
    op: 'HAZEL',
    start: 35997,
    end: 36098,
    hrs: 1,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Reported hours (1) differ from SMU delta (101: 35997-36098)',
  },
  { src: 'ADT69', site: 'BKF', op: 'LIFA', start: 38601, end: 38611, hrs: 10, status: 'ACTIVE' },
  { src: 'ADT73', site: 'BKF', op: 'VUSI', start: 31518, end: 31520, hrs: 2, status: 'ACTIVE' },
  { src: 'ADT77', site: 'BKF', op: null, start: 11, end: 11, hrs: 0, status: 'BREAKDOWN' },
  { src: 'ADT79', site: 'BKF', op: 'ZAKHE', start: 29468, end: 29478, hrs: 10, status: 'ACTIVE' },
  { src: 'ADT80', site: 'BKF', op: 'DONALD', start: 32002, end: 32010, hrs: 8, status: 'ACTIVE' },
  {
    src: 'ADT87',
    site: 'BKF',
    op: 'KHUZWAYO',
    start: 31411,
    end: 31421,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'ADT91', site: 'BKF', op: null, start: 27797, end: 27797, hrs: 0, status: 'BREAKDOWN' },
  { src: 'DT102', site: 'BKF', op: 'NELL', start: 15813, end: 15822, hrs: 9, status: 'ACTIVE' },
  { src: 'DT103', site: 'BKF', op: 'ZAMOKUHLE', start: 1586, end: 1596, hrs: 10, status: 'ACTIVE' },
  { src: 'EXC48', site: 'BKF', op: 'XHAKAZA', start: 15883, end: 15893, hrs: 10, status: 'ACTIVE' },
  {
    src: 'EXC53',
    site: 'BKF',
    op: 'MUDUWANA',
    start: 50814,
    end: 50824,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'BD26', site: 'BKF', op: null, start: 29052, end: 29052, hrs: 0, status: 'BREAKDOWN' },
  { src: 'BD24', site: 'BKF', op: 'BONGANI', start: 38901, end: 38910, hrs: 9, status: 'ACTIVE' },
  { src: 'BD35', site: 'BKF', op: 'MANDLA', start: 19100, end: 19109, hrs: 9, status: 'ACTIVE' },
  { src: 'G24', site: 'BKF', op: 'PALEDI', start: 13841, end: 13850, hrs: 9, status: 'ACTIVE' },
  {
    src: 'DR12',
    site: 'BKF',
    op: 'SIZWE',
    start: 7300,
    end: 7306,
    hrs: 6,
    status: 'ACTIVE',
    blockDrilled: 'SS04-03-04',
    holesDrilled: 18,
    metersDrilled: 236.8,
  },
  { src: 'ROLLER', site: 'BKF', op: null, start: 1345, end: 1345, hrs: 0, status: 'STANDBY' },
  { src: 'TLB04', site: 'BKF', op: null, start: 21131, end: 21131, hrs: 0, status: 'BREAKDOWN' },
  { src: 'W10', site: 'BKF', op: 'PHILLIP', start: 30656, end: 30665, hrs: 9, status: 'ACTIVE' },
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
    start: 7795.0,
    end: 7795.0,
    hrs: 0,
    status: 'STANDBY',
  },
  { src: 'CMH LPX278', site: 'BKF', op: null, start: 6766, end: 6766, hrs: 0, status: 'STANDBY' },

  // EXT (32)
  { src: 'RDT17', site: 'EXT', op: 'LUNGA', start: 22434, end: 22444, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT20', site: 'EXT', op: null, start: 21051, end: 21051, hrs: 0, status: 'BREAKDOWN' },
  { src: 'RDT25', site: 'EXT', op: 'SONTO', start: 15195, end: 15203, hrs: 8, status: 'ACTIVE' },
  { src: 'RDT26', site: 'EXT', op: 'MTHETHWA', start: 15460, end: 15469, hrs: 9, status: 'ACTIVE' },
  {
    src: 'RDT34',
    site: 'EXT',
    op: 'MASILELA',
    start: 24993,
    end: 25097,
    hrs: 4,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Reported hours (4) differ from SMU delta (104: 24993-25097)',
  },
  { src: 'RDT35', site: 'EXT', op: 'EVANS', start: 25317, end: 25324, hrs: 7, status: 'ACTIVE' },
  {
    src: 'RDT36',
    site: 'EXT',
    op: 'TEBOGO',
    start: 25527,
    end: 25436,
    hrs: 9,
    status: 'ACTIVE',
    valStatus: 'FAILED',
    valNotes: 'Source reading: end SMU (25436) lower than start SMU (25527)',
  },
  {
    src: 'RDT37',
    site: 'EXT',
    op: 'MTHOKOZISI',
    start: 24361,
    end: 24369,
    hrs: 8,
    status: 'ACTIVE',
  },
  { src: 'RDT39', site: 'EXT', op: 'MNGUNI', start: 24857, end: 24863, hrs: 6, status: 'ACTIVE' },
  { src: 'EXC21', site: 'EXT', op: 'MABILISO', start: 52659, end: 52663, hrs: 4, status: 'ACTIVE' },
  { src: 'EXC22', site: 'EXT', op: 'MOHAPI', start: 47532, end: 47542, hrs: 10, status: 'ACTIVE' },
  {
    src: 'EXC24',
    site: 'EXT',
    op: 'MURETSELE',
    start: 43089,
    end: 43097,
    hrs: 8,
    status: 'ACTIVE',
  },
  { src: 'EXC39', site: 'EXT', op: 'JOSIA', start: 25616, end: 25623, hrs: 7, status: 'ACTIVE' },
  { src: 'BD33', site: 'EXT', op: 'VICTOR', start: 17150, end: 17155, hrs: 5, status: 'ACTIVE' },
  { src: 'BD34', site: 'EXT', op: 'MAGEBA', start: 34958, end: 34964, hrs: 6, status: 'ACTIVE' },
  { src: 'BD29', site: 'EXT', op: 'LUCKY', start: 34009, end: 34010, hrs: 1, status: 'ACTIVE' },
  { src: 'BD39', site: 'EXT', op: 'AMOS', start: 25454, end: 25462, hrs: 8, status: 'ACTIVE' },
  { src: 'BD43', site: 'EXT', op: 'SKAVELE', start: 15092, end: 15101, hrs: 9, status: 'ACTIVE' },
  { src: 'G25', site: 'EXT', op: null, start: 6054, end: 6054, hrs: 0, status: 'BREAKDOWN' },
  { src: 'FB18', site: 'EXT', op: 'LEBONE', start: 35996, end: 36002, hrs: 6, status: 'ACTIVE' },
  { src: 'FB25', site: 'EXT', op: 'ELVIS', start: 312, end: 313, hrs: 1, status: 'ACTIVE' },
  {
    src: 'WB04',
    site: 'EXT',
    op: 'MPOFU',
    start: 29892,
    end: 29902,
    hrs: 6,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Reported hours (6) differ from SMU delta (10: 29892-29902)',
  },
  { src: 'WB06', site: 'EXT', op: 'LEBO', start: 43902, end: 43910, hrs: 8, status: 'ACTIVE' },
  {
    src: 'DR02',
    site: 'EXT',
    op: 'MKHONTO',
    start: 22426,
    end: 22430,
    hrs: 4,
    status: 'ACTIVE',
    blockDrilled: 'EX12-04-05',
    holesDrilled: 4,
    metersDrilled: 107.8,
  },
  {
    src: 'DR06',
    site: 'EXT',
    op: null,
    start: 20216,
    end: 20216,
    hrs: 0,
    status: 'BREAKDOWN',
    blockDrilled: 'EX12/04/05',
  },
  { src: 'DR07', site: 'EXT', op: null, start: 19534, end: 19534, hrs: 0, status: 'BREAKDOWN' },
  { src: 'DR08', site: 'EXT', op: null, start: 525, end: 525, hrs: 0, status: 'STANDBY' },
  { src: 'CPC LP05', site: 'EXT', op: null, start: 5362, end: 5362, hrs: 0, status: 'STANDBY' },
  { src: 'LPX105', site: 'EXT', op: null, start: 6488.0, end: 6488.0, hrs: 0, status: 'STANDBY' },
  { src: 'LPX59', site: 'EXT', op: null, start: 2476.4, end: 2476.4, hrs: 0, status: 'STANDBY' },
  { src: 'LPX107', site: 'EXT', op: null, start: 17299, end: 17299, hrs: 0, status: 'STANDBY' },
  { src: 'LPX144', site: 'EXT', op: null, start: 7772.2, end: 7772.2, hrs: 0, status: 'STANDBY' },

  // PLANT (23 registered; LP12 unregistered)
  { src: 'ADT12', site: 'PLANT', op: null, start: 44615, end: 44615, hrs: 0, status: 'STANDBY' },
  { src: 'ADT13', site: 'PLANT', op: null, start: 41569, end: 41569, hrs: 0, status: 'STANDBY' },
  { src: 'ADT14', site: 'PLANT', op: 'BONGI', start: 29732, end: 29739, hrs: 7, status: 'ACTIVE' },
  { src: 'ADT15', site: 'PLANT', op: 'HAPPY', start: 44268, end: 44275, hrs: 7, status: 'ACTIVE' },
  { src: 'ADT30', site: 'PLANT', op: 'NTANDO', start: 40401, end: 40406, hrs: 5, status: 'ACTIVE' },
  { src: 'ADT42', site: 'PLANT', op: 'NTHABI', start: 46809, end: 46817, hrs: 8, status: 'ACTIVE' },
  {
    src: 'ADT61',
    site: 'PLANT',
    op: 'WELCOME',
    start: 50664,
    end: 50674,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'FEL17', site: 'PLANT', op: null, start: 48728, end: 48728, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'FEL22',
    site: 'PLANT',
    op: 'TNKAYISHANA',
    start: 44702,
    end: 44708,
    hrs: 6,
    status: 'ACTIVE',
  },
  { src: 'FEL31', site: 'PLANT', op: 'XABA', start: 33720, end: 33730, hrs: 10, status: 'ACTIVE' },
  {
    src: 'FEL35',
    site: 'PLANT',
    op: 'BERNARD',
    start: 22885,
    end: 22892,
    hrs: 7,
    status: 'ACTIVE',
  },
  { src: 'FEL36', site: 'PLANT', op: 'THABO', start: 22867, end: 22875, hrs: 8, status: 'ACTIVE' },
  { src: 'FEL41', site: 'PLANT', op: 'DANIEL', start: 15940, end: 15949, hrs: 9, status: 'ACTIVE' },
  {
    src: 'FEL48',
    site: 'PLANT',
    op: 'FRANCISCO',
    start: 23056,
    end: 23064,
    hrs: 8,
    status: 'ACTIVE',
  },
  {
    src: 'FEL50',
    site: 'PLANT',
    op: 'THEMBINKOS',
    start: 8360,
    end: 8368,
    hrs: 8,
    status: 'ACTIVE',
  },
  { src: 'FEL58', site: 'PLANT', op: 'ABEL', start: 2642, end: 2648, hrs: 6, status: 'ACTIVE' },
  { src: 'FEL59', site: 'PLANT', op: 'PATRICK', start: 1680, end: 1685, hrs: 5, status: 'ACTIVE' },
  { src: 'EXC12', site: 'PLANT', op: 'CLARA', start: 44309, end: 44316, hrs: 7, status: 'ACTIVE' },
  { src: 'CR006', site: 'PLANT', op: 'DIPUO', start: 7235, end: 7241, hrs: 6, status: 'ACTIVE' },
  { src: 'LP01', site: 'PLANT', op: null, start: 7705.3, end: 7705.3, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'LP08',
    site: 'PLANT',
    op: null,
    start: 12778.1,
    end: 12778.1,
    hrs: 0,
    status: 'BREAKDOWN',
  },
  { src: 'GEN006', site: 'PLANT', op: null, start: 588, end: 588, hrs: 0, status: 'STANDBY' },
  { src: 'GEN007', site: 'PLANT', op: null, start: 618, end: 618, hrs: 0, status: 'STANDBY' },
];

const EXCAVATOR_GROUPS = [
  {
    src: 'EXC48',
    site: 'BKF',
    block: 'SS02/05/06 (RH)',
    blockKey: 'SS02/05/06',
    material: 'RH',
    actMaterial: 'Waste',
    op: 'XHAKAZA',
    hrs: 6,
    unit: 'bcm',
    perLoad: 14.0,
    trucks: [
      { src: 'ADT34', loads: 14 },
      { src: 'ADT73', loads: 18 },
      { src: 'ADT80', loads: 19 },
      { src: 'ADT87', loads: 19 },
      { src: 'DT102', loads: 19 },
      { src: 'DT103', loads: 19 },
    ],
  },
  {
    src: 'EXC48',
    site: 'BKF',
    block: 'SS02/05/06 (2#UPPER)',
    blockKey: 'SS02/05/06',
    material: '2#UPPER',
    actMaterial: 'Coal',
    op: 'XHAKAZA',
    hrs: 4,
    unit: 'tonnes',
    perLoad: 20.3,
    trucks: [
      { src: 'ADT73', loads: 9 },
      { src: 'ADT80', loads: 8 },
      { src: 'ADT87', loads: 8 },
      { src: 'DT102', loads: 9 },
      { src: 'DT103', loads: 9 },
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
    hrs: 10,
    unit: 'bcm',
    perLoad: 14.0,
    trucks: [
      { src: 'ADT35', loads: 46 },
      { src: 'ADT46', loads: 4 },
      { src: 'ADT69', loads: 42 },
      { src: 'ADT79', loads: 42 },
    ],
  },
  {
    src: 'EXC21',
    site: 'EXT',
    block: 'EX11-04',
    blockKey: 'EX11-04',
    material: 'RH',
    actMaterial: 'Waste',
    op: 'MABILISO',
    hrs: 4,
    unit: 'bcm',
    perLoad: 28.0,
    trucks: [
      { src: 'RDT17', loads: 13 },
      { src: 'RDT37', loads: 14 },
      { src: 'RDT39', loads: 13 },
    ],
  },
  {
    src: 'EXC24',
    site: 'EXT',
    block: 'EX11-04',
    blockKey: 'EX11-04',
    material: 'RH',
    actMaterial: 'Waste',
    op: 'MURETSELE',
    hrs: 8,
    unit: 'bcm',
    perLoad: 28.0,
    trucks: [
      { src: 'RDT35', loads: 18 },
      { src: 'RDT36', loads: 20 },
      { src: 'RDT34', loads: 6 },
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
    hrs: 1,
    unit: 'bcm',
    perLoad: 28.0,
    trucks: [
      { src: 'RDT25', loads: 6 },
      { src: 'RDT26', loads: 6 },
      { src: 'RDT34', loads: 1 },
    ],
  },
  {
    src: 'EXC39',
    site: 'EXT',
    block: 'EX11/04 (2#UPPER)',
    blockKey: 'EX11-04',
    material: '2#UPPER',
    actMaterial: 'Coal',
    op: 'JOSIA',
    hrs: 6,
    unit: 'tonnes',
    perLoad: 40.6,
    trucks: [
      { src: 'RDT25', loads: 11 },
      { src: 'RDT26', loads: 11 },
    ],
  },
  {
    src: 'EXC22',
    site: 'EXT',
    block: 'EX11/04',
    blockKey: 'EX11-04',
    material: '2#UPPER',
    actMaterial: 'Coal',
    op: 'JOSIA',
    hrs: 3,
    unit: 'tonnes',
    perLoad: 40.6,
    trucks: [
      { src: 'RDT17', loads: 6 },
      { src: 'RDT25', loads: 1 },
      { src: 'RDT26', loads: 1 },
      { src: 'RDT37', loads: 6 },
      { src: 'RDT39', loads: 5 },
    ],
  },
];

const ROLLOVER_ROWS = [
  {
    src: 'BD33',
    site: 'EXT',
    op: 'VICTOR',
    start: 17150,
    end: 17155,
    hrs: 5,
    factor: 250,
    bcm: 1250,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD34',
    site: 'EXT',
    op: 'MAGEBA',
    start: 34958,
    end: 34964,
    hrs: 6,
    factor: 250,
    bcm: 1500,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD39',
    site: 'EXT',
    op: 'AMOS',
    start: 25454,
    end: 25462,
    hrs: 8,
    factor: 250,
    bcm: 2000,
    note: 'Old stockpile rollover',
  },
];

const ANCILLARY_ROWS = [
  { src: 'BD24', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING TIPPING AREA' },
  { src: 'BD35', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING TIPPING AREA' },
  { src: 'W10', site: 'BKF', type: 'dust_suppression', notes: 'DUST SUPPRESSION' },
  {
    src: 'DR12',
    site: 'BKF',
    type: 'drilling_ob',
    notes: 'DRILLING OB (BLOCK SS04/02/03, 18 holes, 236.8m)',
  },
  {
    src: 'BD43',
    site: 'EXT',
    type: 'dump_area_pushing',
    notes: 'PUSHING TIPPING AREA OF REHANDLE',
  },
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
    notes: 'DRILLING OB (BLOCK EX12/04/05, 4 holes, 107.8m)',
  },
  {
    src: 'DR06',
    site: 'EXT',
    type: 'drilling_ob',
    notes: 'DRILLING OB (BLOCK EX12/04/05) - 4h diesel, 7h 250h service',
  },
  { src: 'G24', site: 'EXT', type: 'haul_road_maintenance', notes: 'MAINTAINING HAUL ROADS' },
];

const BREAKDOWN_ROWS = [
  { src: 'ADT91', site: 'BKF', mins: 720, reason: '12HRS MIDDLE AXLE FAILURE', sev: 'critical' },
  { src: 'LDV28', site: 'BKF', mins: 720, reason: 'ENGINE FAILURE', sev: 'critical' },
  { src: 'TLB04', site: 'BKF', mins: 720, reason: 'ENGINE FAILURE', sev: 'critical' },
  {
    src: 'ADT73',
    site: 'BKF',
    mins: 199,
    reason: '3HRS 19MINS TWO WAY RADIO NOT WORKING',
    sev: 'low',
  },
  { src: 'EXC48', site: 'BKF', mins: 21, reason: '21MINS MIC NOT WORKING', sev: 'low' },
  {
    src: 'ADT77',
    site: 'BREDELL',
    mins: 720,
    reason: 'ARTICULATION BUSH BOLTS BROKEN (AT BREDELL)',
    sev: 'critical',
  },
  {
    src: 'LP01',
    site: 'PLANT',
    mins: 720,
    reason: 'NO 220 VOLT GENERATOR NOT WORKING',
    sev: 'medium',
  },
  {
    src: 'LP08',
    site: 'PLANT',
    mins: 720,
    reason: 'NO 220 VOLT GENERATOR NOT WORKING',
    sev: 'medium',
  },
  {
    src: 'DR07',
    site: 'EXT',
    mins: 720,
    reason: '12HRS WAITING FOR FINAL DRIVE FROM HEAD OFFICE',
    sev: 'critical',
  },
  { src: 'RDT20', site: 'EXT', mins: 720, reason: 'FRAME BUSH WORN', sev: 'high' },
  { src: 'BD34', site: 'EXT', mins: 200, reason: '3HRS 20MINS HYDRAULIC PIPE', sev: 'medium' },
  {
    src: 'BD29',
    site: 'EXT',
    mins: 581,
    reason: '9HRS 41MINS STABILIZER BAR WILL BE INSTALLED',
    sev: 'high',
  },
  { src: 'G25', site: 'EXT', mins: 720, reason: 'BLADE CYLINDER IN FOR REPAIRS', sev: 'critical' },
  { src: 'EXC39', site: 'EXT', mins: 166, reason: '2HR 46MINS COOLANT LEAK', sev: 'high' },
  { src: 'EXC21', site: 'EXT', mins: 360, reason: '6HRS AIRCON', sev: 'medium' },
  { src: 'BD33', site: 'EXT', mins: 180, reason: '3HRS STEEL PIPE', sev: 'medium' },
  { src: 'RDT34', site: 'EXT', mins: 420, reason: '7HRS SERVICE', sev: 'medium' },
  { src: 'FB25', site: 'EXT', mins: 240, reason: '4HRS STUCK AT RAMP 1', sev: 'medium' },
  {
    src: 'G24',
    site: 'EXT',
    mins: 112,
    reason: '1HR 52MINS COOLANT TEMPERATURE HIGH',
    sev: 'medium',
  },
  {
    src: 'BD39',
    site: 'EXT',
    mins: 120,
    reason: '2HRS GREASING MACHINE & REPLACING TRANSMISSION FILTER',
    sev: 'medium',
  },
  { src: 'DR02', site: 'EXT', mins: 116, reason: '1HR 56MINS CAROUSEL', sev: 'medium' },
  { src: 'W10', site: 'EXT', mins: 130, reason: '2HRS 10MINS FUSE BOX REPLACEMENT', sev: 'medium' },
  {
    src: 'BD26',
    site: 'BREDELL',
    mins: 720,
    reason: '12HRS ENGINE FAILURE (AT BREDELL)',
    sev: 'critical',
  },
  {
    src: 'L22',
    site: 'PLANT',
    mins: 183,
    reason: '3HRS 3MINS PROPSHAFT SEND IN FOR REPAIRS',
    sev: 'high',
  },
  {
    src: 'L17',
    site: 'BREDELL',
    mins: 720,
    reason: 'THROUGH SHAFT BEARING FAILURE (AT BREDELL)',
    sev: 'critical',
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
    src: 'DR02',
    site: 'EXT',
    block: 'EX12-04-05',
    open: 22426,
    close: 22430,
    op: 'MAKABONGWE',
    holes: 4,
    meters: 107.8,
    prodDelaysHrs: 4,
    prodDelaysMins: 240,
    engDelaysHrs: 1,
    engDelaysMins: 60,
    notes:
      'Overburden drilling EX12-04-05; 4h standing for diesel, 1h breakdown carousel swing (operator: Makabongwe in Drilling EOS / Mkhonto in Machine Hours)',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR12',
    site: 'BKF',
    block: 'SS04-03-04',
    open: 7300,
    close: 7306,
    op: 'SIZWE',
    holes: 18,
    meters: 236.8,
    prodDelaysHrs: 0,
    prodDelaysMins: 0,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'Overburden drilling SS04-03-04 (6h worked)',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR06',
    site: 'EXT',
    block: 'EX12/04/05',
    open: 20216,
    close: 20216,
    op: null,
    holes: null,
    meters: null,
    prodDelaysHrs: 4,
    prodDelaysMins: 240,
    engDelaysHrs: 7,
    engDelaysMins: 420,
    notes: '4h standing for diesel; 7h on 250h service',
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
    notes: 'Waiting for final drives from head office',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR08',
    site: 'EXT',
    block: null,
    open: 525,
    close: 525,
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
    `=== Backlog Ingestion 2026-12-02 Day Shift C (${isApply ? 'APPLY' : 'DRY-RUN'}) ===`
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
    `✅ All ${MACHINE_HOURS_DATA.length} registered machines resolved (unregistered skipped: LP12)`
  );

  if (!isApply) {
    console.log(
      `Dry-run summary: ${totalLoads} loads, ${totalBcm} BCM waste, ${totalTonnes.toFixed(1)} t coal, 4750 BCM rollover.`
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
      notes: `Production Report 02/12/2026 Day Shift C (05:45-18:00). Source report ${SOURCE_REPORT_ID}.`,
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
      coal_tonnes: 2537.5,
      waste_tonnes: 0,
    });
  }
  console.log(`2. daily_logs (${DAILY_LOG_ID}) + production_logs (2537.5t coal)`);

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

  // 5. excavator_haul_logs (8) + excavator_truck_tallies (26)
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
  console.log(`5. excavator_haul_logs (8) + excavator_truck_tallies (26) synced`);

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
      notes: 'Plant ROM Feed 7h (CLARA)',
    });
  }
  console.log(`6. excavator_activity (7) + excavator_dumper_assignments synced`);

  // 7. dozer_rollover_logs (3) + dozer_rolls (3)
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
  console.log(`7. dozer_rollover_logs (3) + dozer_rolls (3) synced (4,750 BCM)`);

  // 8. ancillary_shift_logs (15)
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

  // 9. breakdowns (26) + engineering_notes (26)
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
      action_taken: `Logged from 02/12/2026 Day Shift C report (${b.site})`,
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
