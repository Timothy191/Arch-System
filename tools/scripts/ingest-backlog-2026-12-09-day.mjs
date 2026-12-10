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
 * Idempotent backlog ingestion for 2026-12-09 Day Shift (Shift B, 06:45-17:45)
 * Production Report (BKF + EXT + PLANT) + Drilling End-of-Shift Report.
 *
 * Usage:
 *   node tools/scripts/ingest-backlog-2026-12-09-day.mjs          # dry-run
 *   node tools/scripts/ingest-backlog-2026-12-09-day.mjs --apply  # apply + refresh matviews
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
  'EX11-04/05': '69a73922-161c-48e3-9199-57fe0c96e229',
  'EX12-04/05': 'b61a2980-702d-4d43-b240-e0ad983452da',
};

const SHIFT_DATE = '2026-12-09';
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
  GR24: 'G-24',
  GR25: 'G-25',
  D29: 'BD-29',
  LP1: 'LP-01',
  LP01: 'LP-01',
  LP08: 'LP-08',
  DT77: 'DT-77',
  DT91: 'DT-91',
  DT35: 'DT-35',
  DT30: 'DT-30',
  DT61: 'DT-61',
  DT87: 'DT-87',
  DT103: 'DT-103',
  L17: 'L-17',
  L31: 'L-31',
  L41: 'L-41',
  GENSET006: 'GEN-006',
  GENSET007: 'GEN-007',
  LDV167: 'LDV-167',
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

const SOURCE_REPORT_NARRATIVE = `09/12/2026 | 06:45-17:45 | DAY SHIFT / B
BKF: EXC22 IB 5ADTs (SS02-05/06, ADRIAN) 104 loads = 1,456m3 (6h; 2h campaign, 2h assistant construction); EXC48 IB 4ADTs (SS02-05/06, SAMSON) 26 loads = 364m3 (2h; 6h service, 1h campaign, 1h tramming); EXC53 RH 4ADTs (SS02-03/02, MTHETHWA) 97 loads = 1,358m3 (6h; 2h campaign); EXC53 4#UPPER 6ADTs (SS02-03/02, MTHETHWA) 42 loads = 852.6t (2h). NO ROLLOVER. DR12 drilling OB (SS04-02/03).
EXTENSION: EXC21 2#LOWER 4RDTs (EX11-04/05, PHIRI) 67 loads = 2,720.2t (9h; 1h30m campaign); EXC39 2#LOWER 4RDTs (EX11-04/05, THABANG) 84 loads = 3,410.4t (9h; 1h30m campaign); EXC24 sidecasting coal (5h).
ROLLOVER (OLD STOCKPILE): BD29 5h x 250 = 1,250; BD33 8h x 250 = 2,000; BD34 7h x 250 = 1,750; BD39 7h x 250 = 1,750 (Total 6,750 BCM).
PLANT: ADT12-15, ADT30, ADT42, ADT61, FEL17, FEL22, FEL31, FEL35, FEL36, FEL41, FEL48, FEL50, FEL58, FEL59, FEL60, EXC12, CR006, TLB04, GENSET006, GENSET007, LP12.
DRILLING END OF SHIFT: DR06 (Given, EX12-04/05, O/B, 20313-20320, 10 holes, 218.9m, 7h worked, 1h30m drill bit worn out + 1h diesel); DR02 (Banele, EX12-04/05, O/B, 22497-22503, 14 holes, 282.1m, 6h worked, 1h diesel + 2h safety awareness); DR12 (Achieve, SS04-02/03, O/B, 7389-7394, 21 holes, 240.6m, 5h worked, 2h30m diesel + 2h safety awareness); DR07 waiting for final drive from H.O. Corrected meter typos: BD29 34111-34126->34116, G25 06156-061463->6163, FB25 00367-0036->367, EXC12 44415-44421(7)->6h SMU diff.`;

const MACHINE_HOURS_DATA = [
  // BKF (24)
  { src: 'EXC22', site: 'BKF', op: 'ADRIAN', start: 47639, end: 47647, hrs: 8, status: 'ACTIVE' },
  {
    src: 'EXC48',
    site: 'BKF',
    op: 'SAMSON',
    start: 16009,
    end: 16011,
    hrs: 2,
    status: 'ACTIVE',
    valNotes: 'Service/SAMSON',
  },
  { src: 'EXC53', site: 'BKF', op: 'MTHETHWA', start: 50944, end: 50953, hrs: 9, status: 'ACTIVE' },
  { src: 'BD26', site: 'BKF', op: null, start: 29052, end: 29052, hrs: 0, status: 'BREAKDOWN' },
  { src: 'BD35', site: 'BKF', op: 'JABULANI', start: 19226, end: 19233, hrs: 7, status: 'ACTIVE' },
  { src: 'BD43', site: 'BKF', op: 'THULANI', start: 15206, end: 15213, hrs: 7, status: 'ACTIVE' },
  { src: 'G24', site: 'BKF', op: 'HOLLMAN', start: 13947, end: 13953, hrs: 6, status: 'ACTIVE' },
  { src: 'ADT34', site: 'BKF', op: 'DAVID', start: 38860, end: 38869, hrs: 9, status: 'ACTIVE' },
  { src: 'ADT35', site: 'BKF', op: null, start: 32921, end: 32921, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'ADT46',
    site: 'BKF',
    op: 'CHRISTINE',
    start: 36111,
    end: 36118,
    hrs: 7,
    status: 'ACTIVE',
  },
  { src: 'ADT69', site: 'BKF', op: 'THABO', start: 38719, end: 38728, hrs: 9, status: 'ACTIVE' },
  { src: 'ADT73', site: 'BKF', op: 'VUSI', start: 31634, end: 31643, hrs: 9, status: 'ACTIVE' },
  { src: 'ADT77', site: 'BKF', op: null, start: 11, end: 11, hrs: 0, status: 'BREAKDOWN' },
  { src: 'ADT79', site: 'BKF', op: 'AARON', start: 29574, end: 29582, hrs: 8, status: 'ACTIVE' },
  { src: 'ADT80', site: 'BKF', op: 'ZINHLE', start: 32120, end: 32127, hrs: 7, status: 'ACTIVE' },
  { src: 'ADT87', site: 'BKF', op: 'HAZEL', start: 31542, end: 31548, hrs: 6, status: 'ACTIVE' },
  { src: 'ADT91', site: 'BKF', op: null, start: 27797, end: 27797, hrs: 0, status: 'BREAKDOWN' },
  { src: 'DT102', site: 'BKF', op: 'THOKO', start: 16936, end: 16943, hrs: 7, status: 'ACTIVE' },
  {
    src: 'DT103',
    site: 'BKF',
    op: 'NTOMBIZODWA',
    start: 15684,
    end: 15691,
    hrs: 7,
    status: 'ACTIVE',
  },
  { src: 'CKN04', site: 'BKF', op: null, start: 1327, end: 1327, hrs: 0, status: 'STANDBY' },
  { src: 'WB10', site: 'BKF', op: 'GIFT', start: 30689, end: 30689, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'DR12',
    site: 'BKF',
    op: 'ACHIEVE',
    start: 7389,
    end: 7394,
    hrs: 5,
    status: 'ACTIVE',
    blockDrilled: 'SS04-02/03',
    holesDrilled: 21,
    metersDrilled: 240.6,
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

  // EXT (31)
  { src: 'EXC21', site: 'EXT', op: 'PHIRI', start: 52763, end: 52772, hrs: 9, status: 'ACTIVE' },
  {
    src: 'EXC24',
    site: 'EXT',
    op: 'MFANAFUTHI',
    start: 43211,
    end: 43216,
    hrs: 5,
    status: 'ACTIVE',
  },
  { src: 'EXC39', site: 'EXT', op: 'THABANG', start: 25731, end: 25740, hrs: 9, status: 'ACTIVE' },
  {
    src: 'BD29',
    site: 'EXT',
    op: 'BAFANA',
    start: 34111,
    end: 34116,
    hrs: 5,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected typo 34126 -> 34116 (matches rollover 5h)',
  },
  { src: 'BD33', site: 'EXT', op: 'MABUNDA', start: 17263, end: 17271, hrs: 8, status: 'ACTIVE' },
  { src: 'BD34', site: 'EXT', op: 'SILAS', start: 35070, end: 35077, hrs: 7, status: 'ACTIVE' },
  { src: 'BD39', site: 'EXT', op: 'RAPHAEL', start: 25544, end: 25551, hrs: 7, status: 'ACTIVE' },
  { src: 'RDT17', site: 'EXT', op: 'SHADRACK', start: 22553, end: 22561, hrs: 8, status: 'ACTIVE' },
  { src: 'RDT20', site: 'EXT', op: 'ABRAM', start: 21104, end: 21114, hrs: 10, status: 'ACTIVE' },
  { src: 'RDT25', site: 'EXT', op: 'LINDA', start: 15323, end: 15332, hrs: 9, status: 'ACTIVE' },
  { src: 'RDT26', site: 'EXT', op: 'EMMANUEL', start: 15553, end: 15562, hrs: 9, status: 'ACTIVE' },
  { src: 'RDT34', site: 'EXT', op: 'STANLEY', start: 25103, end: 25111, hrs: 8, status: 'ACTIVE' },
  { src: 'RDT35', site: 'EXT', op: 'CLIFFORD', start: 25423, end: 25430, hrs: 7, status: 'ACTIVE' },
  { src: 'RDT36', site: 'EXT', op: 'LINDA', start: 25647, end: 25656, hrs: 9, status: 'ACTIVE' },
  { src: 'RDT37', site: 'EXT', op: 'LINDO', start: 24475, end: 24479, hrs: 4, status: 'ACTIVE' },
  { src: 'RDT39', site: 'EXT', op: null, start: 24952, end: 24952, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'G25',
    site: 'EXT',
    op: 'SIYABONGA',
    start: 6156,
    end: 6163,
    hrs: 7,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Corrected typo 061463 -> 6163 (7h worked)',
  },
  {
    src: 'DR02',
    site: 'EXT',
    op: 'BANELE',
    start: 22497,
    end: 22503,
    hrs: 6,
    status: 'ACTIVE',
    blockDrilled: 'EX12-04/05',
    holesDrilled: 14,
    metersDrilled: 282.1,
  },
  {
    src: 'DR06',
    site: 'EXT',
    op: 'GIVEN',
    start: 20313,
    end: 20320,
    hrs: 7,
    status: 'ACTIVE',
    blockDrilled: 'EX12-04/05',
    holesDrilled: 10,
    metersDrilled: 218.9,
    valStatus: 'WARNING',
    valNotes: 'Machine hours listed open 20312; Drilling EOS listed 20313-20320 (7h)',
  },
  { src: 'DR07', site: 'EXT', op: null, start: 19534, end: 19534, hrs: 0, status: 'BREAKDOWN' },
  {
    src: 'DR08',
    site: 'EXT',
    op: 'ELIJAH',
    start: 545,
    end: 552,
    hrs: 7,
    status: 'ACTIVE',
    holesDrilled: 0,
    metersDrilled: 0,
  },
  { src: 'FB18', site: 'EXT', op: 'THULANI', start: 36058, end: 36061, hrs: 3, status: 'ACTIVE' },
  {
    src: 'FB25',
    site: 'EXT',
    op: 'SIZWE',
    start: 367,
    end: 367,
    hrs: 0,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: "Closing SMU unreadable (DIDN'T GET)",
  },
  { src: 'WB004', site: 'EXT', op: 'TEBOHO', start: 29938, end: 29939, hrs: 1, status: 'ACTIVE' },
  { src: 'WB006', site: 'EXT', op: 'CALVIN', start: 43953, end: 43956, hrs: 3, status: 'ACTIVE' },
  { src: 'CPC LP05', site: 'EXT', op: null, start: 5362, end: 5362, hrs: 0, status: 'STANDBY' },
  { src: 'LPX59', site: 'EXT', op: null, start: 2500.2, end: 2500.2, hrs: 0, status: 'STANDBY' },
  { src: 'LPX107', site: 'EXT', op: null, start: 17299, end: 17299, hrs: 0, status: 'STANDBY' },
  { src: 'LPX144', site: 'EXT', op: null, start: 7841.5, end: 7841.5, hrs: 0, status: 'STANDBY' },

  // PLANT (24)
  { src: 'ADT12', site: 'PLANT', op: null, start: 40619, end: 40619, hrs: 0, status: 'STANDBY' },
  { src: 'ADT13', site: 'PLANT', op: 'JANE', start: 41613, end: 41618, hrs: 5, status: 'ACTIVE' },
  {
    src: 'ADT14',
    site: 'PLANT',
    op: 'STANLEY',
    start: 29777,
    end: 29777,
    hrs: 0,
    status: 'STANDBY',
  },
  {
    src: 'ADT15',
    site: 'PLANT',
    op: 'THEMBELIHLE',
    start: 44365,
    end: 44372,
    hrs: 7,
    status: 'ACTIVE',
  },
  { src: 'ADT30', site: 'PLANT', op: 'GRANNY', start: 40493, end: 40496, hrs: 3, status: 'ACTIVE' },
  {
    src: 'ADT42',
    site: 'PLANT',
    op: 'BUSISIWE',
    start: 46865,
    end: 46872,
    hrs: 7,
    status: 'ACTIVE',
  },
  { src: 'ADT61', site: 'PLANT', op: 'SOPHY', start: 50764, end: 50765, hrs: 1, status: 'ACTIVE' },
  { src: 'FEL17', site: 'PLANT', op: null, start: 48728, end: 48728, hrs: 0, status: 'BREAKDOWN' },
  { src: 'FEL22', site: 'PLANT', op: null, start: 44759, end: 44759, hrs: 0, status: 'STANDBY' },
  { src: 'FEL31', site: 'PLANT', op: 'THEMBA', start: 33787, end: 33791, hrs: 4, status: 'ACTIVE' },
  { src: 'FEL35', site: 'PLANT', op: 'SFISO', start: 23006, end: 23006, hrs: 0, status: 'STANDBY' },
  { src: 'FEL36', site: 'PLANT', op: 'JAN', start: 22955, end: 22964, hrs: 9, status: 'ACTIVE' },
  { src: 'FEL41', site: 'PLANT', op: null, start: 16069, end: 16069, hrs: 0, status: 'STANDBY' },
  { src: 'FEL48', site: 'PLANT', op: 'BAFANA', start: 23172, end: 23178, hrs: 6, status: 'ACTIVE' },
  { src: 'FEL50', site: 'PLANT', op: 'CLASS', start: 8489, end: 8495, hrs: 6, status: 'ACTIVE' },
  { src: 'FEL58', site: 'PLANT', op: 'SFISO', start: 2742, end: 2750, hrs: 8, status: 'ACTIVE' },
  { src: 'FEL59', site: 'PLANT', op: 'KOPANO', start: 1795, end: 1802, hrs: 7, status: 'ACTIVE' },
  { src: 'FEL60', site: 'PLANT', op: 'THABO', start: 81, end: 91, hrs: 10, status: 'ACTIVE' },
  {
    src: 'EXC12',
    site: 'PLANT',
    op: 'VUSI',
    start: 44415,
    end: 44421,
    hrs: 6,
    status: 'ACTIVE',
    valStatus: 'WARNING',
    valNotes: 'Source reported (7h) vs SMU diff 6h (44415-44421)',
  },
  { src: 'CR006', site: 'PLANT', op: 'THULANI', start: 7328, end: 7331, hrs: 3, status: 'ACTIVE' },
  { src: 'TLB04', site: 'PLANT', op: null, start: 21131, end: 21131, hrs: 0, status: 'BREAKDOWN' },
  { src: 'GENSET006', site: 'PLANT', op: null, start: 599, end: 599, hrs: 0, status: 'STANDBY' },
  { src: 'GENSET007', site: 'PLANT', op: null, start: 627, end: 627, hrs: 0, status: 'STANDBY' },
  { src: 'LP12', site: 'PLANT', op: null, start: 5625, end: 5625, hrs: 0, status: 'STANDBY' },
];

const EXCAVATOR_GROUPS = [
  {
    src: 'EXC22',
    site: 'BKF',
    block: 'SS02-05/06',
    blockKey: 'SS02-05/06',
    material: 'IB',
    actMaterial: 'Waste',
    op: 'ADRIAN',
    hrs: 6,
    unit: 'bcm',
    perLoad: 14.0,
    delaysText: 'DUE TO CAMPAIGN FOR 2HRS; ASSISTANT CONSTRUCTION FOR 2HRS',
    trucks: [
      { src: 'ADT69', loads: 21 },
      { src: 'ADT79', loads: 22 },
      { src: 'ADT87', loads: 17 },
      { src: 'DT102', loads: 23 },
      { src: 'DT103', loads: 21 },
    ],
  },
  {
    src: 'EXC48',
    site: 'BKF',
    block: 'SS02-05/06',
    blockKey: 'SS02-05/06',
    material: 'IB',
    actMaterial: 'Waste',
    op: 'SAMSON',
    hrs: 2,
    unit: 'bcm',
    perLoad: 14.0,
    delaysText: 'WAS ON SERVICE FOR 6HRS; CAMPAIGN 1HRS; TRAMMING TO PIT FOR 1HR',
    trucks: [
      { src: 'ADT79', loads: 5 },
      { src: 'ADT87', loads: 7 },
      { src: 'DT102', loads: 6 },
      { src: 'DT103', loads: 8 },
    ],
  },
  {
    src: 'EXC53',
    site: 'BKF',
    block: 'SS02-03/02',
    blockKey: 'SS02-03/02',
    material: 'RH',
    actMaterial: 'Waste',
    op: 'MTHETHWA',
    hrs: 6,
    unit: 'bcm',
    perLoad: 14.0,
    delaysText: 'DUE TO CAMPAIGN FOR 2HRS',
    trucks: [
      { src: 'ADT34', loads: 26 },
      { src: 'ADT46', loads: 23 },
      { src: 'ADT73', loads: 25 },
      { src: 'ADT80', loads: 23 },
    ],
  },
  {
    src: 'EXC53',
    site: 'BKF',
    block: 'SS02-03/02 (4#UPPER)',
    blockKey: 'SS02-03/02',
    material: '4# Upper',
    actMaterial: 'Coal',
    op: 'MTHETHWA',
    hrs: 2,
    unit: 'tonnes',
    perLoad: 20.3,
    delaysText: null,
    trucks: [
      { src: 'ADT34', loads: 9 },
      { src: 'ADT46', loads: 9 },
      { src: 'ADT69', loads: 6 },
      { src: 'ADT73', loads: 8 },
      { src: 'ADT79', loads: 2 },
      { src: 'ADT80', loads: 8 },
    ],
  },
  {
    src: 'EXC21',
    site: 'EXT',
    block: 'EX11-04/05',
    blockKey: 'EX11-04/05',
    material: '2# Lower',
    actMaterial: 'Coal',
    op: 'PHIRI',
    hrs: 9,
    unit: 'tonnes',
    perLoad: 40.6,
    delaysText: 'DUE TO CAMPAIGN FOR 1HR 30MINS',
    trucks: [
      { src: 'RDT34', loads: 21 },
      { src: 'RDT35', loads: 19 },
      { src: 'RDT36', loads: 18 },
      { src: 'RDT37', loads: 9 },
    ],
  },
  {
    src: 'EXC39',
    site: 'EXT',
    block: 'EX11-04/05',
    blockKey: 'EX11-04/05',
    material: '2# Lower',
    actMaterial: 'Coal',
    op: 'THABANG',
    hrs: 9,
    unit: 'tonnes',
    perLoad: 40.6,
    delaysText: 'DUE TO CAMPAIGN FOR 1HR 30MINS',
    trucks: [
      { src: 'RDT17', loads: 20 },
      { src: 'RDT20', loads: 22 },
      { src: 'RDT25', loads: 20 },
      { src: 'RDT26', loads: 22 },
    ],
  },
];

const ROLLOVER_ROWS = [
  {
    src: 'BD29',
    site: 'EXT',
    op: 'BAFANA',
    start: 34111,
    end: 34116,
    hrs: 5,
    factor: 250,
    bcm: 1250,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD33',
    site: 'EXT',
    op: 'MABUNDA',
    start: 17263,
    end: 17271,
    hrs: 8,
    factor: 250,
    bcm: 2000,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD34',
    site: 'EXT',
    op: 'SILAS',
    start: 35070,
    end: 35077,
    hrs: 7,
    factor: 250,
    bcm: 1750,
    note: 'Old stockpile rollover',
  },
  {
    src: 'BD39',
    site: 'EXT',
    op: 'RAPHAEL',
    start: 25544,
    end: 25551,
    hrs: 7,
    factor: 250,
    bcm: 1750,
    note: 'Old stockpile rollover',
  },
];

const ANCILLARY_ROWS = [
  { src: 'BD35', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING DUMPING AREA (7h)' },
  { src: 'BD43', site: 'BKF', type: 'dump_area_pushing', notes: 'PUSHING DUMPING AREA (7h)' },
  { src: 'FB25', site: 'BKF', type: 'diesel_refueling', notes: 'REFILLING DIESEL (BKF & EXT)' },
  {
    src: 'DR12',
    site: 'BKF',
    type: 'drilling_ob',
    notes: 'DRILLING OB (SS04-02/03, 21 holes, 240.6m)',
  },
  { src: 'EXC24', site: 'EXT', type: 'SIDECASTING', notes: 'SIDECASTING COAL (5HRS)' },
  { src: 'G25', site: 'EXT', type: 'haul_road_maintenance', notes: 'MAINTAINING HAUL ROADS (7h)' },
  { src: 'FB18', site: 'EXT', type: 'diesel_refueling', notes: 'REFILLING DIESEL (3h)' },
  {
    src: 'WB004',
    site: 'EXT',
    type: 'water_bowser_gooseneck',
    loads: 1,
    notes: '1 GOOSENECK LOAD',
  },
  {
    src: 'WB006',
    site: 'EXT',
    type: 'water_bowser_gooseneck',
    loads: 1,
    notes: '1 GOOSENECK LOAD',
  },
  {
    src: 'DR02',
    site: 'EXT',
    type: 'drilling_ob',
    notes: 'DRILLING OB (EX12-04/05, 14 holes, 282.1m)',
  },
  {
    src: 'DR06',
    site: 'EXT',
    type: 'drilling_ob',
    notes: 'DRILLING OB (EX12-04/05, 10 holes, 218.9m)',
  },
];

const BREAKDOWN_ROWS = [
  // BKF
  { src: 'EXC48', site: 'BKF', mins: 300, reason: '05HRS SERVICE', sev: 'medium' },
  { src: 'ADT87', site: 'BKF', mins: 60, reason: '01HR SPEED SENSOR', sev: 'medium' },
  {
    src: 'ADT91',
    site: 'BKF',
    mins: 720,
    reason: '12HRS MIDDLE AXLE FAILURE SEND TO BREDELL FOR REPAIRS',
    sev: 'critical',
  },
  {
    src: 'WB10',
    site: 'BKF',
    mins: 720,
    reason: '12HRS OIL COOLER DAMAGED SEND TO BREDELL',
    sev: 'critical',
  },
  { src: 'LDV28', site: 'BKF', mins: 720, reason: '12HRS ENGINE FAILURE', sev: 'critical' },
  { src: 'LDV167', site: 'BKF', mins: 720, reason: '12HRS VEHICLE AT TOYOTA', sev: 'high' },
  { src: 'DR12', site: 'BKF', mins: 120, reason: '02HRS HYDRAULIC OIL LEAKS', sev: 'high' },
  { src: 'DT87', site: 'BKF', mins: 120, reason: '02HRS SERVICE (DT87)', sev: 'medium' },
  // BREDELL (BKF/EXT)
  {
    src: 'BD26',
    site: 'BREDELL',
    mins: 720,
    reason: 'ENGINE FAILURE (AT BREDELL)',
    sev: 'critical',
  },
  {
    src: 'DT35',
    site: 'BREDELL',
    mins: 720,
    reason: 'REAR CRANK SEAL LEAKING (AT BREDELL)',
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
    src: 'LP01',
    site: 'BREDELL',
    mins: 720,
    reason: 'NO 220 VOLT GENERATOR NOT WORKING (AT BREDELL)',
    sev: 'medium',
  },
  {
    src: 'LP08',
    site: 'BREDELL',
    mins: 720,
    reason: 'NO 220 VOLT GENERATOR NOT WORKING (AT BREDELL)',
    sev: 'medium',
  },
  // EXT
  {
    src: 'EXC24',
    site: 'EXT',
    mins: 190,
    reason: '02H30 ELECTRICAL SENSOR; 40MINS OIL LEAK',
    sev: 'high',
  },
  { src: 'DR02', site: 'EXT', mins: 120, reason: '02HRS PULL UP SENSOR', sev: 'high' },
  {
    src: 'DR07',
    site: 'EXT',
    mins: 720,
    reason: '12HRS WAITING FOR FINAL DRIVE FROM H.O',
    sev: 'critical',
  },
  { src: 'RDT37', site: 'EXT', mins: 240, reason: '04HRS SERVICE', sev: 'medium' },
  { src: 'RDT39', site: 'EXT', mins: 720, reason: '12HRS BUCKER REPAIRS', sev: 'critical' },
  { src: 'G25', site: 'EXT', mins: 120, reason: '02HRS MAINTENANCE', sev: 'medium' },
  { src: 'DR06', site: 'EXT', mins: 240, reason: '04HRS DRILL BIT WORN OUT', sev: 'high' },
  // PLANT
  {
    src: 'TLB04',
    site: 'PLANT',
    mins: 720,
    reason: '12HRS ENGINE REMOVED AND SEND FOR REPAIRS',
    sev: 'critical',
  },
  { src: 'DT30', site: 'PLANT', mins: 150, reason: '02H30 SERVICE', sev: 'medium' },
  { src: 'DT61', site: 'PLANT', mins: 480, reason: '08HRS SERVICE', sev: 'medium' },
  { src: 'L41', site: 'PLANT', mins: 180, reason: '03HRS SERVICE', sev: 'medium' },
  { src: 'L31', site: 'PLANT', mins: 360, reason: '06HRS LOOSING POWER', sev: 'high' },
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
    src: 'DR06',
    site: 'EXT',
    block: 'EX12-04/05',
    open: 20313,
    close: 20320,
    op: 'GIVEN',
    holes: 10,
    meters: 218.9,
    prodDelaysHrs: 1,
    prodDelaysMins: 0,
    engDelaysHrs: 1,
    engDelaysMins: 30,
    notes: 'O/B | Worked 7h | Delays: 1h30m drill bit worn out; 1h waiting for diesel',
    valStatus: 'WARNING',
    valNotes: 'Machine hours listed open 20312; Drilling EOS listed 20313-20320 (7h)',
  },
  {
    src: 'DR02',
    site: 'EXT',
    block: 'EX12-04/05',
    open: 22497,
    close: 22503,
    op: 'BANELE',
    holes: 14,
    meters: 282.1,
    prodDelaysHrs: 3,
    prodDelaysMins: 0,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'O/B | Worked 6h | Delays: 1h waiting for diesel; 2h safety awareness',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR12',
    site: 'BKF',
    block: 'SS04-02/03',
    open: 7389,
    close: 7394,
    op: 'ACHIEVE',
    holes: 21,
    meters: 240.6,
    prodDelaysHrs: 4,
    prodDelaysMins: 30,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'O/B | Worked 5h | Delays: 2h30m waiting for diesel; 2h safety awareness',
    valStatus: 'PASS',
    valNotes: null,
  },
  {
    src: 'DR07',
    site: 'EXT',
    block: 'EX12-04/05',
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
    block: 'EX12-04/05',
    open: 545,
    close: 552,
    op: 'ELIJAH',
    holes: 0,
    meters: 0,
    prodDelaysHrs: 0,
    prodDelaysMins: 0,
    engDelaysHrs: 0,
    engDelaysMins: 0,
    notes: 'No Drilling EOS provided for DR-08 (SMU 545-552, 7h)',
    valStatus: 'WARNING',
    valNotes: 'Active in machine hours (7h) without separate Drilling EOS entry',
  },
];

async function ensureMachineRegistered(name, siteId) {
  const existing = await rest(
    'GET',
    `machines?name=eq.${encodeURIComponent(name)}&select=id,name,machine_type`
  );
  if (existing.length > 0) return existing[0];
  const [created] = await rest('POST', 'machines', {
    department_id: PRODUCTION_DEPT_ID,
    name,
    machine_type: 'Other',
    active: true,
    site_id: siteId,
  });
  console.log(`➕ Registered missing machine: ${created.name} (${created.id})`);
  return created;
}

async function main() {
  if (isApply) {
    await ensureMachineRegistered('LDV-167', SITES.BKF);
  }

  const machines = await rest('GET', 'machines?select=id,name,machine_type');
  const machineMap = new Map(machines.map((m) => [m.name.toUpperCase(), m]));
  const operators = await rest('GET', 'operators?select=id,full_name');
  const opMap = new Map(operators.map((o) => [o.full_name.trim().toUpperCase(), o.id]));

  function resolveMachine(src) {
    const canon = canonicalize(src);
    const m = machineMap.get(canon.toUpperCase());
    if (!m) {
      if (!isApply && canon === 'LDV-167') {
        return { id: 'DRY-RUN-LDV-167', name: 'LDV-167', machine_type: 'Other' };
      }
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
  resolveMachine('EXC24');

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
  const wasteTonnes = Number((totalBcm * 2.25).toFixed(2));
  const totalRolloverBcm = ROLLOVER_ROWS.reduce((s, r) => s + r.bcm, 0);

  console.log(
    `✅ All ${MACHINE_HOURS_DATA.length} machines resolved (LDV-167 auto-registers on --apply)`
  );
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
    approval_note: '09/12/2026 Day Shift B backlog verified and approved',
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
      notes: `Production Report 09/12/2026 Day Shift B (06:45-17:45). Source report ${SOURCE_REPORT_ID}.`,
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
    notes: '09/12/2026 Day Shift B backlog verified and closed',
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
  console.log(`5. excavator_haul_logs (${EXCAVATOR_GROUPS.length}) + tallies synced`);

  // 6. excavator_activity (grouped per excavator to avoid dual-material overwrites) + excavator_dumper_assignments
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
      .reduce((s, g) => s + g.trucks.reduce((a, t) => a + t.loads * g.perLoad, 0), 0);
    const hasCoal = groups.some((g) => g.actMaterial === 'Coal');
    const primary = groups[0];
    const notes = groups
      .map((g) => {
        const loads = g.trucks.reduce((a, t) => a + t.loads, 0);
        const vol =
          g.unit === 'tonnes'
            ? `${(loads * g.perLoad).toFixed(1)}t`
            : `${Math.round(loads * g.perLoad)}m3`;
        return `${g.material} ${loads} loads / ${vol}, ${g.hrs}h`;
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
      notes: `${primary.blockKey} (${notes})`,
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
    for (const g of groups) {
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
  }

  const ex24 = resolveMachine('EXC24');
  if (!actByExc.has(ex24.id)) {
    await rest('POST', 'excavator_activity', {
      department_id: PRODUCTION_DEPT_ID,
      machine_id: ex24.id,
      operator_id: resolveOperatorId('MFANAFUTHI'),
      activity_date: SHIFT_DATE,
      shift_type: SHIFT_TYPE,
      passes: 0,
      loads: 0,
      material_type: 'Sidecasting',
      site_id: SITES.EXT,
      daily_log_id: DAILY_LOG_ID,
      daily_log_date: SHIFT_DATE,
      notes: 'Sidecasting coal 5h (MFANAFUTHI)',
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
      notes: 'Plant ROM Feed (VUSI)',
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
      action_taken: `Logged from 09/12/2026 Day Shift B report (${b.site})`,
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
  }
}

main().catch((err) => {
  console.error('❌ Ingestion failed:', err.message || err);
  process.exit(1);
});
