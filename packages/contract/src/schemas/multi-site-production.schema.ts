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

import { z } from 'zod';

export const operationalStatusEnum = z.enum([
  'ACTIVE',
  'STANDBY',
  'BREAKDOWN',
  'BREDELL',
  'NO_OPERATOR',
  'NO_SPACE',
  'OFFSITE',
]);

export const truckTallySchema = z.object({
  truck_id: z.string().uuid(),
  truck_name: z.string(),
  loads: z.number().int().nonnegative(),
});

export const excavatorHaulSchema = z.object({
  excavator_id: z.string().uuid(),
  excavator_name: z.string(),
  operator_name: z.string(),
  material_type: z.string(),
  block_id: z.string(),
  operating_hours: z.number().nonnegative(),
  delays: z.string().nullable().optional(),
  total_loads: z.number().int().nonnegative(),
  total_bcm: z.number().nonnegative(),
  total_tonnes: z.number().nonnegative(),
  rate_per_hour: z.number().nonnegative(),
  trucks: z.array(truckTallySchema),
});

export const dozerRolloverEntrySchema = z.object({
  machine_id: z.string().uuid(),
  machine_name: z.string(),
  operator_name: z.string().nullable().optional(),
  start_smu: z.number(),
  end_smu: z.number(),
  hours: z.number().nonnegative(),
  push_factor: z.number(),
  total_bcm: z.number().nonnegative(),
});

export const fleetSmuEntrySchema = z.object({
  machine_id: z.string().uuid(),
  machine_name: z.string(),
  machine_type: z.string(),
  start_smu: z.number().nullable().optional(),
  end_smu: z.number().nullable().optional(),
  hours_worked: z.number().nonnegative(),
  operator_name: z.string().nullable().optional(),
  operational_status: operationalStatusEnum,
  notes: z.string().nullable().optional(),
});

export const breakdownReportEntrySchema = z.object({
  id: z.string().uuid(),
  machine_id: z.string().uuid().nullable().optional(),
  machine_name: z.string(),
  site_code: z.string(),
  duration_hours: z.number().nonnegative(),
  reason: z.string(),
  repair_notes: z.string().nullable().optional(),
  is_operational_defect: z.boolean(),
  status: z.enum(['active', 'completed']),
});

export const ancillaryReportEntrySchema = z.object({
  machine_name: z.string(),
  site_code: z.string(),
  activity_type: z.string(),
  trip_loads: z.number().int().optional(),
  fuel_liters: z.number().optional(),
  notes: z.string().nullable().optional(),
});

export const bredellReportEntrySchema = z.object({
  machine_name: z.string(),
  reason: z.string(),
  date_in: z.string(),
});

export const multiSiteShiftReportSchema = z.object({
  meta: z.object({
    department_id: z.string().uuid(),
    shift_date: z.string(),
    shift_type: z.enum(['day', 'night']),
    status: z.enum(['open', 'closed']),
    closed_at: z.string().nullable().optional(),
    closed_by: z.string().nullable().optional(),
    notes: z.string().nullable().optional(),
  }),
  production: z.record(z.string(), z.array(excavatorHaulSchema)), // Keyed by 'BKF', 'EXT', etc.
  rollover: z.object({
    total_bcm: z.number().nonnegative(),
    entries: z.array(dozerRolloverEntrySchema),
  }),
  fleet_smu: z.record(z.string(), z.array(fleetSmuEntrySchema)), // Keyed by 'BKF', 'EXT', 'PLANT'
  ancillary: z.array(ancillaryReportEntrySchema),
  breakdowns: z.array(breakdownReportEntrySchema),
  bredell_workshop: z.array(bredellReportEntrySchema),
});

export type MultiSiteShiftReportInput = z.infer<typeof multiSiteShiftReportSchema>;

/** Canonical database row contract for `production_monthly_targets` (Migration 189). */
export const productionMonthlyTargetsSchema = z.object({
  id: z.string().uuid().optional(),
  target_month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'target_month must be in YYYY-MM format'),
  coal_target_tonnes: z.number().nonnegative().default(125000),
  waste_target_tonnes: z.number().nonnegative().default(350000),
  bcm_target: z.number().nonnegative().default(160000),
  notes: z.string().nullable().optional(),
  updated_by: z.string().uuid().nullable().optional(),
  created_at: z.string().datetime().optional(),
  updated_at: z.string().datetime().optional(),
});

export type ProductionMonthlyTarget = z.infer<typeof productionMonthlyTargetsSchema>;
