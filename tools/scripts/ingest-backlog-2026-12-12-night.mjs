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
 * Idempotent backlog ingestion for 2026-12-12 Night Shift (Shift B, 18:45-06:00)
 * Production Report (BKF + EXT + PLANT) + Drilling End-of-Shift Report.
 *
 * Usage:
 *   node tools/scripts/ingest-backlog-2026-12-12-night.mjs          # dry-run
 *   node tools/scripts/ingest-backlog-2026-12-12-night.mjs --apply  # apply + refresh matviews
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
  'EX11-04': '69a73922-161c-48e3-9199-57fe0c96e229',
  'EX14-05': '9d110207-1a62-4f45-8786-3e7d585ea381',
};

const SHIFT_DATE = '2026-12-12';
const SHIFT_TYPE = 'night';
const START_TIME = '18:45:00';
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
  // Only retry idempotent requests; a plain POST may have been stored before the network failed.
  const retryable =
    method === 'GET' ||
    method === 'PATCH' ||
    (method === 'POST' && relPath.includes('on_conflict='));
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
      if (retryable && attempt < 3 && (err.message === 'fetch failed' || err.cause)) {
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
  LP12: 'LP-12',
  DT77: 'DT-77',
  DT79: 'DT-79',
  DT91: 'DT-91',
  DT35: 'DT-35',
  DT30: 'DT-30',
  DT61: 'DT-61',
  DT87: 'DT-87',
  DT103: 'DT-103',
  L17: 'L-17',
  L22: 'L-22',
  L31: 'L-31',
  L35: 'L-35',
  L41: 'L-41',
  GEN006: 'GEN-006',
  GEN007: 'GEN-007',
  GENSET006: 'GEN-006',
  GENSET007: 'GEN-007',
  LDV167: 'LDV-167',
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

const SOURCE_REPORT_NARRATIVE = `12/12/2026 | 18:45-06:00 | NIGHT SHIFT / B
BKF: EXC39 4#UPPER (SS02-03/02, KUPONG) 78 loads = 2,699.9t (8h, rate 337.5, delay 1h lightning); EXC48 IB 4ADTs (SS02-05/06, RATHEBE) 132 loads = 1,848m3 (7h, rate 264, delay 1h lightning); EXC53 4#UPPER 5ADTs (SS02-03-02, MTHETHWA) 123 loads = 2,496.9t (9h, rate 277.4, delay 1h lightning). NO ROLLOVER.
EXTENSION: EXC21 DYKE 2RDTs (EX11-03, PHIRI) 20 loads = 560m3 (4h, rate 140); EXC21 2#LOWER 2RDTs (EX11-03, PHIRI) 20 loads = 812t (5h, rate 162.4, delay 1h lightning); EXC24 RH 2RDTs (EX14-05, SAMSON) 130 loads = 3,640m3 (9h, rate 404.4, delay 1h lightning).
ROLLOVER (OLD STOCKPILE): BD29 10h x 250 = 2,500; BD33 10h x 250 = 2,500; BD34 6h x 250 = 1,500; BD39 10h x 250 = 2,500 (Total 9,000 BCM).
PLANT: ADT12-15, ADT30, ADT42, ADT61, FEL17, FEL22, FEL31, FEL35, FEL36, FEL41, FEL48, FEL50, FEL58, FEL59, FEL60, FEL61, EXC12, CR006, TLB04, GENSET006, GENSET007, LP12.
DRILLING END OF SHIFT (BRAKFONTEIN S1, PRE-SPLIT): DR02 (Banele, 22535-22543, 9 holes, 259.0m, 8h worked, 2h delays refilling diesel & lightning); DR12 (Achieve, 7431-7438, 4 holes, 116.4m, 8h worked, 2h delays refilling diesel & lightning); DR07 waiting for final drives from head office.`;

const MACHINE_HOURS_DATA = [
  // BKF (29)
  { src: 'EXC22', site: 'BKF', op: 'ADRIAN', start: 47705, end: 47712, hrs: 7, status: 'ACTIVE' },
  { src: 'EXC48', site: 'BKF', op: 'RATHEBE', start: 16068, end: 16075, hrs: 7, status: 'ACTIVE' },
  {
    src: 'EXC53',
    site: 'BKF',
    op: 'MTHETHWA',
    start: 51013,
    end: 51023,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 100h typo 51113-51123 -> 51013-51023 (prior close 51013)',
  },
  {
    src: 'EXC39',
    site: 'BKF',
    op: 'KOPUNG',
    start: 25796,
    end: 25806,
    hrs: 9,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Source reported (9h) vs SMU diff 10h (25796-25806)',
  },
  { src: 'BD26', site: 'BKF', op: 'THULANI', start: 29063, end: 29070, hrs: 7, status: 'ACTIVE' },
  { src: 'BD35', site: 'BKF', op: 'JABULANI', start: 19280, end: 19289, hrs: 9, status: 'ACTIVE' },
  { src: 'G24', site: 'BKF', op: 'THABO', start: 14001, end: 14011, hrs: 10, status: 'ACTIVE' },
  {
    src: 'ADT34',
    site: 'BKF',
    op: 'SKHUMBUZO',
    start: 38925,
    end: 38935,
    hrs: 10,
    status: 'ACTIVE',
  },
  {
    src: 'ADT35',
    site: 'BKF',
    op: null,
    start: 32921,
    end: 32921,
    hrs: 0,
    status: 'BREAKDOWN',
    valNotes: 'At Bredell',
  },
  {
    src: 'ADT46',
    site: 'BKF',
    op: 'CHRISTINE',
    start: 36172,
    end: 36181,
    hrs: 9,
    status: 'ACTIVE',
  },
  { src: 'ADT69', site: 'BKF', op: 'TABO', start: 38785, end: 38786, hrs: 1, status: 'ACTIVE' },
  { src: 'ADT73', site: 'BKF', op: 'VUSI', start: 31699, end: 31709, hrs: 10, status: 'ACTIVE' },
  {
    src: 'ADT77',
    site: 'BKF',
    op: 'MMATSHEPO',
    start: 34738,
    end: 34747,
    hrs: 9,
    status: 'ACTIVE',
  },
  { src: 'ADT79', site: 'BKF', op: null, start: 29610, end: 29610, hrs: 0, status: 'BREAKDOWN' },
  { src: 'ADT80', site: 'BKF', op: 'ZINHLE', start: 32182, end: 32191, hrs: 9, status: 'ACTIVE' },
  { src: 'ADT87', site: 'BKF', op: 'DAVID', start: 31604, end: 31614, hrs: 10, status: 'ACTIVE' },
  { src: 'ADT91', site: 'BKF', op: null, start: 27797, end: 27797, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'DT102',
    site: 'BKF',
    op: 'THOKO',
    start: 17001,
    end: 17008,
    hrs: 7,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 1000h typo 16001-16008 -> 17001-17008 (prior close 16999)',
  },
  { src: 'DT103', site: 'BKF', op: 'AARON', start: 15745, end: 15755, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT20', site: 'BKF', op: 'MARTIN', start: 21166, end: 21174, hrs: 8, status: 'ACTIVE' },
  { src: 'RDT34', site: 'BKF', op: 'STANLEY', start: 25130, end: 25139, hrs: 9, status: 'ACTIVE' },
  { src: 'RDT35', site: 'BKF', op: 'MATLATSI', start: 25478, end: 25486, hrs: 8, status: 'ACTIVE' },
  { src: 'CKN04', site: 'BKF', op: null, start: 1327, end: 1327, hrs: 0, status: 'STANDBY' },
  {
    src: 'WB10',
    site: 'BKF',
    op: 'GIFT',
    start: 30709,
    end: 30712,
    hrs: 3,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes:
      'Corrected truncated meter 309-3012 -> 30709-30712 (3h; prior close 30705); 5 gooseneck loads',
  },
  {
    src: 'DR12',
    site: 'BKF',
    op: 'ACHIEVE',
    start: 7431,
    end: 7438,
    hrs: 7,
    status: 'ACTIVE',
    blockDrilled: 'S1',
    holesDrilled: 4,
    metersDrilled: 116.4,
    valStatus: 'WARNING',
    valNotes: 'SMU diff 7h (7431-7438); Drilling EOS reported Worked 8h',
  },
  {
    src: 'DR02',
    site: 'BKF',
    op: 'BANELE',
    start: 22535,
    end: 22543,
    hrs: 8,
    status: 'ACTIVE',
    blockDrilled: 'S1',
    holesDrilled: 9,
    metersDrilled: 259.0,
  },
  {
    src: 'CMH LPX105',
    site: 'BKF',
    op: null,
    start: 6759.3,
    end: 6759.3,
    hrs: 0,
    status: 'STANDBY',
  },
  {
    src: 'CMH LPX012',
    site: 'BKF',
    op: null,
    start: 7866.9,
    end: 7866.9,
    hrs: 0,
    status: 'STANDBY',
  },
  {
    src: 'CMH LPX278',
    site: 'BKF',
    op: null,
    start: 6818.3,
    end: 6818.3,
    hrs: 0,
    status: 'STANDBY',
  },

  // EXT (24)
  { src: 'EXC21', site: 'EXT', op: 'PHIRI', start: 52833, end: 52842, hrs: 9, status: 'ACTIVE' },
  {
    src: 'EXC24',
    site: 'EXT',
    op: 'MFANAFUTHI',
    start: 43273,
    end: 43283,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Production block listed SAMSON; machine hours listed MFANAFUTHI',
  },
  { src: 'BD29', site: 'EXT', op: 'BAFANA', start: 34184, end: 34194, hrs: 10, status: 'ACTIVE' },
  { src: 'BD33', site: 'EXT', op: 'MABUNDA', start: 17323, end: 17333, hrs: 10, status: 'ACTIVE' },
  {
    src: 'BD34',
    site: 'EXT',
    op: 'SILAS',
    start: 35119,
    end: 35125,
    hrs: 6,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected typo 351125 -> 35125 (matches rollover 6h)',
  },
  { src: 'BD39', site: 'EXT', op: 'RAPHAEL', start: 25608, end: 25618, hrs: 10, status: 'ACTIVE' },
  {
    src: 'BD43',
    site: 'EXT',
    op: 'IAN',
    start: 15263,
    end: 15273,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected typo 152673 -> 15273 (10h worked)',
  },
  {
    src: 'RDT17',
    site: 'EXT',
    op: 'SHADRACK',
    start: 22617,
    end: 22627,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'RDT25', site: 'EXT', op: 'ZWELI', start: 15388, end: 15396, hrs: 8, status: 'ACTIVE' },
  { src: 'RDT26', site: 'EXT', op: 'EMMANUEL', start: 15619, end: 15628, hrs: 9, status: 'ACTIVE' },
  { src: 'RDT36', site: 'EXT', op: 'THYS', start: 25710, end: 25719, hrs: 9, status: 'ACTIVE' },
  {
    src: 'RDT37',
    site: 'EXT',
    op: 'LINDO',
    start: 24529,
    end: 24531,
    hrs: 2,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Opening SMU 24529 is 4h below prior day close 24533; 2h worked',
  },
  { src: 'RDT39', site: 'EXT', op: null, start: 24952, end: 24952, hrs: 0, status: 'BREAKDOWN' },
  { src: 'G25', site: 'EXT', op: 'SIYABONGA', start: 6218, end: 6228, hrs: 10, status: 'ACTIVE' },
  { src: 'DR07', site: 'EXT', op: null, start: 19534, end: 19534, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'DR08',
    site: 'EXT',
    op: null,
    start: 553,
    end: 553,
    hrs: 0,
    status: 'STANDBY',
    holesDrilled: 0,
    metersDrilled: 0,
  },
  { src: 'FB18', site: 'EXT', op: 'THULANI', start: 36086, end: 36091, hrs: 5, status: 'ACTIVE' },
  { src: 'FB25', site: 'EXT', op: 'SIZWE', start: 387, end: 390, hrs: 3, status: 'ACTIVE' },
  {
    src: 'WB004',
    site: 'EXT',
    op: 'TEBOHO',
    start: 29960,
    end: 29965,
    hrs: 5,
    status: 'ACTIVE',
    valNotes: '3 gooseneck loads',
  },
  {
    src: 'WB006',
    site: 'EXT',
    op: 'CALVIN',
    start: 43964,
    end: 43964,
    hrs: 0,
    status: 'STANDBY',
    valNotes: '0h on service',
  },
  { src: 'CPC LP05', site: 'EXT', op: null, start: 5362, end: 5362, hrs: 0, status: 'STANDBY' },
  { src: 'LPX59', site: 'EXT', op: null, start: 2531.6, end: 2541.3, hrs: 9.7, status: 'ACTIVE' },
  { src: 'LPX107', site: 'EXT', op: null, start: 17299, end: 17299, hrs: 0, status: 'STANDBY' },
  { src: 'LPX144', site: 'EXT', op: null, start: 7872.1, end: 7881.8, hrs: 9.7, status: 'ACTIVE' },

  // PLANT (25)
  { src: 'ADT12', site: 'PLANT', op: null, start: 40619, end: 40619, hrs: 0, status: 'STANDBY' },
  {
    src: 'ADT13',
    site: 'PLANT',
    op: 'JANE',
    start: 41645,
    end: 41652,
    hrs: 7,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected typo 416452 -> 41652 (7h worked)',
  },
  { src: 'ADT14', site: 'PLANT', op: null, start: 29777, end: 29777, hrs: 0, status: 'STANDBY' },
  {
    src: 'ADT15',
    site: 'PLANT',
    op: 'THEMBELIHLE',
    start: 44423,
    end: 44431,
    hrs: 8,
    status: 'ACTIVE',
  },
  { src: 'ADT30', site: 'PLANT', op: 'GRANNY', start: 40542, end: 40548, hrs: 6, status: 'ACTIVE' },
  {
    src: 'ADT42',
    site: 'PLANT',
    op: 'BUSISIWE',
    start: 46943,
    end: 46950,
    hrs: 7,
    status: 'ACTIVE',
  },
  { src: 'ADT61', site: 'PLANT', op: 'SOPHY', start: 50815, end: 50821, hrs: 6, status: 'ACTIVE' },
  {
    src: 'FEL17',
    site: 'PLANT',
    op: null,
    start: 48728,
    end: 48728,
    hrs: 0,
    status: 'BREAKDOWN',
    valNotes: 'At Bredell',
  },
  { src: 'FEL22', site: 'PLANT', op: null, start: 44773, end: 44773, hrs: 0, status: 'BREAKDOWN' },
  { src: 'FEL31', site: 'PLANT', op: 'JAN', start: 33831, end: 33838, hrs: 7, status: 'ACTIVE' },
  { src: 'FEL35', site: 'PLANT', op: null, start: 23038, end: 23038, hrs: 0, status: 'STANDBY' },
  {
    src: 'FEL36',
    site: 'PLANT',
    op: 'KHOLWANE',
    start: 23000,
    end: 23005,
    hrs: 5,
    status: 'ACTIVE',
  },
  { src: 'FEL41', site: 'PLANT', op: 'SFISO', start: 16129, end: 16138, hrs: 9, status: 'ACTIVE' },
  { src: 'FEL48', site: 'PLANT', op: null, start: 23231, end: 23231, hrs: 0, status: 'STANDBY' },
  { src: 'FEL50', site: 'PLANT', op: 'CLASS', start: 8546, end: 8553, hrs: 7, status: 'ACTIVE' },
  { src: 'FEL58', site: 'PLANT', op: null, start: 2779, end: 2779, hrs: 0, status: 'STANDBY' },
  { src: 'FEL59', site: 'PLANT', op: 'KOPANO', start: 1848, end: 1858, hrs: 10, status: 'ACTIVE' },
  { src: 'FEL60', site: 'PLANT', op: 'SOLLY', start: 138, end: 146, hrs: 8, status: 'ACTIVE' },
  { src: 'FEL61', site: 'PLANT', op: 'SFISO', start: 49, end: 58, hrs: 9, status: 'ACTIVE' },
  { src: 'EXC12', site: 'PLANT', op: 'VUSI', start: 44472, end: 44482, hrs: 10, status: 'ACTIVE' },
  { src: 'CR006', site: 'PLANT', op: 'THULANI', start: 7370, end: 7379, hrs: 9, status: 'ACTIVE' },
  { src: 'TLB04', site: 'PLANT', op: null, start: 21131, end: 21131, hrs: 0, status: 'BREAKDOWN' },
  { src: 'GENSET006', site: 'PLANT', op: null, start: 604, end: 604, hrs: 0, status: 'STANDBY' },
  { src: 'GENSET007', site: 'PLANT', op: null, start: 631, end: 631, hrs: 0, status: 'STANDBY' },
  { src: 'LP12', site: 'PLANT', op: null, start: 5625, end: 5625, hrs: 0, status: 'STANDBY' },
];

const EXCAVATOR_GROUPS = [
  {
    src: 'EXC39',
    site: 'BKF',
    block: 'SS02-03/02',
    blockKey: 'SS02-03/02',
    material: '4# Upper',
    actMaterial: 'Coal',
    op: 'KUPONG',
    hrs: 8,
    unit: 'tonnes',
    perLoad: 40.6,
    delaysText: 'DUE TO LIGHTING FOR 01HR',
    trucks: [
      { src: 'RDT20', loads: 17, perLoad: 40.6 },
      { src: 'RDT34', loads: 19, perLoad: 40.6 },
      { src: 'RDT35', loads: 19, perLoad: 40.6 },
      { src: 'ADT73', loads: 5, perLoad: 20.3 },
      { src: 'DT102', loads: 6, perLoad: 20.3 },
      { src: 'DT103', loads: 5, perLoad: 20.3 },
      { src: 'ADT87', loads: 7, perLoad: 20.3 },
    ],
  },
  {
    src: 'EXC48',
    site: 'BKF',
    block: 'SS02-05/06',
    blockKey: 'SS02-05/06',
    material: 'IB',
    actMaterial: 'Waste',
    op: 'RATHEBE',
    hrs: 7,
    unit: 'bcm',
    perLoad: 14.0,
    delaysText: 'DUE TO LIGHTING FOR 01HR',
    trucks: [
      { src: 'ADT69', loads: 20 },
      { src: 'ADT73', loads: 32 },
      { src: 'DT102', loads: 33 },
      { src: 'DT103', loads: 36 },
      { src: 'ADT87', loads: 11 },
    ],
  },
  {
    src: 'EXC53',
    site: 'BKF',
    block: 'SS02-03/02',
    blockKey: 'SS02-03/02',
    material: '4# Upper',
    actMaterial: 'Coal',
    op: 'MTHETHWA',
    hrs: 9,
    unit: 'tonnes',
    perLoad: 20.3,
    delaysText: 'DUE TO LIGHTING FOR 01HR',
    trucks: [
      { src: 'ADT34', loads: 28 },
      { src: 'ADT46', loads: 30 },
      { src: 'ADT77', loads: 25 },
      { src: 'ADT80', loads: 25 },
      { src: 'ADT87', loads: 15 },
    ],
  },
  {
    src: 'EXC21',
    site: 'EXT',
    block: 'EX11-03 (DYKE)',
    blockKey: 'EX11-03',
    material: 'Dyke',
    actMaterial: 'Waste',
    op: 'PHIRI',
    hrs: 4,
    unit: 'bcm',
    perLoad: 28.0,
    delaysText: null,
    trucks: [
      { src: 'RDT17', loads: 10 },
      { src: 'RDT36', loads: 10 },
    ],
  },
  {
    src: 'EXC21',
    site: 'EXT',
    block: 'EX11-03 (2#LOWER)',
    blockKey: 'EX11-03',
    material: '2# Lower',
    actMaterial: 'Coal',
    op: 'PHIRI',
    hrs: 5,
    unit: 'tonnes',
    perLoad: 40.6,
    delaysText: 'DUE TO LIGHTING FOR 1HR',
    trucks: [
      { src: 'RDT17', loads: 9 },
      { src: 'RDT20', loads: 11 },
    ],
  },
  {
    src: 'EXC24',
    site: 'EXT',
    block: 'EX14-05',
    blockKey: 'EX14-05',
    material: 'RH',
    actMaterial: 'Waste',
    op: 'SAMSON',
    hrs: 9,
    unit: 'bcm',
    perLoad: 28.0,
    delaysText: 'DUE TO LIGHTING 1HR',
    trucks: [
      { src: 'RDT25', loads: 62 },
      { src: 'RDT26', loads: 57 },
      { src: 'RDT37', loads: 11 },
    ],
  },
];

const ROLLOVER_ROWS = [
  {
    src: 'BD29',
    site: 'EXT',
    op: 'BAFANA',
    start: 34184,
    end: 34194,
    hrs: 10,
    factor: 250,
    bcm: 2500,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD33',
    site: 'EXT',
    op: 'MABUNDA',
    start: 17323,
    end: 17333,
    hrs: 10,
    factor: 250,
    bcm: 2500,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD34',
    site: 'EXT',
    op: 'SILAS',
    start: 35119,
    end: 35125,
    hrs: 6,
    factor: 250,
    bcm: 1500,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD39',
    site: 'EXT',
    op: 'RAPHAEL',
    start: 25608,
    end: 25618,
    hrs: 10,
    factor: 250,
    bcm: 2500,
    note: 'Old stockpile rollover',
  },
];

const ANCILLARY_ROWS = [
  { src: 'EXC22', site: 'BKF', type: 'SIDECASTING', notes: 'SIDECASTING (7h)' },
  { src: 'BD26', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING DUMPING AREA (7h)' },
  { src: 'BD35', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING DUMPING AREA (9h)' },
  { src: 'G24', site: 'BKF', type: 'haul_road_maintenance', notes: 'MAINTAINING HAULROADS (10h)' },
  { src: 'FB25', site: 'BKF', type: 'diesel_refueling', notes: 'REFILLING DIESEL (3h)' },
  {
    src: 'WB10',
    site: 'BKF',
    type: 'water_bowser_gooseneck',
    loads: 5,
    notes: '5 GOOSENECK LOADS',
  },
  {
    src: 'DR02',
    site: 'BKF',
    type: 'drilling_presplit',
    notes: 'DRILLING PRE-SPLIT (BLOCK S1, 9 holes, 259.0m)',
  },
  {
    src: 'DR12',
    site: 'BKF',
    type: 'drilling_presplit',
    notes: 'DRILLING PRE-SPLIT (BLOCK S1, 4 holes, 116.4m)',
  },
  { src: 'G25', site: 'EXT', type: 'haul_road_maintenance', notes: 'MAINTAINING HAUL ROADS (10h)' },
  { src: 'FB18', site: 'EXT', type: 'diesel_refueling', notes: 'REFILLING DIESEL (5h)' },
  {
    src: 'WB004',
    site: 'EXT',
    type: 'water_bowser_gooseneck',
    loads: 3,
    notes: '3 GOOSENECK LOADS',
  },
  { src: 'WB004', site: 'EXT', type: 'dust_suppression', notes: 'DUST SUPPRESSION (5h)' },
  {
    src: 'WB006',
    site: 'EXT',
    type: 'water_bowser_gooseneck',
    loads: 0,
    notes: 'GOOSENECK LOAD (0h on service)',
  },
  {
    src: 'WB006',
    site: 'EXT',
    type: 'dust_suppression',
    notes: 'DUST SUPPRESSION (0h on service)',
  },
];

const BREAKDOWN_ROWS = [
  // BKF
  {
    src: 'DT79',
    site: 'BKF',
    mins: 720,
    reason: '12HRS PROPSHAFT AND PARKBRAKE DISC; 05HRS LEAKING HYDRAULIC OIL',
    sev: 'critical',
  },
  {
    src: 'DT91',
    site: 'BKF',
    mins: 720,
    reason: '12HRS MIDDLE AXLE FAILURE SEND TO BREDELL FOR REPAIRS',
    sev: 'critical',
  },
  { src: 'LDV167', site: 'BKF', mins: 720, reason: '12HRS VEHICLE AT TOYOTA', sev: 'high' },
  { src: 'EXC48', site: 'BKF', mins: 60, reason: '01HR WIPERS NOT WORKING', sev: 'medium' },
  // BREDELL
  {
    src: 'DT35',
    site: 'BREDELL',
    mins: 720,
    reason: 'REAR CRANK SEAL LEAKING (AT BREDELL)',
    sev: 'critical',
  },
  {
    src: 'LP01',
    site: 'BREDELL',
    mins: 720,
    reason: 'NO 220 VOLT GENERATOR NOT WORKING (AT BREDELL)',
    sev: 'medium',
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
  { src: 'RDT39', site: 'EXT', mins: 720, reason: '12HRS BIN LINING REPLACEMENT', sev: 'critical' },
  { src: 'BD34', site: 'EXT', mins: 93, reason: '01H33 BUSY FITTING NEW HOSE', sev: 'medium' },
  { src: 'FB18', site: 'EXT', mins: 60, reason: '01HR PTO NOT WORKING', sev: 'medium' },
  { src: 'EXC21', site: 'EXT', mins: 60, reason: '01HR TIP IS OUT', sev: 'medium' },
  { src: 'RDT37', site: 'EXT', mins: 540, reason: '09HRS LEAKING COOLANT', sev: 'high' },
  // PLANT
  {
    src: 'TLB04',
    site: 'PLANT',
    mins: 720,
    reason: '12HRS ENGINE BACK ON SITE TO BE FITTED',
    sev: 'critical',
  },
  {
    src: 'L22',
    site: 'PLANT',
    mins: 720,
    reason: '12HRS TRANSMISSION PROBLEM NO 3 GEAR',
    sev: 'critical',
  },
  { src: 'L35', site: 'PLANT', mins: 720, reason: '12HRS BROKEN TRANSMISSION', sev: 'critical' },
];

const DRILL_OPERATIONS_DATA = [
  {
    src: 'DR02',
    site: 'BKF',
    block: 'S1',
    open: 22535,
    close: 22543,
    op: 'BANELE',
    holes: 9,
    meters: 259.0,
    prodDelaysHrs: 2,
    prodDelaysMins: 0,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes:
      'Pre-split | Worked 8h | Delays: 02 hrs Refilling diesel and stop drilling due lightning',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR12',
    site: 'BKF',
    block: 'S1',
    open: 7431,
    close: 7438,
    op: 'ACHIEVE',
    holes: 4,
    meters: 116.4,
    prodDelaysHrs: 2,
    prodDelaysMins: 0,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes:
      'Pre-split | Worked 8h | Delays: 02 hrs Refilling diesel and stop drilling due lightning',
    valStatus: 'WARNING',
    valNotes: 'SMU diff 7h (7431-7438); Drilling EOS reported Worked 8h',
  },
  {
    src: 'DR07',
    site: 'EXT',
    block: null,
    open: 19534,
    close: 19534,
    op: null,
    holes: 0,
    meters: 0,
    prodDelaysHrs: 0,
    prodDelaysMins: 0,
    engDelaysHrs: 12,
    engDelaysMins: 0,
    notes: 'Breakdown: waiting for final drives from head office',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR08',
    site: 'EXT',
    block: null,
    open: 553,
    close: 553,
    op: null,
    holes: 0,
    meters: 0,
    prodDelaysHrs: 0,
    prodDelaysMins: 0,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'Standby (SMU 553-553, 0h)',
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
    if (!m) {
      throw new Error(`Unresolved machine: ${src} -> ${canon}`);
    }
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
    (s, g) => s + g.trucks.reduce((a, t) => a + t.loads * (t.perLoad ?? g.perLoad), 0),
    0
  );
  const totalTonnes = EXCAVATOR_GROUPS.filter((g) => g.unit === 'tonnes').reduce(
    (s, g) => s + g.trucks.reduce((a, t) => a + t.loads * (t.perLoad ?? g.perLoad), 0),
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
    operator_name: 'Shift B Control Room',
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
    approval_note: '12/12/2026 Night Shift B backlog verified and approved',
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
      notes: `Production Report 12/12/2026 Night Shift B (18:45-06:00). Source report ${SOURCE_REPORT_ID}.`,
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
    closed_at: '2026-12-13T06:00:00+02:00',
    notes: '12/12/2026 Night Shift B backlog verified and closed',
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
      const perLoad = t.perLoad ?? g.perLoad;
      await rest('POST', 'excavator_truck_tallies?on_conflict=haul_log_id,truck_id', {
        haul_log_id: haulId,
        truck_id: trk.id,
        truck_name: trk.name,
        load_count: t.loads,
        bcm_per_load: g.unit === 'bcm' ? perLoad : null,
        tonnes_per_load: g.unit === 'tonnes' ? perLoad : null,
        source_truck_code: t.src,
        source_report_id: SOURCE_REPORT_ID,
        measurement_unit: g.unit,
        is_calculated_per_load: true,
      });
    }
  }
  console.log(`5. excavator_haul_logs (${EXCAVATOR_GROUPS.length}) + tallies synced`);

  // 6. excavator_activity (grouped per excavator) + excavator_dumper_assignments (aggregated)
  const existingAct = await rest(
    'GET',
    `excavator_activity?activity_date=eq.${SHIFT_DATE}&shift_type=eq.${SHIFT_TYPE}&select=id,machine_id`
  );
  const actByExc = new Map(existingAct.map((r) => [r.machine_id, r]));

  const groupsByExc = new Map();
  for (const g of EXCAVATOR_GROUPS) {
    const exc = resolveMachine(g.src);
    if (!groupsByExc.has(exc.id)) groupsByExc.set(exc.id, { exc, groups: [] });
    groupsByExc.get(exc.id).groups.push(g);
  }

  for (const { exc, groups } of groupsByExc.values()) {
    const totalExcLoads = groups.reduce((s, g) => s + g.trucks.reduce((a, t) => a + t.loads, 0), 0);
    const coalTonnes = groups
      .filter((g) => g.actMaterial === 'Coal')
      .reduce(
        (s, g) => s + g.trucks.reduce((a, t) => a + t.loads * (t.perLoad ?? g.perLoad), 0),
        0
      );
    const hasCoal = groups.some((g) => g.actMaterial === 'Coal');
    const primary = groups[0];
    const notes = groups
      .map((g) => {
        const loads = g.trucks.reduce((a, t) => a + t.loads, 0);
        const totalVol = g.trucks.reduce((a, t) => a + t.loads * (t.perLoad ?? g.perLoad), 0);
        const vol = g.unit === 'tonnes' ? `${totalVol.toFixed(1)}t` : `${Math.round(totalVol)}m3`;
        return `${g.site} ${g.blockKey} ${g.material} ${loads} loads / ${vol}, ${g.hrs}h`;
      })
      .join('; ');

    const actPayload = {
      department_id: PRODUCTION_DEPT_ID,
      machine_id: exc.id,
      operator_id: resolveOperatorId(primary.op),
      activity_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      passes: 0,
      loads: totalExcLoads,
      material_type: hasCoal ? 'Coal' : primary.actMaterial,
      estimated_tonnes: hasCoal ? Number(coalTonnes.toFixed(2)) : null,
      site_id: SITES[primary.site],
      block_mined_id: BLOCKS[primary.blockKey] || null,
      daily_log_id: DAILY_LOG_ID,
      daily_log_date: SHIFT_DATE,
      notes,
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

    const aggregatedAssign = new Map();
    for (const g of groups) {
      for (const t of g.trucks) {
        const trk = resolveMachine(t.src);
        const perLoad = t.perLoad ?? g.perLoad;
        const key = `${trk.id}:${g.actMaterial}`;
        const prev = aggregatedAssign.get(key) || {
          dumper_machine_id: trk.id,
          material_type: g.actMaterial,
          total_loads: 0,
          total_bcm: 0,
        };
        prev.total_loads += t.loads;
        prev.total_bcm = Number((prev.total_bcm + t.loads * perLoad).toFixed(2));
        aggregatedAssign.set(key, prev);
      }
    }

    for (const [key, agg] of aggregatedAssign.entries()) {
      const payload = {
        excavator_activity_id: actId,
        dumper_machine_id: agg.dumper_machine_id,
        material_type: agg.material_type,
        total_loads: agg.total_loads,
        total_bcm: agg.total_bcm,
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
      operator_id: resolveOperatorId('ADRIAN'),
      activity_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      passes: 0,
      loads: 0,
      material_type: 'Sidecasting',
      site_id: SITES.BKF,
      daily_log_id: DAILY_LOG_ID,
      daily_log_date: SHIFT_DATE,
      notes: 'Sidecasting 7h (ADRIAN)',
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
      notes: 'Plant ROM Feed 10h (VUSI)',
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
      action_taken: `Logged from 12/12/2026 Night Shift B report (${b.site})`,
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
  } else {
    console.log('11. ⚠️ DB_URL not set; refresh materialized views manually.');
  }
}

main().catch((err) => {
  console.error('❌ Ingestion failed:', err.message || err);
  process.exit(1);
});
