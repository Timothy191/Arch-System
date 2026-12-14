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

const SHIFT_DATE = '2026-12-06';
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

const SOURCE_REPORT_NARRATIVE = `06/12/2026 | 17:45-06:00 | NIGHT SHIFT / C
BKF: EXC48 IB 4ADTs (SS02/05/06, XHAKAZA) 153 loads = 2,142m³ (10h); EXC53 OB 3ADTs+DT103 (SS02/03/02, MUDUWANA) 130 loads = 1,820m³ (11h); EXC22 10h sidecasting at SS02-03-02. NO ROLLOVER. DR12 drilling OB (SS04/02/03).
EXTENSION: EXC21 2#UPPER 3RDTs (EX11/04, MABILISO) 87 loads = 3,532.2t (10h); EXC24 2#UPPER 3RDTs (EX11-04, MURETSELE) 88 loads = 3,572.8t (9h, source typo 3,272.8t); EXC39 2#UPPER 3RDTs (EX11-04, JOSIA) 90 loads = 3,654t (10h).
ROLLOVER: BD29 9h x 250 = 2,250; BD33 9h x 250 = 2,250; BD34 9h x 250 = 2,250.
PLANT: ADT12-15, ADT30, ADT42, ADT61, FEL17, FEL22, FEL31, FEL35, FEL36, FEL41, FEL48, FEL50, FEL58, FEL59, FEL60, EXC12, CR006, TLB04, TLB12, GEN006, GEN007, LP01, LP08.
DRILLING END OF SHIFT: DR02 (Mkhonto, EX12-04-05, O/B, 9 holes, 224.6m, 8h worked, 1h delay); DR06 (Khoza, EX12-04-05, O/B, 10 holes, 253.9m, 9h worked, 30m delay); DR12 (Sizwe, SS04/02/03, O/B, 12 holes, 159.5m, 6h worked, 2h diesel delay); DR07 (breakdown); DR08 (standby).`;

// 82 registered machines (BKF 27 + EXT 31 + PLANT 24)
const MACHINE_HOURS_DATA = [
  // BKF (27)
  { src: 'ADT34', site: 'BKF', op: 'BONGANI', start: 38811, end: 38822, hrs: 11, status: 'ACTIVE' },
  { src: 'ADT35', site: 'BKF', op: null, start: 32921, end: 32921, hrs: 0, status: 'BREAKDOWN' },
  { src: 'ADT46', site: 'BKF', op: 'LEBO', start: 36062, end: 36073, hrs: 11, status: 'ACTIVE' },
  { src: 'ADT69', site: 'BKF', op: 'NEL', start: 38672, end: 38683, hrs: 11, status: 'ACTIVE' },
  { src: 'ADT73', site: 'BKF', op: 'ZAKHE', start: 31588, end: 31599, hrs: 11, status: 'ACTIVE' },
  { src: 'ADT77', site: 'BKF', op: null, start: 11, end: 11, hrs: 0, status: 'BREAKDOWN' },
  { src: 'ADT79', site: 'BKF', op: null, start: 29540, end: 29540, hrs: 0, status: 'BREAKDOWN' },
  { src: 'ADT80', site: 'BKF', op: 'VUSI', start: 32070, end: 32081, hrs: 11, status: 'ACTIVE' },
  {
    src: 'ADT87',
    site: 'BKF',
    op: 'NKOSINATHI',
    start: 31493,
    end: 31504,
    hrs: 11,
    status: 'ACTIVE',
  },
  { src: 'ADT91', site: 'BKF', op: null, start: 27797, end: 27797, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'DT102',
    site: 'BKF',
    op: 'KHUZWAYO',
    start: 15889,
    end: 15899,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'DT103', site: 'BKF', op: 'THABO', start: 15649, end: 15654, hrs: 5, status: 'ACTIVE' },
  { src: 'EXC22', site: 'BKF', op: 'MOHAPI', start: 47599, end: 47609, hrs: 10, status: 'ACTIVE' },
  { src: 'EXC48', site: 'BKF', op: 'XHAKAZA', start: 15963, end: 15973, hrs: 10, status: 'ACTIVE' },
  {
    src: 'EXC53',
    site: 'BKF',
    op: 'MUDUWANA',
    start: 50894,
    end: 50905,
    hrs: 11,
    status: 'ACTIVE',
  },
  { src: 'BD26', site: 'BKF', op: null, start: 29052, end: 29052, hrs: 0, status: 'BREAKDOWN' },
  { src: 'BD24', site: 'BKF', op: 'MANDLA', start: 38964, end: 38973, hrs: 9, status: 'ACTIVE' },
  { src: 'BD35', site: 'BKF', op: 'BLESSING', start: 19176, end: 19185, hrs: 9, status: 'ACTIVE' },
  { src: 'G24', site: 'BKF', op: null, start: 13915, end: 13915, hrs: 0, status: 'BREAKDOWN' },
  { src: 'DR12', site: 'BKF', op: 'SIZWE', start: 7350, end: 7356, hrs: 6, status: 'ACTIVE' },
  { src: 'ROLLER', site: 'BKF', op: null, start: 1345, end: 1345, hrs: 0, status: 'STANDBY' },
  { src: 'TLB04', site: 'BKF', op: null, start: 21131, end: 21131, hrs: 0, status: 'BREAKDOWN' },
  { src: 'W10', site: 'BKF', op: null, start: 30689, end: 30689, hrs: 0, status: 'BREAKDOWN' },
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
    start: 7837.6,
    end: 7847.5,
    hrs: 9.9,
    status: 'ACTIVE',
  },
  {
    src: 'CMH LPX278',
    site: 'BKF',
    op: null,
    start: 6809.5,
    end: 6818.3,
    hrs: 8.8,
    status: 'ACTIVE',
  },

  // EXT (31)
  { src: 'RDT17', site: 'EXT', op: 'LUNGA', start: 22509, end: 22518, hrs: 9, status: 'ACTIVE' },
  { src: 'RDT20', site: 'EXT', op: 'TEBOGO', start: 21058, end: 21067, hrs: 9, status: 'ACTIVE' },
  { src: 'RDT25', site: 'EXT', op: 'SONTO', start: 15275, end: 15285, hrs: 10, status: 'ACTIVE' },
  {
    src: 'RDT26',
    site: 'EXT',
    op: 'MTHETHWA',
    start: 15515,
    end: 15526,
    hrs: 11,
    status: 'ACTIVE',
  },
  {
    src: 'RDT34',
    site: 'EXT',
    op: 'MASILELA',
    start: 25059,
    end: 25069,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'RDT35', site: 'EXT', op: 'EVANS', start: 25380, end: 25391, hrs: 11, status: 'ACTIVE' },
  {
    src: 'RDT36',
    site: 'EXT',
    op: 'MTHOKOZISI',
    start: 25601,
    end: 25611,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'RDT37', site: 'EXT', op: 'LIFA', start: 24427, end: 24437, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT39', site: 'EXT', op: 'MNGUNI', start: 24924, end: 24933, hrs: 9, status: 'ACTIVE' },
  {
    src: 'EXC21',
    site: 'EXT',
    op: 'MABILISO',
    start: 52714,
    end: 52724,
    hrs: 10,
    status: 'ACTIVE',
  },
  {
    src: 'EXC24',
    site: 'EXT',
    op: 'MURETSELE',
    start: 43163,
    end: 43172,
    hrs: 9,
    status: 'ACTIVE',
  },
  { src: 'EXC39', site: 'EXT', op: 'JOSIA', start: 25685, end: 25695, hrs: 10, status: 'ACTIVE' },
  { src: 'BD33', site: 'EXT', op: 'VICTOR', start: 17216, end: 17225, hrs: 9, status: 'ACTIVE' },
  { src: 'BD34', site: 'EXT', op: 'BIGBOY', start: 35021, end: 35030, hrs: 9, status: 'ACTIVE' },
  { src: 'BD29', site: 'EXT', op: 'LUCKY', start: 34078, end: 34087, hrs: 9, status: 'ACTIVE' },
  { src: 'BD39', site: 'EXT', op: null, start: 25516, end: 25516, hrs: 0, status: 'BREAKDOWN' },
  { src: 'BD43', site: 'EXT', op: 'GODFREY', start: 15164, end: 15173, hrs: 9, status: 'ACTIVE' },
  { src: 'G25', site: 'EXT', op: 'SIPHO', start: 6110, end: 6121, hrs: 11, status: 'ACTIVE' },
  { src: 'FB18', site: 'EXT', op: 'LEBONE', start: 36036, end: 36041, hrs: 5, status: 'ACTIVE' },
  { src: 'FB25', site: 'EXT', op: 'HAPPINES', start: 350, end: 355, hrs: 5, status: 'ACTIVE' },
  { src: 'WB04', site: 'EXT', op: 'MPOFU', start: 29915, end: 29919, hrs: 4, status: 'ACTIVE' },
  { src: 'WB06', site: 'EXT', op: 'LEBO', start: 43928, end: 43932, hrs: 4, status: 'ACTIVE' },
  { src: 'DR02', site: 'EXT', op: 'MKHONTO', start: 22480, end: 22488, hrs: 8, status: 'ACTIVE' },
  { src: 'DR06', site: 'EXT', op: 'KHOZA', start: 20277, end: 20286, hrs: 9, status: 'ACTIVE' },
  { src: 'DR07', site: 'EXT', op: null, start: 19534, end: 19534, hrs: 0, status: 'BREAKDOWN' },
  { src: 'DR08', site: 'EXT', op: null, start: 530, end: 530, hrs: 0, status: 'STANDBY' },
  { src: 'CPC LP05', site: 'EXT', op: null, start: 5362, end: 5362, hrs: 0, status: 'STANDBY' },
  { src: 'LPX105', site: 'EXT', op: null, start: 6488, end: 6488, hrs: 0, status: 'STANDBY' },
  { src: 'LPX59', site: 'EXT', op: null, start: 2476.4, end: 2476.4, hrs: 0, status: 'STANDBY' },
  { src: 'LPX107', site: 'EXT', op: null, start: 17299, end: 17299, hrs: 0, status: 'STANDBY' },
  { src: 'LPX144', site: 'EXT', op: null, start: 7811, end: 7820.2, hrs: 9.2, status: 'ACTIVE' },

  // PLANT (24)
  { src: 'ADT12', site: 'PLANT', op: null, start: 44615, end: 44615, hrs: 0, status: 'STANDBY' },
  {
    src: 'ADT13',
    site: 'PLANT',
    op: 'NTHABI',
    start: 41581,
    end: 41591,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'ADT14', site: 'PLANT', op: null, start: 29777, end: 29777, hrs: 0, status: 'BREAKDOWN' },
  { src: 'ADT15', site: 'PLANT', op: 'HAPPY', start: 44331, end: 44339, hrs: 8, status: 'ACTIVE' },
  {
    src: 'ADT30',
    site: 'PLANT',
    op: 'NTANDO',
    start: 40460,
    end: 40470,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'ADT42', site: 'PLANT', op: null, start: 46852, end: 46852, hrs: 0, status: 'STANDBY' },
  {
    src: 'ADT61',
    site: 'PLANT',
    op: 'WELCOME',
    start: 50730,
    end: 50739,
    hrs: 9,
    status: 'ACTIVE',
  },
  { src: 'FEL17', site: 'PLANT', op: null, start: 48728, end: 48728, hrs: 0, status: 'BREAKDOWN' },
  { src: 'FEL22', site: 'PLANT', op: null, start: 44741, end: 44741, hrs: 0, status: 'STANDBY' },
  { src: 'FEL31', site: 'PLANT', op: null, start: 33783, end: 33783, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'FEL35',
    site: 'PLANT',
    op: 'BERNARD',
    start: 22949,
    end: 22959,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'FEL36', site: 'PLANT', op: 'THABO', start: 22914, end: 22918, hrs: 4, status: 'ACTIVE' },
  { src: 'FEL41', site: 'PLANT', op: 'ABEL', start: 16023, end: 16032, hrs: 9, status: 'ACTIVE' },
  {
    src: 'FEL48',
    site: 'PLANT',
    op: 'FRANCISCO',
    start: 23126,
    end: 23132,
    hrs: 6,
    status: 'ACTIVE',
  },
  {
    src: 'FEL50',
    site: 'PLANT',
    op: 'THEMBINKOS',
    start: 8441,
    end: 8451,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'FEL58', site: 'PLANT', op: 'XABA', start: 2705, end: 2712, hrs: 7, status: 'ACTIVE' },
  { src: 'FEL59', site: 'PLANT', op: 'PATRICK', start: 1755, end: 1765, hrs: 10, status: 'ACTIVE' },
  { src: 'FEL60', site: 'PLANT', op: 'DANIEL', start: 41, end: 50, hrs: 9, status: 'ACTIVE' },
  { src: 'EXC12', site: 'PLANT', op: 'CLARA', start: 44379, end: 44387, hrs: 8, status: 'ACTIVE' },
  { src: 'CR006', site: 'PLANT', op: 'DIPUO', start: 7299, end: 7308, hrs: 9, status: 'ACTIVE' },
  { src: 'LP01', site: 'PLANT', op: null, start: 7705.3, end: 7705.3, hrs: 0, status: 'STANDBY' },
  { src: 'LP08', site: 'PLANT', op: null, start: 12778.1, end: 12778.1, hrs: 0, status: 'STANDBY' },
  { src: 'GENSET006', site: 'PLANT', op: null, start: 576, end: 576, hrs: 0, status: 'STANDBY' },
  { src: 'GENSET007', site: 'PLANT', op: null, start: 603, end: 603, hrs: 0, status: 'STANDBY' },
];

const EXCAVATOR_GROUPS = [
  {
    src: 'EXC48',
    site: 'BKF',
    block: 'SS02/05/06',
    blockKey: 'SS02/05/06',
    material: 'IB',
    actMaterial: 'Waste',
    op: 'XHAKAZA',
    hrs: 10,
    unit: 'bcm',
    perLoad: 14.0,
    trucks: [
      { src: 'ADT46', loads: 40 },
      { src: 'ADT69', loads: 37 },
      { src: 'ADT87', loads: 39 },
      { src: 'DT102', loads: 37 },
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
    hrs: 11,
    unit: 'bcm',
    perLoad: 14.0,
    trucks: [
      { src: 'ADT34', loads: 36 },
      { src: 'ADT73', loads: 38 },
      { src: 'ADT80', loads: 34 },
      { src: 'DT103', loads: 22 },
    ],
  },
  {
    src: 'EXC21',
    site: 'EXT',
    block: 'EX11-04',
    blockKey: 'EX11-04',
    material: '2# Upper',
    actMaterial: 'Coal',
    op: 'MABILISO',
    hrs: 10,
    unit: 'tonnes',
    perLoad: 40.6,
    trucks: [
      { src: 'RDT34', loads: 29 },
      { src: 'RDT35', loads: 30 },
      { src: 'RDT36', loads: 28 },
    ],
  },
  {
    src: 'EXC24',
    site: 'EXT',
    block: 'EX11-04',
    blockKey: 'EX11-04',
    material: '2# Upper',
    actMaterial: 'Coal',
    op: 'MURETSELE',
    hrs: 9,
    unit: 'tonnes',
    perLoad: 40.6,
    trucks: [
      { src: 'RDT17', loads: 30 },
      { src: 'RDT37', loads: 29 },
      { src: 'RDT39', loads: 29 },
    ],
  },
  {
    src: 'EXC39',
    site: 'EXT',
    block: 'EX11-04',
    blockKey: 'EX11-04',
    material: '2# Upper',
    actMaterial: 'Coal',
    op: 'JOSIA',
    hrs: 10,
    unit: 'tonnes',
    perLoad: 40.6,
    trucks: [
      { src: 'RDT20', loads: 30 },
      { src: 'RDT25', loads: 31 },
      { src: 'RDT26', loads: 29 },
    ],
  },
];

const ROLLOVER_ROWS = [
  {
    src: 'BD29',
    site: 'EXT',
    op: 'LUCKY',
    start: 34078,
    end: 34087,
    hrs: 9,
    factor: 250,
    bcm: 2250,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD33',
    site: 'EXT',
    op: 'VICTOR',
    start: 17216,
    end: 17225,
    hrs: 9,
    factor: 250,
    bcm: 2250,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD34',
    site: 'EXT',
    op: 'BIGBOY',
    start: 35021,
    end: 35030,
    hrs: 9,
    factor: 250,
    bcm: 2250,
    note: 'Old stockpile rollover',
  },
];

const ANCILLARY_ROWS = [
  { src: 'EXC22', site: 'BKF', type: 'SIDECASTING', notes: 'SIDECASTING AT SS02-03-02 (10h)' },
  { src: 'BD24', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING TIPPING AREA' },
  { src: 'BD35', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING TIPPING AREA' },
  {
    src: 'DR12',
    site: 'BKF',
    type: 'drilling_ob',
    notes: 'DRILLING OB (SS04/02/03, 12 holes, 159.5m, 2h diesel delay)',
  },
  {
    src: 'FB18',
    site: 'BKF',
    type: 'diesel_refueling',
    notes: 'REFILLING DIESEL AT BKF, EXT & PLANT',
  },
  {
    src: 'FB25',
    site: 'BKF',
    type: 'diesel_refueling',
    notes: 'REFILLING DIESEL AT BKF, EXT & PLANT',
  },
  { src: 'BD43', site: 'EXT', type: 'dump_area_pushing', notes: 'OPEN TIPPING AREA OF IB' },
  {
    src: 'G25',
    site: 'EXT',
    type: 'haul_road_maintenance',
    notes: 'MAINTAINING HAUL ROADS, RAMPS AND LOADINGS',
  },
  { src: 'WB04', site: 'EXT', type: 'dust_suppression', notes: 'DUST SUPPRESSION' },
  { src: 'WB06', site: 'EXT', type: 'dust_suppression', notes: 'DUST SUPPRESSION' },
  {
    src: 'DR02',
    site: 'EXT',
    type: 'drilling_ob',
    notes: 'DRILLING OB (EX12/04/05, 9 holes, 224.6m)',
  },
  {
    src: 'DR06',
    site: 'EXT',
    type: 'drilling_ob',
    notes: 'DRILLING OB (EX12/04/05, 10 holes, 253.9m)',
  },
];

const BREAKDOWN_ROWS = [
  {
    src: 'ADT91',
    site: 'BKF',
    mins: 720,
    reason: '12HRS MIDDLE AXLE FAILURE SEND TO BREDELL FOR REPAIRS',
    sev: 'critical',
  },
  {
    src: 'ADT35',
    site: 'BKF',
    mins: 720,
    reason: '12HRS REAR CRANK SEAL LEAKING',
    sev: 'critical',
  },
  {
    src: 'DT103',
    site: 'BKF',
    mins: 264,
    reason: '4HRS 24MINS SUCTION HOSE DAMAGED RECEIVED NEED TO INSTALL',
    sev: 'high',
  },
  {
    src: 'W10',
    site: 'BKF',
    mins: 720,
    reason: '12HRS OIL COOLER DAMAGED NEED TO SEND IN FOR REPAIRS',
    sev: 'critical',
  },
  { src: 'TLB04', site: 'BKF', mins: 720, reason: '12HRS ENGINE FAILURE', sev: 'critical' },
  { src: 'LDV28', site: 'BKF', mins: 720, reason: '12HRS ENGINE FAILURE', sev: 'critical' },
  { src: 'ADT79', site: 'BKF', mins: 720, reason: 'PUNCTURE', sev: 'high' },
  { src: 'FB18', site: 'BKF', mins: 91, reason: '1HR 31MINS PTO NOT WORKING', sev: 'medium' },
  {
    src: 'DR12',
    site: 'BKF',
    mins: 197,
    reason: '3HR 17MINS STANDING WAITING FOR DIESEL',
    sev: 'medium',
  },
  {
    src: 'ADT77',
    site: 'BREDELL',
    mins: 720,
    reason: 'ARTICULATION BUSH BOLTS BROKEN (AT BREDELL)',
    sev: 'critical',
  },
  {
    src: 'BD26',
    site: 'BREDELL',
    mins: 720,
    reason: 'ENGINE FAILURE (AT BREDELL)',
    sev: 'critical',
  },
  { src: 'G24', site: 'BKF', mins: 720, reason: 'BREAKDOWN (13915-13915, 0 HRS)', sev: 'high' },
  {
    src: 'BD39',
    site: 'EXT',
    mins: 720,
    reason: 'REPLACED IDLER MASTER LINK BOLTS DAMAGED ON ORDER',
    sev: 'critical',
  },
  { src: 'DR02', site: 'EXT', mins: 60, reason: 'CABLE TORN', sev: 'medium' },
  {
    src: 'DR07',
    site: 'EXT',
    mins: 720,
    reason: 'WAITING FOR FINAL DRIVE FROM HEAD OFFICE',
    sev: 'critical',
  },
  { src: 'L31', site: 'PLANT', mins: 720, reason: 'PROPSHAFT', sev: 'critical' },
  { src: 'ADT30', site: 'PLANT', mins: 98, reason: '1HR 38MINS LOSING POWER', sev: 'medium' },
  { src: 'ADT14', site: 'PLANT', mins: 720, reason: 'BREAKDOWN (29777-29777, 0 HRS)', sev: 'high' },
  {
    src: 'L17',
    site: 'BREDELL',
    mins: 720,
    reason: 'THROUGH SHAFT BEARING FAILURE (AT BREDELL)',
    sev: 'critical',
  },
  {
    src: 'LP01',
    site: 'PLANT',
    mins: 0,
    reason: 'NO 220 VOLT GENERATOR NOT FUNCTIONING (STANDBY)',
    sev: 'low',
  },
  {
    src: 'LP08',
    site: 'PLANT',
    mins: 0,
    reason: 'NO 220 VOLT GENERATOR NOT FUNCTIONING (STANDBY)',
    sev: 'low',
  },
];

const DRILL_OPERATIONS_DATA = [
  {
    src: 'DR02',
    site: 'EXT',
    block: 'EX12-04-05',
    open: 22480,
    close: 22488,
    op: 'MKHONTO',
    holes: 9,
    meters: 224.6,
    prodDelaysHrs: 1,
    prodDelaysMins: 0,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'Refueling Diesel and water for suppression (1h); Cable torn',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR06',
    site: 'EXT',
    block: 'EX12-04-05',
    open: 20277,
    close: 20286,
    op: 'KHOZA',
    holes: 10,
    meters: 253.9,
    prodDelaysHrs: 0,
    prodDelaysMins: 30,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'Refueling diesel and water for suppression (30m)',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR12',
    site: 'BKF',
    block: 'SS04/02/03',
    open: 7350,
    close: 7356,
    op: 'SIZWE',
    holes: 12,
    meters: 159.5,
    prodDelaysHrs: 2,
    prodDelaysMins: 0,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'Standing waiting for diesel (2h in drilling report; 3h17m in production report)',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR07',
    site: 'EXT',
    block: 'EX12-04-05',
    open: 19534,
    close: 19534,
    op: 'BREAKDOWN',
    holes: 0,
    meters: null,
    prodDelaysHrs: 0,
    prodDelaysMins: 0,
    engDelaysHrs: 12,
    engDelaysMins: 0,
    notes: 'Waiting for final drive from head office',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR08',
    site: 'EXT',
    block: 'EX12-04-05',
    open: 530,
    close: 530,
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
      notes: `Production Report 06/12/2026 Night Shift C (17:45-06:00). Source report ${SOURCE_REPORT_ID}.`,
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
      coal_tonnes: 10759.0,
      waste_tonnes: 0,
    });
  }
  console.log(`2. daily_logs (${DAILY_LOG_ID}) + production_logs (10759.0t coal)`);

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
      notes: 'Sidecasting 9h (EPHRAIM)',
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
