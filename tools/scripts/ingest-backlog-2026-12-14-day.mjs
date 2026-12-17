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
 * Idempotent backlog ingestion for 2026-12-14 Day Shift (Shift A, 06:00-18:00)
 * Production Report (BKF + EXT + PLANT).
 *
 * Usage:
 *   node tools/scripts/ingest-backlog-2026-12-14-day.mjs          # dry-run
 *   node tools/scripts/ingest-backlog-2026-12-14-day.mjs --apply  # apply + refresh matviews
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
  'EX14-05': '9d110207-1a62-4f45-8786-3e7d585ea381',
};

const SHIFT_DATE = '2026-12-14';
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
  WBO4: 'WB-004',
  WB004: 'WB-004',
  WB06: 'WB-006',
  WB006: 'WB-006',
  CKN04: 'CKN-004',
  'CMH LPX05': 'CMH-LPX05',
  'CMH LPX105': 'CMH-LPX05',
  'CMH LPX012': 'CMH-LPX012',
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
  DT69: 'DT-69',
  DT77: 'DT-77',
  DT79: 'DT-79',
  DT87: 'DT-87',
  DT91: 'DT-91',
  DT35: 'DT-35',
  DT30: 'DT-30',
  DT61: 'DT-61',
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
  LDV53: 'LDV-53',
  LDV167: 'LDV-167',
  TLB12: 'TLB-12',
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

const SOURCE_REPORT_NARRATIVE = `14/12/2026 | 06:00-18:00 | DAY SHIFT / A
BKF: EXC39 4#UPPER 4ADTs (SS02-03-02) 102 tallied loads (119 reported) = 2,070.6t (9h, delay 1h safety campaign); EXC53 4#UPPER 4ADTs (SS02-03/02, BHEKI) 74 loads = 1,502.2t (4h, delays 2h service + 1h safety campaign); EXC48 IB 2RDT 1ADT (SS02-05-06, STANLEY) 10 loads = 252m3 (1h, delays 40m daily checks + 7h wipers); EXC48 2#UPPER 2RDTs 2ADTs (SS02-05/06) 12 loads = 385.7t (1h, delay 7h wipers). DR02/12 drilling pre-split (S01). NO ROLLOVER.
EXTENSION: EXC21 2#LOWER 3RDTs (EX11-04, DANIEL) 34 loads = 1,380.4t (5h); EXC21 HARD 3RDTs (EX, DANIEL) 6 loads = 168m3 (1h); EXC24 REHANDLE 3RDTs (EX11-04, BAFANA) 51 loads = 1,428m3 (5h); EXC24 HARD 3RDTs (BAFANA) 6 loads = 168m3 (1h).
ROLLOVER (OLD STOCKPILE): BD33 6h x 250 = 1,500; BD34 7h x 250 = 1,750; BD39 7h x 250 = 1,750 (Total 5,000 BCM).
PLANT: ADT12-15, ADT30, ADT42, ADT61, FEL17, FEL22, FEL31, FEL35, FEL36, FEL41, FEL48, FEL50, FEL58, FEL59, FEL60, FEL61, EXC12, CR006, TLB04, TLB12, GENSET006, GENSET007, LP01, LP08.
DRILLING END OF SHIFT (BRAKFONTEIN S01, PRE-SPLIT): DR02 (Mike, 22559-22565, 4 holes, 107.6m, 6h worked, 2h30m safety campaign); DR12 (Elias, 7454-7460, 3 holes, 88.1m, 6h worked, 2h30m safety campaign); DR07 waiting for final drives from head office.`;

const MACHINE_HOURS_DATA = [
  // BKF (26)
  { src: 'EXC22', site: 'BKF', op: 'EPHRAIM', start: 47729, end: 47736, hrs: 7, status: 'ACTIVE' },
  { src: 'EXC39', site: 'BKF', op: 'THANDO', start: 25825, end: 25832, hrs: 7, status: 'ACTIVE' },
  { src: 'EXC48', site: 'BKF', op: 'STANLEY', start: 16093, end: 16096, hrs: 3, status: 'ACTIVE' },
  {
    src: 'EXC53',
    site: 'BKF',
    op: 'NDLOVU',
    start: 51042,
    end: 51046,
    hrs: 4,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Production block listed BHEKI; machine hours listed NDLOVU',
  },
  { src: 'BD26', site: 'BKF', op: 'TSHAPELO', start: 29085, end: 29091, hrs: 6, status: 'ACTIVE' },
  { src: 'BD35', site: 'BKF', op: 'KGOMU', start: 19309, end: 19312, hrs: 3, status: 'ACTIVE' },
  { src: 'G24', site: 'BKF', op: null, start: 14012, end: 14012, hrs: 0, status: 'BREAKDOWN' },
  { src: 'RDT20', site: 'BKF', op: 'MABUZA', start: 21189, end: 21193, hrs: 4, status: 'ACTIVE' },
  { src: 'RDT34', site: 'BKF', op: 'CHIYA', start: 25155, end: 25157, hrs: 2, status: 'ACTIVE' },
  { src: 'ADT34', site: 'BKF', op: 'ARRON', start: 38953, end: 38961, hrs: 8, status: 'ACTIVE' },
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
    op: 'THEMBI',
    start: 36199,
    end: 36207,
    hrs: 8,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 100h typo 36199-36107 -> 36199-36207 (8h)',
  },
  { src: 'ADT69', site: 'BKF', op: null, start: 38786, end: 38786, hrs: 0, status: 'BREAKDOWN' },
  { src: 'ADT73', site: 'BKF', op: 'NOMSA', start: 31728, end: 31733, hrs: 5, status: 'ACTIVE' },
  { src: 'ADT77', site: 'BKF', op: 'NICO', start: 34765, end: 34770, hrs: 5, status: 'ACTIVE' },
  {
    src: 'ADT79',
    site: 'BKF',
    op: 'THANDEKA',
    start: 29621,
    end: 29624,
    hrs: 3,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 100h typo 29621-29524 -> 29621-29624 (3h)',
  },
  { src: 'ADT80', site: 'BKF', op: 'LINDIWE', start: 32208, end: 32214, hrs: 6, status: 'ACTIVE' },
  { src: 'ADT87', site: 'BKF', op: 'LINDWE', start: 31633, end: 31637, hrs: 4, status: 'ACTIVE' },
  { src: 'ADT91', site: 'BKF', op: null, start: 27797, end: 27797, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'DT102',
    site: 'BKF',
    op: 'THANDEKA',
    start: 17028,
    end: 17032,
    hrs: 4,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 1000h typo 16028-16032 -> 17028-17032 (prior close 17028)',
  },
  { src: 'DT103', site: 'BKF', op: 'MAHLANGU', start: 15774, end: 15779, hrs: 5, status: 'ACTIVE' },
  { src: 'CKN04', site: 'BKF', op: null, start: 1327, end: 1327, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'DR02',
    site: 'BKF',
    op: 'MIKE',
    start: 22559,
    end: 22565,
    hrs: 6,
    status: 'ACTIVE',
    blockDrilled: 'S01',
    holesDrilled: 4,
    metersDrilled: 107.6,
  },
  {
    src: 'DR12',
    site: 'BKF',
    op: 'ELIAS',
    start: 7454,
    end: 7460,
    hrs: 6,
    status: 'ACTIVE',
    blockDrilled: 'S01',
    holesDrilled: 3,
    metersDrilled: 88.1,
  },
  {
    src: 'WB10',
    site: 'BKF',
    op: 'THULI',
    start: 30717,
    end: 30720,
    hrs: 3,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 100h typo 30617-30620 -> 30717-30720 (prior close 30717)',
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
    start: 7867.0,
    end: 7867.0,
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

  // EXT (26)
  { src: 'EXC21', site: 'EXT', op: 'DANIEL', start: 52862, end: 52870, hrs: 8, status: 'ACTIVE' },
  { src: 'EXC24', site: 'EXT', op: 'BAFANA', start: 43299, end: 43307, hrs: 8, status: 'ACTIVE' },
  { src: 'BD29', site: 'EXT', op: null, start: 34211, end: 34211, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'BD33',
    site: 'EXT',
    op: 'BONGINKOSI',
    start: 17348,
    end: 17354,
    hrs: 6,
    status: 'ACTIVE',
  },
  { src: 'BD34', site: 'EXT', op: 'BUTI', start: 35140, end: 35147, hrs: 7, status: 'ACTIVE' },
  { src: 'BD39', site: 'EXT', op: 'HAPPY', start: 25634, end: 25641, hrs: 7, status: 'ACTIVE' },
  { src: 'BD43', site: 'EXT', op: 'ANDRE', start: 15287, end: 15294, hrs: 7, status: 'ACTIVE' },
  { src: 'RDT17', site: 'EXT', op: 'PHUMLA', start: 22644, end: 22651, hrs: 7, status: 'ACTIVE' },
  { src: 'RDT25', site: 'EXT', op: 'JUSTICE', start: 15414, end: 15418, hrs: 4, status: 'ACTIVE' },
  { src: 'RDT26', site: 'EXT', op: 'ALFRED', start: 15650, end: 15654, hrs: 4, status: 'ACTIVE' },
  { src: 'RDT35', site: 'EXT', op: 'NHLANHLA', start: 25501, end: 25507, hrs: 6, status: 'ACTIVE' },
  { src: 'RDT36', site: 'EXT', op: 'WONDER', start: 25735, end: 25740, hrs: 5, status: 'ACTIVE' },
  { src: 'RDT37', site: 'EXT', op: 'LUCAS', start: 24536, end: 24539, hrs: 3, status: 'ACTIVE' },
  { src: 'RDT39', site: 'EXT', op: null, start: 24953, end: 24953, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'G25',
    site: 'EXT',
    op: 'MLUNGISI',
    start: 6243,
    end: 6249,
    hrs: 6,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 100h typo 06243-06149 -> 6243-6249 (6h)',
  },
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
  { src: 'FB18', site: 'EXT', op: 'BELIEVE', start: 36102, end: 36106, hrs: 4, status: 'ACTIVE' },
  { src: 'FB25', site: 'EXT', op: 'SIPHO', start: 396, end: 398, hrs: 2, status: 'ACTIVE' },
  { src: 'WB004', site: 'EXT', op: 'MELUSI', start: 29967, end: 29968, hrs: 1, status: 'ACTIVE' },
  { src: 'WB006', site: 'EXT', op: 'JOEWY', start: 43969, end: 43971, hrs: 2, status: 'ACTIVE' },
  { src: 'CPC LP05', site: 'EXT', op: null, start: 5362, end: 5362, hrs: 0, status: 'STANDBY' },
  { src: 'LPX59', site: 'EXT', op: null, start: 2551, end: 2551, hrs: 0, status: 'STANDBY' },
  { src: 'LPX107', site: 'EXT', op: null, start: 17299, end: 17299, hrs: 0, status: 'STANDBY' },
  { src: 'LPX105', site: 'EXT', op: null, start: 6488, end: 6488, hrs: 0, status: 'STANDBY' },
  { src: 'LPX144', site: 'EXT', op: null, start: 7892, end: 7892, hrs: 0, status: 'STANDBY' },

  // PLANT (27)
  {
    src: 'ADT12',
    site: 'PLANT',
    op: null,
    start: 40619,
    end: 40619,
    hrs: 0,
    status: 'STANDBY',
    valStatus: 'WARNING',
    valNotes: 'Corrected 200h typo 40419-40419 -> 40619-40619 (prior close 40619)',
  },
  { src: 'ADT13', site: 'PLANT', op: null, start: 41665, end: 41665, hrs: 0, status: 'STANDBY' },
  {
    src: 'ADT14',
    site: 'PLANT',
    op: null,
    start: 29777,
    end: 29777,
    hrs: 0,
    status: 'STANDBY',
    valStatus: 'WARNING',
    valNotes: 'Corrected 100h typo 29777-29677 -> 29777-29777 (STANDBY)',
  },
  { src: 'ADT15', site: 'PLANT', op: 'MARIA', start: 44450, end: 44454, hrs: 4, status: 'ACTIVE' },
  { src: 'ADT30', site: 'PLANT', op: 'ASANDA', start: 40564, end: 40567, hrs: 3, status: 'ACTIVE' },
  {
    src: 'ADT42',
    site: 'PLANT',
    op: 'THANDEKA',
    start: 46949,
    end: 46952,
    hrs: 3,
    status: 'ACTIVE',
  },
  {
    src: 'ADT61',
    site: 'PLANT',
    op: 'THANDAZO',
    start: 50838,
    end: 50842,
    hrs: 4,
    status: 'ACTIVE',
  },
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
  { src: 'FEL22', site: 'PLANT', op: null, start: 44773, end: 44773, hrs: 0, status: 'STANDBY' },
  {
    src: 'FEL31',
    site: 'PLANT',
    op: 'SBUSISO',
    start: 33858,
    end: 33863,
    hrs: 5,
    status: 'ACTIVE',
  },
  { src: 'FEL35', site: 'PLANT', op: null, start: 23038, end: 23038, hrs: 0, status: 'BREAKDOWN' },
  { src: 'FEL36', site: 'PLANT', op: 'LUCAS', start: 23024, end: 23030, hrs: 6, status: 'ACTIVE' },
  {
    src: 'FEL41',
    site: 'PLANT',
    op: 'OUPA',
    start: 16160,
    end: 16166,
    hrs: 6,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 100h typo 16060-16066 -> 16160-16166 (prior close 16158)',
  },
  {
    src: 'FEL48',
    site: 'PLANT',
    op: 'STHEMBISO',
    start: 23258,
    end: 23265,
    hrs: 7,
    status: 'ACTIVE',
  },
  {
    src: 'FEL50',
    site: 'PLANT',
    op: 'SBUSISO',
    start: 8571,
    end: 8579,
    hrs: 9,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Source reported (9h) vs SMU diff 8h (8571-8579)',
  },
  {
    src: 'FEL58',
    site: 'PLANT',
    op: 'THEMBINKOS',
    start: 2792,
    end: 2801,
    hrs: 9,
    status: 'ACTIVE',
  },
  { src: 'FEL59', site: 'PLANT', op: 'SBUSISO', start: 1870, end: 1876, hrs: 6, status: 'ACTIVE' },
  { src: 'FEL60', site: 'PLANT', op: 'BIGBOY', start: 167, end: 173, hrs: 6, status: 'ACTIVE' },
  {
    src: 'FEL61',
    site: 'PLANT',
    op: 'THEMBINKOS',
    start: 76,
    end: 83,
    hrs: 7,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected FEL59 copy-paste typo 01874-01881 -> 76-83 (7h; prior close 76)',
  },
  {
    src: 'EXC12',
    site: 'PLANT',
    op: 'MAHLANGU',
    start: 44500,
    end: 44508,
    hrs: 8,
    status: 'ACTIVE',
  },
  { src: 'CR006', site: 'PLANT', op: null, start: 7393, end: 7393, hrs: 0, status: 'STANDBY' },
  { src: 'TLB04', site: 'PLANT', op: null, start: 21131, end: 21131, hrs: 0, status: 'BREAKDOWN' },
  { src: 'TLB12', site: 'PLANT', op: null, start: 253, end: 253, hrs: 0, status: 'STANDBY' },
  { src: 'GENSET006', site: 'PLANT', op: null, start: 604, end: 604, hrs: 0, status: 'STANDBY' },
  { src: 'GENSET007', site: 'PLANT', op: null, start: 631, end: 631, hrs: 0, status: 'STANDBY' },
  { src: 'LP01', site: 'PLANT', op: null, start: 7705.3, end: 7705.3, hrs: 0, status: 'STANDBY' },
  { src: 'LP08', site: 'PLANT', op: null, start: 12778.1, end: 12778.1, hrs: 0, status: 'STANDBY' },
];

const EXCAVATOR_GROUPS = [
  {
    src: 'EXC39',
    site: 'BKF',
    block: 'SS02-03/02',
    blockKey: 'SS02-03/02',
    material: '4# Upper',
    actMaterial: 'Coal',
    op: 'THANDO',
    hrs: 9,
    unit: 'tonnes',
    perLoad: 20.3,
    delaysText: 'SAFETY CAMPAIGN 1HR (Note: source reported 119 loads/2415.7t vs 102 tallied)',
    trucks: [
      { src: 'ADT46', loads: 24 },
      { src: 'ADT73', loads: 28 },
      { src: 'ADT87', loads: 22 },
      { src: 'DT103', loads: 28 },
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
    hrs: 4,
    unit: 'tonnes',
    perLoad: 20.3,
    delaysText: 'EXC WAS DOING SERVICE 2HRS; SAFETY CAMPAIGN 1HR',
    trucks: [
      { src: 'ADT34', loads: 22 },
      { src: 'ADT79', loads: 18 },
      { src: 'ADT80', loads: 19 },
      { src: 'DT102', loads: 15 },
    ],
  },
  {
    src: 'EXC48',
    site: 'BKF',
    block: 'SS02-05/06 (IB)',
    blockKey: 'SS02-05/06',
    material: 'IB',
    actMaterial: 'Waste',
    op: 'STANLEY',
    hrs: 1,
    unit: 'bcm',
    perLoad: 28.0,
    delaysText: 'MECHANIC WAS DOING DAILY CHECKS 40MINS; ELECTRICIAN WAS BUSY FIXING WIPERS 7HRS',
    trucks: [
      { src: 'RDT20', loads: 4, perLoad: 28.0 },
      { src: 'RDT34', loads: 4, perLoad: 28.0 },
      { src: 'ADT77', loads: 2, perLoad: 14.0 },
    ],
  },
  {
    src: 'EXC48',
    site: 'BKF',
    block: 'SS02-05/06 (2#UPPER)',
    blockKey: 'SS02-05/06',
    material: '2# Upper',
    actMaterial: 'Coal',
    op: 'STANLEY',
    hrs: 1,
    unit: 'tonnes',
    perLoad: 40.6,
    delaysText: 'ELECTRICIAN WAS FIXING WIPERS 7HRS',
    trucks: [
      { src: 'RDT20', loads: 4, perLoad: 40.6 },
      { src: 'RDT34', loads: 3, perLoad: 40.6 },
      { src: 'ADT77', loads: 2, perLoad: 20.3 },
      { src: 'ADT79', loads: 3, perLoad: 20.3 },
    ],
  },
  {
    src: 'EXC21',
    site: 'EXT',
    block: 'EX11-04 (2#LOWER)',
    blockKey: 'EX11-04',
    material: '2# Lower',
    actMaterial: 'Coal',
    op: 'DANIEL',
    hrs: 5,
    unit: 'tonnes',
    perLoad: 40.6,
    delaysText:
      'MECHANIC DAILY CHECKS & GREASING 40MINS; DIESEL 11MINS; 1HR SAFETY CAMPAIGN; 30MINS BLASTING',
    trucks: [
      { src: 'RDT17', loads: 14 },
      { src: 'RDT36', loads: 12 },
      { src: 'RDT37', loads: 8 },
    ],
  },
  {
    src: 'EXC21',
    site: 'EXT',
    block: 'EX (HARD)',
    blockKey: 'EX',
    material: 'Hard',
    actMaterial: 'Waste',
    op: 'DANIEL',
    hrs: 1,
    unit: 'bcm',
    perLoad: 28.0,
    delaysText: 'TRAMMING TO HARD BLOCK AFTER BLAST; PREPARING LOADING AREA 2HRS',
    trucks: [
      { src: 'RDT17', loads: 2 },
      { src: 'RDT36', loads: 2 },
      { src: 'RDT37', loads: 2 },
    ],
  },
  {
    src: 'EXC24',
    site: 'EXT',
    block: 'EX11-04 (REHANDLE)',
    blockKey: 'EX11-04',
    material: 'Rehandle',
    actMaterial: 'Waste',
    op: 'BAFANA',
    hrs: 5,
    unit: 'bcm',
    perLoad: 28.0,
    delaysText:
      'TRAMMING FROM COAL TO EX11-05 40MINS; MECHANIC DAILY CHECKS & GREASING 38MINS; BLASTING 30MINS; 1HR SAFETY CAMPAIGN',
    trucks: [
      { src: 'RDT25', loads: 13 },
      { src: 'RDT26', loads: 21 },
      { src: 'RDT35', loads: 17 },
    ],
  },
  {
    src: 'EXC24',
    site: 'EXT',
    block: 'EX (HARD)',
    blockKey: 'EX',
    material: 'Hard',
    actMaterial: 'Waste',
    op: 'BAFANA',
    hrs: 1,
    unit: 'bcm',
    perLoad: 28.0,
    delaysText: 'TRAMMING TO HARD BLOCK AFTER BLAST; DOING SAFETY BERM 2HRS',
    trucks: [
      { src: 'RDT25', loads: 2 },
      { src: 'RDT26', loads: 2 },
      { src: 'RDT35', loads: 2 },
    ],
  },
];

const ROLLOVER_ROWS = [
  {
    src: 'BD33',
    site: 'EXT',
    op: 'BONGINKOSI',
    start: 17348,
    end: 17354,
    hrs: 6,
    factor: 250,
    bcm: 1500,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD34',
    site: 'EXT',
    op: 'BUTI',
    start: 35140,
    end: 35147,
    hrs: 7,
    factor: 250,
    bcm: 1750,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD39',
    site: 'EXT',
    op: 'HAPPY',
    start: 25634,
    end: 25641,
    hrs: 7,
    factor: 250,
    bcm: 1750,
    note: 'Old stockpile rollover',
  },
];

const ANCILLARY_ROWS = [
  { src: 'BD26', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING DUMPING AREA (6h)' },
  { src: 'BD35', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING DUMPING AREA (3h)' },
  {
    src: 'G24',
    site: 'BKF',
    type: 'haul_road_maintenance',
    notes: 'MAINTAINING HAUL ROADS (BREAKDOWN)',
  },
  {
    src: 'WB10',
    site: 'BKF',
    type: 'water_bowser_gooseneck',
    loads: 4,
    notes: '4 GOOSENECK LOADS',
  },
  { src: 'WB10', site: 'BKF', type: 'dust_suppression', notes: 'DUST SUPPRESSION (3h)' },
  {
    src: 'DR02',
    site: 'BKF',
    type: 'drilling_presplit',
    notes: 'DRILLING PRE-SPLIT (BLOCK S01)',
  },
  {
    src: 'DR12',
    site: 'BKF',
    type: 'drilling_presplit',
    notes: 'DRILLING PRE-SPLIT (BLOCK S01)',
  },
  {
    src: 'G25',
    site: 'EXT',
    type: 'haul_road_maintenance',
    notes: 'MAINTAINING HAUL ROADS AND RAMPS EXT (6h)',
  },
  {
    src: 'FB18',
    site: 'EXT',
    type: 'diesel_refueling',
    notes: 'REFILLING DIESEL EXT-PLANT&BKF (4h)',
  },
  {
    src: 'FB25',
    site: 'EXT',
    type: 'diesel_refueling',
    notes: 'REFILLING DIESEL EXT-PLANT&BKF (2h)',
  },
  {
    src: 'WBO4',
    site: 'EXT',
    type: 'water_bowser_gooseneck',
    loads: 1,
    notes: '1 HAUL ROADS LOADS GOOSENECK',
  },
  { src: 'WB004', site: 'EXT', type: 'dust_suppression', notes: 'SUPPRESSION DUST EXT-PLANT (1h)' },
  {
    src: 'WB06',
    site: 'EXT',
    type: 'water_bowser_gooseneck',
    loads: 1,
    notes: '1 HAUL ROADS LOADS GOOSENECK',
  },
  { src: 'WB006', site: 'EXT', type: 'dust_suppression', notes: 'SUPPRESSION DUST EXT-PLANT (2h)' },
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
  { src: 'DT69', site: 'BKF', mins: 162, reason: '2HRS 42MINS OIL LEAK', sev: 'high' },
  { src: 'DT77', site: 'BKF', mins: 60, reason: '1HR NEEDS A RADIO', sev: 'low' },
  {
    src: 'GR24',
    site: 'BKF',
    mins: 720,
    reason: '12HRS POSSIBLE MISSFIRE ON ENGINE TO BE CHECKED (BARLOWS WARRANTY)',
    sev: 'critical',
  },
  { src: 'DR12', site: 'BKF', mins: 135, reason: '2HRS 15MINS DRILL BIT WORN OUT', sev: 'medium' },
  { src: 'DT103', site: 'BKF', mins: 10, reason: '10MINS STEP FIXED', sev: 'low' },
  { src: 'EXC53', site: 'BKF', mins: 120, reason: '2HRS SERVICE', sev: 'medium' },
  { src: 'DT87', site: 'BKF', mins: 180, reason: '3HRS LEAKING OIL', sev: 'high' },
  // BREDELL
  {
    src: 'LP1',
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
  {
    src: 'RDT37',
    site: 'EXT',
    mins: 150,
    reason: '2HRS 30MINS WATER FITTING',
    sev: 'medium',
  },
  {
    src: 'RDT39',
    site: 'EXT',
    mins: 720,
    reason: '12HRS STARTERS AND ROCK INJECTOR',
    sev: 'critical',
  },
  { src: 'BD34', site: 'EXT', mins: 45, reason: '45MINS HIGH ENGINE TEMPERATURE', sev: 'high' },
  {
    src: 'FB18',
    site: 'EXT',
    mins: 345,
    reason: '5HRS 45MINS BRAKE PIPE (GONE TO H.O FOR REPAIRS)',
    sev: 'high',
  },
  { src: 'BD29', site: 'EXT', mins: 720, reason: '12HRS PUSH ARM BOLTS ON ORDER', sev: 'critical' },
  {
    src: 'BD33',
    site: 'EXT',
    mins: 90,
    reason: '1HR 30MINS STABILIZER LINK BUSY TO STRIP AND SEND TO REPAIR WELD ON BOTH SIDES',
    sev: 'high',
  },
  // PLANT
  {
    src: 'TLB04',
    site: 'PLANT',
    mins: 720,
    reason: '12HRS ENGINE BACK ON SITE TO BE FITTED',
    sev: 'critical',
  },
  { src: 'L35', site: 'PLANT', mins: 720, reason: '12HRS BROKEN TRANSMISSION', sev: 'critical' },
  {
    src: 'L22',
    site: 'PLANT',
    mins: 600,
    reason: '10HRS TRANSMISSION PROBLEM NO3 GEAR',
    sev: 'critical',
  },
  { src: 'EXC12', site: 'PLANT', mins: 300, reason: '5HRS SERVICE', sev: 'medium' },
];

const DRILL_OPERATIONS_DATA = [
  {
    src: 'DR02',
    site: 'BKF',
    block: 'S01',
    open: 22559,
    close: 22565,
    op: 'MIKE',
    holes: 4,
    meters: 107.6,
    prodDelaysHrs: 2,
    prodDelaysMins: 30,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'Pre-split | Worked 6h | Delays: 2h30m safety campaign',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR12',
    site: 'BKF',
    block: 'S01',
    open: 7454,
    close: 7460,
    op: 'ELIAS',
    holes: 3,
    meters: 88.1,
    prodDelaysHrs: 2,
    prodDelaysMins: 30,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'Pre-split | Worked 6h | Delays: 2h30m safety campaign',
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
    approval_note: '14/12/2026 Day Shift A backlog verified and approved',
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
      notes: `Production Report 14/12/2026 Day Shift A (06:00-18:00). Source report ${SOURCE_REPORT_ID}.`,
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
    closed_at: `${SHIFT_DATE}T18:00:00+02:00`,
    notes: '14/12/2026 Day Shift A backlog verified and closed',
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
      operator_id: resolveOperatorId('EPHRAIM'),
      activity_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      passes: 0,
      loads: 0,
      material_type: 'Sidecasting',
      site_id: SITES.BKF,
      daily_log_id: DAILY_LOG_ID,
      daily_log_date: SHIFT_DATE,
      notes: 'Sidecasting 7h (EPHRAIM)',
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
      notes: 'Plant ROM Feed 8h (MAHLANGU)',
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
  console.log(`7. dozer_rollover_logs (3) + dozer_rolls (3) synced (${totalRolloverBcm} BCM)`);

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
      action_taken: `Logged from 14/12/2026 Day Shift A report (${b.site})`,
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
