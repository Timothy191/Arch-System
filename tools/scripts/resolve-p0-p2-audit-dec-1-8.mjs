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
SELECT 'P0_1_PLOGS_WASTE_ZERO' AS item, COUNT(*) AS cnt
FROM public.production_logs WHERE daily_log_date BETWEEN '2026-12-01' AND '2026-12-08' AND waste_tonnes = 0
UNION ALL
SELECT 'P0_2A_MACHINES_BF_NEEDS_UPDATE', COUNT(*)
FROM public.machines
WHERE (name LIKE 'RDT-%' AND COALESCE(bin_factor, 0) <> 40.60)
   OR ((name LIKE 'DT-%' OR name LIKE 'ADT-%') AND COALESCE(bin_factor, 0) <> 20.30)
UNION ALL
SELECT 'P0_2B_HOURLY_LOADS_DEC06_NIGHT', COUNT(*)
FROM public.hourly_loads WHERE load_date = '2026-12-06' AND shift_type::text = 'night'
UNION ALL
SELECT 'P1_1_NULL_SMU_MOPS', COUNT(*)
FROM public.machine_operations
WHERE shift_date BETWEEN '2026-12-01' AND '2026-12-08' AND end_smu IS NULL
UNION ALL
SELECT 'P1_2_DT102_1000H_OFFSET', COUNT(*)
FROM public.machine_operations mo JOIN public.machines m ON m.id = mo.machine_id
WHERE m.name = 'DT-102' AND mo.shift_date BETWEEN '2026-12-03' AND '2026-12-08' AND mo.start_smu >= 16800
UNION ALL
SELECT 'P2_1_DRAFT_DELAYS', COUNT(*)
FROM public.delay_entries
WHERE delay_start_time >= '2026-12-01' AND delay_start_time < '2026-12-09' AND status = 'draft'
UNION ALL
SELECT 'P2_2_PARTIAL_ACTIVE_BREAKDOWNS', COUNT(*)
FROM public.breakdowns
WHERE date_in BETWEEN '2026-12-01' AND '2026-12-08' AND status = 'active'
  AND duration_minutes > 0 AND duration_minutes < 720 AND reason NOT ILIKE '%BREDELL%'
UNION ALL
SELECT 'P2_4_PRE_DEC_DAILY_LOGS', COUNT(*)
FROM public.daily_logs WHERE log_date < '2026-12-01';
`;

const APPLY_SQL = `
BEGIN;

-- (P0-1) Populate production_logs.waste_tonnes = ROUND(bcm_waste * 2.25, 2)
UPDATE public.production_logs pl
SET waste_tonnes = ROUND((vps.bcm_waste * 2.25)::numeric, 2)
FROM public.daily_logs dl
JOIN public.view_production_summary vps ON vps.log_date = dl.log_date AND vps.shift::text = dl.shift::text
WHERE pl.daily_log_id = dl.id
  AND dl.log_date BETWEEN '2026-12-01' AND '2026-12-08';

-- (P0-2a) Standardize legacy machines.bin_factor to coal tonnes [20, 100]
UPDATE public.machines SET bin_factor = 40.60 WHERE name LIKE 'RDT-%';
UPDATE public.machines SET bin_factor = 20.30 WHERE name LIKE 'DT-%' OR name LIKE 'ADT-%';

-- (P0-2b) Remove 5 broken excavator-level hourly_loads rows on 2026-12-06 night
DELETE FROM public.hourly_loads
WHERE load_date = '2026-12-06' AND shift_type::text = 'night';

-- (P1-1) Complete 4 verified 0h-worked truncated/missing SMU entries
UPDATE public.machine_operations mo SET end_smu = 22414
FROM public.machines m WHERE mo.machine_id = m.id AND m.name = 'DR-02' AND mo.shift_date = '2026-12-01' AND mo.shift_type::text = 'day' AND mo.end_smu IS NULL;
UPDATE public.drill_operations d SET close_hours = 22414
FROM public.machines m WHERE d.machine_id = m.id AND m.name = 'DR-02' AND d.operation_date = '2026-12-01' AND d.shift_type::text = 'day' AND d.close_hours IS NULL;

UPDATE public.machine_operations mo SET end_smu = 20206
FROM public.machines m WHERE mo.machine_id = m.id AND m.name = 'DR-06' AND mo.shift_date = '2026-12-01' AND mo.shift_type::text = 'day' AND mo.end_smu IS NULL;
UPDATE public.drill_operations d SET close_hours = 20206
FROM public.machines m WHERE d.machine_id = m.id AND m.name = 'DR-06' AND d.operation_date = '2026-12-01' AND d.shift_type::text = 'day' AND d.close_hours IS NULL;

UPDATE public.machine_operations mo SET end_smu = 6766.9
FROM public.machines m WHERE mo.machine_id = m.id AND m.name = 'CMH-LPX278' AND mo.shift_date = '2026-12-02' AND mo.shift_type::text = 'night' AND mo.end_smu IS NULL;

UPDATE public.drill_operations d SET open_hours = 7324, close_hours = 7324
FROM public.machines m WHERE d.machine_id = m.id AND m.name = 'DR-12' AND d.operation_date = '2026-12-04' AND d.shift_type::text = 'day' AND d.open_hours IS NULL;

-- (P1-2) Normalize cross-shift SMU template/digit offsets (preserving hours_worked)
UPDATE public.machine_operations mo SET start_smu = 15577, end_smu = 15586
FROM public.machines m WHERE mo.machine_id = m.id AND m.name = 'DT-103' AND mo.shift_date = '2026-12-01' AND mo.shift_type::text = 'night';
UPDATE public.machine_operations mo SET start_smu = 15586, end_smu = 15596
FROM public.machines m WHERE mo.machine_id = m.id AND m.name = 'DT-103' AND mo.shift_date = '2026-12-02' AND mo.shift_type::text = 'day';

UPDATE public.machine_operations mo SET start_smu = mo.start_smu - 1000, end_smu = mo.end_smu - 1000
FROM public.machines m WHERE mo.machine_id = m.id AND m.name = 'DT-102' AND mo.shift_date BETWEEN '2026-12-03' AND '2026-12-08' AND mo.start_smu >= 16800;

UPDATE public.machine_operations mo SET start_smu = 40397, end_smu = 40397
FROM public.machines m WHERE mo.machine_id = m.id AND m.name = 'DT-12' AND mo.shift_date IN ('2026-12-01','2026-12-02','2026-12-03') AND mo.shift_type::text = 'day' AND mo.start_smu = 44615;
UPDATE public.machine_operations mo SET start_smu = 40405, end_smu = 40405
FROM public.machines m WHERE mo.machine_id = m.id AND m.name = 'DT-12' AND mo.shift_date IN ('2026-12-04','2026-12-05') AND mo.shift_type::text = 'night' AND mo.start_smu = 44615;
UPDATE public.machine_operations mo SET start_smu = 40415, end_smu = 40415
FROM public.machines m WHERE mo.machine_id = m.id AND m.name = 'DT-12' AND mo.shift_date = '2026-12-06' AND mo.shift_type::text = 'night' AND mo.start_smu = 44615;
UPDATE public.machine_operations mo SET start_smu = 40415, end_smu = 40415
FROM public.machines m WHERE mo.machine_id = m.id AND m.name = 'DT-12' AND mo.shift_date = '2026-12-07' AND mo.shift_type::text = 'day' AND mo.start_smu = 40615;
UPDATE public.machine_operations mo SET start_smu = 40416, end_smu = 40419
FROM public.machines m WHERE mo.machine_id = m.id AND m.name = 'DT-12' AND mo.shift_date = '2026-12-08' AND mo.shift_type::text = 'day' AND mo.start_smu = 40616;

UPDATE public.machine_operations mo SET start_smu = 8410, end_smu = 8419
FROM public.machines m WHERE mo.machine_id = m.id AND m.name = 'L-50' AND mo.shift_date = '2026-12-05' AND mo.shift_type::text = 'day';
UPDATE public.machine_operations mo SET start_smu = 17209, end_smu = 17216
FROM public.machines m WHERE mo.machine_id = m.id AND m.name = 'BD-33' AND mo.shift_date = '2026-12-06' AND mo.shift_type::text = 'day';

-- (P2-1) Fix overnight-shift bug in validate_delay_entry_time() and commit all 397 Dec 1-8 delay_entries
CREATE OR REPLACE FUNCTION public.validate_delay_entry_time()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  mo_start TIMESTAMPTZ;
  mo_end TIMESTAMPTZ;
BEGIN
  IF NEW.delay_end_time IS NOT NULL THEN
    SELECT mo.shift_date::date + mo.start_time,
           COALESCE(
             CASE WHEN mo.end_time < mo.start_time
                  THEN mo.shift_date::date + INTERVAL '1 day' + mo.end_time
                  ELSE mo.shift_date::date + mo.end_time
             END,
             mo.shift_date::date + mo.start_time + INTERVAL '12 hours'
           )
    INTO mo_start, mo_end
    FROM public.machine_operations mo
    WHERE mo.id = NEW.machine_operation_id;

    IF mo_start IS NOT NULL
       AND (NEW.delay_start_time < mo_start OR NEW.delay_end_time > mo_end) THEN
      RAISE EXCEPTION 'Delay times must be within the operation''s time window';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

UPDATE public.delay_entries
SET status = 'committed', committed_at = NOW()
WHERE delay_start_time >= '2026-12-01' AND delay_start_time < '2026-12-09' AND status = 'draft';

-- (P2-2) Close partial-shift / resolved Dec 1-8 breakdowns
UPDATE public.breakdowns
SET status = 'completed',
    date_out = ((date_in + COALESCE(time_in, '06:00:00'::time)) + (duration_minutes || ' minutes')::interval)::date,
    time_out = ((date_in + COALESCE(time_in, '06:00:00'::time)) + (duration_minutes || ' minutes')::interval)::time
WHERE date_in BETWEEN '2026-12-01' AND '2026-12-08'
  AND status = 'active'
  AND duration_minutes > 0
  AND duration_minutes < 720
  AND reason NOT ILIKE '%BREDELL%';

-- (P2-3a) Register missing active mine_blocks (EX11/05, EX14/05) & backfill excavator_activity
INSERT INTO public.mine_blocks (name, code, site_id, active)
SELECT v.name, v.name, 'c7bfe7a7-6917-45cc-a1d1-37bc5b6cb9de'::uuid, true
FROM (VALUES ('EX11/05'), ('EX14/05')) AS v(name)
WHERE NOT EXISTS (SELECT 1 FROM public.mine_blocks mb WHERE mb.name = v.name);

UPDATE public.excavator_activity ea
SET block_mined_id = (SELECT id FROM public.mine_blocks WHERE name = 'EX11/05' LIMIT 1)
WHERE ea.activity_date = '2026-12-01' AND ea.shift_type::text = 'day'
  AND ea.block_mined_id IS NULL AND ea.notes LIKE '%EX11-05%';

-- (P2-3b) Register missing single-name operators & backfill operator_id on excavator_activity and dozer_rolls
WITH missing_names AS (
  SELECT DISTINCT btrim(name) AS op_name
  FROM (
    SELECT operator_name AS name FROM public.excavator_haul_logs WHERE shift_date BETWEEN '2026-12-01' AND '2026-12-08'
    UNION
    SELECT operator_name AS name FROM public.dozer_rollover_logs WHERE shift_date BETWEEN '2026-12-01' AND '2026-12-08'
  ) u
  WHERE name IS NOT NULL AND btrim(name) <> ''
    AND NOT EXISTS (
      SELECT 1 FROM public.operators o
      WHERE UPPER(o.full_name) = UPPER(btrim(name))
         OR UPPER(o.full_name) LIKE '% ' || UPPER(btrim(name))
    )
)
INSERT INTO public.operators (full_name, employee_code, role, active)
SELECT op_name, 'OP-' || UPPER(LEFT(REGEXP_REPLACE(op_name, '[^A-Za-z0-9]', '', 'g'), 8)), 'operator', true
FROM missing_names
ON CONFLICT DO NOTHING;

UPDATE public.excavator_activity ea
SET operator_id = o.id
FROM public.excavator_haul_logs h, public.operators o
WHERE ea.activity_date BETWEEN '2026-12-01' AND '2026-12-08'
  AND ea.operator_id IS NULL
  AND h.shift_date = ea.activity_date AND h.shift_type::text = ea.shift_type::text AND h.excavator_id = ea.machine_id
  AND (UPPER(o.full_name) = UPPER(btrim(h.operator_name)) OR UPPER(o.full_name) LIKE '% ' || UPPER(btrim(h.operator_name)));

-- Register any remaining operator names from machine_operations (e.g. VUSI) and backfill non-hauling excavator_activity
WITH missing_mop_ops AS (
  SELECT DISTINCT btrim(mo.operator_name) AS op_name
  FROM public.excavator_activity ea
  JOIN public.machine_operations mo ON mo.shift_date = ea.activity_date AND mo.shift_type::text = ea.shift_type::text AND mo.machine_id = ea.machine_id
  WHERE ea.activity_date BETWEEN '2026-12-01' AND '2026-12-08'
    AND ea.operator_id IS NULL
    AND mo.operator_name IS NOT NULL AND btrim(mo.operator_name) <> ''
    AND NOT EXISTS (
      SELECT 1 FROM public.operators o
      WHERE UPPER(o.full_name) = UPPER(btrim(mo.operator_name))
         OR UPPER(o.full_name) LIKE '% ' || UPPER(btrim(mo.operator_name))
    )
)
INSERT INTO public.operators (full_name, employee_code, role, active)
SELECT op_name, 'OP-' || UPPER(LEFT(REGEXP_REPLACE(op_name, '[^A-Za-z0-9]', '', 'g'), 8)), 'operator', true
FROM missing_mop_ops
ON CONFLICT DO NOTHING;

UPDATE public.excavator_activity ea
SET operator_id = o.id
FROM public.machine_operations mo, public.operators o
WHERE ea.activity_date BETWEEN '2026-12-01' AND '2026-12-08'
  AND ea.operator_id IS NULL
  AND mo.shift_date = ea.activity_date AND mo.shift_type::text = ea.shift_type::text AND mo.machine_id = ea.machine_id
  AND (UPPER(o.full_name) = UPPER(btrim(mo.operator_name)) OR UPPER(o.full_name) LIKE '% ' || UPPER(btrim(mo.operator_name)));

UPDATE public.dozer_rolls dr
SET operator_id = o.id
FROM public.dozer_rollover_logs r, public.operators o
WHERE dr.roll_date BETWEEN '2026-12-01' AND '2026-12-08'
  AND dr.operator_id IS NULL
  AND r.shift_date = dr.roll_date AND r.shift_type::text = dr.shift_type::text AND r.machine_id = dr.machine_id
  AND (UPPER(o.full_name) = UPPER(btrim(r.operator_name)) OR UPPER(o.full_name) LIKE '% ' || UPPER(btrim(r.operator_name)));

-- (P2-4) Purge pre-December (< '2026-12-01') test rows in FK-safe order
DELETE FROM public.excavator_dumper_assignments eda
USING public.excavator_activity ea
WHERE eda.excavator_activity_id = ea.id AND ea.activity_date < '2026-12-01';

DELETE FROM public.excavator_activity WHERE activity_date < '2026-12-01';
DELETE FROM public.dozer_rolls WHERE roll_date < '2026-12-01';
DELETE FROM public.dozer_rollover_logs WHERE shift_date < '2026-12-01';
DELETE FROM public.drill_operations WHERE operation_date < '2026-12-01';
DELETE FROM public.breakdowns WHERE date_in < '2026-12-01';
DELETE FROM public.engineering_notes WHERE note_date < '2026-12-01';
DELETE FROM public.machine_operations WHERE shift_date < '2026-12-01';
DELETE FROM public.hourly_loads WHERE load_date < '2026-12-01';
DELETE FROM public.plant_hourly_logs WHERE operation_date < '2026-12-01';
DELETE FROM public.plant_delays WHERE delay_date < '2026-12-01';
DELETE FROM public.production_logs WHERE daily_log_date < '2026-12-01';
DELETE FROM public.daily_logs WHERE log_date < '2026-12-01';

COMMIT;

SELECT public.refresh_production_summary();
REFRESH MATERIALIZED VIEW public.dept_production_summary;
REFRESH MATERIALIZED VIEW public.machine_utilization_weekly;
REFRESH MATERIALIZED VIEW public.view_hourly_production;
`;

const VERIFY_SQL = `
SELECT 'VER_1_PLOGS_DEC' AS chk, COUNT(*) AS rows, ROUND(SUM(coal_tonnes)::numeric,2) AS coal_t, ROUND(SUM(waste_tonnes)::numeric,2) AS waste_t
FROM public.production_logs WHERE daily_log_date BETWEEN '2026-12-01' AND '2026-12-08';

SELECT 'VER_2_DEPT_PROD_DEC' AS chk, log_count, total_coal_tonnes, total_waste_tonnes
FROM public.dept_production_summary WHERE summary_month = '2026-12-01' AND department_name = 'production';

SELECT 'VER_3_MACHINES_BF' AS chk, split_part(name,'-',1) AS cat, bin_factor, bin_factor_waste, bin_factor_coal, COUNT(*) AS cnt
FROM public.machines WHERE name ~ '^(RDT|ADT|DT)-'
GROUP BY 1,2,3,4,5 ORDER BY 2;

SELECT 'VER_3B_EACT_NULL_OP' AS chk, COUNT(*) AS null_op_cnt
FROM public.excavator_activity WHERE activity_date BETWEEN '2026-12-01' AND '2026-12-08' AND operator_id IS NULL;

SELECT 'VER_4_MOPS_ANOMALIES' AS chk,
  COUNT(*) FILTER (WHERE end_smu IS NULL) AS null_end,
  COUNT(*) FILTER (WHERE hours_worked < 0 OR hours_worked > 14) AS bad_hrs
FROM public.machine_operations WHERE shift_date BETWEEN '2026-12-01' AND '2026-12-08';

SELECT 'VER_5_DELAYS' AS chk, status, COUNT(*) FROM public.delay_entries
WHERE delay_start_time >= '2026-12-01' AND delay_start_time < '2026-12-09' GROUP BY status;

SELECT 'VER_6_BREAKDOWNS' AS chk, status, COUNT(*) FROM public.breakdowns
WHERE date_in BETWEEN '2026-12-01' AND '2026-12-08' GROUP BY status ORDER BY status;

SELECT 'VER_7_PRE_DEC_REMAINING' AS chk,
  (SELECT COUNT(*) FROM public.daily_logs WHERE log_date < '2026-12-01') AS dl,
  (SELECT COUNT(*) FROM public.production_logs WHERE daily_log_date < '2026-12-01') AS pl,
  (SELECT COUNT(*) FROM public.machine_operations WHERE shift_date < '2026-12-01') AS mo,
  (SELECT COUNT(*) FROM public.breakdowns WHERE date_in < '2026-12-01') AS bd,
  (SELECT COUNT(*) FROM public.drill_operations WHERE operation_date < '2026-12-01') AS dr;
`;

function main() {
  console.log(`=== P0-P2 Audit Resolution [${APPLY ? 'APPLY' : 'DRY-RUN'}] ===`);
  if (!APPLY) {
    console.log(execSync(`psql "${DB_URL}"`, { input: DRY_RUN_SQL }).toString());
    console.log('Dry-run complete. Re-run with --apply to execute.');
    return;
  }
  console.log(execSync(`psql "${DB_URL}" -v ON_ERROR_STOP=1`, { input: APPLY_SQL }).toString());
  console.log('=== POST-IMPLEMENTATION AUDIT VERIFICATION ===');
  console.log(execSync(`psql "${DB_URL}"`, { input: VERIFY_SQL }).toString());
}

main();
