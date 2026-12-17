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
 * Idempotent backlog ingestion for 2026-12-16 Day Shift (Shift B, 06:45-17:00)
 * Production Report (BKF + EXT + PLANT) + Drilling End-of-Shift Report.
 *
 * Usage:
 *   node tools/scripts/ingest-backlog-2026-12-16-day.mjs          # dry-run
 *   node tools/scripts/ingest-backlog-2026-12-16-day.mjs --apply  # apply + refresh matviews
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
const SHIFT_TYPE = 'day';
const START_TIME = '06:45:00';
const END_TIME = '17:00:00';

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

const SOURCE_REPORT_NARRATIVE = `16/12/2026 | 06:45-17:00 | DAY SHIFT / B
BKF: EXC39 4#UPPER 5ADTs (SS02-03/02, THABANG) 156 tallied loads (146 reported) = 3,166.8t (10h); EXC48 2#UPPER 2RDTs/2ADTs (SS02-05/06, RATHEBE) 63 loads = 2,517.2t (10h, rate 251.7); EXC53 4#UPPER 5ADTs (SS02-03/02, MTHETHWA) 128 loads = 2,598.4t (10h, rate 259.8). DR02 drilling pre-split (S1). NO ROLLOVER.
EXTENSION: EXC21 HARD 3RDTs (EX13-04, PHIRI) 96 loads = 2,688m3 (10h, rate 268.8); EXC24 HARD 4RDTs (EX13-04, MFANAFUTHI) 122 loads = 3,416m3 (10h, rate 341.6, delay 10m low rev count).
ROLLOVER (BLOCK EX12-03): BD29 9h x 250 = 2,250; BD39 6h x 250 = 1,500 (Total 3,750 BCM).
PLANT: ADT12-15, ADT30, ADT42, ADT61, FEL17, FEL22, FEL31, FEL35, FEL36, FEL41, FEL48, FEL50, FEL58, FEL59, FEL60, FEL61, EXC12, CR006, TLB04, GENSET006, GENSET007, LP12.
DRILLING END OF SHIFT (BRAKFONTEIN S01, O/B): DR02 (Banele, 22589-22594, 5 holes, 141m, 5h worked, 4h30m changing power head air seal & refilling diesel); DR07 waiting for final drive from HO; DR12 motor for repairs.`;

const MACHINE_HOURS_DATA = [
  // BKF (27)
  { src: 'EXC39', site: 'BKF', op: 'THABANG', start: 25863, end: 25873, hrs: 10, status: 'ACTIVE' },
  {
    src: 'EXC48',
    site: 'BKF',
    op: 'RATHEBE',
    start: 16124,
    end: 16134,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 100h typo 16124-16234 -> 16124-16134 (10h)',
  },
  {
    src: 'EXC53',
    site: 'BKF',
    op: 'MTHETHWA',
    start: 51076,
    end: 51086,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 100h typo 51076-51186 -> 51076-51086 (10h)',
  },
  { src: 'BD26', site: 'BKF', op: 'THULANI', start: 29112, end: 29120, hrs: 8, status: 'ACTIVE' },
  {
    src: 'BD35',
    site: 'BKF',
    op: 'JABULANI',
    start: 19339,
    end: 19339,
    hrs: 0,
    status: 'BREAKDOWN',
  },
  { src: 'G24', site: 'BKF', op: null, start: 14012, end: 14012, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'ADT34',
    site: 'BKF',
    op: 'SKHUMBUZO',
    start: 38976,
    end: 38982,
    hrs: 6,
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
    start: 36237,
    end: 36246,
    hrs: 9,
    status: 'ACTIVE',
  },
  { src: 'ADT69', site: 'BKF', op: 'TABO', start: 38821, end: 38830, hrs: 9, status: 'ACTIVE' },
  { src: 'ADT73', site: 'BKF', op: 'WINNIE', start: 31763, end: 31772, hrs: 9, status: 'ACTIVE' },
  {
    src: 'ADT77',
    site: 'BKF',
    op: 'MMATSHEPO',
    start: 34799,
    end: 34808,
    hrs: 9,
    status: 'ACTIVE',
  },
  { src: 'ADT79', site: 'BKF', op: 'AARON', start: 29653, end: 29663, hrs: 10, status: 'ACTIVE' },
  {
    src: 'ADT80',
    site: 'BKF',
    op: 'ZINHLE',
    start: 32242,
    end: 32252,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 100h typo 32242-32352 -> 32242-32252 (10h)',
  },
  { src: 'ADT87', site: 'BKF', op: 'DAVID', start: 31650, end: 31660, hrs: 10, status: 'ACTIVE' },
  { src: 'ADT91', site: 'BKF', op: null, start: 27797, end: 27797, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'DT102',
    site: 'BKF',
    op: 'THOKO',
    start: 17053,
    end: 17062,
    hrs: 9,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 1000h typo 16053-16062 -> 17053-17062 (prior close 17054)',
  },
  { src: 'DT103', site: 'BKF', op: 'ZODWA', start: 15810, end: 15819, hrs: 9, status: 'ACTIVE' },
  {
    src: 'RDT20',
    site: 'BKF',
    op: 'MARTIN',
    start: 21220,
    end: 21230,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 1000h typo 21220-22230 -> 21220-21230 (10h)',
  },
  {
    src: 'RDT34',
    site: 'BKF',
    op: 'CLIFFORD',
    start: 25186,
    end: 25195,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Source reported (10h) vs SMU diff 9h (25186-25195)',
  },
  { src: 'CKN04', site: 'BKF', op: null, start: 1327, end: 1327, hrs: 0, status: 'STANDBY' },
  {
    src: 'WB10',
    site: 'BKF',
    op: 'GIFT',
    start: 30739,
    end: 30746,
    hrs: 7,
    status: 'ACTIVE',
    valNotes: '11 gooseneck loads',
  },
  {
    src: 'DR02',
    site: 'BKF',
    op: 'BANELE',
    start: 22589,
    end: 22594,
    hrs: 5,
    status: 'ACTIVE',
    blockDrilled: 'S01',
    holesDrilled: 5,
    metersDrilled: 141.0,
  },
  { src: 'DR12', site: 'BKF', op: null, start: 7485, end: 7485, hrs: 0, status: 'BREAKDOWN' },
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
    start: 7942.0,
    end: 7942.0,
    hrs: 0,
    status: 'STANDBY',
  },
  {
    src: 'CMH LPX278',
    site: 'BKF',
    op: null,
    start: 6912.0,
    end: 6912.0,
    hrs: 0,
    status: 'STANDBY',
  },

  // EXT (25)
  { src: 'EXC21', site: 'EXT', op: 'PHIRI', start: 52898, end: 52908, hrs: 10, status: 'ACTIVE' },
  { src: 'EXC22', site: 'EXT', op: 'SAMSON', start: 47763, end: 47771, hrs: 8, status: 'ACTIVE' },
  {
    src: 'EXC24',
    site: 'EXT',
    op: 'MFANAFUTHI',
    start: 43332,
    end: 43342,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'BD29', site: 'EXT', op: 'BAFANA', start: 34239, end: 34248, hrs: 9, status: 'ACTIVE' },
  { src: 'BD33', site: 'EXT', op: null, start: 17354, end: 17354, hrs: 0, status: 'BREAKDOWN' },
  { src: 'BD34', site: 'EXT', op: null, start: 35156, end: 35156, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'BD39',
    site: 'EXT',
    op: 'RAPHAEL',
    start: 25645,
    end: 25650,
    hrs: 5,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Machine hours 25645-25650 (5h) vs Rollover 25644-25650 (6h)',
  },
  { src: 'RDT17', site: 'EXT', op: 'THYS', start: 22680, end: 22690, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT25', site: 'EXT', op: 'ZWELI', start: 15445, end: 15455, hrs: 10, status: 'ACTIVE' },
  {
    src: 'RDT26',
    site: 'EXT',
    op: 'EMMANUEL',
    start: 15681,
    end: 15691,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected typo (20) -> 10h (SMU diff 15681-15691)',
  },
  { src: 'RDT35', site: 'EXT', op: 'STANLEY', start: 25535, end: 25544, hrs: 9, status: 'ACTIVE' },
  { src: 'RDT36', site: 'EXT', op: 'ABRAM', start: 25764, end: 25773, hrs: 9, status: 'ACTIVE' },
  { src: 'RDT37', site: 'EXT', op: 'LINDO', start: 24564, end: 24574, hrs: 10, status: 'ACTIVE' },
  {
    src: 'RDT39',
    site: 'EXT',
    op: 'MAHLATSI',
    start: 24984,
    end: 24994,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'G25', site: 'EXT', op: 'SBONELO', start: 6274, end: 6281, hrs: 7, status: 'ACTIVE' },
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
  {
    src: 'FB18',
    site: 'EXT',
    op: 'THULANI',
    start: 36106,
    end: 36106,
    hrs: 0,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: "Closing SMU unreadable (DIDN'T GET)",
  },
  { src: 'FB25', site: 'EXT', op: 'SIZWE', start: 420, end: 426, hrs: 6, status: 'ACTIVE' },
  {
    src: 'WB004',
    site: 'EXT',
    op: 'TEBOHO',
    start: 29978,
    end: 29984,
    hrs: 6,
    status: 'ACTIVE',
    valNotes: '5 gooseneck loads',
  },
  {
    src: 'WB006',
    site: 'EXT',
    op: 'CALVIN',
    start: 43985,
    end: 43992,
    hrs: 7,
    status: 'ACTIVE',
    valNotes: '6 gooseneck loads',
  },
  { src: 'CPC LP05', site: 'EXT', op: null, start: 5362, end: 5362, hrs: 0, status: 'STANDBY' },
  { src: 'LPX59', site: 'EXT', op: null, start: 2572.5, end: 2572.5, hrs: 0, status: 'STANDBY' },
  { src: 'LPX107', site: 'EXT', op: null, start: 17299, end: 17299, hrs: 0, status: 'STANDBY' },
  { src: 'LPX144', site: 'EXT', op: null, start: 7892, end: 7892, hrs: 0, status: 'STANDBY' },

  // PLANT (25)
  {
    src: 'ADT12',
    site: 'PLANT',
    op: 'TEBOGO',
    start: 40621,
    end: 40627,
    hrs: 6,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 200h typo 40421-40427 -> 40621-40627 (prior close 40619)',
  },
  { src: 'ADT13', site: 'PLANT', op: 'JANE', start: 41688, end: 41695, hrs: 7, status: 'ACTIVE' },
  { src: 'ADT14', site: 'PLANT', op: null, start: 29777, end: 29777, hrs: 0, status: 'STANDBY' },
  {
    src: 'ADT15',
    site: 'PLANT',
    op: 'THEMBELIHLE',
    start: 44482,
    end: 44489,
    hrs: 7,
    status: 'ACTIVE',
  },
  { src: 'ADT30', site: 'PLANT', op: 'GRANNY', start: 40594, end: 40599, hrs: 5, status: 'ACTIVE' },
  {
    src: 'ADT42',
    site: 'PLANT',
    op: 'BUSISIWE',
    start: 46979,
    end: 46985,
    hrs: 6,
    status: 'ACTIVE',
  },
  { src: 'ADT61', site: 'PLANT', op: 'SOPHY', start: 50868, end: 50873, hrs: 5, status: 'ACTIVE' },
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
  { src: 'FEL22', site: 'PLANT', op: 'JAN', start: 44779, end: 44786, hrs: 7, status: 'ACTIVE' },
  { src: 'FEL31', site: 'PLANT', op: null, start: 33895, end: 33895, hrs: 0, status: 'STANDBY' },
  { src: 'FEL35', site: 'PLANT', op: null, start: 23038, end: 23038, hrs: 0, status: 'STANDBY' },
  {
    src: 'FEL36',
    site: 'PLANT',
    op: 'KHOLWANE',
    start: 23058,
    end: 23064,
    hrs: 8,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Source reported (8h) vs SMU diff 6h (23058-23064)',
  },
  { src: 'FEL41', site: 'PLANT', op: 'SOLLY', start: 16197, end: 16207, hrs: 10, status: 'ACTIVE' },
  { src: 'FEL48', site: 'PLANT', op: 'BAFANA', start: 23292, end: 23300, hrs: 8, status: 'ACTIVE' },
  { src: 'FEL50', site: 'PLANT', op: 'CLASS', start: 8614, end: 8623, hrs: 9, status: 'ACTIVE' },
  { src: 'FEL58', site: 'PLANT', op: 'SFISO', start: 2821, end: 2828, hrs: 7, status: 'ACTIVE' },
  { src: 'FEL59', site: 'PLANT', op: 'KOPANO', start: 1904, end: 1911, hrs: 7, status: 'ACTIVE' },
  { src: 'FEL60', site: 'PLANT', op: 'THABO', start: 187, end: 197, hrs: 10, status: 'ACTIVE' },
  { src: 'FEL61', site: 'PLANT', op: 'SPHIWE', start: 102, end: 110, hrs: 8, status: 'ACTIVE' },
  { src: 'EXC12', site: 'PLANT', op: 'VUSI', start: 44531, end: 44540, hrs: 9, status: 'ACTIVE' },
  { src: 'CR006', site: 'PLANT', op: 'THULANI', start: 7411, end: 7419, hrs: 8, status: 'ACTIVE' },
  { src: 'TLB04', site: 'PLANT', op: null, start: 21131, end: 21131, hrs: 0, status: 'BREAKDOWN' },
  { src: 'GENSET006', site: 'PLANT', op: null, start: 599, end: 599, hrs: 0, status: 'STANDBY' },
  { src: 'GENSET007', site: 'PLANT', op: null, start: 627, end: 627, hrs: 0, status: 'STANDBY' },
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
    op: 'THABANG',
    hrs: 10,
    unit: 'tonnes',
    perLoad: 20.3,
    delaysText: 'Note: source reported 146 loads/2963.8t vs tallied 156 loads/3166.8t',
    trucks: [
      { src: 'ADT79', loads: 29 },
      { src: 'ADT80', loads: 30 },
      { src: 'ADT87', loads: 29 },
      { src: 'DT102', loads: 37 },
      { src: 'DT103', loads: 31 },
    ],
  },
  {
    src: 'EXC48',
    site: 'BKF',
    block: 'SS02-05/06',
    blockKey: 'SS02-05/06',
    material: '2# Upper',
    actMaterial: 'Coal',
    op: 'RATHEBE',
    hrs: 10,
    unit: 'tonnes',
    perLoad: 40.6,
    delaysText: null,
    trucks: [
      { src: 'RDT20', loads: 31, perLoad: 40.6 },
      { src: 'RDT34', loads: 30, perLoad: 40.6 },
      { src: 'ADT46', loads: 1, perLoad: 20.3 },
      { src: 'DT103', loads: 1, perLoad: 20.3 },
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
    hrs: 10,
    unit: 'tonnes',
    perLoad: 20.3,
    delaysText: null,
    trucks: [
      { src: 'ADT34', loads: 16 },
      { src: 'ADT46', loads: 26 },
      { src: 'ADT69', loads: 26 },
      { src: 'ADT73', loads: 30 },
      { src: 'ADT77', loads: 30 },
    ],
  },
  {
    src: 'EXC21',
    site: 'EXT',
    block: 'EX13-04',
    blockKey: 'EX13-04',
    material: 'Hard',
    actMaterial: 'Waste',
    op: 'PHIRI',
    hrs: 10,
    unit: 'bcm',
    perLoad: 28.0,
    delaysText: null,
    trucks: [
      { src: 'RDT25', loads: 31 },
      { src: 'RDT26', loads: 32 },
      { src: 'RDT35', loads: 33 },
    ],
  },
  {
    src: 'EXC24',
    site: 'EXT',
    block: 'EX13-04',
    blockKey: 'EX13-04',
    material: 'Hard',
    actMaterial: 'Waste',
    op: 'MFANAFUTHI',
    hrs: 10,
    unit: 'bcm',
    perLoad: 28.0,
    delaysText: 'LOW REV COUNT FOR 10MINS',
    trucks: [
      { src: 'RDT17', loads: 30 },
      { src: 'RDT36', loads: 28 },
      { src: 'RDT37', loads: 31 },
      { src: 'RDT39', loads: 33 },
    ],
  },
];

const ROLLOVER_ROWS = [
  {
    src: 'BD29',
    site: 'EXT',
    op: 'BAFANA',
    start: 34239,
    end: 34248,
    hrs: 9,
    factor: 250,
    bcm: 2250,
    note: 'Block EX12-03 rollover',
  },
  {
    src: 'BD39',
    site: 'EXT',
    op: 'RAPHAEL',
    start: 25644,
    end: 25650,
    hrs: 6,
    factor: 250,
    bcm: 1500,
    note: 'Block EX12-03 rollover',
  },
];

const ANCILLARY_ROWS = [
  { src: 'BD26', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING DUMPING AREA (8h)' },
  {
    src: 'G24',
    site: 'BKF',
    type: 'haul_road_maintenance',
    notes: 'MAINTAINING HAULROADS (BREAKDOWN)',
  },
  {
    src: 'WB10',
    site: 'BKF',
    type: 'water_bowser_gooseneck',
    loads: 11,
    notes: '11 GOOSENECK LOADS',
  },
  { src: 'WB10', site: 'BKF', type: 'dust_suppression', notes: 'SUPPRESSION DUST (7h)' },
  {
    src: 'DR02',
    site: 'BKF',
    type: 'drilling_ob',
    notes: 'DRILLING O/B / PRE-SPLIT (BLOCK S01, 5 holes, 141m)',
  },
  { src: 'EXC22', site: 'EXT', type: 'SIDECASTING', notes: 'SIDECASTING (BLOCK EX12-03, 8h)' },
  { src: 'G25', site: 'EXT', type: 'haul_road_maintenance', notes: 'MAINTAINING HAUL ROADS (7h)' },
  { src: 'FB25', site: 'EXT', type: 'diesel_refueling', notes: 'REFILLING DIESEL (6h)' },
  {
    src: 'WB004',
    site: 'EXT',
    type: 'water_bowser_gooseneck',
    loads: 5,
    notes: '5 GOOSENECK LOAD',
  },
  { src: 'WB004', site: 'EXT', type: 'dust_suppression', notes: 'DUST SUPPRESSION (6h)' },
  {
    src: 'WB006',
    site: 'EXT',
    type: 'water_bowser_gooseneck',
    loads: 6,
    notes: '6 GOOSENECK LOAD',
  },
  { src: 'WB006', site: 'EXT', type: 'dust_suppression', notes: 'DUST SUPPRESSION (7h)' },
];

const BREAKDOWN_ROWS = [
  // BKF
  {
    src: 'DT91',
    site: 'BKF',
    mins: 720,
    reason: '12HRS ARTICULATION SENSOR ON ORDER',
    sev: 'critical',
  },
  {
    src: 'G24',
    site: 'BKF',
    mins: 720,
    reason: '12HRS BARLOWS WAS ON SITE WAITING FOR REPORT 1 INJECTOR DEAD',
    sev: 'critical',
  },
  { src: 'LDV28', site: 'BKF', mins: 720, reason: '12HRS H.O WITH ENGINE', sev: 'critical' },
  { src: 'LDV167', site: 'BKF', mins: 720, reason: '12HRS VEHICLE AT TOYOTA', sev: 'high' },
  { src: 'DR02', site: 'BKF', mins: 240, reason: '04HRS NO AIR PRESSURE', sev: 'high' },
  { src: 'DT34', site: 'BKF', mins: 170, reason: '02HRS SERVICE; 50MINS OIL LEAK', sev: 'medium' },
  {
    src: 'BD35',
    site: 'BKF',
    mins: 600,
    reason: '10HRS BOLTS BROKEN, WAITING FOR SPARES',
    sev: 'critical',
  },
  { src: 'DT46', site: 'BKF', mins: 120, reason: '02HRS AIRCON', sev: 'low' },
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
  {
    src: 'RDT36',
    site: 'EXT',
    mins: 720,
    reason: '12HRS TYRE PRESSURE LOW R/H REAR TYRE',
    sev: 'high',
  },
  {
    src: 'BD33',
    site: 'EXT',
    mins: 720,
    reason: '12HRS STABILIZER BAR WAITING FOR SPARES',
    sev: 'critical',
  },
  {
    src: 'BD34',
    site: 'EXT',
    mins: 480,
    reason: '04HRS RHS TILT CYLINDER ROD BROKEN; 04HRS COOLANT LEAK',
    sev: 'critical',
  },
  {
    src: 'BD39',
    site: 'EXT',
    mins: 180,
    reason: '03HRS NO HYDRAULIC FUNCTIONS WORKING (ARRANGED FOR WIMPIE TO ASSIST)',
    sev: 'high',
  },
  {
    src: 'FB18',
    site: 'EXT',
    mins: 120,
    reason: '02HRS BRAKE PIPE (GONE TO H.O FOR REPAIRS)',
    sev: 'high',
  },
  { src: 'EXC24', site: 'EXT', mins: 10, reason: '10MINS LOW REV COUNT', sev: 'low' },
  { src: 'FB25', site: 'EXT', mins: 120, reason: '02HRS NOZZLE BROKEN', sev: 'medium' },
  // PLANT
  {
    src: 'TLB04',
    site: 'PLANT',
    mins: 720,
    reason: '12HRS MACHINE 90% DONE JUST COVERS & BONNET THEN TEST AIRCON REGAS',
    sev: 'medium',
  },
  { src: 'L35', site: 'PLANT', mins: 720, reason: '12HRS BROKEN TRANSMISSION', sev: 'critical' },
  { src: 'DT13', site: 'PLANT', mins: 60, reason: '01HR TWO WAY RADIO', sev: 'low' },
  { src: 'DT12', site: 'PLANT', mins: 135, reason: '02H15 AIRCON', sev: 'low' },
  { src: 'DT42', site: 'PLANT', mins: 180, reason: '03HRS OIL LEAK', sev: 'high' },
];

const DRILL_OPERATIONS_DATA = [
  {
    src: 'DR02',
    site: 'BKF',
    block: 'S01',
    open: 22589,
    close: 22594,
    op: 'BANELE',
    holes: 5,
    meters: 141.0,
    prodDelaysHrs: 1,
    prodDelaysMins: 0,
    engDelaysHrs: 3,
    engDelaysMins: 30,
    notes: 'O/B | Worked 5h | Delays: 4h30m changing power head air seal and refilling diesel',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR12',
    site: 'BKF',
    block: null,
    open: 7485,
    close: 7485,
    op: null,
    holes: 0,
    meters: 0,
    prodDelaysHrs: 0,
    prodDelaysMins: 0,
    engDelaysHrs: 12,
    engDelaysMins: 0,
    notes: 'Breakdown: motor for repairs',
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
    approval_note: '16/12/2026 Day Shift B backlog verified and approved',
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
      notes: `Production Report 16/12/2026 Day Shift B (06:45-17:00). Source report ${SOURCE_REPORT_ID}.`,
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
    closed_at: `${SHIFT_DATE}T17:00:00+02:00`,
    notes: '16/12/2026 Day Shift B backlog verified and closed',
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
      operator_id: resolveOperatorId('SAMSON'),
      activity_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      passes: 0,
      loads: 0,
      material_type: 'Sidecasting',
      site_id: SITES.EXT,
      daily_log_id: DAILY_LOG_ID,
      daily_log_date: SHIFT_DATE,
      notes: 'Sidecasting 8h (SAMSON)',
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
      notes: 'Plant ROM Feed 9h (VUSI)',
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
      action_taken: `Logged from 16/12/2026 Day Shift B report (${b.site})`,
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
