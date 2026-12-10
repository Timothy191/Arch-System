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
 * Idempotent backlog ingestion for 2026-12-09 Night Shift (Shift A, 18:00-06:00)
 * Production Report (BKF + EXT + PLANT) + Drilling End-of-Shift Report.
 *
 * Usage:
 *   node tools/scripts/ingest-backlog-2026-12-09-night.mjs          # dry-run
 *   node tools/scripts/ingest-backlog-2026-12-09-night.mjs --apply  # apply + refresh matviews
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');

const PRODUCTION_DEPT_ID = 'd03eb891-ca1f-40df-90c7-ba0104303b71';
const DRILLING_DEPT_ID = '2a8151c6-4d4f-4e2b-b8a8-ba765eb342d9';
const APPROVER_ID = '748baa61-caaf-4a8e-bf8a-419263e856f2';

const SITES = {
  BKF: 'c7da20ef-39d7-4a32-a239-04bca0030172',
  EXT: 'c7bfe7a7-6917-45cc-a1d1-37bc5b6cb9de',
  PLANT: '1f554529-bd29-4d6f-9c0a-3901e06910ac',
  BREDELL: '68768cf8-7231-4c24-b4cc-fbab0fd32b2b',
};

const BLOCKS = {
  'SS02-05/06': '5e9b3f25-90bf-4c0f-94b6-4658db06affa',
  'SS02-03/02': '2d89bbba-8784-4248-9de2-4242577aa6b0',
  'SS04-02/03': '69fc783d-42d2-4287-9fde-6cc6a88fefe1',
  'EX11-04': '69a73922-161c-48e3-9199-57fe0c96e229',
  'EX12-04/05': 'b61a2980-702d-4d43-b240-e0ad983452da',
};

const SHIFT_DATE = '2026-12-09';
const SHIFT_TYPE = 'night';
const START_TIME = '18:00:00';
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
  'CMH LPX105': 'LPX-105',
  'CMH LPX278': 'CMH-LPX278',
  'CPC LP05': 'CPC-LP05',
  CR006: 'CR-06',
  GR24: 'G-24',
  GR25: 'G-25',
  D29: 'BD-29',
  LP1: 'LP-01',
  LP01: 'LP-01',
  LP08: 'LP-08',
  DT77: 'DT-77',
  DT91: 'DT-91',
  DT35: 'DT-35',
  DT73: 'DT-73',
  DT103: 'DT-103',
  L17: 'L-17',
  L31: 'L-31',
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

const SOURCE_REPORT_NARRATIVE = `09/12/2026 | 18:00-06:00 | NIGHT SHIFT / A
BKF: EXC48 IB 4ADTs (SS02-05/06, STANLEY) 159 loads = 2,226m3 (10h); EXC53 4#UPPER 5ADTs (SS02-03-02, BHEKI) 156 loads = 3,166.8t (9h; 40m dozer fixing loading area). NO ROLLOVER. DR12 drilling OB (SS04-02-03).
EXTENSION: EXC21 2#LOWER 3RDTs (EX11-04, DANIEL) 66 loads = 2,679.6t (10h); EXC24 2#LOWER 2RDTs (EX11-04, BAFANA) 47 loads = 1,908.2t (10h); EXC39 2#LOWER 3RDTs (EX11-04, JOSIA) 70 loads = 2,842t (9h).
ROLLOVER (OLD STOCKPILE): BD29 11h x 250 = 2,750; BD33 9h x 250 = 2,250; BD34 9h x 250 = 2,250; BD39 10h x 250 = 2,500 (Total 9,750 BCM).
PLANT: ADT12-15, ADT30, ADT42, ADT61, FEL17, FEL22, FEL31, FEL35, FEL36, FEL41, FEL48, FEL50, FEL58, FEL59, FEL60, EXC12, CR006, TLB04, TLB12, GENSET006, GENSET007, LP01, LP08.
DRILLING END OF SHIFT: DR06 (Eric, EX12-04/05, O/B, 20320-20325, 10 holes, 167.2m, 5h, 6h no drilling space); DR02 (William, EX12-04/05, O/B, 22504-22508, 10 holes, 162.5m, 4h, 6h no drilling space); DR12 (Elias, SS04-02/03, O/B, 7394-7402, 27 holes, 335.4m, 9h, 45m diesel); DR07 (waiting for final drive from H.O). Corrected meter typos: BD33 17271-17180->17280, RDT25 15331-15241->15341, DR02 22504-22408->22508, ADT14 29777-29677->29777, FEL48 23179-23181(1)->2h, LP08 12778.1-12778->12778.1.`;

const MACHINE_HOURS_DATA = [
  // BKF (24; CMH LPX105 deduplicated into EXT LPX105)
  { src: 'EXC22', site: 'BKF', op: 'NDLOVU', start: 47647, end: 47657, hrs: 10, status: 'ACTIVE' },
  { src: 'EXC48', site: 'BKF', op: 'STANLEY', start: 16011, end: 16021, hrs: 10, status: 'ACTIVE' },
  { src: 'EXC53', site: 'BKF', op: 'EPHRAIM', start: 50953, end: 50962, hrs: 9, status: 'ACTIVE' },
  { src: 'BD26', site: 'BKF', op: null, start: 29052, end: 29052, hrs: 0, status: 'BREAKDOWN' },
  { src: 'BD35', site: 'BKF', op: 'KGOMU', start: 19233, end: 19244, hrs: 11, status: 'ACTIVE' },
  { src: 'BD43', site: 'BKF', op: 'THAPELO', start: 15213, end: 15220, hrs: 7, status: 'ACTIVE' },
  { src: 'G24', site: 'BKF', op: 'ERIC', start: 13953, end: 13962, hrs: 9, status: 'ACTIVE' },
  { src: 'ADT34', site: 'BKF', op: 'FANNIE', start: 38869, end: 38875, hrs: 6, status: 'ACTIVE' },
  { src: 'ADT35', site: 'BKF', op: null, start: 32921, end: 32921, hrs: 0, status: 'BREAKDOWN' },
  { src: 'ADT46', site: 'BKF', op: 'MOFOKENG', start: 36118, end: 36125, hrs: 7, status: 'ACTIVE' },
  { src: 'ADT69', site: 'BKF', op: 'MARIA', start: 38728, end: 38736, hrs: 8, status: 'ACTIVE' },
  { src: 'ADT73', site: 'BKF', op: 'THANDEKA', start: 31643, end: 31651, hrs: 8, status: 'ACTIVE' },
  { src: 'ADT77', site: 'BKF', op: null, start: 11, end: 11, hrs: 0, status: 'BREAKDOWN' },
  { src: 'ADT79', site: 'BKF', op: 'MAHLANGU', start: 29582, end: 29590, hrs: 8, status: 'ACTIVE' },
  { src: 'ADT80', site: 'BKF', op: 'THEMBI', start: 32127, end: 32134, hrs: 7, status: 'ACTIVE' },
  { src: 'ADT87', site: 'BKF', op: 'TEBOGO', start: 31548, end: 31556, hrs: 8, status: 'ACTIVE' },
  { src: 'ADT91', site: 'BKF', op: null, start: 27797, end: 27797, hrs: 0, status: 'BREAKDOWN' },
  { src: 'DT102', site: 'BKF', op: 'SESH', start: 16943, end: 16954, hrs: 11, status: 'ACTIVE' },
  { src: 'DT103', site: 'BKF', op: 'LINDIWE', start: 15691, end: 15699, hrs: 8, status: 'ACTIVE' },
  { src: 'CKN04', site: 'BKF', op: null, start: 1327, end: 1327, hrs: 0, status: 'STANDBY' },
  {
    src: 'DR12',
    site: 'BKF',
    op: 'ELIAS',
    start: 7394,
    end: 7402,
    hrs: 8,
    status: 'ACTIVE',
    blockDrilled: 'SS04-02/03',
    holesDrilled: 27,
    metersDrilled: 335.4,
  },
  { src: 'WB10', site: 'BKF', op: 'THULI', start: 30689, end: 30689, hrs: 0, status: 'STANDBY' },
  {
    src: 'CMH LPX012',
    site: 'BKF',
    op: null,
    start: 7867.0,
    end: 7873.3,
    hrs: 6.3,
    status: 'ACTIVE',
  },
  {
    src: 'CMH LPX278',
    site: 'BKF',
    op: null,
    start: 6735.8,
    end: 6735.8,
    hrs: 0,
    status: 'STANDBY',
  },

  // EXT (30)
  { src: 'EXC21', site: 'EXT', op: 'DANIEL', start: 52772, end: 52782, hrs: 10, status: 'ACTIVE' },
  { src: 'EXC24', site: 'EXT', op: 'BAFANA', start: 43216, end: 43226, hrs: 10, status: 'ACTIVE' },
  { src: 'EXC39', site: 'EXT', op: 'JOSIA', start: 25740, end: 25749, hrs: 9, status: 'ACTIVE' },
  {
    src: 'BD29',
    site: 'EXT',
    op: 'BONGINKOSI',
    start: 34126,
    end: 34137,
    hrs: 11,
    status: 'ACTIVE',
  },
  {
    src: 'BD33',
    site: 'EXT',
    op: 'GIVEN',
    start: 17271,
    end: 17280,
    hrs: 9,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected typo 17180 -> 17280 (matches rollover 9h)',
  },
  { src: 'BD34', site: 'EXT', op: 'BUTI', start: 35078, end: 35087, hrs: 9, status: 'ACTIVE' },
  { src: 'BD39', site: 'EXT', op: 'HAPPY', start: 25551, end: 25561, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT17', site: 'EXT', op: 'PHUMLA', start: 22561, end: 22571, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT20', site: 'EXT', op: 'BUTI', start: 21113, end: 21122, hrs: 9, status: 'ACTIVE' },
  {
    src: 'RDT25',
    site: 'EXT',
    op: 'JUSTICE',
    start: 15331,
    end: 15341,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected typo 15241 -> 15341',
  },
  { src: 'RDT26', site: 'EXT', op: 'ALFRED', start: 15562, end: 15572, hrs: 10, status: 'ACTIVE' },
  {
    src: 'RDT34',
    site: 'EXT',
    op: 'SONOSAKHE',
    start: 25111,
    end: 25120,
    hrs: 9,
    status: 'ACTIVE',
  },
  {
    src: 'RDT35',
    site: 'EXT',
    op: 'NHLANHLA',
    start: 25430,
    end: 25439,
    hrs: 9,
    status: 'ACTIVE',
  },
  { src: 'RDT36', site: 'EXT', op: 'WONDER', start: 25656, end: 25666, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT37', site: 'EXT', op: 'MASUKU', start: 24480, end: 24490, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT39', site: 'EXT', op: null, start: 24952, end: 24952, hrs: 0, status: 'BREAKDOWN' },
  { src: 'G25', site: 'EXT', op: 'EMMANUEL', start: 6162, end: 6172, hrs: 10, status: 'ACTIVE' },
  {
    src: 'DR02',
    site: 'EXT',
    op: 'WILLIAM',
    start: 22504,
    end: 22508,
    hrs: 4,
    status: 'ACTIVE',
    blockDrilled: 'EX12-04/05',
    holesDrilled: 10,
    metersDrilled: 162.5,
    valStatus: 'WARNING',
    valNotes: 'Corrected typo 22408 -> 22508 (matches Drilling EOS)',
  },
  {
    src: 'DR06',
    site: 'EXT',
    op: 'ERIC',
    start: 20320,
    end: 20325,
    hrs: 5,
    status: 'ACTIVE',
    blockDrilled: 'EX12-04/05',
    holesDrilled: 10,
    metersDrilled: 167.2,
  },
  { src: 'DR07', site: 'EXT', op: null, start: 19534, end: 19534, hrs: 0, status: 'BREAKDOWN' },
  { src: 'DR08', site: 'EXT', op: null, start: 552, end: 552, hrs: 0, status: 'STANDBY' },
  { src: 'FB18', site: 'EXT', op: 'BELIEVE', start: 36061, end: 36065, hrs: 4, status: 'ACTIVE' },
  { src: 'FB25', site: 'EXT', op: 'SIPHO', start: 369, end: 373, hrs: 4, status: 'ACTIVE' },
  { src: 'WB004', site: 'EXT', op: 'MELUSI', start: 29940, end: 29941, hrs: 1, status: 'ACTIVE' },
  { src: 'WB006', site: 'EXT', op: 'JOEWY', start: 43956, end: 43957, hrs: 1, status: 'ACTIVE' },
  { src: 'CPC LP05', site: 'EXT', op: null, start: 5362, end: 5362, hrs: 0, status: 'STANDBY' },
  {
    src: 'LPX59',
    site: 'EXT',
    op: null,
    start: 2500.6,
    end: 2510.0,
    hrs: 9.4,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Source reported (10.6h) vs SMU diff 9.4h',
  },
  { src: 'LPX107', site: 'EXT', op: null, start: 17299, end: 17299, hrs: 0, status: 'STANDBY' },
  { src: 'LPX105', site: 'EXT', op: null, start: 6488, end: 6488, hrs: 0, status: 'STANDBY' },
  { src: 'LPX144', site: 'EXT', op: null, start: 7842.0, end: 7851.5, hrs: 9.5, status: 'ACTIVE' },

  // PLANT (26)
  { src: 'ADT12', site: 'PLANT', op: null, start: 40419, end: 40419, hrs: 0, status: 'STANDBY' },
  { src: 'ADT13', site: 'PLANT', op: null, start: 41618, end: 41618, hrs: 0, status: 'STANDBY' },
  {
    src: 'ADT14',
    site: 'PLANT',
    op: null,
    start: 29777,
    end: 29777,
    hrs: 0,
    status: 'STANDBY',
    valStatus: 'WARNING',
    valNotes: 'Corrected typo 29677 -> 29777 (0h STANDBY)',
  },
  { src: 'ADT15', site: 'PLANT', op: 'MARIA', start: 44374, end: 44380, hrs: 6, status: 'ACTIVE' },
  { src: 'ADT30', site: 'PLANT', op: 'ASANDA', start: 40497, end: 40503, hrs: 6, status: 'ACTIVE' },
  {
    src: 'ADT42',
    site: 'PLANT',
    op: 'THANDEKA',
    start: 46873,
    end: 46878,
    hrs: 5,
    status: 'ACTIVE',
  },
  {
    src: 'ADT61',
    site: 'PLANT',
    op: 'THANDAZO',
    start: 50766,
    end: 50772,
    hrs: 6,
    status: 'ACTIVE',
  },
  { src: 'FEL17', site: 'PLANT', op: null, start: 48728, end: 48728, hrs: 0, status: 'BREAKDOWN' },
  { src: 'FEL22', site: 'PLANT', op: 'SESSY', start: 44764, end: 44771, hrs: 7, status: 'ACTIVE' },
  {
    src: 'FEL31',
    site: 'PLANT',
    op: 'SBUSISO',
    start: 33791,
    end: 33799,
    hrs: 8,
    status: 'ACTIVE',
  },
  { src: 'FEL35', site: 'PLANT', op: null, start: 23006, end: 23006, hrs: 0, status: 'STANDBY' },
  { src: 'FEL36', site: 'PLANT', op: 'LUCAS', start: 22961, end: 22971, hrs: 10, status: 'ACTIVE' },
  { src: 'FEL41', site: 'PLANT', op: 'OUPA', start: 16078, end: 16088, hrs: 10, status: 'ACTIVE' },
  {
    src: 'FEL48',
    site: 'PLANT',
    op: 'STHEMBISO',
    start: 23179,
    end: 23181,
    hrs: 2,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Source reported (1h) vs SMU diff 2h (23179-23181)',
  },
  { src: 'FEL50', site: 'PLANT', op: 'SBUSISO', start: 8496, end: 8504, hrs: 8, status: 'ACTIVE' },
  { src: 'FEL58', site: 'PLANT', op: null, start: 2751, end: 2752, hrs: 1, status: 'STANDBY' },
  { src: 'FEL59', site: 'PLANT', op: 'SBUSISO', start: 1802, end: 1811, hrs: 9, status: 'ACTIVE' },
  { src: 'FEL60', site: 'PLANT', op: 'BIGBOY', start: 92, end: 98, hrs: 6, status: 'ACTIVE' },
  {
    src: 'EXC12',
    site: 'PLANT',
    op: 'MAHLANGU',
    start: 44421,
    end: 44430,
    hrs: 9,
    status: 'ACTIVE',
  },
  { src: 'CR006', site: 'PLANT', op: 'THOBANI', start: 7332, end: 7340, hrs: 8, status: 'ACTIVE' },
  { src: 'TLB04', site: 'PLANT', op: null, start: 21131, end: 21131, hrs: 0, status: 'BREAKDOWN' },
  { src: 'TLB12', site: 'PLANT', op: null, start: 253, end: 253, hrs: 0, status: 'STANDBY' },
  { src: 'GENSET006', site: 'PLANT', op: null, start: 576, end: 576, hrs: 0, status: 'STANDBY' },
  { src: 'GENSET007', site: 'PLANT', op: null, start: 603, end: 603, hrs: 0, status: 'STANDBY' },
  { src: 'LP01', site: 'PLANT', op: null, start: 7705.3, end: 7705.3, hrs: 0, status: 'STANDBY' },
  {
    src: 'LP08',
    site: 'PLANT',
    op: null,
    start: 12778.1,
    end: 12778.1,
    hrs: 0,
    status: 'STANDBY',
    valStatus: 'WARNING',
    valNotes: 'Source closing rounded 12778 -> 12778.1',
  },
];

const EXCAVATOR_GROUPS = [
  {
    src: 'EXC48',
    site: 'BKF',
    block: 'SS02-05/06',
    blockKey: 'SS02-05/06',
    material: 'IB',
    actMaterial: 'Waste',
    op: 'STANLEY',
    hrs: 10,
    unit: 'bcm',
    perLoad: 14.0,
    delaysText: null,
    trucks: [
      { src: 'ADT73', loads: 38 },
      { src: 'ADT80', loads: 41 },
      { src: 'ADT69', loads: 41 },
      { src: 'DT103', loads: 39 },
    ],
  },
  {
    src: 'EXC53',
    site: 'BKF',
    block: 'SS02-03/02',
    blockKey: 'SS02-03/02',
    material: '4# Upper',
    actMaterial: 'Coal',
    op: 'BHEKI',
    hrs: 9,
    unit: 'tonnes',
    perLoad: 20.3,
    delaysText: 'DOZER WAS FIXING LOADING AREA 40MINS',
    trucks: [
      { src: 'ADT87', loads: 31 },
      { src: 'DT102', loads: 32 },
      { src: 'ADT79', loads: 31 },
      { src: 'ADT34', loads: 32 },
      { src: 'ADT46', loads: 30 },
    ],
  },
  {
    src: 'EXC21',
    site: 'EXT',
    block: 'EX11-04',
    blockKey: 'EX11-04',
    material: '2# Lower',
    actMaterial: 'Coal',
    op: 'DANIEL',
    hrs: 10,
    unit: 'tonnes',
    perLoad: 40.6,
    delaysText: 'SIDECASTING COAL&LOADING',
    trucks: [
      { src: 'RDT34', loads: 22 },
      { src: 'RDT35', loads: 22 },
      { src: 'RDT36', loads: 22 },
    ],
  },
  {
    src: 'EXC24',
    site: 'EXT',
    block: 'EX11-04',
    blockKey: 'EX11-04',
    material: '2# Lower',
    actMaterial: 'Coal',
    op: 'BAFANA',
    hrs: 10,
    unit: 'tonnes',
    perLoad: 40.6,
    delaysText: 'SIDECASTING COAL&LOADING',
    trucks: [
      { src: 'RDT17', loads: 23 },
      { src: 'RDT37', loads: 24 },
    ],
  },
  {
    src: 'EXC39',
    site: 'EXT',
    block: 'EX11-04',
    blockKey: 'EX11-04',
    material: '2# Lower',
    actMaterial: 'Coal',
    op: 'JOSIA',
    hrs: 9,
    unit: 'tonnes',
    perLoad: 40.6,
    delaysText: 'SIDECASTING COAL&LOADING',
    trucks: [
      { src: 'RDT20', loads: 23 },
      { src: 'RDT25', loads: 23 },
      { src: 'RDT26', loads: 24 },
    ],
  },
];

const ROLLOVER_ROWS = [
  {
    src: 'BD29',
    site: 'EXT',
    op: 'BONGINKOSI',
    start: 34126,
    end: 34137,
    hrs: 11,
    factor: 250,
    bcm: 2750,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD33',
    site: 'EXT',
    op: 'GIVEN',
    start: 17271,
    end: 17280,
    hrs: 9,
    factor: 250,
    bcm: 2250,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD34',
    site: 'EXT',
    op: 'BUTI',
    start: 35078,
    end: 35087,
    hrs: 9,
    factor: 250,
    bcm: 2250,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD39',
    site: 'EXT',
    op: 'HAPPY',
    start: 25551,
    end: 25561,
    hrs: 10,
    factor: 250,
    bcm: 2500,
    note: 'Old stockpile rollover',
  },
];

const ANCILLARY_ROWS = [
  { src: 'BD43', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING DUMPING AREA (7h)' },
  { src: 'BD35', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING DUMPING AREA (11h)' },
  { src: 'G24', site: 'BKF', type: 'haul_road_maintenance', notes: 'MAINTAINING HAUL ROADS (9h)' },
  {
    src: 'DR12',
    site: 'BKF',
    type: 'drilling_ob',
    notes: 'DRILLING OB (SS04-02/03, 27 holes, 335.4m)',
  },
  {
    src: 'G25',
    site: 'EXT',
    type: 'haul_road_maintenance',
    notes: 'MAINTAINING HAUL ROADS AND RAMPS EXT (10h)',
  },
  {
    src: 'FB25',
    site: 'EXT',
    type: 'diesel_refueling',
    notes: 'REFILLING DIESEL EXT-PLANT&BKF (4h)',
  },
  {
    src: 'DR02',
    site: 'EXT',
    type: 'drilling_ob',
    notes: 'DRILLING OB (EX12-04/05, 10 holes, 162.5m)',
  },
  {
    src: 'DR06',
    site: 'EXT',
    type: 'drilling_ob',
    notes: 'DRILLING OB (EX12-04/05, 10 holes, 167.2m)',
  },
];

const BREAKDOWN_ROWS = [
  // BKF
  {
    src: 'DT91',
    site: 'BKF',
    mins: 720,
    reason: '12HRS MIDDLE AXLE FAILURE SEND TO BREDELL FOR REPAIRS',
    sev: 'critical',
  },
  { src: 'DT73', site: 'BKF', mins: 165, reason: '2HRS 45MINS HOOTER NOT WORKING', sev: 'medium' },
  {
    src: 'DT103',
    site: 'BKF',
    mins: 95,
    reason: '1HR 35MINS WARNING SIGN OF HYDRAULIC LEVEL LOW',
    sev: 'high',
  },
  // BREDELL (BKF/EXT/PLANT)
  {
    src: 'DT77',
    site: 'BREDELL',
    mins: 720,
    reason: 'ARTICULATION BUSH BOLTS BROKEN (AT BREDELL)',
    sev: 'critical',
  },
  {
    src: 'LP1',
    site: 'BREDELL',
    mins: 720,
    reason: 'NO 220 VOLT GENERATOR NOT WORKING (AT BREDELL)',
    sev: 'medium',
  },
  {
    src: 'LP08',
    site: 'BREDELL',
    mins: 720,
    reason: 'NO 220 VOLT GENERATOR NOT WORKING (AT BREDELL)',
    sev: 'medium',
  },
  {
    src: 'DT35',
    site: 'BREDELL',
    mins: 720,
    reason: 'REAR CRANK SEAL LEAKING (AT BREDELL)',
    sev: 'critical',
  },
  {
    src: 'BD26',
    site: 'BREDELL',
    mins: 720,
    reason: 'ENGINE FAILURE (AT BREDELL)',
    sev: 'critical',
  },
  {
    src: 'L17',
    site: 'BREDELL',
    mins: 720,
    reason: 'THROUGH SHAFT BEARING FAILURE (AT BREDELL)',
    sev: 'critical',
  },
  // EXT
  {
    src: 'DR07',
    site: 'EXT',
    mins: 720,
    reason: '12HRS WAITING FOR FINAL DRIVE FROM H.O',
    sev: 'critical',
  },
  { src: 'RDT39', site: 'EXT', mins: 720, reason: '12HRS BIN LINING REPLACING', sev: 'critical' },
  { src: 'GR25', site: 'EXT', mins: 60, reason: '1HR BOLTS MISSING', sev: 'medium' },
  // PLANT
  {
    src: 'TLB04',
    site: 'PLANT',
    mins: 720,
    reason: '12HRS ENGINE FAILURE BUSY REMOVING',
    sev: 'critical',
  },
  { src: 'L31', site: 'PLANT', mins: 80, reason: '1HR 20MINS BUCKET MAKING NOISE', sev: 'medium' },
];

const DRILL_OPERATIONS_DATA = [
  {
    src: 'DR06',
    site: 'EXT',
    block: 'EX12-04/05',
    open: 20320,
    close: 20325,
    op: 'ERIC',
    holes: 10,
    meters: 167.2,
    prodDelaysHrs: 6,
    prodDelaysMins: 0,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'O/B | Worked 5h (SMU 20320-20325) | Delays: 6h no drilling space',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR02',
    site: 'EXT',
    block: 'EX12-04/05',
    open: 22504,
    close: 22508,
    op: 'WILLIAM',
    holes: 10,
    meters: 162.5,
    prodDelaysHrs: 6,
    prodDelaysMins: 0,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'O/B | Worked 4h | Delays: 6h no drilling space',
    valStatus: 'WARNING',
    valNotes: 'Corrected machine hours closing typo 22408 -> 22508',
  },
  {
    src: 'DR12',
    site: 'BKF',
    block: 'SS04-02/03',
    open: 7394,
    close: 7402,
    op: 'ELIAS',
    holes: 27,
    meters: 335.4,
    prodDelaysHrs: 0,
    prodDelaysMins: 45,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'O/B | Worked 9h EOS (8h SMU diff) | Delays: 45m refilling diesel',
    valStatus: 'WARNING',
    valNotes: 'EOS worked 9h vs SMU diff 8h (7394-7402)',
  },
  {
    src: 'DR07',
    site: 'EXT',
    block: 'EX12-04/05',
    open: 19534,
    close: 19534,
    op: null,
    holes: 0,
    meters: 0,
    prodDelaysHrs: 0,
    prodDelaysMins: 0,
    engDelaysHrs: 12,
    engDelaysMins: 0,
    notes: 'Breakdown: waiting for final drive from head office',
    valStatus: 'PASS',
    valNotes: null,
  },
];

async function main() {
  const machines = await rest('GET', 'machines?select=id,name,machine_type');
  const machineMap = new Map(machines.map((m) => [m.name.toUpperCase(), m]));
  const operators = await rest('GET', 'operators?select=id,full_name');
  const opMap = new Map(operators.map((o) => [o.full_name.trim().toUpperCase(), o.id]));

  function resolveMachine(src) {
    const canon = canonicalize(src);
    const m = machineMap.get(canon.toUpperCase());
    if (!m) throw new Error(`Unresolved machine: ${src} -> ${canon}`);
    return m;
  }

  function resolveOperatorId(name) {
    if (!name) return null;
    return opMap.get(name.trim().toUpperCase()) || null;
  }

  for (const r of MACHINE_HOURS_DATA) resolveMachine(r.src);
  for (const g of EXCAVATOR_GROUPS) {
    resolveMachine(g.src);
    for (const t of g.trucks) resolveMachine(t.src);
  }
  for (const r of ROLLOVER_ROWS) resolveMachine(r.src);
  for (const a of ANCILLARY_ROWS) resolveMachine(a.src);
  for (const b of BREAKDOWN_ROWS) resolveMachine(b.src);
  for (const d of DRILL_OPERATIONS_DATA) resolveMachine(d.src);
  resolveMachine('EXC12');
  resolveMachine('EXC22');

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
  const wasteTonnes = Number((totalBcm * 2.25).toFixed(2));
  const totalRolloverBcm = ROLLOVER_ROWS.reduce((s, r) => s + r.bcm, 0);

  console.log(`✅ All ${MACHINE_HOURS_DATA.length} machines resolved`);
  if (!isApply) {
    console.log(
      `Dry-run summary: ${totalLoads} tallied loads, ${totalBcm} BCM waste (${wasteTonnes}t @ 2.25), ${totalTonnes.toFixed(1)}t coal, ${totalRolloverBcm} BCM rollover.`
    );
    return;
  }

  // 1. control_room_shift_reports (approved & shared)
  let [crsr] = await rest(
    'GET',
    `control_room_shift_reports?department_id=eq.${PRODUCTION_DEPT_ID}&report_date=eq.${SHIFT_DATE}&shift_type=eq.${SHIFT_TYPE}&select=*`
  );
  const crPayload = {
    department_id: PRODUCTION_DEPT_ID,
    report_date: SHIFT_DATE,
    shift_type: SHIFT_TYPE,
    operator_name: 'Shift A Control Room',
    alarm_response_avg_seconds: 0,
    incident_ack_avg_seconds: 0,
    system_uptime_percent: 100,
    missed_incidents_count: 0,
    summary_notes: SOURCE_REPORT_NARRATIVE,
    checklist_items: [],
    completed_checklist_count: 0,
    total_checklist_count: 0,
    status: 'approved',
    approver_id: APPROVER_ID,
    approved_at: new Date().toISOString(),
    approval_note: '09/12/2026 Night Shift A backlog verified and approved',
    shared_with_departments: [
      'control-room',
      'production',
      'drilling',
      'engineering',
      'availability-utilization',
      'executive',
    ],
  };
  if (!crsr) {
    [crsr] = await rest('POST', 'control_room_shift_reports', crPayload);
  } else {
    [crsr] = await rest('PATCH', `control_room_shift_reports?id=eq.${crsr.id}`, crPayload);
  }
  const SOURCE_REPORT_ID = crsr.id;
  console.log(`1. control_room_shift_reports: ${SOURCE_REPORT_ID} (approved)`);

  // 2. daily_logs + production_logs + shift_status
  let [dailyLog] = await rest(
    'GET',
    `daily_logs?department_id=eq.${PRODUCTION_DEPT_ID}&log_date=eq.${SHIFT_DATE}&shift=eq.${SHIFT_TYPE}&select=*`
  );
  if (!dailyLog) {
    [dailyLog] = await rest('POST', 'daily_logs', {
      department_id: PRODUCTION_DEPT_ID,
      log_date: SHIFT_DATE,
      shift: SHIFT_TYPE,
      notes: `Production Report 09/12/2026 Night Shift A (18:00-06:00). Source report ${SOURCE_REPORT_ID}.`,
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
      coal_tonnes: Number(totalTonnes.toFixed(2)),
      waste_tonnes: wasteTonnes,
    });
  } else {
    await rest('PATCH', `production_logs?id=eq.${existingProdLogs[0].id}`, {
      coal_tonnes: Number(totalTonnes.toFixed(2)),
      waste_tonnes: wasteTonnes,
    });
  }

  await rest('POST', 'shift_status?on_conflict=department_id,shift_date,shift_type', {
    department_id: PRODUCTION_DEPT_ID,
    shift_date: SHIFT_DATE,
    shift_type: SHIFT_TYPE,
    status: 'closed',
    closed_at: '2026-12-10T06:00:00+02:00',
    notes: '09/12/2026 Night Shift A backlog verified and closed',
  });
  console.log(
    `2. daily_logs (${DAILY_LOG_ID}) + production_logs (${totalTonnes.toFixed(1)}t coal, ${wasteTonnes}t waste) + shift_status (closed)`
  );

  // 3. machine_hours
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

  // 4. machine_operations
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

  // 5. excavator_haul_logs + excavator_truck_tallies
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
  console.log(`5. excavator_haul_logs (${EXCAVATOR_GROUPS.length}) + tallies synced`);

  // 6. excavator_activity + excavator_dumper_assignments
  const existingAct = await rest(
    'GET',
    `excavator_activity?activity_date=eq.${SHIFT_DATE}&shift_type=eq.${SHIFT_TYPE}&select=id,machine_id`
  );
  const actByExc = new Map(existingAct.map((r) => [r.machine_id, r]));
  for (const g of EXCAVATOR_GROUPS) {
    const exc = resolveMachine(g.src);
    const totalExcLoads = g.trucks.reduce((s, t) => s + t.loads, 0);
    const totalExcTonnes =
      g.unit === 'tonnes' ? Number((totalExcLoads * g.perLoad).toFixed(2)) : null;
    const actPayload = {
      department_id: PRODUCTION_DEPT_ID,
      machine_id: exc.id,
      operator_id: resolveOperatorId(g.op),
      activity_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      passes: 0,
      loads: totalExcLoads,
      material_type: g.actMaterial,
      estimated_tonnes: totalExcTonnes,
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
      actByExc.set(exc.id, created);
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
  const ex22 = resolveMachine('EXC22');
  if (!actByExc.has(ex22.id)) {
    await rest('POST', 'excavator_activity', {
      department_id: PRODUCTION_DEPT_ID,
      machine_id: ex22.id,
      operator_id: resolveOperatorId('NDLOVU'),
      activity_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      passes: 0,
      loads: 0,
      material_type: 'Sidecasting',
      site_id: SITES.BKF,
      daily_log_id: DAILY_LOG_ID,
      daily_log_date: SHIFT_DATE,
      notes: 'BKF active 10h (NDLOVU)',
    });
  }
  const ex12 = resolveMachine('EXC12');
  if (!actByExc.has(ex12.id)) {
    await rest('POST', 'excavator_activity', {
      department_id: PRODUCTION_DEPT_ID,
      machine_id: ex12.id,
      operator_id: resolveOperatorId('MAHLANGU'),
      activity_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      passes: 0,
      loads: 0,
      material_type: 'Plant - ROM Feed',
      site_id: SITES.PLANT,
      daily_log_id: DAILY_LOG_ID,
      daily_log_date: SHIFT_DATE,
      notes: 'Plant ROM Feed 9h (MAHLANGU)',
    });
  }
  console.log('6. excavator_activity + excavator_dumper_assignments synced');

  // 7. dozer_rollover_logs + dozer_rolls
  const existingRollLogs = await rest(
    'GET',
    `dozer_rollover_logs?shift_date=eq.${SHIFT_DATE}&shift_type=eq.${SHIFT_TYPE}&select=id,machine_id`
  );
  const rollLogByMachine = new Map(existingRollLogs.map((r) => [r.machine_id, r]));
  const existingRolls = await rest(
    'GET',
    `dozer_rolls?roll_date=eq.${SHIFT_DATE}&shift_type=eq.${SHIFT_TYPE}&select=id,machine_id`
  );
  const rollsByMachine = new Map(existingRolls.map((r) => [r.machine_id, r]));
  for (const r of ROLLOVER_ROWS) {
    const m = resolveMachine(r.src);
    const logPayload = {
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
    if (rollLogByMachine.has(m.id)) {
      await rest('PATCH', `dozer_rollover_logs?id=eq.${rollLogByMachine.get(m.id).id}`, logPayload);
    } else {
      await rest('POST', 'dozer_rollover_logs', logPayload);
    }

    const drPayload = {
      department_id: PRODUCTION_DEPT_ID,
      machine_id: m.id,
      operator_id: resolveOperatorId(r.op),
      roll_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      material_moved_tonnes: r.bcm,
      hours_operated: r.hrs,
      notes: `${r.note} (${r.start}-${r.end} = ${r.hrs}h x ${r.factor} = ${r.bcm} BCM)`,
      daily_log_id: DAILY_LOG_ID,
      daily_log_date: SHIFT_DATE,
    };
    if (rollsByMachine.has(m.id)) {
      await rest('PATCH', `dozer_rolls?id=eq.${rollsByMachine.get(m.id).id}`, drPayload);
    } else {
      await rest('POST', 'dozer_rolls', drPayload);
    }
  }
  console.log(`7. dozer_rollover_logs (4) + dozer_rolls (4) synced (${totalRolloverBcm} BCM)`);

  // 8. ancillary_shift_logs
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

  // 9. breakdowns + engineering_notes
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
      action_taken: `Logged from 09/12/2026 Night Shift A report (${b.site})`,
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

  // 10. drill_operations -> DRILLING_DEPT_ID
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

  // 11. Refresh all 5 materialized views
  if (DB_URL) {
    execFileSync(
      'psql',
      [
        DB_URL,
        '-v',
        'ON_ERROR_STOP=1',
        '-c',
        `REFRESH MATERIALIZED VIEW public.dept_production_summary;
         REFRESH MATERIALIZED VIEW public.machine_utilization_weekly;
         REFRESH MATERIALIZED VIEW public.smr_latest;
         REFRESH MATERIALIZED VIEW public.view_hourly_production;
         REFRESH MATERIALIZED VIEW public.view_production_summary;`,
      ],
      { stdio: 'inherit' }
    );
    console.log('11. ✅ Refreshed all 5 materialized views');
  }
}

main().catch((err) => {
  console.error('❌ Ingestion failed:', err.message || err);
  process.exit(1);
});
