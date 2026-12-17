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
 * Idempotent backlog ingestion for 2026-12-14 Night Shift (Shift C, 17:45-06:00)
 * Production Report (BKF + EXT + PLANT).
 *
 * Usage:
 *   node tools/scripts/ingest-backlog-2026-12-14-night.mjs          # dry-run
 *   node tools/scripts/ingest-backlog-2026-12-14-night.mjs --apply  # apply + refresh matviews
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
  DT15: 'DT-15',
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

const SOURCE_REPORT_NARRATIVE = `14/12/2026 | 17:45-06:00 | NIGHT SHIFT / C
BKF: EXC39 4#UPPER 4ADTs (SS02-03-02, JOSIA) 126 loads = 2,557.8t (11h, rate 232); EXC48 2#UPPER 2RDTs & 1ADT (SS02-03-02, MASEKO) 102 loads = 3,390.1t (9h, rate 376); EXC53 4#UPPER 4ADTs (SS02/03/02, MUDUWANA) 109 loads = 2,212.7t (9h, rate 245). NO ROLLOVER.
EXTENSION: EXC21 HARD 4RDTs (EX13-04, MABILISO) 111 loads = 3,108m3 (9h, rate 345); EXC24 HARD 3RDTs (EX13-04) 87 loads = 2,436m3 (9h, rate 270).
ROLLOVER (BLOCK EX13-04): BD29 9h x 250 = 2,250; BD34 9h x 250 = 2,250; BD39 3h x 250 = 750 (Total 5,250 BCM).
PLANT: ADT12-15, ADT30, ADT42, ADT61, FEL17, FEL22, FEL31, FEL35, FEL36, FEL41, FEL48, FEL50, FEL58, FEL59, FEL60, FEL61, EXC12, CR006, LP01, LP08, GEN006, GEN007.
DRILLING END OF SHIFT (BRAKFONTEIN S01, PRE-SPLIT): DR02 (Cabadia, 22565-22575, 11 holes, 404.0m, 10h worked, 1h refilling diesel); DR12 (Sizwe, 7460-7469, 12 holes, 340.6m, 9h worked, 1h30m waiting for diesel and refilling diesel); DR07 waiting for final drives from head office.`;

const MACHINE_HOURS_DATA = [
  // BKF (30)
  { src: 'ADT34', site: 'BKF', op: 'MAHLANGU', start: 38961, end: 38965, hrs: 4, status: 'ACTIVE' },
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
    op: 'LEBO',
    start: 36208,
    end: 36219,
    hrs: 11,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 100h typo 36108-36119 -> 36208-36219 (prior close 36207)',
  },
  { src: 'ADT69', site: 'BKF', op: 'BONGANI', start: 38786, end: 38796, hrs: 10, status: 'ACTIVE' },
  { src: 'ADT73', site: 'BKF', op: 'FANKIE', start: 31733, end: 31744, hrs: 11, status: 'ACTIVE' },
  { src: 'ADT77', site: 'BKF', op: 'PETROS', start: 34770, end: 34780, hrs: 10, status: 'ACTIVE' },
  {
    src: 'ADT79',
    site: 'BKF',
    op: 'NKOSINATHI',
    start: 29664,
    end: 29675,
    hrs: 11,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Opening SMU 29664 is 40h above prior close 29624; 11h worked',
  },
  { src: 'ADT80', site: 'BKF', op: 'THABO', start: 32214, end: 32225, hrs: 11, status: 'ACTIVE' },
  {
    src: 'ADT87',
    site: 'BKF',
    op: 'KHUZWAYO',
    start: 31637,
    end: 31637,
    hrs: 0,
    status: 'BREAKDOWN',
  },
  { src: 'ADT91', site: 'BKF', op: null, start: 27797, end: 27797, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'DT102',
    site: 'BKF',
    op: 'NELL',
    start: 17032,
    end: 17037,
    hrs: 5,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 1000h typo 16032-16037 -> 17032-17037 (prior close 17032)',
  },
  {
    src: 'DT103',
    site: 'BKF',
    op: 'ZAMOKUHLE',
    start: 15779,
    end: 15790,
    hrs: 11,
    status: 'ACTIVE',
  },
  { src: 'RDT20', site: 'BKF', op: 'TEBOGO', start: 21193, end: 21203, hrs: 10, status: 'ACTIVE' },
  {
    src: 'RDT34',
    site: 'BKF',
    op: 'MTHOKOZISI',
    start: 25157,
    end: 25166,
    hrs: 9,
    status: 'ACTIVE',
  },
  { src: 'EXC22', site: 'BKF', op: 'MOHAPI', start: 47736, end: 47746, hrs: 10, status: 'ACTIVE' },
  { src: 'EXC48', site: 'BKF', op: 'MASEKO', start: 16096, end: 16105, hrs: 9, status: 'ACTIVE' },
  {
    src: 'EXC53',
    site: 'BKF',
    op: 'MUDUWANA',
    start: 51046,
    end: 51057,
    hrs: 11,
    status: 'ACTIVE',
  },
  {
    src: 'EXC39',
    site: 'BKF',
    op: 'XHAKAZA',
    start: 25832,
    end: 25843,
    hrs: 11,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Production block listed JOSIA; machine hours listed XHAKAZA',
  },
  { src: 'BD26', site: 'BKF', op: 'BONGANI', start: 29091, end: 29101, hrs: 10, status: 'ACTIVE' },
  { src: 'BD35', site: 'BKF', op: 'MANDLA', start: 19312, end: 19321, hrs: 9, status: 'ACTIVE' },
  {
    src: 'G24',
    site: 'BKF',
    op: null,
    start: 14012,
    end: 14012,
    hrs: 0,
    status: 'BREAKDOWN',
    valStatus: 'WARNING',
    valNotes: 'Corrected typo 140012-14012 -> 14012-14012',
  },
  {
    src: 'DR12',
    site: 'BKF',
    op: 'SIZWE',
    start: 7460,
    end: 7469,
    hrs: 9,
    status: 'ACTIVE',
    blockDrilled: 'S01',
    holesDrilled: 12,
    metersDrilled: 340.6,
  },
  {
    src: 'DR02',
    site: 'BKF',
    op: 'CABADIA',
    start: 22565,
    end: 22575,
    hrs: 10,
    status: 'ACTIVE',
    blockDrilled: 'S01',
    holesDrilled: 11,
    metersDrilled: 404.0,
  },
  { src: 'ROLLER', site: 'BKF', op: 'SOLOMON', start: 1364, end: 1364, hrs: 0, status: 'STANDBY' },
  { src: 'TLB04', site: 'BKF', op: null, start: 21131, end: 21131, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'W10',
    site: 'BKF',
    op: 'PHILLIP',
    start: 30720,
    end: 30727,
    hrs: 7,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 100h typo 30620-30627 -> 30720-30727 (prior close 30720)',
  },
  { src: 'CKN04', site: 'BKF', op: null, start: 1327, end: 1327, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'CMH LPX05',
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
    start: 7918.6,
    end: 7930.6,
    hrs: 12,
    status: 'ACTIVE',
  },
  {
    src: 'CMH LPX278',
    site: 'BKF',
    op: null,
    start: 6890.3,
    end: 6900.3,
    hrs: 10,
    status: 'ACTIVE',
  },

  // EXT (26)
  { src: 'RDT17', site: 'EXT', op: 'LUNGA', start: 22651, end: 22662, hrs: 11, status: 'ACTIVE' },
  { src: 'RDT25', site: 'EXT', op: 'SONTO', start: 15418, end: 15428, hrs: 10, status: 'ACTIVE' },
  {
    src: 'RDT26',
    site: 'EXT',
    op: 'MTHETHWA',
    start: 15655,
    end: 15665,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'RDT35', site: 'EXT', op: 'EVANS', start: 25509, end: 25517, hrs: 8, status: 'ACTIVE' },
  { src: 'RDT36', site: 'EXT', op: 'KENNETH', start: 25740, end: 25749, hrs: 9, status: 'ACTIVE' },
  {
    src: 'RDT37',
    site: 'EXT',
    op: null,
    start: 24539,
    end: 24548,
    hrs: 9,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Source labeled BREAKDOWN despite 9h SMU diff 24539-24548 and 29 loads',
  },
  {
    src: 'RDT39',
    site: 'EXT',
    op: 'MGUNI',
    start: 24953,
    end: 24961,
    hrs: 6,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Source reported (6h) vs SMU diff 8h (24953-24961)',
  },
  { src: 'EXC21', site: 'EXT', op: 'MABILISO', start: 52870, end: 52879, hrs: 9, status: 'ACTIVE' },
  {
    src: 'EXC24',
    site: 'EXT',
    op: 'MURETSELE',
    start: 43307,
    end: 43316,
    hrs: 9,
    status: 'ACTIVE',
  },
  { src: 'BD33', site: 'EXT', op: null, start: 17354, end: 17354, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'BD34',
    site: 'EXT',
    op: 'SKAVELE',
    start: 35147,
    end: 35156,
    hrs: 9,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 200h typo 35147-35356 -> 35147-35156 (matches rollover 9h)',
  },
  { src: 'BD29', site: 'EXT', op: 'LUCKY', start: 34211, end: 34220, hrs: 9, status: 'ACTIVE' },
  { src: 'BD39', site: 'EXT', op: 'AMOS', start: 25641, end: 25644, hrs: 3, status: 'ACTIVE' },
  { src: 'BD43', site: 'EXT', op: 'GODFREY', start: 15294, end: 15303, hrs: 9, status: 'ACTIVE' },
  { src: 'G25', site: 'EXT', op: 'SIPHO', start: 6249, end: 6258, hrs: 9, status: 'ACTIVE' },
  { src: 'FB18', site: 'EXT', op: null, start: 36106, end: 36106, hrs: 0, status: 'BREAKDOWN' },
  { src: 'FB25', site: 'EXT', op: 'ELVIS', start: 398, end: 406, hrs: 8, status: 'ACTIVE' },
  {
    src: 'WB04',
    site: 'EXT',
    op: null,
    start: 29967,
    end: 29970,
    hrs: 3,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Source labeled STANDBY despite 3h SMU diff 29967-29970',
  },
  {
    src: 'WB06',
    site: 'EXT',
    op: null,
    start: 43971,
    end: 43975,
    hrs: 4,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Source labeled STANDBY despite 4h SMU diff 43971-43975',
  },
  { src: 'DR07', site: 'EXT', op: null, start: 19534, end: 19534, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'DR08',
    site: 'EXT',
    op: 'ELIJAH',
    start: 553,
    end: 553,
    hrs: 0,
    status: 'STANDBY',
    holesDrilled: 0,
    metersDrilled: 0,
  },
  { src: 'CPC LP05', site: 'EXT', op: null, start: 5362, end: 5362, hrs: 0, status: 'STANDBY' },
  { src: 'LPX105', site: 'EXT', op: null, start: 6488.0, end: 6488.0, hrs: 0, status: 'STANDBY' },
  { src: 'LPX59', site: 'EXT', op: null, start: 2551, end: 2561, hrs: 10, status: 'ACTIVE' },
  { src: 'LPX107', site: 'EXT', op: null, start: 17299, end: 17299, hrs: 0, status: 'STANDBY' },
  { src: 'LPX144', site: 'EXT', op: null, start: 7892, end: 7892, hrs: 0, status: 'STANDBY' },

  // PLANT (25)
  {
    src: 'ADT12',
    site: 'PLANT',
    op: null,
    start: 40619,
    end: 40619,
    hrs: 0,
    status: 'STANDBY',
    valStatus: 'WARNING',
    valNotes: 'Corrected typo 40419-44619(0) -> 40619-40619 (prior close 40619, STANDBY)',
  },
  { src: 'ADT13', site: 'PLANT', op: 'BONGI', start: 41667, end: 41677, hrs: 10, status: 'ACTIVE' },
  { src: 'ADT14', site: 'PLANT', op: null, start: 29777, end: 29777, hrs: 0, status: 'STANDBY' },
  { src: 'ADT15', site: 'PLANT', op: 'VUSI', start: 44454, end: 44464, hrs: 10, status: 'ACTIVE' },
  {
    src: 'ADT30',
    site: 'PLANT',
    op: 'NTANDO',
    start: 40567,
    end: 40577,
    hrs: 10,
    status: 'ACTIVE',
  },
  {
    src: 'ADT42',
    site: 'PLANT',
    op: 'NTHABI',
    start: 46952,
    end: 46963,
    hrs: 11,
    status: 'ACTIVE',
  },
  {
    src: 'ADT61',
    site: 'PLANT',
    op: 'WELCOME',
    start: 50842,
    end: 50852,
    hrs: 10,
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
  { src: 'FEL22', site: 'PLANT', op: null, start: 44773, end: 44773, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'FEL31',
    site: 'PLANT',
    op: 'XABA',
    start: 33863,
    end: 33874,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Source reported (10h) vs SMU diff 11h (33863-33874)',
  },
  { src: 'FEL35', site: 'PLANT', op: null, start: 23038, end: 23038, hrs: 0, status: 'STANDBY' },
  { src: 'FEL36', site: 'PLANT', op: 'THABO', start: 23031, end: 23041, hrs: 10, status: 'ACTIVE' },
  {
    src: 'FEL41',
    site: 'PLANT',
    op: 'DANIEL',
    start: 16166,
    end: 16176,
    hrs: 10,
    status: 'ACTIVE',
  },
  {
    src: 'FEL48',
    site: 'PLANT',
    op: 'FRANCISCO',
    start: 23266,
    end: 23276,
    hrs: 10,
    status: 'ACTIVE',
  },
  {
    src: 'FEL50',
    site: 'PLANT',
    op: 'BERNARD',
    start: 8579,
    end: 8589,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected closing typo 08595 -> 8589 (matches reported 10h)',
  },
  {
    src: 'FEL58',
    site: 'PLANT',
    op: null,
    start: 2801,
    end: 2810,
    hrs: 9,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Source labeled STANDBY despite 9h SMU diff 2801-2810',
  },
  { src: 'FEL59', site: 'PLANT', op: 'PATRICK', start: 1876, end: 1886, hrs: 10, status: 'ACTIVE' },
  { src: 'FEL60', site: 'PLANT', op: 'ABEL', start: 173, end: 176, hrs: 3, status: 'ACTIVE' },
  {
    src: 'FEL61',
    site: 'PLANT',
    op: null,
    start: 83,
    end: 83,
    hrs: 0,
    status: 'STANDBY',
    valStatus: 'WARNING',
    valNotes: 'Corrected typo 01881-00881(0) -> 83-83 (prior close 83, STANDBY)',
  },
  { src: 'EXC12', site: 'PLANT', op: 'CLARA', start: 44505, end: 44513, hrs: 8, status: 'ACTIVE' },
  {
    src: 'CR006',
    site: 'PLANT',
    op: null,
    start: 7393,
    end: 7402,
    hrs: 9,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Source labeled BREAKDOWN despite 9h SMU diff 7393-7402',
  },
  { src: 'LP01', site: 'PLANT', op: null, start: 7705.3, end: 7705.3, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'LP08',
    site: 'PLANT',
    op: null,
    start: 12778.1,
    end: 12778.1,
    hrs: 0,
    status: 'BREAKDOWN',
  },
  { src: 'GEN006', site: 'PLANT', op: null, start: 576, end: 576, hrs: 0, status: 'STANDBY' },
  { src: 'GEN007', site: 'PLANT', op: null, start: 603, end: 603, hrs: 0, status: 'STANDBY' },
];

const EXCAVATOR_GROUPS = [
  {
    src: 'EXC39',
    site: 'BKF',
    block: 'SS02-03/02',
    blockKey: 'SS02-03/02',
    material: '4# Upper',
    actMaterial: 'Coal',
    op: 'JOSIA',
    hrs: 11,
    unit: 'tonnes',
    perLoad: 20.3,
    delaysText: null,
    trucks: [
      { src: 'ADT46', loads: 30 },
      { src: 'ADT73', loads: 33 },
      { src: 'ADT77', loads: 31 },
      { src: 'ADT79', loads: 32 },
    ],
  },
  {
    src: 'EXC48',
    site: 'BKF',
    block: 'SS02-03/02',
    blockKey: 'SS02-03/02',
    material: '2# Upper',
    actMaterial: 'Coal',
    op: 'MASEKO',
    hrs: 9,
    unit: 'tonnes',
    perLoad: 40.6,
    delaysText: null,
    trucks: [
      { src: 'RDT20', loads: 32, perLoad: 40.6 },
      { src: 'RDT34', loads: 33, perLoad: 40.6 },
      { src: 'DT103', loads: 37, perLoad: 20.3 },
    ],
  },
  {
    src: 'EXC53',
    site: 'BKF',
    block: 'SS02-03/02',
    blockKey: 'SS02-03/02',
    material: '4# Upper',
    actMaterial: 'Coal',
    op: 'MUDUWANA',
    hrs: 9,
    unit: 'tonnes',
    perLoad: 20.3,
    delaysText: null,
    trucks: [
      { src: 'ADT34', loads: 10 },
      { src: 'ADT46', loads: 33 },
      { src: 'ADT80', loads: 34 },
      { src: 'DT102', loads: 32 },
    ],
  },
  {
    src: 'EXC21',
    site: 'EXT',
    block: 'EX13-04',
    blockKey: 'EX13-04',
    material: 'Hard',
    actMaterial: 'Waste',
    op: 'MABILISO',
    hrs: 9,
    unit: 'bcm',
    perLoad: 28.0,
    delaysText: null,
    trucks: [
      { src: 'RDT25', loads: 29 },
      { src: 'RDT26', loads: 29 },
      { src: 'RDT37', loads: 29 },
      { src: 'RDT39', loads: 24 },
    ],
  },
  {
    src: 'EXC24',
    site: 'EXT',
    block: 'EX13-04',
    blockKey: 'EX13-04',
    material: 'Hard',
    actMaterial: 'Waste',
    op: 'MURETSELE',
    hrs: 9,
    unit: 'bcm',
    perLoad: 28.0,
    delaysText: null,
    trucks: [
      { src: 'RDT17', loads: 29 },
      { src: 'RDT35', loads: 30 },
      { src: 'RDT36', loads: 28 },
    ],
  },
];

const ROLLOVER_ROWS = [
  {
    src: 'BD29',
    site: 'EXT',
    op: 'LUCKY',
    start: 34211,
    end: 34220,
    hrs: 9,
    factor: 250,
    bcm: 2250,
    note: 'Block EX13-04 rollover',
  },
  {
    src: 'BD34',
    site: 'EXT',
    op: 'SKAVELE',
    start: 35147,
    end: 35156,
    hrs: 9,
    factor: 250,
    bcm: 2250,
    note: 'Block EX13-04 rollover',
  },
  {
    src: 'BD39',
    site: 'EXT',
    op: 'AMOS',
    start: 25641,
    end: 25644,
    hrs: 3,
    factor: 250,
    bcm: 750,
    note: 'Block EX13-04 rollover',
  },
];

const ANCILLARY_ROWS = [
  { src: 'EXC22', site: 'BKF', type: 'SIDECASTING', notes: 'SIDECASTING (10h)' },
  { src: 'BD26', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING TIPPING AREA (10h)' },
  { src: 'BD35', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING TIPPING AREA (9h)' },
  {
    src: 'FB18',
    site: 'BKF',
    type: 'diesel_refueling',
    notes: 'REFILLING DIESEL (BKF, EXT & PLANT)',
  },
  {
    src: 'DR02',
    site: 'BKF',
    type: 'drilling_presplit',
    notes: 'DRILLING PRE-SPLIT (BLOCK S01, 10h)',
  },
  {
    src: 'DR12',
    site: 'BKF',
    type: 'drilling_presplit',
    notes: 'DRILLING PRE-SPLIT (BLOCK S01, 9h)',
  },
  { src: 'W10', site: 'BKF', type: 'dust_suppression', notes: 'DUST SUPPRESSION (7h)' },
  {
    src: 'BD43',
    site: 'EXT',
    type: 'dump_area_pushing',
    notes: 'PUSHING TIPPING AREA OF HARD (9h)',
  },
  {
    src: 'G25',
    site: 'EXT',
    type: 'haul_road_maintenance',
    notes: 'MAINTAINING HAUL ROADS, RAMPS AND LOADINGS (9h)',
  },
  {
    src: 'FB25',
    site: 'EXT',
    type: 'diesel_refueling',
    notes: 'REFILLING DIESEL (BKF, EXT & PLANT, 8h)',
  },
  { src: 'WB04', site: 'EXT', type: 'dust_suppression', notes: 'DUST SUPPRESSION (3h)' },
  { src: 'WB06', site: 'EXT', type: 'dust_suppression', notes: 'DUST SUPPRESSION (4h)' },
];

const BREAKDOWN_ROWS = [
  // BKF
  {
    src: 'G24',
    site: 'BKF',
    mins: 720,
    reason: '12HRS BARLOWS WAS ON SITE WAITING FOR REPORT 1 INJECTOR DEAD',
    sev: 'critical',
  },
  { src: 'ADT34', site: 'BKF', mins: 540, reason: '9HRS LIGHTS ARE NOT WORKING', sev: 'high' },
  { src: 'ADT46', site: 'BKF', mins: 60, reason: '1HR NEED SEAT ADJUSTMENT', sev: 'low' },
  {
    src: 'ADT91',
    site: 'BKF',
    mins: 720,
    reason: '12HRS MIDDLE AXLE FAILURE SEND TO BREDELL FOR REPAIRS',
    sev: 'critical',
  },
  {
    src: 'ADT87',
    site: 'BKF',
    mins: 720,
    reason: '12HRS NEED TO STRIP FLOOR OUT TO REMOVE DAMAGED HOSES',
    sev: 'critical',
  },
  { src: 'LDV167', site: 'BKF', mins: 720, reason: '12HRS VEHICLE AT TOYOTA', sev: 'high' },
  {
    src: 'TLB04',
    site: 'BKF',
    mins: 720,
    reason: '12HRS ENGINE AND TRANSMISSION CONNECTED',
    sev: 'critical',
  },
  {
    src: 'FB18',
    site: 'BKF',
    mins: 720,
    reason: '12HRS PIPE (GONE TO H.O FOR REPAIRS)',
    sev: 'high',
  },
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
    reason: '12HRS WAITING FOR FINAL DRIVE FROM HEAD OFFICE',
    sev: 'critical',
  },
  {
    src: 'BD33',
    site: 'EXT',
    mins: 540,
    reason: '9HRS STABILIZER BAR WAITING FOR SPARES',
    sev: 'critical',
  },
  { src: 'BD39', site: 'EXT', mins: 480, reason: '8HRS BLADE NOT LIFTING', sev: 'high' },
  // PLANT
  {
    src: 'L22',
    site: 'PLANT',
    mins: 720,
    reason: '12HRS TRANSMISSION PROBLEM NO 3 GEAR',
    sev: 'critical',
  },
  { src: 'DT15', site: 'PLANT', mins: 40, reason: '40MINS BLOWING COLD AIR', sev: 'low' },
];

const DRILL_OPERATIONS_DATA = [
  {
    src: 'DR02',
    site: 'BKF',
    block: 'S01',
    open: 22565,
    close: 22575,
    op: 'CABADIA',
    holes: 11,
    meters: 404.0,
    prodDelaysHrs: 1,
    prodDelaysMins: 0,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'Pre-split | Worked 10h | Delays: 1h Refilling diesel',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR12',
    site: 'BKF',
    block: 'S01',
    open: 7460,
    close: 7469,
    op: 'SIZWE',
    holes: 12,
    meters: 340.6,
    prodDelaysHrs: 1,
    prodDelaysMins: 30,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'Pre-split | Worked 9h | Delays: 1h30m waiting for diesel and refilling diesel',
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
    op: 'ELIJAH',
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
    operator_name: 'Shift C Control Room',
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
    approval_note: '14/12/2026 Night Shift C backlog verified and approved',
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
      notes: `Production Report 14/12/2026 Night Shift C (17:45-06:00). Source report ${SOURCE_REPORT_ID}.`,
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
    closed_at: '2026-12-15T06:00:00+02:00',
    notes: '14/12/2026 Night Shift C backlog verified and closed',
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
      operator_id: resolveOperatorId('MOHAPI'),
      activity_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      passes: 0,
      loads: 0,
      material_type: 'Sidecasting',
      site_id: SITES.BKF,
      daily_log_id: DAILY_LOG_ID,
      daily_log_date: SHIFT_DATE,
      notes: 'Sidecasting 10h (MOHAPI)',
    });
  }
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
      action_taken: `Logged from 14/12/2026 Night Shift C report (${b.site})`,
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
