-- ============================================================================
-- Migration: 247_seed_scanner_audit_inventory.sql
-- Description: Seed 4 Access Control Scanners (Velily Security) and
--              10 Diesel Scanners (Scanning Cards) into public.equipment.
-- ============================================================================

INSERT INTO public.equipment (
  equip_code,
  equipment_type,
  serial_number,
  manufacturer,
  model,
  department_id,
  status
)
SELECT
  v.equip_code,
  v.equipment_type,
  v.serial_number,
  'Chainway',
  'C66',
  (SELECT id FROM public.departments WHERE name = 'audit-equipment' LIMIT 1),
  v.status
FROM (
  VALUES
    ('ACS-01', 'Access Control Scanner - Velily Security', 'HC660DE250500543', 'Active'),
    ('ACS-02', 'Access Control Scanner - Velily Security', 'HC660DE250500573', 'Active'),
    ('ACS-03', 'Access Control Scanner - Velily Security', 'HC660DE251203928', 'Active'),
    ('ACS-04', 'Access Control Scanner - Velily Security', 'HC660DE251203944', 'Active'),
    ('DSL-01', 'Diesel Scanner - Scanning Cards', 'HC660DE250500583', 'Active'),
    ('DSL-02', 'Diesel Scanner - Scanning Cards', 'HC660DE251203943', 'Active'),
    ('DSL-03', 'Diesel Scanner - Scanning Cards', 'HC660DE250500529', 'Active'),
    ('DSL-04', 'Diesel Scanner - Scanning Cards', 'HC660DE251203916', 'Active'),
    ('DSL-05', 'Diesel Scanner - Scanning Cards', 'HC660DE251203941', 'Active'),
    ('DSL-06', 'Diesel Scanner - Scanning Cards', 'HC660DE251203964', 'Active'),
    ('DSL-07', 'Diesel Scanner - Scanning Cards', 'HC660DE251203944', 'Active'),
    ('DSL-08', 'Diesel Scanner - Scanning Cards', 'HC660DE251203935', 'Active'),
    ('DSL-09', 'Diesel Scanner - Scanning Cards', 'HC660DE250500577', 'Inactive'),
    ('DSL-10', 'Diesel Scanner - Scanning Cards', 'HC660DE251203937', 'Active')
) AS v(equip_code, equipment_type, serial_number, status)
ON CONFLICT (equip_code) DO UPDATE SET
  equipment_type = EXCLUDED.equipment_type,
  serial_number = EXCLUDED.serial_number,
  manufacturer = EXCLUDED.manufacturer,
  model = EXCLUDED.model,
  department_id = EXCLUDED.department_id,
  status = EXCLUDED.status;
