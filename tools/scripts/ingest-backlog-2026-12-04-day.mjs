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
 * Idempotent backlog ingestion for 2026-12-04 Day Shift (Shift A, 06:00-18:00)
 * Production Report + Drilling End-of-Shift Report.
 *
 * Usage:
 *   node tools/scripts/ingest-backlog-2026-12-04-day.mjs          # dry-run
 *   node tools/scripts/ingest-backlog-2026-12-04-day.mjs --apply  # apply + refresh_production_summary()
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
  'EX12-04-05': 'b61a2980-702d-4d43-b240-e0ad983452da',
};

const SHIFT_DATE = '2026-12-04';
const SHIFT_TYPE = 'day';
const START_TIME = '06:00:00';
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
  'CMH LPX105': 'LPX-105',
  'CMH LPX278': 'CMH-LPX278',
  'CPC LP05': 'CPC-LP05',
  CR006: 'CR-06',
  GR25: 'G-25',
  LP1: 'LP-01',
  LP01: 'LP-01',
  LP08: 'LP-08',
  DT77: 'DT-77',
  DT91: 'DT-91',
  DT35: 'DT-35',
  DT13: 'DT-13',
  DT30: 'DT-30',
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

const SOURCE_REPORT_NARRATIVE = `04/12/2026 | 06:00-18:00 | DAY SHIFT / A
BKF: EXC48 2#LOWER 9ADTs (SS02-05/06, STANLEY) 76 loads = 1,542.8t (4h); EXC48 RH 5ADTs (SS02-05-06, STANLEY) 23 loads = 322m³ (1h); EXC53 OB 4ADTs (SS02-03/02, NDLOVU) 58 loads = 812m³ (4h); EXC22 OB 2ADTs (SS02-03-02, EPHRAIM) 18 loads = 252m³ (2h). NO DRILLING, NO ROLLOVER. 3h lightning stoppage.
EXTENSION: EXC21 2#UPPER 5RDTs (EX11-04, DANIEL) 34 loads = 1,380.4t (6h); EXC39 RH 3RDTs (EX14-05, JOSIA) 20 loads = 560m³ (4h, 4h35m sidecasting); EXC24 RH 2RDTs (EX11-04, BAFANA) 30 loads = 840m³ (5h); EXC24 2#UPPER 2RDTs (EX11-04, BAFANA) 6 loads = 243.6t (2h). 2h lightning & rain stoppage.
ROLLOVER (OLD STOCKPILE): BD29 6h x 250 = 1,500; BD33 6h x 250 = 1,500; BD34 7h x 250 = 1,750; BD39 6h x 250 = 1,500.
PLANT: ADT12-15, ADT30, ADT42, ADT61, FEL17, FEL22, FEL31, FEL35, FEL36, FEL41, FEL48, FEL50, FEL58, FEL59, EXC12, CR006, TLB04, TLB12 (unregistered), GENSET006, GENSET007, LP01, LP08. Unregistered breakdown: LDV53.
DRILLING END OF SHIFT: DR02 (Mike, EX12-04-05, 4 holes, 107.2m, 3h worked); DR06 (Isaac, EX12-04-05, 8 holes, 208.4m, 7h worked); DR12 standing preparing drilling space; DR07 waiting for final drives from H.O.`;

// 77 registered machines (BKF 23 + EXT 30 + PLANT 24; LPX-105 deduplicated into EXT; TLB12 & LDV53 unregistered)
const MACHINE_HOURS_DATA = [
  // BKF (23)
  { src: 'EXC48', site: 'BKF', op: 'STANLEY', start: 15918, end: 15923, hrs: 5, status: 'ACTIVE' },
  { src: 'EXC53', site: 'BKF', op: 'NDLOVU', start: 50848, end: 50852, hrs: 4, status: 'ACTIVE' },
  { src: 'EXC22', site: 'BKF', op: 'EPHRAIM', start: 47556, end: 47559, hrs: 3, status: 'ACTIVE' },
  { src: 'BD26', site: 'BKF', op: null, start: 29052, end: 29052, hrs: 0, status: 'BREAKDOWN' },
  { src: 'BD24', site: 'BKF', op: 'KGOMU', start: 38926, end: 38933, hrs: 7, status: 'ACTIVE' },
  { src: 'BD35', site: 'BKF', op: 'KEKANE', start: 19130, end: 19136, hrs: 6, status: 'ACTIVE' },
  {
    src: 'G24',
    site: 'BKF',
    op: 'ERIC',
    start: 137873,
    end: 13782,
    hrs: 9,
    status: 'ACTIVE',
    valStatus: 'FAILED',
    valNotes: 'Source reading: end SMU (13782) lower than start SMU (137873)',
  },
  {
    src: 'ADT34',
    site: 'BKF',
    op: 'TSHAPELO',
    start: 38768,
    end: 38774,
    hrs: 7,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Reported hours (7) differ from SMU delta (6: 38768-38774)',
  },
  { src: 'ADT35', site: 'BKF', op: null, start: 32909, end: 32909, hrs: 0, status: 'BREAKDOWN' },
  { src: 'ADT46', site: 'BKF', op: 'THANDEKA', start: 36019, end: 36026, hrs: 7, status: 'ACTIVE' },
  { src: 'ADT69', site: 'BKF', op: 'NICO', start: 38633, end: 38639, hrs: 6, status: 'ACTIVE' },
  { src: 'ADT73', site: 'BKF', op: 'LINDIWE', start: 31542, end: 31549, hrs: 7, status: 'ACTIVE' },
  { src: 'ADT77', site: 'BKF', op: null, start: 11, end: 11, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'ADT79',
    site: 'BKF',
    op: 'FANNIE',
    start: 29498,
    end: 29403,
    hrs: 5,
    status: 'ACTIVE',
    valStatus: 'FAILED',
    valNotes: 'Source reading: end SMU (29403) lower than start SMU (29498)',
  },
  { src: 'ADT80', site: 'BKF', op: 'THEMBI', start: 32026, end: 32032, hrs: 6, status: 'ACTIVE' },
  { src: 'ADT87', site: 'BKF', op: 'THANDEKA', start: 31443, end: 31451, hrs: 8, status: 'ACTIVE' },
  { src: 'ADT91', site: 'BKF', op: null, start: 27797, end: 27797, hrs: 0, status: 'BREAKDOWN' },
  { src: 'DT102', site: 'BKF', op: 'MARIA', start: 16843, end: 16850, hrs: 7, status: 'ACTIVE' },
  {
    src: 'DT103',
    site: 'BKF',
    op: 'MAKHUNONGI',
    start: 15620,
    end: 15626,
    hrs: 6,
    status: 'ACTIVE',
  },
  { src: 'CKN04', site: 'BKF', op: null, start: 1327, end: 1327, hrs: 0, status: 'STANDBY' },
  { src: 'WB10', site: 'BKF', op: 'THULI', start: 30673, end: 30676, hrs: 3, status: 'ACTIVE' },
  {
    src: 'CMH LPX012',
    site: 'BKF',
    op: null,
    start: 7748.2,
    end: 7748.2,
    hrs: 0,
    status: 'STANDBY',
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

  // EXT (30, including deduplicated LPX-105)
  { src: 'EXC21', site: 'EXT', op: 'DANIEL', start: 52682, end: 52688, hrs: 6, status: 'ACTIVE' },
  { src: 'EXC24', site: 'EXT', op: 'BAFANA', start: 43121, end: 43129, hrs: 8, status: 'ACTIVE' },
  { src: 'EXC39', site: 'EXT', op: 'JOSIA', start: 25645, end: 25651, hrs: 6, status: 'ACTIVE' },
  { src: 'BD33', site: 'EXT', op: 'ANDRE', start: 17176, end: 17182, hrs: 6, status: 'ACTIVE' },
  { src: 'BD34', site: 'EXT', op: 'BUTI', start: 34984, end: 34991, hrs: 7, status: 'ACTIVE' },
  { src: 'BD39', site: 'EXT', op: 'HAPPY', start: 25485, end: 25491, hrs: 6, status: 'ACTIVE' },
  {
    src: 'BD43',
    site: 'EXT',
    op: 'BONGINKOSI',
    start: 15123,
    end: 15132,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Reported hours (10) differ from SMU delta (9: 15123-15132)',
  },
  { src: 'BD29', site: 'EXT', op: 'GIVEN', start: 34038, end: 34044, hrs: 6, status: 'ACTIVE' },
  { src: 'RDT17', site: 'EXT', op: 'PHUMLA', start: 22471, end: 22475, hrs: 4, status: 'ACTIVE' },
  { src: 'RDT20', site: 'EXT', op: null, start: 21051, end: 21051, hrs: 0, status: 'BREAKDOWN' },
  { src: 'RDT25', site: 'EXT', op: 'JUSTICE', start: 15230, end: 15237, hrs: 7, status: 'ACTIVE' },
  { src: 'RDT26', site: 'EXT', op: 'GABELA', start: 15489, end: 15497, hrs: 8, status: 'ACTIVE' },
  { src: 'RDT34', site: 'EXT', op: 'BUTI', start: 25020, end: 25026, hrs: 6, status: 'ACTIVE' },
  { src: 'RDT35', site: 'EXT', op: 'NHLANHLA', start: 25347, end: 25354, hrs: 7, status: 'ACTIVE' },
  { src: 'RDT36', site: 'EXT', op: 'WONDER', start: 25562, end: 25568, hrs: 6, status: 'ACTIVE' },
  { src: 'RDT37', site: 'EXT', op: 'MASUKU', start: 24394, end: 24400, hrs: 6, status: 'ACTIVE' },
  {
    src: 'RDT39',
    site: 'EXT',
    op: 'STHEMBISO',
    start: 24888,
    end: 24894,
    hrs: 6,
    status: 'ACTIVE',
  },
  { src: 'G25', site: 'EXT', op: 'EMMANUEL', start: 6070, end: 6076, hrs: 6, status: 'ACTIVE' },
  {
    src: 'DR02',
    site: 'EXT',
    op: 'MIKE',
    start: 22445,
    end: 22448,
    hrs: 3,
    status: 'ACTIVE',
    blockDrilled: 'EX12-04-05',
    holesDrilled: 4,
    metersDrilled: 107.2,
  },
  {
    src: 'DR06',
    site: 'EXT',
    op: 'ISAAC',
    start: 20236,
    end: 20243,
    hrs: 7,
    status: 'ACTIVE',
    blockDrilled: 'EX12-04-05',
    holesDrilled: 8,
    metersDrilled: 208.4,
  },
  { src: 'DR07', site: 'EXT', op: null, start: 19534, end: 19534, hrs: 0, status: 'BREAKDOWN' },
  { src: 'DR08', site: 'EXT', op: 'ELIJAH', start: 528, end: 530, hrs: 2, status: 'ACTIVE' },
  { src: 'FB18', site: 'EXT', op: 'ABRAM', start: 36019, end: 36021, hrs: 2, status: 'ACTIVE' },
  { src: 'FB25', site: 'EXT', op: 'SIPHO', start: 321, end: 325, hrs: 4, status: 'ACTIVE' },
  { src: 'WB004', site: 'EXT', op: null, start: 29911, end: 29911, hrs: 0, status: 'STANDBY' },
  { src: 'WB006', site: 'EXT', op: null, start: 43918, end: 43918, hrs: 0, status: 'STANDBY' },
  { src: 'CPC LP05', site: 'EXT', op: null, start: 5362, end: 5362, hrs: 0, status: 'STANDBY' },
  { src: 'LPX59', site: 'EXT', op: null, start: 2467.1, end: 2467.1, hrs: 0, status: 'STANDBY' },
  { src: 'LPX107', site: 'EXT', op: null, start: 17299, end: 17299, hrs: 0, status: 'STANDBY' },
  {
    src: 'LPX105',
    site: 'EXT',
    op: null,
    start: 6488,
    end: 6488,
    hrs: 0,
    status: 'STANDBY',
    valStatus: 'WARNING',
    valNotes: 'Duplicate BKF (CMH LPX105 6759.3) & EXT (LPX105 6488) deduplicated to EXT',
  },
  { src: 'LPX144', site: 'EXT', op: null, start: 7792.7, end: 7792.7, hrs: 0, status: 'STANDBY' },

  // PLANT (24 registered; TLB12 unregistered)
  { src: 'ADT12', site: 'PLANT', op: null, start: 40405, end: 40405, hrs: 0, status: 'STANDBY' },
  { src: 'ADT13', site: 'PLANT', op: null, start: 41545, end: 41545, hrs: 0, status: 'STANDBY' },
  { src: 'ADT14', site: 'PLANT', op: null, start: 29614, end: 29614, hrs: 0, status: 'STANDBY' },
  { src: 'ADT15', site: 'PLANT', op: null, start: 44298, end: 44298, hrs: 0, status: 'STANDBY' },
  { src: 'ADT30', site: 'PLANT', op: 'ASANDA', start: 40426, end: 40432, hrs: 6, status: 'ACTIVE' },
  { src: 'ADT42', site: 'PLANT', op: null, start: 46772, end: 46772, hrs: 0, status: 'STANDBY' },
  {
    src: 'ADT61',
    site: 'PLANT',
    op: 'THANDEKA',
    start: 50695,
    end: 50704,
    hrs: 9,
    status: 'ACTIVE',
  },
  { src: 'FEL17', site: 'PLANT', op: null, start: 48728, end: 48728, hrs: 0, status: 'BREAKDOWN' },
  { src: 'FEL22', site: 'PLANT', op: 'SESSY', start: 44720, end: 44727, hrs: 7, status: 'ACTIVE' },
  { src: 'FEL31', site: 'PLANT', op: 'MUZI', start: 33738, end: 33746, hrs: 8, status: 'ACTIVE' },
  { src: 'FEL35', site: 'PLANT', op: null, start: 22919, end: 22919, hrs: 0, status: 'STANDBY' },
  { src: 'FEL36', site: 'PLANT', op: null, start: 22888, end: 22888, hrs: 0, status: 'STANDBY' },
  { src: 'FEL41', site: 'PLANT', op: 'OUPA', start: 15981, end: 15990, hrs: 9, status: 'ACTIVE' },
  {
    src: 'FEL48',
    site: 'PLANT',
    op: 'STHEMBISO',
    start: 23085,
    end: 23093,
    hrs: 8,
    status: 'ACTIVE',
  },
  {
    src: 'FEL50',
    site: 'PLANT',
    op: 'SBUSISO',
    start: 8393,
    end: 8302,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'FAILED',
    valNotes: 'Source reading: end SMU (8302) lower than start SMU (8393)',
  },
  { src: 'FEL58', site: 'PLANT', op: 'THOMAS', start: 2672, end: 2681, hrs: 9, status: 'ACTIVE' },
  { src: 'FEL59', site: 'PLANT', op: 'SBUSISO', start: 1716, end: 1721, hrs: 5, status: 'ACTIVE' },
  {
    src: 'EXC12',
    site: 'PLANT',
    op: 'MAHLANGU',
    start: 44341,
    end: 44345,
    hrs: 4,
    status: 'ACTIVE',
  },
  { src: 'CR006', site: 'PLANT', op: 'THOBANI', start: 7263, end: 7266, hrs: 3, status: 'ACTIVE' },
  { src: 'TLB04', site: 'PLANT', op: null, start: 21122, end: 21122, hrs: 0, status: 'BREAKDOWN' },
  { src: 'GENSET006', site: 'PLANT', op: null, start: 576, end: 576, hrs: 0, status: 'STANDBY' },
  { src: 'GENSET007', site: 'PLANT', op: null, start: 603, end: 603, hrs: 0, status: 'STANDBY' },
  { src: 'LP01', site: 'PLANT', op: null, start: 7705.3, end: 7705.3, hrs: 0, status: 'STANDBY' },
  {
    src: 'LP08',
    site: 'PLANT',
    op: null,
    start: 12778.1,
    end: 12778,
    hrs: 0,
    status: 'STANDBY',
    valStatus: 'FAILED',
    valNotes: 'Source reading: end SMU (12778) lower than start SMU (12778.1)',
  },
];

const EXCAVATOR_GROUPS = [
  {
    src: 'EXC48',
    site: 'BKF',
    block: 'SS02-05/06 (2#LOWER)',
    blockKey: 'SS02-05/06',
    material: '2#LOWER',
    actMaterial: 'Coal',
    op: 'STANLEY',
    hrs: 4,
    delaysText: 'DAILY CHECKS 40MINS; LIGHTNING 3HRS',
    unit: 'tonnes',
    perLoad: 20.3,
    trucks: [
      { src: 'ADT69', loads: 16 },
      { src: 'ADT73', loads: 12 },
      { src: 'DT102', loads: 13 },
      { src: 'DT103', loads: 13 },
      { src: 'ADT87', loads: 7 },
      { src: 'ADT80', loads: 4 },
      { src: 'ADT46', loads: 4 },
      { src: 'ADT34', loads: 3 },
      { src: 'ADT79', loads: 4 },
    ],
  },
  {
    src: 'EXC48',
    site: 'BKF',
    block: 'SS02-05/06 (RH)',
    blockKey: 'SS02-05/06',
    material: 'RH',
    actMaterial: 'Waste',
    op: 'STANLEY',
    hrs: 1,
    delaysText: 'DAILY CHECKS 40MINS; LIGHTNING 3HRS',
    unit: 'bcm',
    perLoad: 14.0,
    trucks: [
      { src: 'ADT69', loads: 5 },
      { src: 'ADT73', loads: 5 },
      { src: 'DT102', loads: 4 },
      { src: 'DT103', loads: 5 },
      { src: 'ADT79', loads: 4 },
    ],
  },
  {
    src: 'EXC53',
    site: 'BKF',
    block: 'SS02-03/02',
    blockKey: 'SS02-03/02',
    material: 'OB',
    actMaterial: 'Waste',
    op: 'NDLOVU',
    hrs: 4,
    delaysText: 'DAILY CHECKS & GREASING 40MINS; LIGHTNING 3HRS',
    unit: 'bcm',
    perLoad: 14.0,
    trucks: [
      { src: 'ADT34', loads: 21 },
      { src: 'ADT80', loads: 17 },
      { src: 'ADT46', loads: 11 },
      { src: 'ADT87', loads: 9 },
    ],
  },
  {
    src: 'EXC22',
    site: 'BKF',
    block: 'SS02-03/02',
    blockKey: 'SS02-03/02',
    material: 'OB',
    actMaterial: 'Waste',
    op: 'EPHRAIM',
    hrs: 2,
    delaysText: 'LIGHTNING 3HRS',
    unit: 'bcm',
    perLoad: 14.0,
    trucks: [
      { src: 'ADT46', loads: 9 },
      { src: 'ADT87', loads: 9 },
    ],
  },
  {
    src: 'EXC21',
    site: 'EXT',
    block: 'EX11-04',
    blockKey: 'EX11-04',
    material: '2#UPPER',
    actMaterial: 'Coal',
    op: 'DANIEL',
    hrs: 6,
    delaysText: 'DAILY CHECKS & GREASING 40MINS; LIGHTNING & RAIN 2HRS; BREAKDOWN 1HR 45MINS',
    unit: 'tonnes',
    perLoad: 40.6,
    trucks: [
      { src: 'RDT25', loads: 11 },
      { src: 'RDT26', loads: 12 },
      { src: 'RDT39', loads: 2 },
      { src: 'RDT34', loads: 8 },
      { src: 'RDT36', loads: 1 },
    ],
  },
  {
    src: 'EXC39',
    site: 'EXT',
    block: 'EX14-05',
    blockKey: 'EX11-04',
    material: 'RH',
    actMaterial: 'Waste',
    op: 'JOSIA',
    hrs: 4,
    delaysText: 'SIDECASTING 4HRS 35MINS; LIGHTNING & RAIN 2HRS',
    unit: 'bcm',
    perLoad: 28.0,
    trucks: [
      { src: 'RDT35', loads: 7 },
      { src: 'RDT39', loads: 6 },
      { src: 'RDT17', loads: 7 },
    ],
  },
  {
    src: 'EXC24',
    site: 'EXT',
    block: 'EX11-04 (RH)',
    blockKey: 'EX11-04',
    material: 'RH',
    actMaterial: 'Waste',
    op: 'BAFANA',
    hrs: 5,
    delaysText: 'LIGHTNING & RAIN 2HRS',
    unit: 'bcm',
    perLoad: 28.0,
    trucks: [
      { src: 'RDT36', loads: 15 },
      { src: 'RDT37', loads: 15 },
    ],
  },
  {
    src: 'EXC24',
    site: 'EXT',
    block: 'EX11-04 (2#UPPER)',
    blockKey: 'EX11-04',
    material: '2#UPPER',
    actMaterial: 'Coal',
    op: 'BAFANA',
    hrs: 2,
    delaysText: 'CHANGE OF LINEUP',
    unit: 'tonnes',
    perLoad: 40.6,
    trucks: [
      { src: 'RDT36', loads: 3 },
      { src: 'RDT37', loads: 3 },
    ],
  },
];

const ROLLOVER_ROWS = [
  {
    src: 'BD29',
    site: 'EXT',
    op: 'GIVEN',
    start: 34038,
    end: 34044,
    hrs: 6,
    factor: 250,
    bcm: 1500,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD33',
    site: 'EXT',
    op: 'ANDRE',
    start: 17176,
    end: 17182,
    hrs: 6,
    factor: 250,
    bcm: 1500,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD34',
    site: 'EXT',
    op: 'BUTI',
    start: 34984,
    end: 34991,
    hrs: 7,
    factor: 250,
    bcm: 1750,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD39',
    site: 'EXT',
    op: 'HAPPY',
    start: 25485,
    end: 25491,
    hrs: 6,
    factor: 250,
    bcm: 1500,
    note: 'Old stockpile rollover',
  },
];

const ANCILLARY_ROWS = [
  { src: 'BD24', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING DUMPING AREA' },
  { src: 'BD35', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING DUMPING AREA' },
  {
    src: 'WB10',
    site: 'BKF',
    type: 'water_bowser_gooseneck',
    loads: 1,
    notes: '1 GOOSENECK LOAD / DUST SUPPRESSION',
  },
  { src: 'G24', site: 'BKF', type: 'haul_road_maintenance', notes: 'MAINTAINING HAUL ROADS' },
  { src: 'EXC39', site: 'EXT', type: 'SIDECASTING', notes: 'SIDECASTING 4HRS 35MINS' },
  { src: 'BD43', site: 'EXT', type: 'dump_area_pushing', notes: 'PUSHING IB DUMPING AREA' },
  { src: 'BD29', site: 'EXT', type: 'DOZER_SUPPORT', notes: 'PUSHING ROLLOVER' },
  { src: 'BD33', site: 'EXT', type: 'DOZER_SUPPORT', notes: 'PUSHING ROLLOVER' },
  { src: 'BD34', site: 'EXT', type: 'DOZER_SUPPORT', notes: 'PUSHING ROLLOVER' },
  { src: 'BD39', site: 'EXT', type: 'DOZER_SUPPORT', notes: 'PUSHING ROLLOVER' },
  {
    src: 'FB18',
    site: 'EXT',
    type: 'diesel_refuelling',
    notes: 'REFILLING DIESEL EXT-PLANT & BKF',
  },
  {
    src: 'FB25',
    site: 'EXT',
    type: 'diesel_refuelling',
    notes: 'REFILLING DIESEL EXT-PLANT & BKF',
  },
  {
    src: 'WB004',
    site: 'EXT',
    type: 'WATER_BOWSER',
    notes: 'STANDBY SLIPPERY CONDITION / SUPPRESSION DUST EXT-PLANT',
  },
  {
    src: 'WB006',
    site: 'EXT',
    type: 'WATER_BOWSER',
    notes: 'STANDBY SLIPPERY CONDITION / SUPPRESSION DUST EXT-PLANT',
  },
  { src: 'G25', site: 'EXT', type: 'GRADER', notes: 'MAINTAINING HAUL ROADS AND RAMPS EXT' },
  {
    src: 'DR02',
    site: 'EXT',
    type: 'drilling_ob',
    notes: 'DRILLING OB BLOCK EX12-04-05 (4 holes, 107.2m)',
  },
  {
    src: 'DR06',
    site: 'EXT',
    type: 'drilling_ob',
    notes: 'DRILLING OB BLOCK EX12-04-05 (8 holes, 208.4m)',
  },
];

const BREAKDOWN_ROWS = [
  { src: 'ADT73', site: 'BKF', mins: 20, reason: '20MINS PARKBRAKE NOT WORKING', sev: 'medium' },
  { src: 'ADT79', site: 'BKF', mins: 335, reason: '5HRS 35MINS SERVICE', sev: 'medium' },
  { src: 'EXC53', site: 'BKF', mins: 180, reason: '3HRS GREASING', sev: 'low' },
  { src: 'DT91', site: 'BKF', mins: 720, reason: '12HRS MIDDLE AXLE FAILURE', sev: 'critical' },
  { src: 'DT35', site: 'BKF', mins: 720, reason: '12HRS REAR CRANK SEAL LEAKING', sev: 'critical' },
  { src: 'ADT46', site: 'BKF', mins: 60, reason: '1HR HEATER NOT WORKING', sev: 'low' },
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
    reason: 'NO 220 VOLT GENERATOR NOT WORKING',
    sev: 'medium',
  },
  {
    src: 'LP08',
    site: 'BREDELL',
    mins: 720,
    reason: 'NO 220 VOLT GENERATOR NOT WORKING',
    sev: 'medium',
  },
  {
    src: 'DR07',
    site: 'EXT',
    mins: 720,
    reason: '12HRS WAITING FOR FINAL DRIVE FROM H.O',
    sev: 'critical',
  },
  { src: 'BD34', site: 'EXT', mins: 60, reason: '1HR OVERHEATING', sev: 'high' },
  {
    src: 'DR02',
    site: 'EXT',
    mins: 75,
    reason: '35MINS + 40MINS DONT WANT TO START',
    sev: 'medium',
  },
  {
    src: 'EXC24',
    site: 'EXT',
    mins: 47,
    reason: '47MINS WARNING SIGN OF HYDRAULIC',
    sev: 'medium',
  },
  { src: 'GR25', site: 'EXT', mins: 15, reason: '15MINS TWO WAY RADIO NOT WORKING', sev: 'low' },
  { src: 'RDT34', site: 'EXT', mins: 95, reason: '1HR 35MINS PDS SYSTEM FAULTY', sev: 'medium' },
  {
    src: 'RDT20',
    site: 'EXT',
    mins: 720,
    reason: '12HRS OUTSTANDING PARTS WILL BE DELIVERED TONIGHT',
    sev: 'high',
  },
  { src: 'EXC21', site: 'EXT', mins: 105, reason: '1HR 45MINS BURST HYDRAULIC PIPE', sev: 'high' },
  {
    src: 'BD26',
    site: 'BREDELL',
    mins: 720,
    reason: 'ENGINE FAILURE (AT BREDELL)',
    sev: 'critical',
  },
  { src: 'DT13', site: 'PLANT', mins: 18, reason: '18MINS DOESNT WANNA TIP', sev: 'low' },
  { src: 'DT30', site: 'PLANT', mins: 60, reason: '1HR PDS', sev: 'medium' },
  { src: 'TLB04', site: 'PLANT', mins: 720, reason: '12HRS ENGINE FAILURE', sev: 'critical' },
  { src: 'LDV28', site: 'PLANT', mins: 720, reason: '12HRS ENGINE FAILURE', sev: 'critical' },
  { src: 'EXC12', site: 'PLANT', mins: 120, reason: '2HRS BOOM DONT WANT TO LIFT', sev: 'high' },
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
    block: 'EX12-04-05',
    open: 22445,
    close: 22448,
    op: 'MIKE',
    holes: 4,
    meters: 107.2,
    prodDelaysHrs: 0,
    prodDelaysMins: 0,
    engDelaysHrs: 1.25,
    engDelaysMins: 75,
    notes: 'Overburden drilling EX12-04-05 (3h worked, 75m dont want to start)',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR06',
    site: 'EXT',
    block: 'EX12-04-05',
    open: 20236,
    close: 20243,
    op: 'ISAAC',
    holes: 8,
    meters: 208.4,
    prodDelaysHrs: 0,
    prodDelaysMins: 0,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes:
      'Overburden drilling EX12-04-05 (7h worked; Isaac in Drilling EOS / Eric in Machine Hours)',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR12',
    site: 'BKF',
    block: null,
    open: null,
    close: null,
    op: null,
    holes: null,
    meters: null,
    prodDelaysHrs: 12,
    prodDelaysMins: 720,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'Standing preparing for a drilling space (no drilling activity)',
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
    open: 528,
    close: 530,
    op: 'ELIJAH',
    holes: null,
    meters: null,
    prodDelaysHrs: 0,
    prodDelaysMins: 0,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: '2h worked; holes and meters_drilled not supplied in source report',
    valStatus: 'WARNING',
    valNotes: 'holes and meters_drilled not supplied in source report',
  },
];

async function main() {
  console.log(
    `=== Backlog Ingestion 2026-12-04 Day Shift A (${isApply ? 'APPLY' : 'DRY-RUN'}) ===`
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
    `✅ All ${MACHINE_HOURS_DATA.length} registered machines resolved (unregistered skipped: TLB12, LDV53)`
  );

  if (!isApply) {
    console.log(
      `Dry-run summary: ${totalLoads} loads, ${totalBcm} BCM waste, ${totalTonnes.toFixed(1)} t coal, 6250 BCM rollover.`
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
      notes: `Production Report 04/12/2026 Day Shift A (06:00-18:00). Source report ${SOURCE_REPORT_ID}.`,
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
      coal_tonnes: 3166.8,
      waste_tonnes: 0,
    });
  }
  console.log(`2. daily_logs (${DAILY_LOG_ID}) + production_logs (3166.8t coal)`);

  // 3. machine_hours (77, chunked)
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

  // 4. machine_operations (77, chunked)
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

  // 5. excavator_haul_logs (8) + excavator_truck_tallies (30)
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
  console.log(`5. excavator_haul_logs (8) + excavator_truck_tallies (30) synced`);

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
      operator_id: resolveOperatorId('MAHLANGU'),
      activity_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      passes: 0,
      loads: 0,
      material_type: 'Plant - ROM Feed',
      site_id: SITES.PLANT,
      daily_log_id: DAILY_LOG_ID,
      daily_log_date: SHIFT_DATE,
      notes: 'Plant ROM Feed 4h (MAHLANGU)',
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
  console.log(`7. dozer_rollover_logs (4) + dozer_rolls (4) synced (6,250 BCM)`);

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

  // 9. breakdowns (24) + engineering_notes (24)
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
      action_taken: `Logged from 04/12/2026 Day Shift A report (${b.site})`,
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
