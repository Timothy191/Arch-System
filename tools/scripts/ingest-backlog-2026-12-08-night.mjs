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
 * Idempotent backlog ingestion for 2026-12-06 Day Shift (Shift A, 06:00-18:00)
 * Production Report + Drilling End-of-Shift Report.
 *
 * Usage:
 *   node tools/scripts/ingest-backlog-2026-12-06-day.mjs          # dry-run
 *   node tools/scripts/ingest-backlog-2026-12-06-day.mjs --apply  # apply + refresh_production_summary()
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
  'SS02-03-02': '2d89bbba-8784-4248-9de2-4242577aa6b0',
  'EX11-04': '69a73922-161c-48e3-9199-57fe0c96e229',
  'EX12-04-05': 'b61a2980-702d-4d43-b240-e0ad983452da',
};

const SHIFT_DATE = '2026-12-08';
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
  DT103: 'DT-103',
  DT69: 'DT-69',
  DT14: 'DT-14',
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

const SOURCE_REPORT_NARRATIVE = `08/12/2026 | 18:00-06:00 | NIGHT SHIFT / A
BKF: EXC48 IB 5ADTs (SS02-05/06, STANLEY) 156 loads = 2,184m³ (9h; 20m diesel, 1h tramming for major service); EXC53 OB 3ADTs+ADT46 (SS02-03-02, BHEKI) 162 loads = 2,268m³ (10h); EXC22 3h sidecasting (EPHRAIM). NO ROLLOVER. DR12 drilling OB (SS04-02-03).
EXTENSION: EXC21 2#LOWER 5RDTs (EX11-04, DANIEL) 47 loads = 1,908.2t (11h); EXC24 2#LOWER 3RDTs (EX11-04, BAFANA) 48 loads = 1,948.8t (8h, 2h45m breakdown); EXC39 2#LOWER 3RDTs (EX11-04, JOSIA) 22 loads = 893.2t (4h); EXC39 REHANDLE 2RDTs (EX11-04, JOSIA) 51 loads = 1,428m³ (6h).
ROLLOVER (OLD STOCKPILE): BD33 10h x 250 = 2,500; BD34 9h x 250 = 2,250; BD39 10h x 250 = 2,500.
PLANT: ADT12-15, ADT30, ADT42, ADT61, FEL17, FEL22, FEL31, FEL35, FEL36, FEL41, FEL48, FEL50, FEL58, FEL59, FEL60, EXC12, CR006, TLB04, TLB12 (unregistered), GENSET006, GENSET007, LP01, LP08.
DRILLING END OF SHIFT: DR02 (Mike, EX12-04-05, O/B, 5 holes, 127m, 4h worked, 6h sensor failure); DR06 (Eric, EX12-04-05, O/B, 8 holes, 209.6m, 7h worked, 2h45m cable adjust & diesel); DR12 (Elias, SS04-03-04, OB/pre-split, 30 holes, 364.8m, 9h worked, 1h35m diesel & rock drill); DR07 (waiting for final drives from H.O). Note: source production header had copy-paste date typo 07/12/2026* -> 08/12/2026; corrected meter typos: BD35 19215-19126->19226, BD29 341111-341021->34111-34121, BD43 15196-15105->15205, BD33 17253-17163->17263, RDT25 15312-15222->15322, ADT14 29777-29677->29777, FEL35 22999-22906->23006, FEL58 02738-02740->2738, FEL60 06172-0172->81.`;

// 79 registered machines (BKF 25 + EXT 29 + PLANT 25; LPX-105 deduplicated into EXT; TLB12 unregistered)
const MACHINE_HOURS_DATA = [
  // BKF (25)
  { src: 'EXC22', site: 'BKF', op: 'EPHRAIM', start: 47636, end: 47639, hrs: 3, status: 'ACTIVE' },
  { src: 'EXC48', site: 'BKF', op: 'STANLEY', start: 16000, end: 16009, hrs: 9, status: 'ACTIVE' },
  { src: 'EXC53', site: 'BKF', op: 'NDLOVU', start: 50934, end: 50944, hrs: 10, status: 'ACTIVE' },
  { src: 'BD26', site: 'BKF', op: null, start: 29052, end: 29052, hrs: 0, status: 'BREAKDOWN' },
  { src: 'BD35', site: 'BKF', op: 'KGOMU', start: 19215, end: 19226, hrs: 11, status: 'ACTIVE' },
  {
    src: 'BD29',
    site: 'BKF',
    op: 'MKHWANAZI',
    start: 34111,
    end: 34121,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'BD43', site: 'BKF', op: 'THAPELO', start: 15196, end: 15205, hrs: 9, status: 'ACTIVE' },
  { src: 'G24', site: 'BKF', op: 'ERIC', start: 13938, end: 13945, hrs: 7, status: 'ACTIVE' },
  { src: 'ADT34', site: 'BKF', op: 'ARRON', start: 38853, end: 38860, hrs: 7, status: 'ACTIVE' },
  { src: 'ADT35', site: 'BKF', op: null, start: 32921, end: 32921, hrs: 0, status: 'BREAKDOWN' },
  { src: 'ADT46', site: 'BKF', op: 'THEMBI', start: 36100, end: 36111, hrs: 11, status: 'ACTIVE' },
  { src: 'ADT69', site: 'BKF', op: 'NICO', start: 38712, end: 38719, hrs: 7, status: 'ACTIVE' },
  { src: 'ADT73', site: 'BKF', op: 'LINDIWE', start: 31626, end: 31634, hrs: 8, status: 'ACTIVE' },
  { src: 'ADT77', site: 'BKF', op: null, start: 11, end: 11, hrs: 0, status: 'BREAKDOWN' },
  { src: 'ADT79', site: 'BKF', op: 'THANDEKA', start: 29567, end: 29575, hrs: 8, status: 'ACTIVE' },
  {
    src: 'ADT80',
    site: 'BKF',
    op: 'MOFOKENG',
    start: 32110,
    end: 32120,
    hrs: 10,
    status: 'ACTIVE',
  },
  {
    src: 'ADT87',
    site: 'BKF',
    op: 'MAKHUNONGI',
    start: 31533,
    end: 31542,
    hrs: 9,
    status: 'ACTIVE',
  },
  { src: 'ADT91', site: 'BKF', op: null, start: 27797, end: 27797, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'DT102',
    site: 'BKF',
    op: 'THANDEKA',
    start: 16925,
    end: 16936,
    hrs: 11,
    status: 'ACTIVE',
  },
  { src: 'DT103', site: 'BKF', op: 'MAHLANGU', start: 15678, end: 15684, hrs: 6, status: 'ACTIVE' },
  { src: 'CKN04', site: 'BKF', op: null, start: 1327, end: 1327, hrs: 0, status: 'STANDBY' },
  { src: 'DR12', site: 'BKF', op: 'ELIAS', start: 7380, end: 7389, hrs: 9, status: 'ACTIVE' },
  { src: 'WB10', site: 'BKF', op: 'THULI', start: 30689, end: 30689, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'CMH LPX012',
    site: 'BKF',
    op: null,
    start: 7857.2,
    end: 7866.9,
    hrs: 9.7,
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

  // EXT (29)
  { src: 'EXC21', site: 'EXT', op: 'DANIEL', start: 52752, end: 52763, hrs: 11, status: 'ACTIVE' },
  { src: 'EXC24', site: 'EXT', op: 'BAFANA', start: 43203, end: 43211, hrs: 8, status: 'ACTIVE' },
  { src: 'EXC39', site: 'EXT', op: 'JOSIA', start: 25721, end: 25731, hrs: 10, status: 'ACTIVE' },
  { src: 'BD33', site: 'EXT', op: 'GIVEN', start: 17253, end: 17263, hrs: 10, status: 'ACTIVE' },
  { src: 'BD34', site: 'EXT', op: 'BUTI', start: 35060, end: 35069, hrs: 9, status: 'ACTIVE' },
  { src: 'BD39', site: 'EXT', op: 'HAPPY', start: 25533, end: 25544, hrs: 11, status: 'ACTIVE' },
  { src: 'RDT17', site: 'EXT', op: 'PHUMLA', start: 22545, end: 22553, hrs: 8, status: 'ACTIVE' },
  { src: 'RDT20', site: 'EXT', op: 'BUTI', start: 21094, end: 21104, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT25', site: 'EXT', op: 'JUSTICE', start: 15312, end: 15322, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT26', site: 'EXT', op: 'ALFRED', start: 15544, end: 15552, hrs: 8, status: 'ACTIVE' },
  {
    src: 'RDT34',
    site: 'EXT',
    op: 'SONOSAKHE',
    start: 25095,
    end: 25103,
    hrs: 8,
    status: 'ACTIVE',
  },
  {
    src: 'RDT35',
    site: 'EXT',
    op: 'NHLANHLA',
    start: 25412,
    end: 25423,
    hrs: 11,
    status: 'ACTIVE',
  },
  { src: 'RDT36', site: 'EXT', op: 'WONDER', start: 25638, end: 25648, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT37', site: 'EXT', op: 'MASUKU', start: 24464, end: 24474, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT39', site: 'EXT', op: null, start: 24952, end: 24952, hrs: 0, status: 'BREAKDOWN' },
  { src: 'G25', site: 'EXT', op: 'EMMANUEL', start: 6145, end: 6155, hrs: 10, status: 'ACTIVE' },
  { src: 'DR02', site: 'EXT', op: 'MIKE', start: 22491, end: 22495, hrs: 4, status: 'ACTIVE' },
  { src: 'DR06', site: 'EXT', op: 'ERIC', start: 20305, end: 20312, hrs: 7, status: 'ACTIVE' },
  { src: 'DR07', site: 'EXT', op: null, start: 19534, end: 19534, hrs: 0, status: 'BREAKDOWN' },
  { src: 'DR08', site: 'EXT', op: null, start: 545, end: 545, hrs: 0, status: 'STANDBY' },
  { src: 'FB18', site: 'EXT', op: 'ABRAM', start: 36055, end: 36058, hrs: 3, status: 'ACTIVE' },
  { src: 'FB25', site: 'EXT', op: 'BELIEVE', start: 365, end: 367, hrs: 2, status: 'ACTIVE' },
  { src: 'WB004', site: 'EXT', op: 'MELUSI', start: 29937, end: 29938, hrs: 1, status: 'ACTIVE' },
  { src: 'WB006', site: 'EXT', op: 'JOEWY', start: 43950, end: 43953, hrs: 3, status: 'ACTIVE' },
  { src: 'CPC LP05', site: 'EXT', op: null, start: 5362, end: 5362, hrs: 0, status: 'STANDBY' },
  { src: 'LPX59', site: 'EXT', op: null, start: 2490.9, end: 2500.2, hrs: 9.3, status: 'ACTIVE' },
  { src: 'LPX107', site: 'EXT', op: null, start: 17299, end: 17299, hrs: 0, status: 'STANDBY' },
  { src: 'LPX105', site: 'EXT', op: null, start: 6488, end: 6488, hrs: 0, status: 'STANDBY' },
  { src: 'LPX144', site: 'EXT', op: null, start: 7832.2, end: 7841.5, hrs: 9.3, status: 'ACTIVE' },

  // PLANT (25)
  { src: 'ADT12', site: 'PLANT', op: null, start: 40419, end: 40419, hrs: 0, status: 'STANDBY' },
  {
    src: 'ADT13',
    site: 'PLANT',
    op: 'RAYMOND',
    start: 41607,
    end: 41612,
    hrs: 5,
    status: 'ACTIVE',
  },
  { src: 'ADT14', site: 'PLANT', op: null, start: 29777, end: 29777, hrs: 0, status: 'STANDBY' },
  {
    src: 'ADT15',
    site: 'PLANT',
    op: 'SKHOSANA',
    start: 44361,
    end: 44364,
    hrs: 3,
    status: 'ACTIVE',
  },
  { src: 'ADT30', site: 'PLANT', op: 'ASANDA', start: 40488, end: 40491, hrs: 1, status: 'ACTIVE' },
  { src: 'ADT42', site: 'PLANT', op: null, start: 46864, end: 46864, hrs: 0, status: 'STANDBY' },
  {
    src: 'ADT61',
    site: 'PLANT',
    op: 'THANDEKA',
    start: 50761,
    end: 50763,
    hrs: 2,
    status: 'ACTIVE',
  },
  { src: 'FEL17', site: 'PLANT', op: null, start: 48728, end: 48728, hrs: 0, status: 'BREAKDOWN' },
  { src: 'FEL22', site: 'PLANT', op: 'SESSY', start: 44756, end: 44759, hrs: 3, status: 'ACTIVE' },
  { src: 'FEL31', site: 'PLANT', op: null, start: 33783, end: 33783, hrs: 0, status: 'STANDBY' },
  { src: 'FEL35', site: 'PLANT', op: 'NDAZI', start: 22999, end: 23006, hrs: 7, status: 'ACTIVE' },
  { src: 'FEL36', site: 'PLANT', op: 'LUCAS', start: 22926, end: 22935, hrs: 9, status: 'ACTIVE' },
  { src: 'FEL41', site: 'PLANT', op: 'OUPA', start: 16061, end: 16069, hrs: 8, status: 'ACTIVE' },
  {
    src: 'FEL48',
    site: 'PLANT',
    op: 'STHEMBISO',
    start: 23141,
    end: 23150,
    hrs: 9,
    status: 'ACTIVE',
  },
  { src: 'FEL50', site: 'PLANT', op: 'SBUSISO', start: 8479, end: 8486, hrs: 7, status: 'ACTIVE' },
  { src: 'FEL58', site: 'PLANT', op: null, start: 2738, end: 2738, hrs: 0, status: 'STANDBY' },
  { src: 'FEL59', site: 'PLANT', op: 'SBUSISO', start: 1784, end: 1794, hrs: 10, status: 'ACTIVE' },
  { src: 'FEL60', site: 'PLANT', op: null, start: 81, end: 81, hrs: 0, status: 'STANDBY' },
  {
    src: 'EXC12',
    site: 'PLANT',
    op: 'MAHLANGU',
    start: 44405,
    end: 44413,
    hrs: 8,
    status: 'ACTIVE',
  },
  { src: 'CR006', site: 'PLANT', op: 'THOBANI', start: 7319, end: 7326, hrs: 7, status: 'ACTIVE' },
  { src: 'TLB04', site: 'PLANT', op: null, start: 21131, end: 21131, hrs: 0, status: 'BREAKDOWN' },
  { src: 'GENSET006', site: 'PLANT', op: null, start: 576, end: 576, hrs: 0, status: 'STANDBY' },
  { src: 'GENSET007', site: 'PLANT', op: null, start: 603, end: 603, hrs: 0, status: 'STANDBY' },
  { src: 'LP01', site: 'PLANT', op: null, start: 7705.3, end: 7705.3, hrs: 0, status: 'STANDBY' },
  { src: 'LP08', site: 'PLANT', op: null, start: 12778.1, end: 12778.1, hrs: 0, status: 'STANDBY' },
];

const EXCAVATOR_GROUPS = [
  {
    src: 'EXC48',
    site: 'BKF',
    block: 'SS02/05/06',
    blockKey: 'SS02/05/06',
    material: 'IB',
    actMaterial: 'Waste',
    op: 'STANLEY',
    hrs: 9,
    unit: 'bcm',
    perLoad: 14.0,
    trucks: [
      { src: 'DT103', loads: 34 },
      { src: 'DT102', loads: 33 },
      { src: 'ADT69', loads: 30 },
      { src: 'ADT79', loads: 34 },
      { src: 'ADT87', loads: 25 },
    ],
  },
  {
    src: 'EXC53',
    site: 'BKF',
    block: 'SS02/03/02',
    blockKey: 'SS02/03/02',
    material: 'OB',
    actMaterial: 'Waste',
    op: 'BHEKI',
    hrs: 10,
    unit: 'bcm',
    perLoad: 14.0,
    trucks: [
      { src: 'ADT34', loads: 38 },
      { src: 'ADT80', loads: 41 },
      { src: 'ADT73', loads: 41 },
      { src: 'ADT46', loads: 42 },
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
    hrs: 11,
    unit: 'tonnes',
    perLoad: 40.6,
    trucks: [
      { src: 'RDT17', loads: 20 },
      { src: 'RDT36', loads: 21 },
      { src: 'RDT35', loads: 2 },
      { src: 'RDT34', loads: 2 },
      { src: 'RDT37', loads: 2 },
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
    hrs: 8,
    unit: 'tonnes',
    perLoad: 40.6,
    trucks: [
      { src: 'RDT34', loads: 16 },
      { src: 'RDT35', loads: 16 },
      { src: 'RDT37', loads: 16 },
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
    hrs: 4,
    unit: 'tonnes',
    perLoad: 40.6,
    trucks: [
      { src: 'RDT20', loads: 8 },
      { src: 'RDT25', loads: 7 },
      { src: 'RDT26', loads: 7 },
    ],
  },
  {
    src: 'EXC39',
    site: 'EXT',
    block: 'EX11-04 (Rehandle)',
    blockKey: 'EX11-04',
    material: 'Rehandle',
    actMaterial: 'Waste',
    op: 'JOSIA',
    hrs: 6,
    unit: 'bcm',
    perLoad: 28.0,
    trucks: [
      { src: 'RDT20', loads: 17 },
      { src: 'RDT25', loads: 17 },
      { src: 'RDT26', loads: 17 },
    ],
  },
];

const ROLLOVER_ROWS = [
  {
    src: 'BD33',
    site: 'EXT',
    op: 'GIVEN',
    start: 17253,
    end: 17263,
    hrs: 10,
    factor: 250,
    bcm: 2500,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD34',
    site: 'EXT',
    op: 'BUTI',
    start: 35060,
    end: 35069,
    hrs: 9,
    factor: 250,
    bcm: 2250,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD39',
    site: 'EXT',
    op: 'HAPPY',
    start: 25533,
    end: 25544,
    hrs: 10,
    factor: 250,
    bcm: 2500,
    note: 'Old stockpile rollover',
  },
];

const ANCILLARY_ROWS = [
  { src: 'EXC22', site: 'BKF', type: 'SIDECASTING', notes: 'SIDECASTING (3h)' },
  { src: 'BD43', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING DUMPING AREA (9h)' },
  { src: 'BD35', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING DUMPING AREA (11h)' },
  { src: 'BD29', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING DUMPING AREA (10h)' },
  { src: 'G24', site: 'BKF', type: 'haul_road_maintenance', notes: 'MAINTAINING HAUL ROADS (7h)' },
  {
    src: 'DR12',
    site: 'BKF',
    type: 'drilling_ob',
    notes: 'DRILLING OB/pre-split (SS04-03-04, 30 holes, 364.8m)',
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
    notes: 'REFILLING DIESEL EXT-PLANT&BKF (2h)',
  },
  {
    src: 'WB004',
    site: 'EXT',
    type: 'water_bowser_gooseneck',
    loads: 1,
    notes: '1 HAUL ROADS LOADS GOOSENECK',
  },
  {
    src: 'WB006',
    site: 'EXT',
    type: 'water_bowser_gooseneck',
    loads: 3,
    notes: '3 HAUL ROADS LOADS GOOSENECK',
  },
  {
    src: 'DR02',
    site: 'EXT',
    type: 'drilling_ob',
    notes: 'DRILLING OB (EX12-04-05, 5 holes, 127m)',
  },
  {
    src: 'DR06',
    site: 'EXT',
    type: 'drilling_ob',
    notes: 'DRILLING OB (EX12-04-05, 8 holes, 209.6m)',
  },
];

const BREAKDOWN_ROWS = [
  {
    src: 'DT91',
    site: 'BKF',
    mins: 720,
    reason: '12HRS MIDDLE AXLE FAILURE SEND TO BREDELL FOR REPAIRS',
    sev: 'critical',
  },
  { src: 'DT35', site: 'BKF', mins: 720, reason: '12HRS REAR CRANK SEAL LEAKING', sev: 'critical' },
  { src: 'DT34', site: 'BKF', mins: 60, reason: '1HR REVERSE CAMERA NOT WORKING', sev: 'low' },
  {
    src: 'DT69',
    site: 'BKF',
    mins: 60,
    reason: '1HR CAB DOOR DOESNT WANNA OPEN FROM INSIDE',
    sev: 'low',
  },
  { src: 'GR24', site: 'BKF', mins: 60, reason: '1HR SHOWING WARNING SIGN', sev: 'medium' },
  { src: 'DR12', site: 'BKF', mins: 90, reason: '1HR/30MINS NEEDS HAMMER OIL', sev: 'medium' },
  { src: 'DT87', site: 'BKF', mins: 240, reason: '4HRS DOESNT WANNA ACCELERATE', sev: 'high' },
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
    src: 'DR07',
    site: 'EXT',
    mins: 720,
    reason: '12HRS WAITING FOR FINAL DRIVE FROM H.O',
    sev: 'critical',
  },
  { src: 'RDT39', site: 'EXT', mins: 720, reason: '12HRS BUCKET REPAIR', sev: 'critical' },
  {
    src: 'EXC24',
    site: 'EXT',
    mins: 180,
    reason:
      '15MINS WARNING SIGN OF HYDRAULIC; 2HRS 45MINS STARTER IS NOT TURNING NEED AUTO ELECTRICIAN TO CHECK',
    sev: 'high',
  },
  { src: 'DR06', site: 'EXT', mins: 180, reason: '3HRS CABLE ADJUSTMENT', sev: 'high' },
  { src: 'DR02', site: 'EXT', mins: 360, reason: '6HRS SENSOR', sev: 'high' },
  {
    src: 'BD26',
    site: 'BREDELL',
    mins: 720,
    reason: 'ENGINE FAILURE (AT BREDELL)',
    sev: 'critical',
  },
  { src: 'LDV28', site: 'PLANT', mins: 720, reason: '12HRS ENGINE FAILURE', sev: 'critical' },
  {
    src: 'TLB04',
    site: 'PLANT',
    mins: 720,
    reason: '12HRS ENGINE FAILURE BUSY REMOVING',
    sev: 'critical',
  },
  { src: 'FEL22', site: 'PLANT', mins: 60, reason: '1HR SEAT ADJUSTMENT', sev: 'low' },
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
    src: 'DR02',
    site: 'EXT',
    block: 'EX12-04/05',
    open: 22491,
    close: 22495,
    op: 'MIKE',
    holes: 5,
    meters: 127.0,
    prodDelaysHrs: 0,
    prodDelaysMins: 0,
    engDelaysHrs: 6,
    engDelaysMins: 0,
    notes: '06 hours pull up not working proper sensor failure',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR06',
    site: 'EXT',
    block: 'EX12-04/05',
    open: 20306,
    close: 20312,
    op: 'ERIC',
    holes: 8,
    meters: 209.6,
    prodDelaysHrs: 0,
    prodDelaysMins: 0,
    engDelaysHrs: 2,
    engDelaysMins: 45,
    notes: '02 hours 45minets cable adjust and Refilling diesel',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR12',
    site: 'BKF',
    block: 'SS04-03/04',
    open: 7380,
    close: 7389,
    op: 'ELIAS',
    holes: 30,
    meters: 364.8,
    prodDelaysHrs: 1,
    prodDelaysMins: 35,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'OB/pre-split; 01 Hour 35 minutes Refilling diesel and waiting for rock drill',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR07',
    site: 'EXT',
    block: 'EX12-04/05',
    open: 19534,
    close: 19534,
    op: 'BREAKDOWN',
    holes: 0,
    meters: null,
    prodDelaysHrs: 0,
    prodDelaysMins: 0,
    engDelaysHrs: 12,
    engDelaysMins: 0,
    notes: 'Waiting for final drives from head office',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR08',
    site: 'EXT',
    block: 'EX12-04/05',
    open: 545,
    close: 545,
    op: 'STANDBY',
    holes: 0,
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
    `=== Backlog Ingestion 2026-12-06 Day Shift A (${isApply ? 'APPLY' : 'DRY-RUN'}) ===`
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
  console.log(
    `✅ All ${MACHINE_HOURS_DATA.length} registered machines resolved (unregistered skipped: TLB12)`
  );

  if (!isApply) {
    console.log(
      `Dry-run summary: ${totalLoads} tallied loads, ${totalBcm} BCM waste, ${totalTonnes.toFixed(1)} t tallied coal (reported: 9459.8 t), 6000 BCM rollover.`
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
      operator_name: 'Shift A Control Room',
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
      notes: `Production Report 08/12/2026 Night Shift A (18:00-06:00). Source report ${SOURCE_REPORT_ID}.`,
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
      coal_tonnes: 4750.2,
      waste_tonnes: 0,
    });
  }
  console.log(`2. daily_logs (${DAILY_LOG_ID}) + production_logs (4750.2t coal)`);

  // 3. machine_hours (80, chunked)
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

  // 4. machine_operations (80, chunked)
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

  // 5. excavator_haul_logs (5) + excavator_truck_tallies (17)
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
  console.log(`5. excavator_haul_logs (5) + excavator_truck_tallies (17) synced`);

  // 6. excavator_activity (7) + excavator_dumper_assignments (17)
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
      operator_id: resolveOperatorId('EPHRAIM'),
      activity_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      passes: 0,
      loads: 0,
      material_type: 'Sidecasting',
      site_id: SITES.BKF,
      daily_log_id: DAILY_LOG_ID,
      daily_log_date: SHIFT_DATE,
      notes: 'Sidecasting 3h (EPHRAIM)',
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
      notes: 'Plant ROM Feed 10h (MAHLANGU)',
    });
  }
  console.log(`6. excavator_activity (7) + excavator_dumper_assignments (17) synced`);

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
  console.log(`7. dozer_rollover_logs (4) + dozer_rolls (4) synced (6,000 BCM)`);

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

  // 9. breakdowns (21) + engineering_notes (21)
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
      action_taken: `Logged from 06/12/2026 Day Shift A report (${b.site})`,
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
