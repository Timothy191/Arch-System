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
 * Idempotent backlog ingestion for 2026-12-01 Night Shift (Shift B, 18:45-05:45)
 * Production Report.
 *
 * Usage:
 *   node tools/scripts/ingest-backlog-2026-12-01-night.mjs          # dry-run
 *   node tools/scripts/ingest-backlog-2026-12-01-night.mjs --apply  # apply + refresh_production_summary()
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
  'SS04-02-03': '69fc783d-42d2-4287-9fde-6cc6a88fefe1',
  'EX11-04': '69a73922-161c-48e3-9199-57fe0c96e229',
  'EX12-04/05': 'b61a2980-702d-4d43-b240-e0ad983452da',
};

const SHIFT_DATE = '2026-12-01';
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
  LPX278: 'CMH-LPX278',
  'CPC LP05': 'CPC-LP05',
  CR006: 'CR-06',
  DR012: 'DR-12',
  DT77: 'DT-77',
  DT61: 'DT-61',
  L22: 'L-22',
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

const SOURCE_REPORT_NARRATIVE = `01/12/2026 | 18:45-05:45 | NIGHT SHIFT B
BKF: EXC48 RH 6ADTs (SS02-05/06, TEBOGO) 187 loads = 2,618m³ (9h); EXC53 OB 4ADTs (SS02-03/02, ADRIAN) 158 loads = 2,212m³ (10h). NO ROLLOVER. DR12 drilling OB SS04-02-03.
EXTENSION: EXC21 2#UPPER 2RDTs (EX11-04, PHIRI) 13 loads = 527.8t (source: 557,8t, 2h); EXC21 RH 3RDTs (EX11-04, PHIRI) 67 loads = 1,876m³ (9h); EXC22 IB 2RDTs (EX11-03/04, SAMSON) 13 loads = 364m³ (2h, 8h sidecasting); EXC24 IB 2RDTs (EX11-04, MFANAFUTHI) 14 loads = 392m³ (2h); EXC24 RH 2RDTs (EX11-04, MFANAFUTHI) 67 loads = 1,876m³ (source: 1,867m³, 10h); EXC39 RH 3RDTs (EX11-04, THABANG) 57 loads = 1,596m³ (10h).
ROLLOVER: BD33 9h x 250 = 2,250; BD34 10h x 250 = 2,500; BD39 10h x 250 = 2,500.
PLANT: ADT12-15, ADT30, ADT42, ADT61, FEL17, FEL22, FEL31, FEL35, FEL36, FEL41, FEL48, FEL50, FEL58, FEL59, EXC12, CR006, TLB04, TLB12 (unregistered), GENSET006, GENSET007, LP12 (unregistered).`;

// 76 registered machines (BKF 23 + EXT 31 + PLANT 22; CMH-LPX278 deduplicated into EXT; TLB12 & LP12 unregistered)
const MACHINE_HOURS_DATA = [
  // BKF (23)
  { src: 'EXC48', site: 'BKF', op: 'TEBOGO', start: 15874, end: 15883, hrs: 9, status: 'ACTIVE' },
  {
    src: 'EXC53',
    site: 'BKF',
    op: 'MTHETHWA',
    start: 50804,
    end: 50814,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'BD24', site: 'BKF', op: 'THULANI', start: 38894, end: 38901, hrs: 7, status: 'ACTIVE' },
  { src: 'BD26', site: 'BKF', op: null, start: 29052, end: 29052, hrs: 0, status: 'BREAKDOWN' },
  { src: 'BD35', site: 'BKF', op: 'MABUNDA', start: 19091, end: 19100, hrs: 9, status: 'ACTIVE' },
  {
    src: 'G24',
    site: 'BKF',
    op: 'THABO/SIYABONGA',
    start: 13830,
    end: 13841,
    hrs: 11,
    status: 'ACTIVE',
  },
  {
    src: 'DR012',
    site: 'BKF',
    op: 'ACHIEVE',
    start: 7290,
    end: 7300,
    hrs: 10,
    status: 'ACTIVE',
    blockDrilled: 'SS04-02/03',
    holesDrilled: 25,
    metersDrilled: 415.2,
  },
  {
    src: 'ADT34',
    site: 'BKF',
    op: 'SKHUMBUZO',
    start: 38745,
    end: 38753,
    hrs: 8,
    status: 'ACTIVE',
  },
  { src: 'ADT35', site: 'BKF', op: 'WINNIE', start: 32883, end: 32893, hrs: 10, status: 'ACTIVE' },
  {
    src: 'ADT46',
    site: 'BKF',
    op: 'CHRISTINE',
    start: 35988,
    end: 35997,
    hrs: 9,
    status: 'ACTIVE',
  },
  { src: 'ADT69', site: 'BKF', op: 'THABO', start: 38593, end: 38601, hrs: 8, status: 'ACTIVE' },
  {
    src: 'ADT73',
    site: 'BKF',
    op: 'VUSI',
    start: 31512,
    end: 31518,
    hrs: 8,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Reported hours (8) differ from SMU delta (6: 31512-31518)',
  },
  { src: 'ADT77', site: 'BKF', op: null, start: 11, end: 11, hrs: 0, status: 'BREAKDOWN' },
  { src: 'ADT79', site: 'BKF', op: 'AARON', start: 29458, end: 29468, hrs: 10, status: 'ACTIVE' },
  { src: 'ADT80', site: 'BKF', op: 'ZINHLE', start: 31992, end: 32002, hrs: 10, status: 'ACTIVE' },
  { src: 'ADT87', site: 'BKF', op: 'DAVID', start: 31402, end: 31411, hrs: 9, status: 'ACTIVE' },
  { src: 'ADT91', site: 'BKF', op: null, start: 27797, end: 27797, hrs: 0, status: 'BREAKDOWN' },
  { src: 'DT102', site: 'BKF', op: 'THOKO', start: 15804, end: 15813, hrs: 9, status: 'ACTIVE' },
  {
    src: 'DT103',
    site: 'BKF',
    op: 'NTOMBIZODWA',
    start: 1577,
    end: 1586,
    hrs: 9,
    status: 'ACTIVE',
  },
  { src: 'CKN04', site: 'BKF', op: null, start: 1327, end: 1327, hrs: 0, status: 'STANDBY' },
  { src: 'WB10', site: 'BKF', op: 'GIFT', start: 30653, end: 30656, hrs: 3, status: 'ACTIVE' },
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
    start: 7785.2,
    end: 7795.0,
    hrs: 9.8,
    status: 'ACTIVE',
  },

  // EXT (31, including deduplicated CMH-LPX278)
  { src: 'EXC21', site: 'EXT', op: 'PHIRI', start: 52650, end: 52659, hrs: 9, status: 'ACTIVE' },
  { src: 'EXC22', site: 'EXT', op: 'SAMSON', start: 47522, end: 47532, hrs: 10, status: 'ACTIVE' },
  {
    src: 'EXC24',
    site: 'EXT',
    op: 'MFANAFUTHI',
    start: 43079,
    end: 43089,
    hrs: 10,
    status: 'ACTIVE',
  },
  {
    src: 'EXC39',
    site: 'EXT',
    op: 'THABANG',
    start: 25607,
    end: 25616,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Reported hours (10) differ from SMU delta (9: 25607-25616)',
  },
  { src: 'BD33', site: 'EXT', op: 'LINDA', start: 17141, end: 17150, hrs: 9, status: 'ACTIVE' },
  {
    src: 'BD34',
    site: 'EXT',
    op: 'SILAS',
    start: 34948,
    end: 34985,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes:
      'Reported hours (10) differ from SMU delta (37: 34948-34985; rollover section shows 34948-34958)',
  },
  { src: 'BD29', site: 'EXT', op: null, start: 34009, end: 34009, hrs: 0, status: 'BREAKDOWN' },
  { src: 'BD39', site: 'EXT', op: 'ABRAM', start: 25444, end: 25454, hrs: 10, status: 'ACTIVE' },
  { src: 'BD43', site: 'EXT', op: 'IAN', start: 15082, end: 15091, hrs: 9, status: 'ACTIVE' },
  { src: 'RDT17', site: 'EXT', op: 'SHADRACK', start: 22425, end: 22434, hrs: 9, status: 'ACTIVE' },
  { src: 'RDT20', site: 'EXT', op: null, start: 21051, end: 21051, hrs: 0, status: 'BREAKDOWN' },
  { src: 'RDT25', site: 'EXT', op: 'ZWELI', start: 15187, end: 15195, hrs: 8, status: 'ACTIVE' },
  {
    src: 'RDT26',
    site: 'EXT',
    op: 'EMMANUEL',
    start: 15450,
    end: 15460,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'RDT34', site: 'EXT', op: 'STANLEY', start: 24984, end: 24992, hrs: 8, status: 'ACTIVE' },
  { src: 'RDT35', site: 'EXT', op: 'CLIFFORD', start: 25308, end: 25315, hrs: 7, status: 'ACTIVE' },
  { src: 'RDT36', site: 'EXT', op: 'MARTIN', start: 25518, end: 25528, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT37', site: 'EXT', op: 'MAHLATSI', start: 24332, end: 24338, hrs: 6, status: 'ACTIVE' },
  { src: 'RDT39', site: 'EXT', op: 'ABRAM', start: 24847, end: 24857, hrs: 10, status: 'ACTIVE' },
  { src: 'G25', site: 'EXT', op: null, start: 6054, end: 6054, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'DR02',
    site: 'EXT',
    op: 'BANELE',
    start: 22415,
    end: 22425,
    hrs: 10,
    status: 'ACTIVE',
    blockDrilled: 'EX12-04/05',
    holesDrilled: 12,
    metersDrilled: 320.7,
  },
  {
    src: 'DR06',
    site: 'EXT',
    op: 'GIVEN',
    start: 20206,
    end: 20216,
    hrs: 10,
    status: 'ACTIVE',
    blockDrilled: 'EX12-04/05',
    holesDrilled: 14,
    metersDrilled: 349.3,
  },
  { src: 'DR07', site: 'EXT', op: null, start: 19534, end: 19534, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'FB18',
    site: 'EXT',
    op: 'THULANI',
    start: 359993,
    end: 35996,
    hrs: 3,
    status: 'ACTIVE',
    valStatus: 'FAILED',
    valNotes: 'Source reading: end SMU (35996) lower than start SMU (359993)',
  },
  { src: 'FB25', site: 'EXT', op: 'SIZWE', start: 309, end: 309, hrs: 0, status: 'BREAKDOWN' },
  { src: 'WB004', site: 'EXT', op: 'TEBOHO', start: 29888, end: 29892, hrs: 4, status: 'ACTIVE' },
  {
    src: 'WB006',
    site: 'EXT',
    op: 'CALVIN',
    start: 43898,
    end: 43902,
    hrs: 3,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Reported hours (3) differ from SMU delta (4: 43898-43902)',
  },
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
  {
    src: 'LPX278',
    site: 'EXT',
    op: null,
    start: 6757,
    end: 6766.9,
    hrs: 9,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes:
      'Duplicate BKF (CMH LPX278 6757.1-6766, 1.8h) & EXT (LPX278 6757-6766.9, 9h) deduplicated to EXT',
  },
  { src: 'LPX144', site: 'EXT', op: null, start: 7762.9, end: 7772.2, hrs: 9.3, status: 'ACTIVE' },

  // PLANT (22 registered; TLB12 & LP12 unregistered)
  { src: 'ADT12', site: 'PLANT', op: null, start: 40397, end: 40397, hrs: 0, status: 'STANDBY' },
  { src: 'ADT13', site: 'PLANT', op: 'SOPHY', start: 41563, end: 41569, hrs: 6, status: 'ACTIVE' },
  { src: 'ADT14', site: 'PLANT', op: 'JANE', start: 29722, end: 29732, hrs: 10, status: 'ACTIVE' },
  {
    src: 'ADT15',
    site: 'PLANT',
    op: 'THEMBELIHLE',
    start: 44261,
    end: 44268,
    hrs: 7,
    status: 'ACTIVE',
  },
  { src: 'ADT30', site: 'PLANT', op: 'GRANNY', start: 40394, end: 40401, hrs: 7, status: 'ACTIVE' },
  {
    src: 'ADT42',
    site: 'PLANT',
    op: 'BUSISIWE',
    start: 46802,
    end: 46809,
    hrs: 7,
    status: 'ACTIVE',
  },
  { src: 'ADT61', site: 'PLANT', op: null, start: 50663, end: 50663, hrs: 0, status: 'BREAKDOWN' },
  { src: 'FEL17', site: 'PLANT', op: null, start: 48728, end: 48728, hrs: 0, status: 'BREAKDOWN' },
  { src: 'FEL22', site: 'PLANT', op: null, start: 44696, end: 44696, hrs: 0, status: 'BREAKDOWN' },
  { src: 'FEL31', site: 'PLANT', op: 'THABO', start: 33710, end: 33720, hrs: 10, status: 'ACTIVE' },
  { src: 'FEL35', site: 'PLANT', op: 'SOLLY', start: 22877, end: 22885, hrs: 8, status: 'ACTIVE' },
  {
    src: 'FEL36',
    site: 'PLANT',
    op: 'KHOLWANE',
    start: 22860,
    end: 22866,
    hrs: 6,
    status: 'ACTIVE',
  },
  { src: 'FEL41', site: 'PLANT', op: 'CLASS', start: 15931, end: 15940, hrs: 9, status: 'ACTIVE' },
  {
    src: 'FEL48',
    site: 'PLANT',
    op: 'BAFANA',
    start: 23049,
    end: 23055,
    hrs: 5,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Reported hours (5) differ from SMU delta (6: 23049-23055)',
  },
  { src: 'FEL50', site: 'PLANT', op: 'SPHIWE', start: 8353, end: 8360, hrs: 7, status: 'ACTIVE' },
  { src: 'FEL58', site: 'PLANT', op: 'SFISO', start: 2633, end: 2642, hrs: 9, status: 'ACTIVE' },
  { src: 'FEL59', site: 'PLANT', op: 'KOPANO', start: 1671, end: 1680, hrs: 9, status: 'ACTIVE' },
  { src: 'EXC12', site: 'PLANT', op: 'VUSI', start: 44299, end: 44309, hrs: 10, status: 'ACTIVE' },
  {
    src: 'CR006',
    site: 'PLANT',
    op: 'THULANI',
    start: 7207,
    end: 7209,
    hrs: 2,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Reported hours blank in source; inferred 2h from SMU delta (7207-7209)',
  },
  { src: 'TLB04', site: 'PLANT', op: null, start: 21131, end: 21131, hrs: 0, status: 'BREAKDOWN' },
  { src: 'GENSET006', site: 'PLANT', op: null, start: 588, end: 588, hrs: 0, status: 'STANDBY' },
  { src: 'GENSET007', site: 'PLANT', op: null, start: 618, end: 618, hrs: 0, status: 'STANDBY' },
];

const EXCAVATOR_GROUPS = [
  {
    src: 'EXC48',
    site: 'BKF',
    block: 'SS02-05/06',
    blockKey: 'SS02-05/06',
    material: 'RH',
    actMaterial: 'Waste',
    op: 'TEBOGO',
    hrs: 9,
    unit: 'bcm',
    perLoad: 14.0,
    trucks: [
      { src: 'ADT69', loads: 29 },
      { src: 'ADT73', loads: 30 },
      { src: 'ADT79', loads: 33 },
      { src: 'ADT87', loads: 30 },
      { src: 'DT102', loads: 33 },
      { src: 'DT103', loads: 32 },
    ],
  },
  {
    src: 'EXC53',
    site: 'BKF',
    block: 'SS02-03/02',
    blockKey: 'SS02-03/02',
    material: 'OB',
    actMaterial: 'Waste',
    op: 'ADRIAN',
    hrs: 10,
    unit: 'bcm',
    perLoad: 14.0,
    trucks: [
      { src: 'ADT34', loads: 40 },
      { src: 'ADT35', loads: 37 },
      { src: 'ADT46', loads: 42 },
      { src: 'ADT80', loads: 39 },
    ],
  },
  {
    src: 'EXC21',
    site: 'EXT',
    block: 'EX11-04 (2#UPPER)',
    blockKey: 'EX11-04',
    material: '2#UPPER',
    actMaterial: 'Coal',
    op: 'PHIRI',
    hrs: 2,
    unit: 'tonnes',
    perLoad: 40.6,
    trucks: [
      { src: 'RDT17', loads: 7 },
      { src: 'RDT39', loads: 6 },
    ],
  },
  {
    src: 'EXC21',
    site: 'EXT',
    block: 'EX11-04 (RH)',
    blockKey: 'EX11-04',
    material: 'RH',
    actMaterial: 'Waste',
    op: 'PHIRI',
    hrs: 9,
    unit: 'bcm',
    perLoad: 28.0,
    trucks: [
      { src: 'RDT17', loads: 24 },
      { src: 'RDT34', loads: 22 },
      { src: 'RDT39', loads: 21 },
    ],
  },
  {
    src: 'EXC22',
    site: 'EXT',
    block: 'EX11-03/04',
    blockKey: 'EX11-04',
    material: 'IB',
    actMaterial: 'Waste',
    op: 'SAMSON',
    hrs: 2,
    delaysText: 'SIDECASTING FOR 8HRS',
    unit: 'bcm',
    perLoad: 28.0,
    trucks: [
      { src: 'RDT34', loads: 7 },
      { src: 'RDT35', loads: 6 },
    ],
  },
  {
    src: 'EXC24',
    site: 'EXT',
    block: 'EX11-04 (IB)',
    blockKey: 'EX11-04',
    material: 'IB',
    actMaterial: 'Waste',
    op: 'MFANAFUTHI',
    hrs: 2,
    unit: 'bcm',
    perLoad: 28.0,
    trucks: [
      { src: 'RDT36', loads: 7 },
      { src: 'RDT37', loads: 7 },
    ],
  },
  {
    src: 'EXC24',
    site: 'EXT',
    block: 'EX11-04 (RH)',
    blockKey: 'EX11-04',
    material: 'RH',
    actMaterial: 'Waste',
    op: 'MFANAFUTHI',
    hrs: 10,
    unit: 'bcm',
    perLoad: 28.0,
    trucks: [
      { src: 'RDT36', loads: 24 },
      { src: 'RDT35', loads: 22 },
      { src: 'RDT37', loads: 21 },
    ],
  },
  {
    src: 'EXC39',
    site: 'EXT',
    block: 'EX11-04',
    blockKey: 'EX11-04',
    material: 'RH',
    actMaterial: 'Waste',
    op: 'THABANG',
    hrs: 10,
    unit: 'bcm',
    perLoad: 28.0,
    trucks: [
      { src: 'RDT25', loads: 28 },
      { src: 'RDT26', loads: 29 },
    ],
  },
];

const ROLLOVER_ROWS = [
  {
    src: 'BD33',
    site: 'EXT',
    op: 'LINDA',
    start: 17141,
    end: 17150,
    hrs: 9,
    factor: 250,
    bcm: 2250,
    note: 'Old stockpile rollover (source typo 37150 -> 17150)',
  },
  {
    src: 'BD34',
    site: 'EXT',
    op: 'SILAS',
    start: 34948,
    end: 34958,
    hrs: 10,
    factor: 250,
    bcm: 2500,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD39',
    site: 'EXT',
    op: 'ABRAM',
    start: 25444,
    end: 25454,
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
    loads: 9,
    notes: 'DUST SUPPRESSION (9 LOADS)',
  },
  { src: 'G24', site: 'BKF', type: 'haul_road_maintenance', notes: 'MAINTAINING HAUL ROADS' },
  {
    src: 'DR012',
    site: 'BKF',
    type: 'drilling_ob',
    notes: 'DRILLING OVERBURDEN (BLOCK SS04-02-03)',
  },
  { src: 'EXC22', site: 'EXT', type: 'SIDECASTING', notes: 'SIDECASTING FOR 8HRS' },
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
  {
    src: 'WB004',
    site: 'EXT',
    type: 'WATER_BOWSER',
    loads: 2,
    notes: 'DUST SUPPRESSION (2 LOADS)',
  },
  {
    src: 'WB006',
    site: 'EXT',
    type: 'water_bowser_gooseneck',
    loads: 3,
    notes: 'DUST SUPPRESSION (3 GOOSENECK LOADS)',
  },
  { src: 'BD33', site: 'EXT', type: 'DOZER_SUPPORT', notes: 'OLD STOCKPILE ROLLOVER' },
  { src: 'BD34', site: 'EXT', type: 'DOZER_SUPPORT', notes: 'OLD STOCKPILE ROLLOVER' },
  { src: 'BD39', site: 'EXT', type: 'DOZER_SUPPORT', notes: 'OLD STOCKPILE ROLLOVER' },
  { src: 'DR02', site: 'EXT', type: 'drilling_ob', notes: 'DRILLING OB (BLOCK EX12-04/05)' },
  { src: 'DR06', site: 'EXT', type: 'drilling_ob', notes: 'DRILLING OB (BLOCK EX12-04/05)' },
];

const BREAKDOWN_ROWS = [
  { src: 'ADT91', site: 'BKF', mins: 720, reason: '12HRS MIDDLE AXLE FAILURE', sev: 'critical' },
  { src: 'LDV28', site: 'BKF', mins: 720, reason: '12HRS ENGINE FAILURE', sev: 'critical' },
  { src: 'ADT34', site: 'BKF', mins: 60, reason: '01HRS SEAT ADJUSTMENT', sev: 'low' },
  { src: 'BD24', site: 'BKF', mins: 117, reason: '01H57 ONE HEADLIGHT NOT WORKING', sev: 'medium' },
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
  {
    src: 'DR07',
    site: 'EXT',
    mins: 720,
    reason: '12HRS WAITING FOR FINAL DRIVE FROM H.O',
    sev: 'critical',
  },
  {
    src: 'BD29',
    site: 'EXT',
    mins: 720,
    reason: '12HRS STABILIZER BAR WILL BE INSTALLED (stabilizer Link broken)',
    sev: 'high',
  },
  {
    src: 'RDT20',
    site: 'EXT',
    mins: 720,
    reason: '12HRS FRAME BUSH WORN / Bearing Knock',
    sev: 'high',
  },
  {
    src: 'FB25',
    site: 'EXT',
    mins: 60,
    reason: '01HR DONT WANNA TURN (steering wheel)',
    sev: 'high',
  },
  { src: 'WB004', site: 'EXT', mins: 60, reason: "01HR DOESN'T SPRAY", sev: 'medium' },
  { src: 'BD33', site: 'EXT', mins: 60, reason: '01HR HYDRAULIC OIL LEVEL LOW', sev: 'medium' },
  {
    src: 'G25',
    site: 'BREDELL',
    mins: 720,
    reason: 'FRONT AXLE IN FOR REPAIRS (AT BREDELL)',
    sev: 'critical',
  },
  {
    src: 'DT61',
    site: 'PLANT',
    mins: 720,
    reason: '12HRS TRANSMISSION FAILURE PARTS ON ORDER',
    sev: 'critical',
  },
  {
    src: 'L22',
    site: 'PLANT',
    mins: 720,
    reason: '12HRS PROPSHAFT SEND IN ORDER',
    sev: 'critical',
  },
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
    src: 'DR012',
    site: 'BKF',
    block: 'SS04-02/03',
    open: 7290,
    close: 7300,
    op: 'ACHIEVE',
    holes: 25,
    meters: 415.2,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'Overburden drilling on SS04-02/03 (10h worked)',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR02',
    site: 'EXT',
    block: 'EX12-04/05',
    open: 22415,
    close: 22425,
    op: 'BANELE',
    holes: 12,
    meters: 320.7,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'Overburden drilling on EX12-04/05 (10h worked)',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR06',
    site: 'EXT',
    block: 'EX12-04/05',
    open: 20206,
    close: 20216,
    op: 'GIVEN',
    holes: 14,
    meters: 349.3,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'Overburden drilling on EX12-04/05 (10h worked)',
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
    engDelaysHrs: 12,
    engDelaysMins: 720,
    notes: '12HRS WAITING FOR FINAL DRIVE FROM H.O',
    valStatus: 'PASS',
    valNotes: null,
  },
];

async function main() {
  console.log(
    `=== Backlog Ingestion 2026-12-01 Night Shift B (${isApply ? 'APPLY' : 'DRY-RUN'}) ===`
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
    `✅ All ${MACHINE_HOURS_DATA.length} registered machines resolved (unregistered skipped: TLB12, LP12)`
  );

  if (!isApply) {
    console.log(
      `Dry-run summary: ${totalLoads} loads, ${totalBcm} BCM waste, ${totalTonnes.toFixed(1)} t coal, 7250 BCM rollover.`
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
      notes: `Production Report 01/12/2026 Night Shift B (18:45-05:45). Source report ${SOURCE_REPORT_ID}.`,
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
      coal_tonnes: 527.8,
      waste_tonnes: 0,
    });
  }
  console.log(`2. daily_logs (${DAILY_LOG_ID}) + production_logs (527.8t coal)`);

  // 3. machine_hours (76, chunked)
  const existingMh = await rest(
    'GET',
    `machine_hours?daily_log_id=eq.${DAILY_LOG_ID}&select=id,machine_id`
  );
  const mhByMachine = new Map(existingMh.map((r) => [r.machine_id, r]));
  await runChunked(MACHINE_HOURS_DATA, 10, async (row) => {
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
  await runChunked(MACHINE_HOURS_DATA, 10, async (row) => {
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

  // 5. excavator_haul_logs (8) + excavator_truck_tallies (22)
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
  console.log(`5. excavator_haul_logs (8) + excavator_truck_tallies (22) synced`);

  // 6. excavator_activity (7) + excavator_dumper_assignments (22)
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
      operator_id: resolveOperatorId('VUSI'),
      activity_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      passes: 0,
      loads: 0,
      material_type: 'Plant - ROM Feed',
      site_id: SITES.PLANT,
      daily_log_id: DAILY_LOG_ID,
      daily_log_date: SHIFT_DATE,
      notes: 'Plant ROM Feed 10h (VUSI)',
    });
  }
  console.log(`6. excavator_activity (7) + excavator_dumper_assignments (22) synced`);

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
  console.log(`7. dozer_rollover_logs (3) + dozer_rolls (3) synced (7,250 BCM)`);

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
        trip_loads: a.loads ?? null,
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
  await runChunked(BREAKDOWN_ROWS, 6, async (b) => {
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
      action_taken: `Logged from 01/12/2026 Night Shift B report (${b.site})`,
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
