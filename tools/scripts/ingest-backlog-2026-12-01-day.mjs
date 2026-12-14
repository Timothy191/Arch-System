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
 * Idempotent backlog ingestion for 2026-12-01 Day Shift (Crew C, 05:45-18:00)
 * Production Report + Drilling End-of-Shift Report.
 *
 * Usage:
 *   node tools/scripts/ingest-backlog-2026-12-01-day.mjs          # dry-run
 *   node tools/scripts/ingest-backlog-2026-12-01-day.mjs --apply  # apply + refresh_production_summary()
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
  'EX12/04/05': 'b61a2980-702d-4d43-b240-e0ad983452da',
};

const SHIFT_DATE = '2026-12-01';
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
  RDT91: 'DT-91',
  L17: 'L-17',
  ROLLER: 'ROLLER',
};

function canonicalize(raw) {
  const upper = raw.trim().toUpperCase().replace(/\s+/g, ' ');
  if (ALIAS_OVERRIDES[upper]) return ALIAS_OVERRIDES[upper];
  if (/^ADT-?(\d+)$/.test(upper)) return `DT-${upper.match(/^ADT-?(\d+)$/)[1]}`;
  if (/^EXC-?(\d+)$/.test(upper)) return `EX-${upper.match(/^EXC-?(\d+)$/)[1]}`;
  if (/^FEL-?(\d+)$/.test(upper)) return `L-${upper.match(/^FEL-?(\d+)$/)[1]}`;
  if (/^GR-?(\d+)$/.test(upper)) return `G-${upper.match(/^GR-?(\d+)$/)[1]}`;
  if (/^GEN-?(\d+)$/.test(upper)) return `GEN-${upper.match(/^GEN-?(\d+)$/)[1].padStart(3, '0')}`;
  if (/^(BD|DR|RDT|FB|TLB|LDV|LP|LPX|DT|EX|G|L)-?(\d+)$/.test(upper)) {
    const m = upper.match(/^(BD|DR|RDT|FB|TLB|LDV|LP|LPX|DT|EX|G|L)-?(\d+)$/);
    return `${m[1]}-${m[2]}`;
  }
  return upper.replace(/\s+/g, '-');
}

const SOURCE_REPORT_NARRATIVE = `01/12/2026 Day Shift : *PRODUCTION REPORT*
*01/12/2026* | *05:45-18:00* | *DAY SHIFT/C*
BKF: EXC48 RH 6ADTS (SS02/05/06, MOHAPI) 160 loads = 2,240m³ (9h, 248); EXC53 OB 4ADTS (SS02/03/02, MUDUWANA) 142 loads = 1,988m³ (10h, 198). NO ROLLOVER.
EXTENSION: EXC21 IB 2RDTS (EX11-05, MABILISO) 78 loads = 2,184m³ (9h, 242); EXC22 IB 2RDTS (EX11-05, XHAKAZA) 77 loads = 2,156m³ (10h, 215); EXC24 IB 2RDTS (EX11-05, MURETSELE) 69 loads = 1,932m³ (9h, 214); EXC39 2# UPPER 2RDTS (EX11-05, JOSIA) 64 loads = 2,598.4t (9h, 288).
ROLLOVER: BD34 4h x 250 = 1,000 BCM; BD39 8h x 250 = 2,000 BCM.
PLANT HOURS: ADT12-15, ADT30, ADT42, ADT61, FEL17, FEL22, FEL31, FEL35, FEL36, FEL41, FEL48, FEL50, FEL58, FEL59, EXC12, CR006, LP01, LP08, GEN006, GEN007.
DRILLING END OF SHIFT: DR12 (Sizwe, SS02/03/04, Coal, 7285-7290, 26 holes, 106.6m, 5h worked, 4h relocating Extension to Brakfontein); DR02/DR06 12h standing on maintenance; DR07 waiting for final drives from head office.`;

// 81 Machine Hour rows across BKF (26), EXT (32), PLANT (23)
const MACHINE_HOURS_DATA = [
  // BKF (26)
  { src: 'ADT34', site: 'BKF', op: 'FANKIE', start: 38736, end: 38745, hrs: 9, status: 'ACTIVE' },
  { src: 'ADT35', site: 'BKF', op: 'BONGANI', start: 32873, end: 32883, hrs: 10, status: 'ACTIVE' },
  { src: 'ADT46', site: 'BKF', op: 'LEBO', start: 35979, end: 35988, hrs: 9, status: 'ACTIVE' },
  {
    src: 'ADT69',
    site: 'BKF',
    op: 'NKOSINATHI',
    start: 38983,
    end: 38592,
    hrs: 9,
    status: 'ACTIVE',
    valStatus: 'FAILED',
    valNotes: 'Source reading: end SMU (38592) lower than start SMU (38983)',
  },
  { src: 'ADT73', site: 'BKF', op: null, start: 31501, end: 31501, hrs: 0, status: 'BREAKDOWN' },
  { src: 'ADT77', site: 'BKF', op: null, start: 11, end: 11, hrs: 0, status: 'BREAKDOWN' },
  { src: 'ADT79', site: 'BKF', op: 'THABO', start: 29448, end: 29458, hrs: 10, status: 'ACTIVE' },
  { src: 'ADT80', site: 'BKF', op: 'VUSI', start: 31983, end: 31992, hrs: 9, status: 'ACTIVE' },
  {
    src: 'ADT87',
    site: 'BKF',
    op: 'MOLEBOHENG',
    start: 31392,
    end: 31402,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'ADT91', site: 'BKF', op: null, start: 27797, end: 27797, hrs: 0, status: 'BREAKDOWN' },
  { src: 'DT102', site: 'BKF', op: 'NELL', start: 15795, end: 15804, hrs: 9, status: 'ACTIVE' },
  {
    src: 'DT103',
    site: 'BKF',
    op: 'ZAMOKUHLE',
    start: 15567,
    end: 15577,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'EXC48', site: 'BKF', op: 'XHAKAZA', start: 15864, end: 15873, hrs: 9, status: 'ACTIVE' },
  {
    src: 'EXC53',
    site: 'BKF',
    op: 'MUDUWANA',
    start: 50794,
    end: 50804,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'BD26', site: 'BKF', op: null, start: 29052, end: 29052, hrs: 0, status: 'BREAKDOWN' },
  { src: 'BD24', site: 'BKF', op: 'BONGANI', start: 38885, end: 38891, hrs: 6, status: 'ACTIVE' },
  {
    src: 'BD35',
    site: 'BKF',
    op: 'MANDLA',
    start: 19083,
    end: 19093,
    hrs: 1,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Reported hours (1) differ from SMU delta (10: 19083-19093)',
  },
  { src: 'G24', site: 'BKF', op: 'NKOSI', start: 13820, end: 13830, hrs: 10, status: 'ACTIVE' },
  {
    src: 'DR12',
    site: 'BKF',
    op: 'SIZWE',
    start: 7285,
    end: 7290,
    hrs: 5,
    status: 'ACTIVE',
    blockDrilled: 'SS02/03/04',
    holesDrilled: 26,
    metersDrilled: 106.6,
  },
  { src: 'ROLLER', site: 'BKF', op: null, start: 1345, end: 1345, hrs: 0, status: 'STANDBY' },
  { src: 'TLB04', site: 'BKF', op: null, start: 21131, end: 21131, hrs: 0, status: 'BREAKDOWN' },
  { src: 'W10', site: 'BKF', op: 'PHILLIP', start: 30649, end: 30653, hrs: 4, status: 'ACTIVE' },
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
    start: 7785.1,
    end: 7785.1,
    hrs: 0,
    status: 'STANDBY',
  },
  {
    src: 'CMH LPX278',
    site: 'BKF',
    op: null,
    start: 6754.6,
    end: 6754.6,
    hrs: 0,
    status: 'STANDBY',
  },

  // EXT (32)
  { src: 'RDT17', site: 'EXT', op: 'LUNGA', start: 22415, end: 22425, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT20', site: 'EXT', op: null, start: 21051, end: 21051, hrs: 0, status: 'BREAKDOWN' },
  { src: 'RDT25', site: 'EXT', op: 'SONTO', start: 15177, end: 15187, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT26', site: 'EXT', op: 'MTHETHWA', start: 15441, end: 15450, hrs: 9, status: 'ACTIVE' },
  {
    src: 'RDT34',
    site: 'EXT',
    op: 'MASILELA',
    start: 24974,
    end: 24984,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'RDT35', site: 'EXT', op: 'EVANS', start: 25298, end: 25308, hrs: 10, status: 'ACTIVE' },
  {
    src: 'RDT36',
    site: 'EXT',
    op: 'KABELO',
    start: 25509,
    end: 25419,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'FAILED',
    valNotes: 'Source reading: end SMU (25419) lower than start SMU (25509)',
  },
  {
    src: 'RDT37',
    site: 'EXT',
    op: 'MTHOKOZISI',
    start: 24342,
    end: 24352,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'RDT39', site: 'EXT', op: 'MNGUNI', start: 24837, end: 24846, hrs: 9, status: 'ACTIVE' },
  { src: 'EXC21', site: 'EXT', op: 'MABILISO', start: 52641, end: 52650, hrs: 9, status: 'ACTIVE' },
  { src: 'EXC22', site: 'EXT', op: 'MOHAPI', start: 47512, end: 47522, hrs: 10, status: 'ACTIVE' },
  {
    src: 'EXC24',
    site: 'EXT',
    op: 'MURETSELE',
    start: 43070,
    end: 43079,
    hrs: 9,
    status: 'ACTIVE',
  },
  { src: 'EXC39', site: 'EXT', op: 'JOSIA', start: 25598, end: 25607, hrs: 9, status: 'ACTIVE' },
  { src: 'BD33', site: 'EXT', op: null, start: 17141, end: 17141, hrs: 0, status: 'BREAKDOWN' },
  { src: 'BD34', site: 'EXT', op: 'LUCKY', start: 34943, end: 34947, hrs: 4, status: 'ACTIVE' },
  { src: 'BD29', site: 'EXT', op: null, start: 34009, end: 34009, hrs: 0, status: 'BREAKDOWN' },
  { src: 'BD39', site: 'EXT', op: 'AMOS', start: 25435, end: 25443, hrs: 8, status: 'ACTIVE' },
  { src: 'BD43', site: 'EXT', op: 'GODFREY', start: 15073, end: 15082, hrs: 9, status: 'ACTIVE' },
  { src: 'G25', site: 'EXT', op: null, start: 6054, end: 6054, hrs: 0, status: 'BREAKDOWN' },
  { src: 'FB18', site: 'EXT', op: 'LEBONE', start: 35989, end: 35993, hrs: 4, status: 'ACTIVE' },
  { src: 'FB25', site: 'EXT', op: 'HAPPINES', start: 304, end: 309, hrs: 5, status: 'ACTIVE' },
  { src: 'WB04', site: 'EXT', op: 'MPOFU', start: 29884, end: 29888, hrs: 4, status: 'ACTIVE' },
  { src: 'WB06', site: 'EXT', op: 'LEBO', start: 43894, end: 43898, hrs: 4, status: 'ACTIVE' },
  {
    src: 'DR02',
    site: 'EXT',
    op: 'MKHONTO',
    start: 22414,
    end: null,
    hrs: 0,
    status: 'BREAKDOWN',
    blockDrilled: 'EX12/04/05',
    valStatus: 'NOT VERIFIABLE',
    valNotes:
      'Truncated end SMU in source ("22414-224("); Drilling report confirms 12h standing on maintenance',
  },
  {
    src: 'DR06',
    site: 'EXT',
    op: 'KHOZA',
    start: 20206,
    end: null,
    hrs: 0,
    status: 'BREAKDOWN',
    blockDrilled: 'EX12/04/05',
    valStatus: 'NOT VERIFIABLE',
    valNotes:
      'Truncated end SMU in source ("20206-202("); Drilling report confirms 12h standing on maintenance',
  },
  { src: 'DR07', site: 'EXT', op: null, start: 19534, end: 19534, hrs: 0, status: 'BREAKDOWN' },
  { src: 'DR08', site: 'EXT', op: 'ELIJAH', start: 524, end: 525, hrs: 1, status: 'ACTIVE' },
  { src: 'CPC LP05', site: 'EXT', op: null, start: 5362, end: 5362, hrs: 0, status: 'STANDBY' },
  { src: 'LPX105', site: 'EXT', op: null, start: 6488.0, end: 6488.0, hrs: 0, status: 'STANDBY' },
  { src: 'LPX59', site: 'EXT', op: null, start: 2467.1, end: 2467.1, hrs: 0, status: 'STANDBY' },
  { src: 'LPX107', site: 'EXT', op: null, start: 17299, end: 17299, hrs: 0, status: 'STANDBY' },
  { src: 'LPX144', site: 'EXT', op: null, start: 7762.6, end: 7762.6, hrs: 0, status: 'STANDBY' },

  // PLANT (23)
  { src: 'ADT12', site: 'PLANT', op: null, start: 44615, end: 44615, hrs: 0, status: 'STANDBY' },
  {
    src: 'ADT13',
    site: 'PLANT',
    op: 'WELCOME',
    start: 41554,
    end: 41561,
    hrs: 7,
    status: 'ACTIVE',
  },
  { src: 'ADT14', site: 'PLANT', op: 'BONGI', start: 29716, end: 29722, hrs: 6, status: 'ACTIVE' },
  { src: 'ADT15', site: 'PLANT', op: 'HAPPY', start: 44253, end: 44260, hrs: 7, status: 'ACTIVE' },
  {
    src: 'ADT30',
    site: 'PLANT',
    op: 'NTANDO',
    start: 40384,
    end: 40392,
    hrs: 7,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Reported hours (7) differ from SMU delta (8: 40384-40392)',
  },
  { src: 'ADT42', site: 'PLANT', op: 'NTHABI', start: 46793, end: 46801, hrs: 8, status: 'ACTIVE' },
  { src: 'ADT61', site: 'PLANT', op: null, start: 50664, end: 50664, hrs: 0, status: 'BREAKDOWN' },
  { src: 'FEL17', site: 'PLANT', op: null, start: 48728, end: 48728, hrs: 0, status: 'BREAKDOWN' },
  { src: 'FEL22', site: 'PLANT', op: null, start: 44702, end: 44702, hrs: 0, status: 'BREAKDOWN' },
  { src: 'FEL31', site: 'PLANT', op: 'XABA', start: 33699, end: 33710, hrs: 11, status: 'ACTIVE' },
  {
    src: 'FEL35',
    site: 'PLANT',
    op: 'BERNARD',
    start: 22868,
    end: 22876,
    hrs: 8,
    status: 'ACTIVE',
  },
  { src: 'FEL36', site: 'PLANT', op: 'THABO', start: 22852, end: 22860, hrs: 8, status: 'ACTIVE' },
  {
    src: 'FEL41',
    site: 'PLANT',
    op: 'DANIEL',
    start: 15918,
    end: 15930,
    hrs: 12,
    status: 'ACTIVE',
  },
  {
    src: 'FEL48',
    site: 'PLANT',
    op: 'FRANCISCO',
    start: 23040,
    end: 23048,
    hrs: 8,
    status: 'ACTIVE',
  },
  {
    src: 'FEL50',
    site: 'PLANT',
    op: 'THEMBINKOS',
    start: 8344,
    end: 8352,
    hrs: 8,
    status: 'ACTIVE',
  },
  { src: 'FEL58', site: 'PLANT', op: 'ABEL', start: 2626, end: 2631, hrs: 5, status: 'ACTIVE' },
  { src: 'FEL59', site: 'PLANT', op: 'PATRICK', start: 1661, end: 1670, hrs: 9, status: 'ACTIVE' },
  { src: 'EXC12', site: 'PLANT', op: 'CLARA', start: 44291, end: 44299, hrs: 8, status: 'ACTIVE' },
  { src: 'CR006', site: 'PLANT', op: 'DIPUO', start: 7221, end: 7223, hrs: 2, status: 'ACTIVE' },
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
    material: 'RH',
    actMaterial: 'Waste',
    op: 'MOHAPI',
    hrs: 9,
    unit: 'bcm',
    perLoad: 14.0,
    trucks: [
      { src: 'ADT46', loads: 30 },
      { src: 'ADT79', loads: 29 },
      { src: 'ADT87', loads: 33 },
      { src: 'RDT91', loads: 1 },
      { src: 'DT102', loads: 32 },
      { src: 'DT103', loads: 35 },
    ],
  },
  {
    src: 'EXC53',
    site: 'BKF',
    block: 'SS02/03/02',
    material: 'OB',
    actMaterial: 'Waste',
    op: 'MUDUWANA',
    hrs: 10,
    unit: 'bcm',
    perLoad: 14.0,
    trucks: [
      { src: 'ADT34', loads: 35 },
      { src: 'ADT35', loads: 35 },
      { src: 'ADT69', loads: 35 },
      { src: 'ADT80', loads: 37 },
    ],
  },
  {
    src: 'EXC21',
    site: 'EXT',
    block: 'EX11-05',
    material: 'IB',
    actMaterial: 'Waste',
    op: 'MABILISO',
    hrs: 9,
    unit: 'bcm',
    perLoad: 28.0,
    trucks: [
      { src: 'RDT34', loads: 38 },
      { src: 'RDT36', loads: 40 },
    ],
  },
  {
    src: 'EXC22',
    site: 'EXT',
    block: 'EX11-05',
    material: 'IB',
    actMaterial: 'Waste',
    op: 'XHAKAZA',
    hrs: 10,
    unit: 'bcm',
    perLoad: 28.0,
    trucks: [
      { src: 'RDT17', loads: 39 },
      { src: 'RDT39', loads: 38 },
    ],
  },
  {
    src: 'EXC24',
    site: 'EXT',
    block: 'EX11-05',
    material: 'IB',
    actMaterial: 'Waste',
    op: 'MURETSELE',
    hrs: 9,
    unit: 'bcm',
    perLoad: 28.0,
    trucks: [
      { src: 'RDT35', loads: 35 },
      { src: 'RDT37', loads: 34 },
    ],
  },
  {
    src: 'EXC39',
    site: 'EXT',
    block: 'EX11-05',
    material: '2#UPPER',
    actMaterial: 'Coal',
    op: 'JOSIA',
    hrs: 9,
    unit: 'tonnes',
    perLoad: 40.6,
    trucks: [
      { src: 'RDT25', loads: 32 },
      { src: 'RDT26', loads: 32 },
    ],
  },
];

const ROLLOVER_ROWS = [
  {
    src: 'BD34',
    site: 'EXT',
    op: 'LUCKY',
    start: 34943,
    end: 34947,
    hrs: 4,
    factor: 250,
    bcm: 1000,
    note: 'Pushing rollover on old stockpile (source typo 34847 -> 34947)',
  },
  {
    src: 'BD39',
    site: 'EXT',
    op: 'AMOS',
    start: 25435,
    end: 25443,
    hrs: 8,
    factor: 250,
    bcm: 2000,
    note: 'Pushing rollover on old stockpile',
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
    notes: 'DRILLING 2# BLOCK SS02/03/04 (26 holes, 106.6m, 4h relocating)',
  },
  { src: 'BD43', site: 'EXT', type: 'dump_area_pushing', notes: 'PUSHING TIPPING AREA OF IB' },
  { src: 'BD34', site: 'EXT', type: 'DOZER_SUPPORT', notes: 'PUSHING ROLLOVER ON OLD STOCKPILE' },
  { src: 'BD39', site: 'EXT', type: 'DOZER_SUPPORT', notes: 'PUSHING ROLLOVER ON OLD STOCKPILE' },
  { src: 'FB18', site: 'EXT', type: 'diesel_refuelling', notes: 'REFILLING DIESEL' },
  { src: 'FB25', site: 'EXT', type: 'diesel_refuelling', notes: 'REFILLING DIESEL' },
  { src: 'WB04', site: 'EXT', type: 'WATER_BOWSER', notes: 'STANDBY DUE TO SLIPPERY CONDITION' },
  { src: 'WB06', site: 'EXT', type: 'WATER_BOWSER', notes: 'STANDBY DUE TO SLIPPERY CONDITION' },
  {
    src: 'DR02',
    site: 'EXT',
    type: 'drilling_ob',
    notes: 'DRILLING OB (BLOCK EX12/04/05) - 12h standing on maintenance',
  },
  {
    src: 'DR06',
    site: 'EXT',
    type: 'drilling_ob',
    notes: 'DRILLING OB (BLOCK EX12/04/05) - 12h standing on maintenance',
  },
];

const BREAKDOWN_ROWS = [
  {
    src: 'ADT73',
    site: 'BKF',
    mins: 720,
    reason: '12HRS No4 propshaft and bolts on order',
    sev: 'high',
  },
  { src: 'ADT91', site: 'BKF', mins: 720, reason: '12HRS NO 5 PROPSHAFT', sev: 'high' },
  { src: 'BD33', site: 'EXT', mins: 720, reason: '12HRS STEEL PIPE ON BLADE LEAKING', sev: 'high' },
  {
    src: 'LP01',
    site: 'PLANT',
    mins: 720,
    reason: 'NO 220 VOLT GENERATOR NOT FUNCTIONING',
    sev: 'medium',
  },
  {
    src: 'LP08',
    site: 'PLANT',
    mins: 720,
    reason: 'NO 220 VOLT GENERATOR NOT FUNCTIONING',
    sev: 'medium',
  },
  {
    src: 'LDV28',
    site: 'BKF',
    mins: 720,
    reason: 'ENGINE WARNING LIGHT ON DOES NOT START',
    sev: 'high',
  },
  {
    src: 'ADT77',
    site: 'BREDELL',
    mins: 720,
    reason: 'ARTICULATION BUSH BOLTS BROKEN (AT BREDELL)',
    sev: 'critical',
  },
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
    src: 'G25',
    site: 'BREDELL',
    mins: 720,
    reason: '12HRS FRONT AXLE IN FOR REPAIRS (AT BREDELL)',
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
    src: 'RDT20',
    site: 'EXT',
    mins: 720,
    reason: 'BREAKDOWN (0h worked, SMU 21051)',
    sev: 'medium',
  },
  {
    src: 'BD29',
    site: 'EXT',
    mins: 720,
    reason: 'BREAKDOWN (0h worked, SMU 34009)',
    sev: 'medium',
  },
  {
    src: 'FEL22',
    site: 'PLANT',
    mins: 720,
    reason: 'BREAKDOWN (0h worked, SMU 44702)',
    sev: 'medium',
  },
];

const DRILL_OPERATIONS_DATA = [
  {
    src: 'DR12',
    site: 'BKF',
    block: 'SS02/03/04',
    open: 7285,
    close: 7290,
    hrs: 5,
    op: 'SIZWE',
    holes: 26,
    meters: 106.6,
    prodDelaysHrs: 4,
    prodDelaysMins: 240,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes:
      'Coal drilling SS02/03/04; 4h delay relocating from Extension to Brakfontein. (Source date typo Date01-11-2026 normalized to 2026-12-01)',
    valStatus: 'PASS',
    valNotes: 'Source date header typo Date01-11-2026 normalized to 2026-12-01',
  },
  {
    src: 'DR02',
    site: 'EXT',
    block: 'EX12/04/05',
    open: 22414,
    close: null,
    hrs: 0,
    op: 'MKHONTO',
    holes: null,
    meters: null,
    prodDelaysHrs: 0,
    prodDelaysMins: 0,
    engDelaysHrs: 12,
    engDelaysMins: 720,
    notes: '12 Hours standing the whole shift on maintenance',
    valStatus: 'NOT VERIFIABLE',
    valNotes: 'Truncated end SMU ("22414-224("); 12h standing on maintenance',
  },
  {
    src: 'DR06',
    site: 'EXT',
    block: 'EX12/04/05',
    open: 20206,
    close: null,
    hrs: 0,
    op: 'KHOZA',
    holes: null,
    meters: null,
    prodDelaysHrs: 0,
    prodDelaysMins: 0,
    engDelaysHrs: 12,
    engDelaysMins: 720,
    notes: '12 Hours standing the whole shift on maintenance',
    valStatus: 'NOT VERIFIABLE',
    valNotes: 'Truncated end SMU ("20206-202("); 12h standing on maintenance',
  },
  {
    src: 'DR07',
    site: 'EXT',
    block: null,
    open: 19534,
    close: 19534,
    hrs: 0,
    op: null,
    holes: null,
    meters: null,
    prodDelaysHrs: 0,
    prodDelaysMins: 0,
    engDelaysHrs: 12,
    engDelaysMins: 720,
    notes: 'Breakdown: waiting for final drives from head office',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR08',
    site: 'EXT',
    block: null,
    open: 524,
    close: 525,
    hrs: 1,
    op: 'ELIJAH',
    holes: null,
    meters: null,
    prodDelaysHrs: 0,
    prodDelaysMins: 0,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: '1h worked; holes and meters_drilled not supplied in source report',
    valStatus: 'WARNING',
    valNotes: 'holes and meters_drilled not supplied in source report',
  },
];

async function main() {
  console.log(
    `=== Backlog Ingestion 2026-12-01 Day Shift C (${isApply ? 'APPLY' : 'DRY-RUN'}) ===`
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

  // Pre-validate all machine codes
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

  console.log(
    `✅ All machines resolved (${MACHINE_HOURS_DATA.length} machine hours, ${EXCAVATOR_GROUPS.length} pit excavators, ${BREAKDOWN_ROWS.length} breakdowns, ${DRILL_OPERATIONS_DATA.length} drills)`
  );

  if (!isApply) {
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
      `Dry-run summary: ${totalLoads} loads, ${totalBcm} BCM waste, ${totalTonnes.toFixed(1)} t coal, 3000 BCM rollover. Pass --apply to execute.`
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
      notes: `Production Report 01/12/2026 Day Shift C (05:45-18:00). Source report ${SOURCE_REPORT_ID}.`,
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
      coal_tonnes: 2598.4,
      waste_tonnes: 0,
    });
  }
  console.log(`2. daily_logs (${DAILY_LOG_ID}) + production_logs (2598.4t coal)`);

  // 3. machine_hours (81)
  const existingMh = await rest(
    'GET',
    `machine_hours?daily_log_id=eq.${DAILY_LOG_ID}&select=id,machine_id`
  );
  const mhByMachine = new Map(existingMh.map((r) => [r.machine_id, r]));
  for (const row of MACHINE_HOURS_DATA) {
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
  }
  console.log(`3. machine_hours: ${MACHINE_HOURS_DATA.length} synced`);

  // 4. machine_operations (81) — handle existing DT-102 draft row cleanly
  const existingOps = await rest(
    'GET',
    `machine_operations?shift_date=eq.${SHIFT_DATE}&shift_type=eq.${SHIFT_TYPE}&select=id,machine_id`
  );
  const opsByMachine = new Map(existingOps.map((r) => [r.machine_id, r]));
  for (const row of MACHINE_HOURS_DATA) {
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
  }
  console.log(`4. machine_operations: ${MACHINE_HOURS_DATA.length} synced`);

  // 5. excavator_haul_logs (6) + excavator_truck_tallies (18)
  const existingHaul = await rest(
    'GET',
    `excavator_haul_logs?shift_date=eq.${SHIFT_DATE}&shift_type=eq.${SHIFT_TYPE}&select=id,excavator_id`
  );
  const haulByExc = new Map(existingHaul.map((r) => [r.excavator_id, r]));
  for (const g of EXCAVATOR_GROUPS) {
    const exc = resolveMachine(g.src);
    let haulId;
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
    if (haulByExc.has(exc.id)) {
      haulId = haulByExc.get(exc.id).id;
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
  console.log(`5. excavator_haul_logs (6) + excavator_truck_tallies (18) synced`);

  // 6. excavator_activity (7) + excavator_dumper_assignments (18)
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
      block_mined_id: BLOCKS[g.block] || null,
      daily_log_id: DAILY_LOG_ID,
      daily_log_date: SHIFT_DATE,
      notes: `Block ${g.block} (${g.material}), ${g.hrs}h`,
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
      `excavator_dumper_assignments?excavator_activity_id=eq.${actId}&select=id,dumper_machine_id`
    );
    const assignByDumper = new Map(existingAssign.map((r) => [r.dumper_machine_id, r]));
    for (const t of g.trucks) {
      const trk = resolveMachine(t.src);
      const bcmVal =
        g.unit === 'bcm'
          ? Number((t.loads * g.perLoad).toFixed(2))
          : Number((t.loads * g.perLoad).toFixed(2));
      const assignPayload = {
        excavator_activity_id: actId,
        dumper_machine_id: trk.id,
        material_type: g.actMaterial,
        total_loads: t.loads,
        total_bcm: bcmVal,
      };
      if (assignByDumper.has(trk.id)) {
        await rest(
          'PATCH',
          `excavator_dumper_assignments?id=eq.${assignByDumper.get(trk.id).id}`,
          assignPayload
        );
      } else {
        await rest('POST', 'excavator_dumper_assignments', assignPayload);
      }
    }
  }
  // EX-12 Plant ROM Feed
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
      notes: 'Plant ROM Feed 8h (CLARA)',
    });
  }
  console.log(`6. excavator_activity (7) + excavator_dumper_assignments (18) synced`);

  // 7. dozer_rollover_logs (2) + dozer_rolls (2)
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
  console.log(`7. dozer_rollover_logs (2) + dozer_rolls (2) synced (3,000 BCM)`);

  // 8. ancillary_shift_logs (16)
  const existingAnc = await rest(
    'GET',
    `ancillary_shift_logs?shift_date=eq.${SHIFT_DATE}&shift_type=eq.${SHIFT_TYPE}&select=id,machine_id,site_code,activity_type`
  );
  const ancKey = (r) => `${r.machine_id}:${r.site_code}:${r.activity_type}`;
  const ancMap = new Map(existingAnc.map((r) => [ancKey(r), r]));
  for (const a of ANCILLARY_ROWS) {
    const m = resolveMachine(a.src);
    const key = `${m.id}:${a.site}:${a.type}`;
    const payload = {
      department_id: PRODUCTION_DEPT_ID,
      shift_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      site_code: a.site,
      machine_id: m.id,
      activity_type: a.type,
      activity_notes: a.notes,
    };
    if (!ancMap.has(key)) {
      await rest('POST', 'ancillary_shift_logs', payload);
    }
  }
  console.log(`8. ancillary_shift_logs: ${ANCILLARY_ROWS.length} synced`);

  // 9. breakdowns (17) + engineering_notes (12)
  const existingBrk = await rest(
    'GET',
    `breakdowns?date_in=eq.${SHIFT_DATE}&shift_type=eq.${SHIFT_TYPE}&select=id,machine_id`
  );
  const brkByMachine = new Map(existingBrk.map((r) => [r.machine_id, r]));
  for (const b of BREAKDOWN_ROWS) {
    const m = resolveMachine(b.src);
    const payload = {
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
      await rest('PATCH', `breakdowns?id=eq.${brkByMachine.get(m.id).id}`, payload);
    } else {
      await rest('POST', 'breakdowns', payload);
    }
  }

  const existingNotes = await rest(
    'GET',
    `engineering_notes?note_date=eq.${SHIFT_DATE}&shift_type=eq.${SHIFT_TYPE}&select=id,machine_id`
  );
  const notesByMachine = new Map(existingNotes.map((r) => [r.machine_id, r]));
  for (const b of BREAKDOWN_ROWS.slice(0, 12)) {
    const m = resolveMachine(b.src);
    if (!notesByMachine.has(m.id)) {
      await rest('POST', 'engineering_notes', {
        department_id: PRODUCTION_DEPT_ID,
        note_date: SHIFT_DATE,
        shift_type: SHIFT_TYPE,
        issue_type: 'mechanical',
        severity: b.sev,
        machine_id: m.id,
        description: `[${m.name}] ${b.reason}`,
        action_taken: `Logged from 01/12/2026 Day Shift C report (${b.site})`,
        requires_follow_up: true,
        status: 'open',
      });
    }
  }
  console.log(`9. breakdowns (${BREAKDOWN_ROWS.length}) + engineering_notes (12) synced`);

  // 10. drill_operations (5) — explicitly assign department_id = DRILLING_DEPT_ID so /drilling/* sees them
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

  // 11. Refresh materialized view for Executive Hub
  if (DB_URL) {
    const { execFileSync } = await import('node:child_process');
    execFileSync(
      'psql',
      [DB_URL, '-v', 'ON_ERROR_STOP=1', '-c', 'SELECT public.refresh_production_summary();'],
      { stdio: 'inherit' }
    );
    console.log('11. ✅ Refreshed public.view_production_summary');
  } else {
    console.log('⚠️ DATABASE_POOLER_URL not set; skipped refresh_production_summary()');
  }
}

main().catch((err) => {
  console.error('❌ Ingestion failed:', err.message || err);
  process.exit(1);
});
