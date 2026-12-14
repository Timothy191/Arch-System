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

// cspell:disable — audit remediation script with DB identifiers and log fragments
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function loadEnv() {
  for (const rel of ['apps/portal/.env', '.env']) {
    const p = path.resolve(process.cwd(), rel);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) {
        process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
      }
    }
  }
}

loadEnv();

const DB_URL = process.env.DATABASE_POOLER_URL;
const APPLY = process.argv.includes('--apply');

if (!DB_URL) {
  console.error('Missing DATABASE_POOLER_URL');
  process.exit(1);
}

const DRY_RUN_SQL = `
SELECT 'DRY_1_EACT_BLOCK_NULL_SS02_05_06' AS step, COUNT(*) AS cnt
FROM public.excavator_activity
WHERE activity_date BETWEEN '2026-12-06' AND '2026-12-08'
  AND block_mined_id IS NULL AND notes LIKE '%SS02/05/06%'
UNION ALL
SELECT 'DRY_1_EACT_BLOCK_NULL_SS02_03_02', COUNT(*)
FROM public.excavator_activity
WHERE activity_date BETWEEN '2026-12-06' AND '2026-12-08'
  AND block_mined_id IS NULL AND notes LIKE '%SS02/03/02%'
UNION ALL
SELECT 'DRY_2_EACT_ORPHAN_ROWS', COUNT(*)
FROM public.excavator_activity
WHERE id IN (
  '30212700-bb8a-40c7-83a7-585ac5c02c89',
  'ac170e77-a9e3-4dfa-937e-f9647d404f67',
  '1a4a7a87-1b8c-4910-be7e-f477c944682e'
)
UNION ALL
SELECT 'DRY_3_EDA_ZERO_NULL', COUNT(*)
FROM public.excavator_dumper_assignments eda
JOIN public.excavator_activity ea ON ea.id = eda.excavator_activity_id
WHERE ea.activity_date = '2026-12-01' AND eda.total_loads = 0 AND eda.total_bcm IS NULL
UNION ALL
SELECT 'DRY_4_DOZER_ROLL_BD39_MISMATCH', COUNT(*)
FROM public.dozer_rolls dr
JOIN public.machines m ON m.id = dr.machine_id
WHERE m.name = 'BD-39' AND dr.roll_date = '2026-12-08' AND dr.shift_type::text = 'night'
  AND (dr.hours_operated <> 11.00 OR dr.material_moved_tonnes <> 2750.00)
UNION ALL
SELECT 'DRY_5A_DUP_ENOTE_03D', COUNT(*)
FROM public.engineering_notes WHERE id = '3c4adc67-7456-46fd-9d9b-a0c8e3ef31f1'
UNION ALL
SELECT 'DRY_5B_MISSING_ENOTES_FROM_BD', COUNT(*)
FROM public.breakdowns b
WHERE b.id IN (
  '3294d26f-9368-4700-81c1-18f542a24fa5',
  '27ba3d48-f4c7-462c-82ad-fb5ee54b99c4',
  '27e21b80-c4db-48ed-b791-f8fe33c9dd7c',
  '00e6394e-7ef1-471f-bfa1-0314c59319bf',
  'a40c69fe-7a55-462e-bab8-4e37314cd444',
  '4a8a8014-ff6c-491b-8356-328c7be6ad2a'
)
AND NOT EXISTS (
  SELECT 1 FROM public.engineering_notes en
  WHERE en.note_date = b.date_in AND en.shift_type::text = b.shift_type::text AND en.machine_id = b.machine_id
)
UNION ALL
SELECT 'DRY_6_STALE_SHIFT_STATUS', COUNT(*)
FROM public.shift_status WHERE id = 'c1cfc353-47f3-4df8-8522-8d5420528ad1';
`;

const APPLY_SQL = `
BEGIN;

-- 1. Fix NULL block_mined_id on Dec 6-8 excavator_activity
UPDATE public.excavator_activity
SET block_mined_id = '5e9b3f25-90bf-4c0f-94b6-4658db06affa'
WHERE activity_date BETWEEN '2026-12-06' AND '2026-12-08'
  AND block_mined_id IS NULL
  AND notes LIKE '%SS02/05/06%';

UPDATE public.excavator_activity
SET block_mined_id = '2d89bbba-8784-4248-9de2-4242577aa6b0'
WHERE activity_date BETWEEN '2026-12-06' AND '2026-12-08'
  AND block_mined_id IS NULL
  AND notes LIKE '%SS02/03/02%';

-- 2. Delete 3 bogus 0-load orphan excavator_activity rows with daily_log_id IS NULL
DELETE FROM public.excavator_activity
WHERE id IN (
  '30212700-bb8a-40c7-83a7-585ac5c02c89',
  'ac170e77-a9e3-4dfa-937e-f9647d404f67',
  '1a4a7a87-1b8c-4910-be7e-f477c944682e'
);

-- 3. Delete 2 bogus 0-load excavator_dumper_assignments rows on 2026-12-01
DELETE FROM public.excavator_dumper_assignments eda
USING public.excavator_activity ea
WHERE eda.excavator_activity_id = ea.id
  AND ea.activity_date = '2026-12-01'
  AND eda.total_loads = 0
  AND eda.total_bcm IS NULL;

-- 4. Sync dozer_rolls parity for BD-39 on 2026-12-08 night
UPDATE public.dozer_rolls dr
SET hours_operated = 11.00,
    material_moved_tonnes = 2750.00
FROM public.machines m
WHERE dr.machine_id = m.id
  AND m.name = 'BD-39'
  AND dr.roll_date = '2026-12-08'
  AND dr.shift_type::text = 'night';

-- 5a. Delete duplicate engineering_notes row on 2026-12-03 day
DELETE FROM public.engineering_notes
WHERE id = '3c4adc67-7456-46fd-9d9b-a0c8e3ef31f1';

-- 5b. Insert 6 missing engineering_notes rows from breakdowns
INSERT INTO public.engineering_notes (
  department_id, note_date, shift_type, issue_type, severity, machine_id,
  description, action_taken, requires_follow_up, status
)
SELECT
  b.department_id,
  b.date_in,
  b.shift_type,
  'mechanical',
  'high',
  b.machine_id,
  '[' || b.machine_name || '] ' || b.reason,
  'Logged from ' || TO_CHAR(b.date_in, 'DD/MM/YYYY') || ' ' || INITCAP(b.shift_type::text) || ' Shift report (' || COALESCE(b.site_code, 'BKF') || ')',
  true,
  'open'
FROM public.breakdowns b
WHERE b.id IN (
  '3294d26f-9368-4700-81c1-18f542a24fa5',
  '27ba3d48-f4c7-462c-82ad-fb5ee54b99c4',
  '27e21b80-c4db-48ed-b791-f8fe33c9dd7c',
  '00e6394e-7ef1-471f-bfa1-0314c59319bf',
  'a40c69fe-7a55-462e-bab8-4e37314cd444',
  '4a8a8014-ff6c-491b-8356-328c7be6ad2a'
)
AND NOT EXISTS (
  SELECT 1 FROM public.engineering_notes en
  WHERE en.note_date = b.date_in
    AND en.shift_type::text = b.shift_type::text
    AND en.machine_id = b.machine_id
);

-- 6. Delete stale Codepify QA shift_status row
DELETE FROM public.shift_status
WHERE id = 'c1cfc353-47f3-4df8-8522-8d5420528ad1';

COMMIT;

-- 7. Refresh all 5 materialized views
SELECT public.refresh_production_summary();
REFRESH MATERIALIZED VIEW public.dept_production_summary;
REFRESH MATERIALIZED VIEW public.machine_utilization_weekly;
REFRESH MATERIALIZED VIEW public.smr_latest;
REFRESH MATERIALIZED VIEW public.view_hourly_production;
`;

const VERIFY_SQL = `
SELECT 'CHK_1_EACT_NULL_DL' AS check_name, COUNT(*) AS val
FROM public.excavator_activity
WHERE activity_date BETWEEN '2026-12-01' AND '2026-12-08' AND daily_log_id IS NULL
UNION ALL
SELECT 'CHK_2_EACT_DEC6_8_NULL_BLOCK_PIT', COUNT(*)
FROM public.excavator_activity e
JOIN public.machines m ON m.id = e.machine_id
WHERE e.activity_date BETWEEN '2026-12-06' AND '2026-12-08'
  AND m.name IN ('EX-48','EX-53') AND e.block_mined_id IS NULL
UNION ALL
SELECT 'CHK_3_EDA_DEC_NULL_BCM', COUNT(*)
FROM public.excavator_dumper_assignments eda
JOIN public.excavator_activity ea ON ea.id = eda.excavator_activity_id
WHERE ea.activity_date BETWEEN '2026-12-01' AND '2026-12-08' AND eda.total_bcm IS NULL
UNION ALL
SELECT 'CHK_4_DOZER_PARITY_MISMATCH', COUNT(*)
FROM public.dozer_rollover_logs r
LEFT JOIN public.dozer_rolls dr ON dr.roll_date = r.shift_date
  AND dr.shift_type::text = r.shift_type::text AND dr.machine_id = r.machine_id
WHERE r.shift_date BETWEEN '2026-12-01' AND '2026-12-08'
  AND (dr.id IS NULL OR ABS(COALESCE(r.total_bcm,0) - COALESCE(dr.material_moved_tonnes,0)) > 0.1
    OR ABS(COALESCE(r.calculated_hours,0) - COALESCE(dr.hours_operated,0)) > 0.1)
UNION ALL
SELECT 'CHK_5_BD_VS_ENOTES_MISMATCH_SHIFTS', COUNT(*)
FROM (
  SELECT b.date_in, b.shift_type
  FROM public.breakdowns b
  WHERE b.date_in BETWEEN '2026-12-01' AND '2026-12-08'
  GROUP BY b.date_in, b.shift_type
  HAVING COUNT(DISTINCT b.id) <> (
    SELECT COUNT(*) FROM public.engineering_notes en
    WHERE en.note_date = b.date_in AND en.shift_type::text = b.shift_type::text
  )
) s
UNION ALL
SELECT 'CHK_6_STALE_SHIFT_STATUS', COUNT(*)
FROM public.shift_status WHERE id = 'c1cfc353-47f3-4df8-8522-8d5420528ad1';

SELECT 'VPS_SUMMARY' AS tag, COUNT(*) AS shifts,
  ROUND(SUM(actual_coal_tonnes)::numeric, 1) AS total_coal,
  ROUND(SUM(bcm_waste)::numeric, 1) AS total_bcm
FROM public.view_production_summary WHERE log_date BETWEEN '2026-12-01' AND '2026-12-08';

SELECT 'DEPT_PROD_DEC' AS tag, department_name, log_count, total_coal_tonnes, total_waste_tonnes
FROM public.dept_production_summary
WHERE summary_month = '2026-12-01' AND log_count > 0;
`;

function main() {
  console.log(`=== Full Audit Deterministic Remediation [${APPLY ? 'APPLY' : 'DRY-RUN'}] ===`);
  if (!APPLY) {
    console.log(execSync(`psql "${DB_URL}"`, { input: DRY_RUN_SQL }).toString());
    console.log('Dry-run complete. Re-run with --apply to execute.');
    return;
  }
  console.log(execSync(`psql "${DB_URL}" -v ON_ERROR_STOP=1`, { input: APPLY_SQL }).toString());
  console.log('=== POST-REMEDIATION VERIFICATION ===');
  console.log(execSync(`psql "${DB_URL}"`, { input: VERIFY_SQL }).toString());
}

main();
