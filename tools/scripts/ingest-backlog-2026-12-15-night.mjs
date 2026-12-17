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
 * Idempotent backlog ingestion for 2026-12-15 Night Shift (Shift C, 17:45-06:00)
 * Production Report (BKF + EXT + PLANT) + Drilling End-of-Shift Report.
 *
 * Usage:
 *   node tools/scripts/ingest-backlog-2026-12-15-night.mjs          # dry-run
 *   node tools/scripts/ingest-backlog-2026-12-15-night.mjs --apply  # apply + refresh matviews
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

const SHIFT_DATE = '2026-12-15';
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
  DT13: 'DT-13',
  DT15: 'DT-15',
  DT34: 'DT-34',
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

const SOURCE_REPORT_NARRATIVE = `15/12/2026 | 17:45-06:00 | NIGHT SHIFT / C
BKF: EXC39 4#UPPER 4ADTs (SS02-03-02, JOSIA) 123 loads = 2,496.9t (10h, rate 249); EXC48 2#UPPER 2RDTs & 2ADTs (SS02-05-06, MASEKO) 133 loads = 4,080.3t (10h, rate 408); EXC53 4#UPPER 4ADTs (SS02/03/02, MUDUWANA) 120 loads = 2,436t (10h, rate 243). NO ROLLOVER.
EXTENSION: EXC21 HARD 4RDTs (EX13-04, MABILISO) 108 loads = 3,024m3 (10h, rate 302); EXC24 HARD 3RDTs (EX13-04) 90 loads = 2,520m3 (9h, rate 280).
ROLLOVER (BLOCK EX12/03): BD29 9h x 250 = 2,250; BD34 4h x 250 = 1,000 (Total 3,250 BCM).
PLANT: ADT12-15, ADT30, ADT42, ADT61, FEL17, FEL22, FEL31, FEL35, FEL36, FEL41, FEL48, FEL50, FEL58, FEL59, FEL60, FEL61, EXC12, CR006, LP01, LP08, GEN006, GEN007.
DRILLING END OF SHIFT (BRAKFONTEIN S01, PRE-SPLIT): DR02 (Cabadia, 22587-22589, 1 hole, 29.8m, 3h worked, 7h breakdown no bit air pressure); DR12 (Sizwe, 7477-7485, 13 holes, 428.4m, 9h worked, 45m refilling diesel); DR07 waiting for final drives from head office.`;

const MACHINE_HOURS_DATA = [
  // BKF (29)
  { src: 'ADT34', site: 'BKF', op: 'ZAKHE', start: 38967, end: 38976, hrs: 9, status: 'ACTIVE' },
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
    start: 36227,
    end: 36237,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 100h typo 36127-36137(19) -> 36227-36237 (10h; prior close 36227)',
  },
  { src: 'ADT69', site: 'BKF', op: 'THABO', start: 38812, end: 38822, hrs: 10, status: 'ACTIVE' },
  { src: 'ADT73', site: 'BKF', op: 'FANKIE', start: 31753, end: 31763, hrs: 10, status: 'ACTIVE' },
  { src: 'ADT77', site: 'BKF', op: 'PETROS', start: 34789, end: 34799, hrs: 10, status: 'ACTIVE' },
  {
    src: 'ADT79',
    site: 'BKF',
    op: 'PHINDILE',
    start: 29642,
    end: 29653,
    hrs: 11,
    status: 'ACTIVE',
  },
  { src: 'ADT80', site: 'BKF', op: 'NELL', start: 32233, end: 32242, hrs: 9, status: 'ACTIVE' },
  { src: 'ADT87', site: 'BKF', op: 'DONALD', start: 31640, end: 31650, hrs: 10, status: 'ACTIVE' },
  { src: 'ADT91', site: 'BKF', op: null, start: 27797, end: 27797, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'DT102',
    site: 'BKF',
    op: 'KHUZWAYO',
    start: 17043,
    end: 17054,
    hrs: 11,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 1000h typo 16043-16054 -> 17043-17054 (prior close 17043)',
  },
  {
    src: 'DT103',
    site: 'BKF',
    op: 'NKOSINATHI',
    start: 15799,
    end: 15810,
    hrs: 11,
    status: 'ACTIVE',
  },
  { src: 'RDT20', site: 'BKF', op: 'TEBOGO', start: 21210, end: 21220, hrs: 10, status: 'ACTIVE' },
  {
    src: 'RDT34',
    site: 'BKF',
    op: 'MTHOKOZISI',
    start: 25176,
    end: 25186,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'EXC48', site: 'BKF', op: 'MASEKO', start: 16114, end: 16124, hrs: 10, status: 'ACTIVE' },
  {
    src: 'EXC53',
    site: 'BKF',
    op: 'MUDUWANA',
    start: 51066,
    end: 51076,
    hrs: 10,
    status: 'ACTIVE',
  },
  {
    src: 'EXC39',
    site: 'BKF',
    op: 'XHAKAZA',
    start: 25853,
    end: 25863,
    hrs: 10,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Production block listed JOSIA; machine hours listed XHAKAZA',
  },
  { src: 'BD26', site: 'BKF', op: 'BLESSING', start: 29107, end: 29112, hrs: 5, status: 'ACTIVE' },
  { src: 'BD35', site: 'BKF', op: 'MANDLA', start: 19331, end: 19339, hrs: 8, status: 'ACTIVE' },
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
    start: 7477,
    end: 7485,
    hrs: 8,
    status: 'ACTIVE',
    blockDrilled: 'S01',
    holesDrilled: 13,
    metersDrilled: 428.4,
    valStatus: 'WARNING',
    valNotes: 'SMU diff 8h (7477-7485); Drilling EOS reported Worked 9h',
  },
  {
    src: 'DR02',
    site: 'BKF',
    op: 'CABADIA',
    start: 22587,
    end: 22589,
    hrs: 2,
    status: 'ACTIVE',
    blockDrilled: 'S01',
    holesDrilled: 1,
    metersDrilled: 29.8,
    valStatus: 'WARNING',
    valNotes: 'SMU diff 2h (22587-22589); Drilling EOS reported Worked 3h',
  },
  { src: 'ROLLER', site: 'BKF', op: 'SOLOMON', start: 1364, end: 1364, hrs: 0, status: 'STANDBY' },
  { src: 'TLB04', site: 'BKF', op: null, start: 21131, end: 21131, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'W10',
    site: 'BKF',
    op: 'PHILLIP',
    start: 30732,
    end: 30739,
    hrs: 7,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 100h typo 30632-30639 -> 30732-30739 (prior close 30732)',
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
    start: 7930.6,
    end: 7942.0,
    hrs: 11.4,
    status: 'ACTIVE',
  },
  {
    src: 'CMH LPX278',
    site: 'BKF',
    op: null,
    start: 6900.3,
    end: 6912.0,
    hrs: 11.7,
    status: 'ACTIVE',
  },

  // EXT (27)
  { src: 'RDT17', site: 'EXT', op: 'LUNGA', start: 22670, end: 22680, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT25', site: 'EXT', op: 'SONTO', start: 15435, end: 15444, hrs: 9, status: 'ACTIVE' },
  {
    src: 'RDT26',
    site: 'EXT',
    op: 'MTHETHWA',
    start: 15671,
    end: 15681,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'RDT35', site: 'EXT', op: 'EVANS', start: 25526, end: 25535, hrs: 9, status: 'ACTIVE' },
  { src: 'RDT36', site: 'EXT', op: 'KABELO', start: 25757, end: 25764, hrs: 7, status: 'ACTIVE' },
  { src: 'RDT37', site: 'EXT', op: 'KENNETH', start: 24554, end: 24564, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT39', site: 'EXT', op: 'MGUNI', start: 24974, end: 24983, hrs: 9, status: 'ACTIVE' },
  {
    src: 'EXC21',
    site: 'EXT',
    op: 'MABILISO',
    start: 52888,
    end: 52898,
    hrs: 10,
    status: 'ACTIVE',
  },
  {
    src: 'EXC24',
    site: 'EXT',
    op: 'MURETSELE',
    start: 43322,
    end: 43331,
    hrs: 9,
    status: 'ACTIVE',
  },
  { src: 'EXC22', site: 'EXT', op: 'JOSIA', start: 47754, end: 47763, hrs: 9, status: 'ACTIVE' },
  { src: 'BD33', site: 'EXT', op: null, start: 17354, end: 17354, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'BD34',
    site: 'EXT',
    op: 'GODFREY',
    start: 35152,
    end: 35156,
    hrs: 4,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected 200h typo 35152-35356 -> 35152-35156 (matches rollover 4h)',
  },
  { src: 'BD29', site: 'EXT', op: 'LUCKY', start: 34229, end: 34238, hrs: 9, status: 'ACTIVE' },
  { src: 'BD39', site: 'EXT', op: null, start: 25644, end: 25644, hrs: 0, status: 'BREAKDOWN' },
  { src: 'BD43', site: 'EXT', op: 'SKAVELE', start: 15313, end: 15321, hrs: 8, status: 'ACTIVE' },
  { src: 'G25', site: 'EXT', op: 'SIPHO', start: 6265, end: 6274, hrs: 9, status: 'ACTIVE' },
  { src: 'FB18', site: 'EXT', op: null, start: 36106, end: 36106, hrs: 0, status: 'BREAKDOWN' },
  { src: 'FB25', site: 'EXT', op: 'ELVIS', start: 413, end: 420, hrs: 7, status: 'ACTIVE' },
  { src: 'WB04', site: 'EXT', op: 'MPOFU', start: 29974, end: 29978, hrs: 4, status: 'ACTIVE' },
  { src: 'WB06', site: 'EXT', op: 'LEBO', start: 43981, end: 43985, hrs: 4, status: 'ACTIVE' },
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
  { src: 'LPX59', site: 'EXT', op: null, start: 2561, end: 2572.5, hrs: 11.5, status: 'ACTIVE' },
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
  { src: 'ADT13', site: 'PLANT', op: 'BONGI', start: 41680, end: 41688, hrs: 8, status: 'ACTIVE' },
  { src: 'ADT14', site: 'PLANT', op: null, start: 29777, end: 29777, hrs: 0, status: 'STANDBY' },
  { src: 'ADT15', site: 'PLANT', op: 'VUSI', start: 44472, end: 44481, hrs: 9, status: 'ACTIVE' },
  {
    src: 'ADT30',
    site: 'PLANT',
    op: 'NTANDO',
    start: 40583,
    end: 40593,
    hrs: 10,
    status: 'ACTIVE',
  },
  { src: 'ADT42', site: 'PLANT', op: 'NTHABI', start: 46969, end: 46978, hrs: 9, status: 'ACTIVE' },
  {
    src: 'ADT61',
    site: 'PLANT',
    op: 'WELCOME',
    start: 50859,
    end: 50867,
    hrs: 8,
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
  { src: 'FEL31', site: 'PLANT', op: 'XABA', start: 33887, end: 33895, hrs: 8, status: 'ACTIVE' },
  { src: 'FEL35', site: 'PLANT', op: null, start: 23038, end: 23038, hrs: 0, status: 'STANDBY' },
  { src: 'FEL36', site: 'PLANT', op: 'THABO', start: 23049, end: 23058, hrs: 9, status: 'ACTIVE' },
  { src: 'FEL41', site: 'PLANT', op: 'ABEL', start: 16187, end: 16197, hrs: 10, status: 'ACTIVE' },
  {
    src: 'FEL48',
    site: 'PLANT',
    op: 'FRANCISCO',
    start: 23285,
    end: 23291,
    hrs: 6,
    status: 'ACTIVE',
  },
  { src: 'FEL50', site: 'PLANT', op: 'BERNARD', start: 8602, end: 8613, hrs: 11, status: 'ACTIVE' },
  { src: 'FEL58', site: 'PLANT', op: null, start: 2819, end: 2819, hrs: 0, status: 'STANDBY' },
  { src: 'FEL59', site: 'PLANT', op: 'PATRICK', start: 1895, end: 1903, hrs: 8, status: 'ACTIVE' },
  { src: 'FEL60', site: 'PLANT', op: null, start: 184, end: 184, hrs: 0, status: 'STANDBY' },
  { src: 'FEL61', site: 'PLANT', op: 'DANIEL', start: 91, end: 101, hrs: 10, status: 'ACTIVE' },
  { src: 'EXC12', site: 'PLANT', op: 'CLARA', start: 44522, end: 44531, hrs: 9, status: 'ACTIVE' },
  { src: 'CR006', site: 'PLANT', op: 'DIPUO', start: 7403, end: 7411, hrs: 8, status: 'ACTIVE' },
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
    hrs: 10,
    unit: 'tonnes',
    perLoad: 20.3,
    delaysText: null,
    trucks: [
      { src: 'ADT79', loads: 30 },
      { src: 'ADT80', loads: 31 },
      { src: 'ADT87', loads: 30 },
      { src: 'DT102', loads: 32 },
    ],
  },
  {
    src: 'EXC48',
    site: 'BKF',
    block: 'SS02-05/06',
    blockKey: 'SS02-05/06',
    material: '2# Upper',
    actMaterial: 'Coal',
    op: 'MASEKO',
    hrs: 10,
    unit: 'tonnes',
    perLoad: 40.6,
    delaysText: null,
    trucks: [
      { src: 'ADT46', loads: 33, perLoad: 20.3 },
      { src: 'DT103', loads: 32, perLoad: 20.3 },
      { src: 'RDT20', loads: 34, perLoad: 40.6 },
      { src: 'RDT34', loads: 34, perLoad: 40.6 },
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
    hrs: 10,
    unit: 'tonnes',
    perLoad: 20.3,
    delaysText: null,
    trucks: [
      { src: 'ADT34', loads: 30 },
      { src: 'ADT69', loads: 30 },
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
    op: 'MABILISO',
    hrs: 10,
    unit: 'bcm',
    perLoad: 28.0,
    delaysText: null,
    trucks: [
      { src: 'RDT25', loads: 29 },
      { src: 'RDT26', loads: 29 },
      { src: 'RDT35', loads: 29 },
      { src: 'RDT36', loads: 21 },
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
      { src: 'RDT17', loads: 31 },
      { src: 'RDT37', loads: 30 },
      { src: 'RDT39', loads: 29 },
    ],
  },
];

const ROLLOVER_ROWS = [
  {
    src: 'BD29',
    site: 'EXT',
    op: 'LUCKY',
    start: 34229,
    end: 34238,
    hrs: 9,
    factor: 250,
    bcm: 2250,
    note: 'Block EX12/03 rollover',
  },
  {
    src: 'BD34',
    site: 'EXT',
    op: 'GODFREY',
    start: 35152,
    end: 35156,
    hrs: 4,
    factor: 250,
    bcm: 1000,
    note: 'Block EX12/03 rollover',
  },
];

const ANCILLARY_ROWS = [
  { src: 'BD26', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING STOCKPILE AT PLANT (5h)' },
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
    notes: 'DRILLING PRE-SPLIT (BLOCK S01, 1 hole, 29.8m)',
  },
  {
    src: 'DR12',
    site: 'BKF',
    type: 'drilling_presplit',
    notes: 'DRILLING PRE-SPLIT (BLOCK S01, 13 holes, 428.4m)',
  },
  { src: 'W10', site: 'BKF', type: 'dust_suppression', notes: 'DUST SUPPRESSION (7h)' },
  {
    src: 'EXC22',
    site: 'EXT',
    type: 'SIDECASTING',
    notes: 'SIDECASTING ON BLOCK EX12/03 (9h)',
  },
  {
    src: 'BD43',
    site: 'EXT',
    type: 'dump_area_pushing',
    notes: 'PUSHING TIPPING AREA OF HARD (8h)',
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
    notes: 'REFILLING DIESEL (BKF, EXT & PLANT, 7h)',
  },
  { src: 'WB04', site: 'EXT', type: 'dust_suppression', notes: 'DUST SUPPRESSION (4h)' },
  { src: 'WB06', site: 'EXT', type: 'dust_suppression', notes: 'DUST SUPPRESSION (4h)' },
];

const BREAKDOWN_ROWS = [
  // BKF
  { src: 'ADT91', site: 'BKF', mins: 720, reason: 'ARTICULATION SENSOR ON ORDER', sev: 'critical' },
  {
    src: 'G24',
    site: 'BKF',
    mins: 720,
    reason: 'BARLOWS WAS ON SITE WAITING FOR REPORT 1 INJECTOR DEAD',
    sev: 'critical',
  },
  { src: 'BD35', site: 'BKF', mins: 142, reason: '2HRS 22MINS HYDRAULIC OIL LEAK', sev: 'high' },
  {
    src: 'TLB04',
    site: 'BKF',
    mins: 720,
    reason: 'MACHINE 90% DONE JUST COVERS AND BONNET THEN TEST AIRCON REGAS',
    sev: 'medium',
  },
  { src: 'LDV167', site: 'BKF', mins: 720, reason: 'VEHICLE AT TOYOTA', sev: 'high' },
  { src: 'LDV28', site: 'BKF', mins: 720, reason: 'HEAD OFFICE WITH ENGINE', sev: 'critical' },
  {
    src: 'DR02',
    site: 'BKF',
    mins: 333,
    reason: '5HRS 33MINS NO AIR PRESSURE ON THE BIT',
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
    mins: 720,
    reason: '12HRS STABILIZER BAR WAITING FOR SPARES (BKF/EXT)',
    sev: 'critical',
  },
  {
    src: 'BD39',
    site: 'EXT',
    mins: 720,
    reason: '12HRS NO HYDRAULIC FUNCTIONS WORKING',
    sev: 'critical',
  },
  {
    src: 'BD34',
    site: 'EXT',
    mins: 555,
    reason: '2HRS 15MINS BUSY WITH MACHINE; 7HRS TILT CYLINDER ROD BROKEN',
    sev: 'critical',
  },
  { src: 'FB18', site: 'EXT', mins: 720, reason: 'BRAKE PIPE', sev: 'high' },
  { src: 'EXC22', site: 'EXT', mins: 39, reason: '39MINS SWITCH ITSELF', sev: 'medium' },
  {
    src: 'RDT36',
    site: 'EXT',
    mins: 240,
    reason: '4HRS LEFT SIDE BACK TYRE LOW PRESSURE',
    sev: 'medium',
  },
  // PLANT
  { src: 'L35', site: 'PLANT', mins: 720, reason: '12HRS BROKEN TRANSMISSION', sev: 'critical' },
];

const DRILL_OPERATIONS_DATA = [
  {
    src: 'DR02',
    site: 'BKF',
    block: 'S01',
    open: 22587,
    close: 22589,
    op: 'CABADIA',
    holes: 1,
    meters: 29.8,
    prodDelaysHrs: 0,
    prodDelaysMins: 0,
    engDelaysHrs: 7,
    engDelaysMins: 0,
    notes:
      'Pre-split | Worked 3h incl. checking air pressure | Delayed: 7h breakdown no bit air pressure',
    valStatus: 'WARNING',
    valNotes: 'SMU diff 2h (22587-22589); Drilling EOS reported Worked 3h',
  },
  {
    src: 'DR12',
    site: 'BKF',
    block: 'S01',
    open: 7477,
    close: 7485,
    op: 'SIZWE',
    holes: 13,
    meters: 428.4,
    prodDelaysHrs: 0,
    prodDelaysMins: 45,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'Pre-split | Worked 9h | Delayed: 45m refilling diesel',
    valStatus: 'WARNING',
    valNotes: 'SMU diff 8h (7477-7485); Drilling EOS reported Worked 9h',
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
    approval_note: '15/12/2026 Night Shift C backlog verified and approved',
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
      notes: `Production Report 15/12/2026 Night Shift C (17:45-06:00). Source report ${SOURCE_REPORT_ID}.`,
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
    closed_at: '2026-12-16T06:00:00+02:00',
    notes: '15/12/2026 Night Shift C backlog verified and closed',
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
      operator_id: resolveOperatorId('JOSIA'),
      activity_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      passes: 0,
      loads: 0,
      material_type: 'Sidecasting',
      site_id: SITES.EXT,
      daily_log_id: DAILY_LOG_ID,
      daily_log_date: SHIFT_DATE,
      notes: 'Sidecasting 9h (JOSIA)',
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
      notes: 'Plant ROM Feed 9h (CLARA)',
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
      action_taken: `Logged from 15/12/2026 Night Shift C report (${b.site})`,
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
