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
 * Idempotent backlog ingestion for 2026-12-16 Night Shift (Shift A, 18:00-06:00)
 * Production Report (BKF + EXT + PLANT) + Drilling End-of-Shift Report.
 *
 * Usage:
 *   node tools/scripts/ingest-backlog-2026-12-16-night.mjs          # dry-run
 *   node tools/scripts/ingest-backlog-2026-12-16-night.mjs --apply  # apply + refresh matviews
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

const SHIFT_DATE = '2026-12-16';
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
  DB29: 'BD-29',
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
  DT12: 'DT-12',
  DT13: 'DT-13',
  DT15: 'DT-15',
  DT34: 'DT-34',
  DT42: 'DT-42',
  DT46: 'DT-46',
  DT69: 'DT-69',
  DT73: 'DT-73',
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
  LDV28: 'LDV-28',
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

const SOURCE_REPORT_NARRATIVE = `16/12/2026 | 18:00-06:00 | NIGHT SHIFT / A
BKF: EXC53 4# Upper (42 loads, 852.6t, 2h); EXC39 4# Upper (149 loads, 3024.7t, 8h); EXC48 2# Upper (6 loads, 243.6t, 2h), Dyke (6 loads, 168 m3, 1h), RH (71 loads, 1736 m3, 6h).
EXT: EXC21 Hard EX13-04 (61 loads, 1708 m3, 9h); EXC22 Hard EX13-04 (63 loads, 1764 m3, 9h); EXC24 Hard EX13-04 (90 loads, 2520 m3, 11h).
Rollover: BD29 750 BCM, BD33 2250 BCM, BD39 2750 BCM (5750 BCM total).
Drilling: DR02 10 holes / 295.6m (10h), DR12 10 holes / 297.7m (10h EOS / 9h SMU / 6h MH), DR07 breakdown, DR08 standby.`;

const MACHINE_HOURS_DATA = [
  // BKF (27)
  {
    src: 'EXC39',
    site: 'BKF',
    op: 'THABO',
    start: 25873,
    end: 25881,
    hrs: 8,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Prod block listed BHEKI; machine hours listed THABO',
  },
  {
    src: 'EXC48',
    site: 'BKF',
    op: 'STANLEY',
    start: 16134,
    end: 16143,
    hrs: 9,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 100h typo 16234-16243 -> 16134-16143',
  },
  {
    src: 'EXC53',
    site: 'BKF',
    op: 'NDLOVU',
    start: 51085,
    end: 51087,
    hrs: 2,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 100h typo 51185-51187 -> 51085-51087',
  },
  { src: 'BD26', site: 'BKF', op: 'THAPELO', start: 29120, end: 29129, hrs: 9, status: 'ACTIVE' },
  { src: 'BD35', site: 'BKF', op: 'KGOMU', start: 19339, end: 19345, hrs: 6, status: 'ACTIVE' },
  { src: 'G24', site: 'BKF', op: null, start: 14012, end: 14012, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'RDT20',
    site: 'BKF',
    op: 'MABUZA',
    start: 21230,
    end: 21239,
    hrs: 9,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 1000h typo 22230-22239 -> 21230-21239',
  },
  {
    src: 'RDT34',
    site: 'BKF',
    op: 'CHIYA',
    start: 25195,
    end: 25205,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 100h typo 25195-25105 -> 25195-25205',
  },
  {
    src: 'ADT34',
    site: 'BKF',
    op: 'ARRON',
    start: 38982,
    end: 38990,
    hrs: 9,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Reported 9h vs SMU diff 8h',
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
  { src: 'ADT46', site: 'BKF', op: 'THEMBI', start: 36256, end: 36265, hrs: 9, status: 'ACTIVE' },
  {
    src: 'ADT69',
    site: 'BKF',
    op: null,
    start: 38830,
    end: 38832,
    hrs: 2,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Labeled STANDBY despite 2h SMU diff and 4 loads on EXC53',
  },
  { src: 'ADT73', site: 'BKF', op: 'MARIA', start: 31772, end: 31779, hrs: 7, status: 'ACTIVE' },
  { src: 'ADT77', site: 'BKF', op: 'VUSI', start: 34808, end: 34815, hrs: 7, status: 'ACTIVE' },
  { src: 'ADT79', site: 'BKF', op: 'THANDEKA', start: 29663, end: 29669, hrs: 6, status: 'ACTIVE' },
  {
    src: 'ADT80',
    site: 'BKF',
    op: 'MOFOKENG',
    start: 32252,
    end: 32262,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 100h typo 32352-32362 -> 32252-32262',
  },
  {
    src: 'ADT87',
    site: 'BKF',
    op: 'MAKHUNONGI',
    start: 31660,
    end: 31667,
    hrs: 7,
    status: 'ACTIVE',
  },
  { src: 'ADT91', site: 'BKF', op: null, start: 27797, end: 27797, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'DT102',
    site: 'BKF',
    op: 'THANDEKA',
    start: 17062,
    end: 17071,
    hrs: 9,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 1000h typo 16062-16071 -> 17062-17071',
  },
  { src: 'DT103', site: 'BKF', op: 'MAHLANGU', start: 15819, end: 15827, hrs: 8, status: 'ACTIVE' },
  { src: 'CKN04', site: 'BKF', op: null, start: 1327, end: 1327, hrs: 0, status: 'STANDBY' },
  {
    src: 'DR02',
    site: 'BKF',
    op: 'MIKE',
    start: 22594,
    end: 22604,
    hrs: 10,
    status: 'ACTIVE',
    blockDrilled: 'S01',
    holesDrilled: 10,
    metersDrilled: 295.6,
  },
  {
    src: 'DR12',
    site: 'BKF',
    op: 'ELIAS',
    start: 7487,
    end: 7496,
    hrs: 9,
    status: 'ACTIVE',
    blockDrilled: 'S01',
    holesDrilled: 10,
    metersDrilled: 297.7,
    valStatus: 'WARNING',
    valNotes: 'SMU diff 9h vs machine hours (6) and Drilling EOS 10h',
  },
  {
    src: 'WB10',
    site: 'BKF',
    op: 'THULI',
    start: 30746,
    end: 30750,
    hrs: 4,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 100h typo 30646-30650 -> 30746-30750',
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
    start: 7930.3,
    end: 7930.3,
    hrs: 0,
    status: 'STANDBY',
    valStatus: 'WARNING',
    valNotes: 'Report listed 7930.3-7930.2',
  },
  {
    src: 'CMH LPX278',
    site: 'BKF',
    op: null,
    start: 6900.3,
    end: 6900.3,
    hrs: 0,
    status: 'STANDBY',
  },

  // EXT (27)
  { src: 'EXC21', site: 'EXT', op: 'DANIEL', start: 52907, end: 52916, hrs: 9, status: 'ACTIVE' },
  { src: 'EXC24', site: 'EXT', op: 'BAFANA', start: 43341, end: 43352, hrs: 11, status: 'ACTIVE' },
  { src: 'EXC22', site: 'EXT', op: 'JOSIA', start: 47771, end: 47780, hrs: 9, status: 'ACTIVE' },
  {
    src: 'BD29',
    site: 'EXT',
    op: 'BONGINKOSI',
    start: 34248,
    end: 34251,
    hrs: 3,
    status: 'ACTIVE',
  },
  { src: 'BD33', site: 'EXT', op: 'GIVEN', start: 17355, end: 17364, hrs: 9, status: 'ACTIVE' },
  { src: 'BD34', site: 'EXT', op: null, start: 35156, end: 35156, hrs: 0, status: 'BREAKDOWN' },
  { src: 'BD39', site: 'EXT', op: 'HAPPY', start: 25650, end: 25661, hrs: 11, status: 'ACTIVE' },
  { src: 'BD43', site: 'EXT', op: 'ANDRE', start: 15331, end: 15341, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT17', site: 'EXT', op: 'PHUMLA', start: 22690, end: 22699, hrs: 9, status: 'ACTIVE' },
  { src: 'RDT25', site: 'EXT', op: 'JUSTICE', start: 15452, end: 15462, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT26', site: 'EXT', op: 'ALFRED', start: 15690, end: 15699, hrs: 9, status: 'ACTIVE' },
  {
    src: 'RDT35',
    site: 'EXT',
    op: 'LINDIWE',
    start: 25545,
    end: 25554,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Reported 10h vs SMU diff 9h',
  },
  {
    src: 'RDT36',
    site: 'EXT',
    op: 'NHLANHLA',
    start: 25772,
    end: 25782,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'RDT37', site: 'EXT', op: 'LUCAS', start: 24573, end: 24582, hrs: 9, status: 'ACTIVE' },
  {
    src: 'RDT39',
    site: 'EXT',
    op: 'STHEMBISO',
    start: 24992,
    end: 25002,
    hrs: 10,
    status: 'ACTIVE',
  },
  {
    src: 'G25',
    site: 'EXT',
    op: 'MLUNGISI',
    start: 6280,
    end: 6287,
    hrs: 7,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 100h typo 06280-06187 -> 6280-6287',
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
  { src: 'FB18', site: 'EXT', op: 'BELIEVE', start: 36107, end: 36110, hrs: 3, status: 'ACTIVE' },
  { src: 'FB25', site: 'EXT', op: 'SIPHO', start: 426, end: 427, hrs: 1, status: 'ACTIVE' },
  { src: 'WB004', site: 'EXT', op: 'MELUSI', start: 29985, end: 29986, hrs: 1, status: 'ACTIVE' },
  { src: 'WB006', site: 'EXT', op: 'JOEWY', start: 43991, end: 43993, hrs: 2, status: 'ACTIVE' },
  { src: 'CPC LP05', site: 'EXT', op: null, start: 5362, end: 5362, hrs: 0, status: 'STANDBY' },
  { src: 'LPX59', site: 'EXT', op: null, start: 2572.5, end: 2582.0, hrs: 9.5, status: 'ACTIVE' },
  { src: 'LPX107', site: 'EXT', op: null, start: 17299, end: 17299, hrs: 0, status: 'STANDBY' },
  { src: 'LPX105', site: 'EXT', op: null, start: 6488, end: 6488, hrs: 0, status: 'STANDBY' },
  { src: 'LPX144', site: 'EXT', op: null, start: 7892, end: 7892, hrs: 0, status: 'STANDBY' },

  // PLANT (27)
  {
    src: 'ADT12',
    site: 'PLANT',
    op: 'MAZOLA',
    start: 40628,
    end: 40631,
    hrs: 3,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 200h typo 40428-40431 -> 40628-40631',
  },
  { src: 'ADT13', site: 'PLANT', op: null, start: 41677, end: 41677, hrs: 0, status: 'STANDBY' },
  { src: 'ADT14', site: 'PLANT', op: null, start: 29777, end: 29777, hrs: 0, status: 'STANDBY' },
  { src: 'ADT15', site: 'PLANT', op: 'MARIA', start: 44490, end: 44498, hrs: 8, status: 'ACTIVE' },
  { src: 'ADT30', site: 'PLANT', op: 'ASANDA', start: 40600, end: 40603, hrs: 3, status: 'ACTIVE' },
  {
    src: 'ADT42',
    site: 'PLANT',
    op: 'THANDEKA',
    start: 46986,
    end: 46992,
    hrs: 6,
    status: 'ACTIVE',
  },
  {
    src: 'ADT61',
    site: 'PLANT',
    op: 'THANDAZO',
    start: 50873,
    end: 50875,
    hrs: 2,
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
  { src: 'FEL22', site: 'PLANT', op: 'SESI', start: 44787, end: 44791, hrs: 4, status: 'ACTIVE' },
  {
    src: 'FEL31',
    site: 'PLANT',
    op: 'SBUSISO',
    start: 33903,
    end: 33910,
    hrs: 7,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 20000h typo 53903-53910 -> 33903-33910',
  },
  { src: 'FEL35', site: 'PLANT', op: null, start: 23038, end: 23038, hrs: 0, status: 'STANDBY' },
  { src: 'FEL36', site: 'PLANT', op: 'LUCAS', start: 23064, end: 23069, hrs: 5, status: 'ACTIVE' },
  { src: 'FEL41', site: 'PLANT', op: 'OUPA', start: 16209, end: 16218, hrs: 9, status: 'ACTIVE' },
  {
    src: 'FEL48',
    site: 'PLANT',
    op: 'STHEMBISO',
    start: 23301,
    end: 23310,
    hrs: 9,
    status: 'ACTIVE',
  },
  { src: 'FEL50', site: 'PLANT', op: 'SBUSISO', start: 8624, end: 8630, hrs: 6, status: 'ACTIVE' },
  {
    src: 'FEL58',
    site: 'PLANT',
    op: 'MANZINI',
    start: 2828,
    end: 2837,
    hrs: 7,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Reported 7h vs SMU diff 9h',
  },
  { src: 'FEL59', site: 'PLANT', op: 'SBUSISO', start: 1913, end: 1921, hrs: 8, status: 'ACTIVE' },
  { src: 'FEL60', site: 'PLANT', op: 'BIGBOY', start: 197, end: 203, hrs: 6, status: 'ACTIVE' },
  { src: 'FEL61', site: 'PLANT', op: 'SBUSISO', start: 110, end: 114, hrs: 4, status: 'ACTIVE' },
  {
    src: 'EXC12',
    site: 'PLANT',
    op: 'MAHLANGU',
    start: 44540,
    end: 44549,
    hrs: 9,
    status: 'ACTIVE',
  },
  { src: 'CR006', site: 'PLANT', op: 'THOBANI', start: 7421, end: 7429, hrs: 8, status: 'ACTIVE' },
  { src: 'TLB04', site: 'PLANT', op: null, start: 21131, end: 21131, hrs: 0, status: 'BREAKDOWN' },
  { src: 'TLB12', site: 'PLANT', op: null, start: 253, end: 253, hrs: 0, status: 'STANDBY' },
  { src: 'GENSET006', site: 'PLANT', op: null, start: 604, end: 604, hrs: 0, status: 'STANDBY' },
  { src: 'GENSET007', site: 'PLANT', op: null, start: 631, end: 631, hrs: 0, status: 'STANDBY' },
  { src: 'LP01', site: 'PLANT', op: null, start: 7705.3, end: 7705.3, hrs: 0, status: 'STANDBY' },
  { src: 'LP08', site: 'PLANT', op: null, start: 12778.1, end: 12778.1, hrs: 0, status: 'STANDBY' },
];

const EXCAVATOR_GROUPS = [
  {
    src: 'EXC53',
    site: 'BKF',
    block: 'SS02-03/02',
    blockKey: 'SS02-03/02',
    material: '4# Upper',
    actMaterial: 'Coal',
    op: 'NDLOVU',
    hrs: 2,
    unit: 'tonnes',
    perLoad: 20.3,
    delaysText: null,
    trucks: [
      { src: 'ADT34', loads: 10 },
      { src: 'ADT69', loads: 4 },
      { src: 'ADT73', loads: 10 },
      { src: 'ADT77', loads: 9 },
      { src: 'ADT46', loads: 9 },
    ],
  },
  {
    src: 'EXC39',
    site: 'BKF',
    block: 'SS02-03/02',
    blockKey: 'SS02-03/02',
    material: '4# Upper',
    actMaterial: 'Coal',
    op: 'BHEKI',
    hrs: 8,
    unit: 'tonnes',
    perLoad: 20.3,
    delaysText: null,
    trucks: [
      { src: 'ADT80', loads: 24 },
      { src: 'ADT87', loads: 26 },
      { src: 'ADT79', loads: 14 },
      { src: 'DT102', loads: 12 },
      { src: 'DT103', loads: 20 },
      { src: 'ADT34', loads: 16 },
      { src: 'ADT73', loads: 13 },
      { src: 'ADT77', loads: 9 },
      { src: 'ADT46', loads: 15 },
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
    hrs: 2,
    unit: 'tonnes',
    perLoad: 40.6,
    delaysText: null,
    trucks: [
      { src: 'RDT20', loads: 3 },
      { src: 'RDT34', loads: 3 },
    ],
  },
  {
    src: 'EXC48',
    site: 'BKF',
    block: 'SS02-05/06 (DYKE)',
    blockKey: 'SS02-05/06',
    material: 'Dyke',
    actMaterial: 'Waste',
    op: 'STANLEY',
    hrs: 1,
    unit: 'bcm',
    perLoad: 28.0,
    delaysText: null,
    trucks: [
      { src: 'RDT20', loads: 3 },
      { src: 'RDT34', loads: 3 },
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
    hrs: 6,
    unit: 'bcm',
    perLoad: 28.0,
    delaysText: null,
    trucks: [
      { src: 'RDT20', loads: 25, perLoad: 28.0 },
      { src: 'RDT34', loads: 28, perLoad: 28.0 },
      { src: 'DT102', loads: 18, perLoad: 14.0 },
    ],
  },
  {
    src: 'EXC21',
    site: 'EXT',
    block: 'EX13-04',
    blockKey: 'EX13-04',
    material: 'Hard',
    actMaterial: 'Waste',
    op: 'DANIEL',
    hrs: 9,
    unit: 'bcm',
    perLoad: 28.0,
    delaysText: 'DOZER WAS DOING PIT SERVICE 40MINS',
    trucks: [
      { src: 'RDT17', loads: 31 },
      { src: 'RDT36', loads: 30 },
    ],
  },
  {
    src: 'EXC22',
    site: 'EXT',
    block: 'EX13-04',
    blockKey: 'EX13-04',
    material: 'Hard',
    actMaterial: 'Waste',
    op: 'JOSIA',
    hrs: 9,
    unit: 'bcm',
    perLoad: 28.0,
    delaysText: 'DOZER WAS DOING PIT SERVICE 40MINS',
    trucks: [
      { src: 'RDT35', loads: 32 },
      { src: 'RDT37', loads: 31 },
    ],
  },
  {
    src: 'EXC24',
    site: 'EXT',
    block: 'EX13-04',
    blockKey: 'EX13-04',
    material: 'Hard',
    actMaterial: 'Waste',
    op: 'BAFANA',
    hrs: 11,
    unit: 'bcm',
    perLoad: 28.0,
    delaysText: 'DOZER WAS DOING PIT SERVICE 30MINS',
    trucks: [
      { src: 'RDT25', loads: 30 },
      { src: 'RDT26', loads: 30 },
      { src: 'RDT39', loads: 30 },
    ],
  },
];

const ROLLOVER_ROWS = [
  {
    src: 'BD29',
    site: 'EXT',
    op: 'BONGINKOSI',
    start: 34248,
    end: 34251,
    hrs: 3,
    factor: 250,
    bcm: 750,
    note: 'Old Stockpile',
  },
  {
    src: 'BD33',
    site: 'EXT',
    op: 'GIVEN',
    start: 17355,
    end: 17364,
    hrs: 9,
    factor: 250,
    bcm: 2250,
    note: 'Old Stockpile',
  },
  {
    src: 'BD39',
    site: 'EXT',
    op: 'HAPPY',
    start: 25650,
    end: 25661,
    hrs: 11,
    factor: 250,
    bcm: 2750,
    note: 'Old Stockpile',
  },
];

const ANCILLARY_ROWS = [
  { src: 'BD26', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING DUMPING AREA (9h)' },
  {
    src: 'WB10',
    site: 'BKF',
    type: 'water_bowser_gooseneck',
    loads: 5,
    notes: '5 GOOSENECK LOADS',
  },
  { src: 'WB10', site: 'BKF', type: 'dust_suppression', notes: 'DUST SUPPRESSION (4h)' },
  { src: 'G25', site: 'BKF', type: 'haul_road_maintenance', notes: 'MAINTAINING HAUL ROADS (BKF)' },
  {
    src: 'DR02',
    site: 'BKF',
    type: 'drilling_presplit',
    notes: 'DRILLING PRE-SPLIT (BLOCK S01, 10 holes, 295.6m)',
  },
  {
    src: 'DR12',
    site: 'BKF',
    type: 'drilling_presplit',
    notes: 'DRILLING PRE-SPLIT (BLOCK S01, 10 holes, 297.7m)',
  },
  {
    src: 'G25',
    site: 'EXT',
    type: 'haul_road_maintenance',
    notes: 'MAINTAINING HAUL ROADS AND RAMPS EXT (7h)',
  },
  {
    src: 'FB18',
    site: 'EXT',
    type: 'diesel_refueling',
    notes: 'REFILLING DIESEL EXT-PLANT&BKF (3h)',
  },
  {
    src: 'FB25',
    site: 'EXT',
    type: 'diesel_refueling',
    notes: 'REFILLING DIESEL EXT-PLANT&BKF (1h)',
  },
  {
    src: 'WBO4',
    site: 'EXT',
    type: 'water_bowser_gooseneck',
    loads: 1,
    notes: '1 HAUL ROADS LOAD GOOSENECK',
  },
  { src: 'WB004', site: 'EXT', type: 'dust_suppression', notes: 'SUPPRESSION DUST EXT-PLANT (1h)' },
  {
    src: 'WB06',
    site: 'EXT',
    type: 'water_bowser_gooseneck',
    loads: 1,
    notes: '1 HAUL ROADS LOAD GOOSENECK',
  },
  { src: 'WB006', site: 'EXT', type: 'dust_suppression', notes: 'SUPPRESSION DUST EXT-PLANT (2h)' },
];

const BREAKDOWN_ROWS = [
  // BKF (9)
  {
    src: 'DT91',
    site: 'BKF',
    mins: 720,
    reason: '12HRS MIDDLE AXLE IN WAITING FOR TYRE TO BE INSTALLED',
    sev: 'critical',
  },
  { src: 'DT87', site: 'BKF', mins: 20, reason: "20MINS DOESN'T WANNA ACCELERATE", sev: 'low' },
  {
    src: 'DT69',
    site: 'BKF',
    mins: 205,
    reason: '3HRS 25MINS ONE FRONT LIGHT NOT WORKING',
    sev: 'medium',
  },
  {
    src: 'GR24',
    site: 'BKF',
    mins: 720,
    reason: '12HRS BARLOWS WAS ON SITE WAITING FOR REPORT 1 INJECTOR DEAD',
    sev: 'critical',
  },
  { src: 'BD35', site: 'BKF', mins: 266, reason: '4HRS 26MINS WAITING FOR PARTS', sev: 'high' },
  { src: 'EXC53', site: 'BKF', mins: 660, reason: '11HRS LIGHTS NOT WORKING', sev: 'critical' },
  {
    src: 'DT73',
    site: 'BKF',
    mins: 155,
    reason: '2HRS 35MINS 2WAY RADIO NOT WORKING',
    sev: 'medium',
  },
  { src: 'DT77', site: 'BKF', mins: 120, reason: "2HRS DON'T WANT TO START", sev: 'medium' },
  { src: 'DT103', site: 'BKF', mins: 180, reason: '3HRS LEAKING OIL', sev: 'medium' },
  // BREDELL (3)
  {
    src: 'LP1',
    site: 'BREDELL',
    mins: 720,
    reason: 'NO 220 VOLT GENERATOR NOT WORKING (AT BREDELL)',
    sev: 'high',
  },
  {
    src: 'DT35',
    site: 'BREDELL',
    mins: 720,
    reason: 'REAR CRANK SEAL LEAKING (AT BREDELL)',
    sev: 'high',
  },
  {
    src: 'L17',
    site: 'BREDELL',
    mins: 720,
    reason: 'THROUGH SHAFT BEARING FAILURE (AT BREDELL)',
    sev: 'high',
  },
  // EXT (5)
  {
    src: 'DR07',
    site: 'EXT',
    mins: 720,
    reason: '12HRS WAITING FOR FINAL DRIVE FROM H.O',
    sev: 'critical',
  },
  {
    src: 'BD34',
    site: 'EXT',
    mins: 720,
    reason: '12HRS COOLANT LEAK STILL DOING FAULT FINDING',
    sev: 'critical',
  },
  {
    src: 'BD33',
    site: 'EXT',
    mins: 70,
    reason: '40MINS BUSY INSTALL STABILIZER LINK; 30MINS PUMPING TRACKS',
    sev: 'low',
  },
  {
    src: 'BD29',
    site: 'EXT',
    mins: 460,
    reason: '40MINS FUEL PRESSURE LOW; 7HRS FUEL PRESSURE LOW [DB29 typo]',
    sev: 'high',
  },
  { src: 'RDT35', site: 'EXT', mins: 10, reason: '10MINS PDS WIRE IS OUT', sev: 'low' },
  // PLANT (4)
  {
    src: 'TLB04',
    site: 'PLANT',
    mins: 720,
    reason: '12HRS ENGINE TRANSMISSION CONNECTED',
    sev: 'critical',
  },
  { src: 'L35', site: 'PLANT', mins: 720, reason: 'BROKEN TRANSMISSION', sev: 'critical' },
  { src: 'DT13', site: 'PLANT', mins: 0, reason: 'RADIO MIC NOT WORKING', sev: 'low' },
  {
    src: 'DT61',
    site: 'PLANT',
    mins: 0,
    reason: "DOESN'T WANNA ECCELARATE & LOSING POWER",
    sev: 'medium',
  },
];

const DRILL_OPERATIONS_DATA = [
  {
    src: 'DR02',
    site: 'BKF',
    block: 'S01',
    open: 22594,
    close: 22604,
    op: 'MIKE',
    holes: 10,
    meters: 295.6,
    prodDelaysHrs: 0,
    prodDelaysMins: 40,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes:
      'Pre-split | Worked 10h | Delays: 40m refilling diesel | EOS dated 15-12-2026 (typo for 16-12-2026)',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR12',
    site: 'BKF',
    block: 'S01',
    open: 7487,
    close: 7496,
    op: 'ELIAS',
    holes: 10,
    meters: 297.7,
    prodDelaysHrs: 0,
    prodDelaysMins: 45,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes:
      'Pre-split | Worked 10h | Delays: 45m refilling diesel | EOS dated 15-12-2026 (typo for 16-12-2026)',
    valStatus: 'WARNING',
    valNotes: 'SMU diff 9h vs EOS 10h / machine hours 6h',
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
    notes: 'Standby',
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
    approval_note: '16/12/2026 Night Shift A backlog verified and approved',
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
      notes: `Production Report 16/12/2026 Night Shift A (18:00-06:00). Source report ${SOURCE_REPORT_ID}.`,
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
    closed_at: '2026-12-17T06:00:00+02:00',
    notes: '16/12/2026 Night Shift A backlog verified and closed',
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
  console.log(`7. dozer_rollover_logs (2) + dozer_rolls (2) synced (${totalRolloverBcm} BCM)`);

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
      action_taken: `Logged from 16/12/2026 Night Shift A report (${b.site})`,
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
