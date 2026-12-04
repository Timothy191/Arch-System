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

export const dailyLogSchema = z.object({
  shift: z.enum(['day', 'night']),
  notes: z.string().optional().or(z.literal('')),
});

export const drillingDailyLogSchema = z.object({
  shift: z.enum(['day', 'night']),
  holesDrilled: z
    .number({ message: 'Holes drilled must be a number' })
    .int('Holes drilled must be an integer')
    .min(0, 'Holes drilled must be ≥ 0')
    .max(500, 'Unrealistic single-shift count'),
  totalDepthMeters: z
    .number({ message: 'Total depth must be a number' })
    .min(0, 'Total depth must be ≥ 0')
    .max(5000, 'Max depth exceeded'),
  penetrationRate: z.number().min(0, 'Penetration rate must be positive').max(100).optional(),
  bitWearPercentage: z
    .number()
    .min(0, 'Bit wear cannot be negative')
    .max(100, 'Bit wear cannot exceed 100%')
    .optional(),
  drillPatternId: z.string().max(50).optional().or(z.literal('')),
  delayCategory: z
    .enum(['none', 'bit_replacement', 'rod_jam', 'collar_setup', 'mechanical_breakdown', 'weather'])
    .default('none'),
  delayMinutes: z
    .number()
    .int('Delay minutes must be an integer')
    .min(0, 'Delay minutes must be ≥ 0')
    .max(720, 'Delay cannot exceed 12 hours')
    .default(0),
  notes: z.string().max(2000, 'Notes cannot exceed 2000 characters').optional().or(z.literal('')),
});

export const productionDailyLogSchema = z.object({
  shift: z.enum(['day', 'night']),
  actualCoalTonnes: z
    .number({ message: 'Coal tonnage must be a number' })
    .min(0, 'Tonnage must be ≥ 0')
    .max(100000, 'Unrealistic single-shift tonnage')
    .default(0),
  actualWasteTonnes: z
    .number({ message: 'Waste tonnage must be a number' })
    .min(0, 'Tonnage must be ≥ 0')
    .max(200000, 'Unrealistic single-shift tonnage')
    .default(0),
  notes: z.string().max(2000, 'Notes cannot exceed 2000 characters').optional().or(z.literal('')),
});

export const dozerRollSchema = z.object({
  departmentId: z.string().uuid('Invalid department ID'),
  machineId: z.string().uuid('Please select a dozer'),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format'),
  shiftType: z.enum(['day', 'night']),
  bladePasses: z.number().int().min(0, 'Blade passes must be a positive integer'),
  pushCount: z.number().int().min(0, 'Push count must be a positive integer'),
  hoursOperated: z
    .number()
    .min(0, 'Hours operated must be positive')
    .max(24, 'Hours operated cannot exceed 24'),
  area: z.number().min(0, 'Area must be positive'),
});

export const createBreakdownSchema = z.object({
  fleet_id: z.string().min(1, 'Fleet ID is required'),
  machine_name: z.string().optional(),
  machine_type: z.string().min(1, 'Machine type is required'),
  date_in: z.string().min(1, 'Date in is required'),
  time_in: z.string().min(1, 'Time in is required'),
  reason: z.string().min(1, 'Reason is required'),
  delay_hours: z.number().min(0).max(12, 'Shift delay cannot exceed 12 hours').optional(),
  shift_type: z.enum(['day', 'night']).optional(),
});

export const bookOutSchema = z.object({
  date_out: z.string().min(1, 'Date out is required'),
  time_out: z.string().min(1, 'Time out is required'),
  repair_notes: z.string().optional(),
  delay_hours: z.number().min(0).max(12, 'Shift delay cannot exceed 12 hours').optional(),
});

export const directCheckoutSchema = z.object({
  fleet_id: z.string().min(1, 'Fleet ID is required'),
  machine_type: z.string().min(1, 'Machine type is required'),
  date_out: z.string().min(1, 'Date out is required'),
  time_out: z.string().min(1, 'Time out is required'),
  reason: z.string().min(1, 'Reason is required'),
  repair_notes: z.string().optional(),
  delay_hours: z.number().min(0).max(12, 'Shift delay cannot exceed 12 hours').optional(),
  shift_type: z.enum(['day', 'night']).optional(),
});

export const monthlyReportInputSchema = z.object({
  title: z.string().min(1, 'Title is required'),
  subtitle: z.string().optional().default(''),
  kpis: z
    .array(
      z.object({
        label: z.string(),
        value: z.string(),
      })
    )
    .default([]),
  tableHeaders: z.array(z.string()).default([]),
  tableRows: z.array(z.array(z.string())).default([]),
});

export const updateMachineSiteSchema = z.object({
  machineId: z.string().uuid('Invalid machine ID format'),
  siteId: z.string().uuid('Invalid site ID format').nullable(),
});

export const updateHourlyLoadExcavatorSchema = z.object({
  departmentId: z.string().uuid('Invalid department ID format'),
  machineId: z.string().uuid('Invalid machine ID format'),
  loadDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format'),
  shiftType: z.enum(['day', 'night']),
  excavatorId: z.string().uuid('Invalid excavator ID format').nullable(),
});

export const splitHourlyLoadSchema = z.object({
  departmentId: z.string().uuid('Invalid department ID format'),
  machineId: z.string().uuid('Invalid machine ID format'),
  loadDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format'),
  shiftType: z.enum(['day', 'night']),
  startHour: z.number().int().min(2).max(12),
  excavatorId: z.string().uuid('Invalid excavator ID format').nullable(),
  materialType: z.enum(['Waste', 'Coal']),
  previousLoadId: z.string().uuid('Invalid previous load ID format').optional().nullable(),
});

export const saveHourlyLoadSchema = z.object({
  departmentId: z.string().uuid('Invalid department ID format'),
  machineId: z.string().uuid('Invalid machine ID format'),
  loadDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format'),
  shiftType: z.enum(['day', 'night']),
  loadId: z.string().optional().nullable(),
  patch: z.object({
    hour_01: z.number().int().min(0).max(100).optional(),
    hour_02: z.number().int().min(0).max(100).optional(),
    hour_03: z.number().int().min(0).max(100).optional(),
    hour_04: z.number().int().min(0).max(100).optional(),
    hour_05: z.number().int().min(0).max(100).optional(),
    hour_06: z.number().int().min(0).max(100).optional(),
    hour_07: z.number().int().min(0).max(100).optional(),
    hour_08: z.number().int().min(0).max(100).optional(),
    hour_09: z.number().int().min(0).max(100).optional(),
    hour_10: z.number().int().min(0).max(100).optional(),
    hour_11: z.number().int().min(0).max(100).optional(),
    hour_12: z.number().int().min(0).max(100).optional(),
    material_type: z.enum(['Waste', 'Coal']).optional(),
    excavator_id: z
      .string()
      .uuid('Invalid excavator ID format')
      .nullable()
      .optional()
      .or(z.literal('')),
  }),
});

export const saveExcavatorActivitySchema = z.object({
  departmentId: z.string().uuid('Invalid department ID format'),
  excavatorId: z.string().uuid('Invalid excavator ID format'),
  operatorId: z.string().uuid('Invalid operator ID format').nullable().optional(),
  activityDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format'),
  shiftType: z.enum(['day', 'night']),
  siteId: z.string().uuid('Invalid site ID format').nullable().optional(),
  blockMinedId: z.string().uuid('Invalid block mined ID format').nullable().optional(),
  materialType: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  dumperAssignments: z
    .array(
      z.object({
        dumperMachineId: z.string().uuid('Invalid dumper machine ID format'),
        materialType: z.string().min(1),
        totalLoads: z.number().int().min(0),
        totalBcm: z.number().min(0).nullable().optional(),
      })
    )
    .default([]),
});

export const coalMaterialSubCategorySchema = z.enum([
  '2#Lower',
  '2#Upper',
  '4#Lower',
  '4#Upper',
  'Other',
]);

export const wasteMaterialSubCategorySchema = z.enum([
  'Dyke',
  'Overburden',
  'Interburden',
  'Other',
]);

export const materialSubCategorySchema = z.string().min(1).max(100);

export const excavatorActivityMaterialTypeSchema = z.enum(['Waste', 'Coal', 'Plant', 'Other']);

export const updateExcavatorAssignmentConfigSchema = z.object({
  departmentId: z.string().uuid('Invalid department ID format'),
  excavatorId: z.string().uuid('Invalid excavator ID format'),
  loadDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format'),
  shiftType: z.enum(['day', 'night']),
  siteId: z.string().uuid('Invalid site ID format').nullable().optional(),
  blockMinedId: z.string().uuid('Invalid block mined ID format').nullable().optional(),
  materialType: excavatorActivityMaterialTypeSchema.optional(),
  materialSubCategory: materialSubCategorySchema.nullable().optional(),
});

export const quickAddMineBlockSchema = z.object({
  departmentId: z.string().uuid('Invalid department ID format'),
  excavatorId: z.string().uuid('Invalid excavator ID format').optional(),
  siteId: z.string().uuid('Invalid site ID format').nullable().optional(),
  name: z.string().min(1, 'Block name is required').max(120, 'Block name too long'),
  code: z.string().max(40, 'Block code too long').optional().or(z.literal('')),
});
