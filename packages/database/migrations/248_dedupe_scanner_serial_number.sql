-- ============================================================================
-- Migration: 248_dedupe_scanner_serial_number.sql
-- Description: Migration 247 seeded the same device serial
--              HC660DE251203944 on both ACS-04 (Access Control Scanner) and
--              DSL-07 (Diesel Scanner). The inventory source does not record
--              DSL-07's own serial, so the duplicate is cleared rather than
--              guessed. ACS-04 keeps the serial; DSL-07 can be re-serialised
--              during its next physical audit.
-- ============================================================================

UPDATE public.equipment
SET serial_number = NULL
WHERE equip_code = 'DSL-07'
  AND serial_number = 'HC660DE251203944';
