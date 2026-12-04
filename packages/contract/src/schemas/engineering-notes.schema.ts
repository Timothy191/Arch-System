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

const DATE_YYYY_MM_DD_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const engineeringNoteIssueTypeSchema = z.enum([
  'mechanical',
  'electrical',
  'structural',
  'hydraulic',
  'other',
]);

export const engineeringNoteSeveritySchema = z.enum(['low', 'medium', 'high', 'critical']);

export const engineeringNoteStatusSchema = z.enum(['open', 'in_progress', 'resolved', 'closed']);

export const engineeringNoteShiftTypeSchema = z.enum(['day', 'night']);

export const engineeringNoteSchema = z.object({
  id: z.string().uuid(),
  department_id: z.string().uuid(),
  note_date: z.string().regex(DATE_YYYY_MM_DD_REGEX, 'Invalid date format'),
  shift_type: engineeringNoteShiftTypeSchema,
  issue_type: engineeringNoteIssueTypeSchema,
  severity: engineeringNoteSeveritySchema,
  machine_id: z.string().uuid().nullable().optional(),
  description: z.string().min(1).max(5000),
  action_taken: z.string().max(5000).nullable().optional().default(''),
  requires_follow_up: z.boolean().default(false),
  status: engineeringNoteStatusSchema.default('open'),
  resolved_at: z.string().nullable().optional(),
  created_by: z.string().uuid().nullable().optional(),
  created_at: z.string().optional(),
  updated_at: z.string().optional(),
});

export const createEngineeringNoteSchema = z
  .object({
    department_id: z.string().uuid('Invalid department ID'),
    note_date: z.string().regex(DATE_YYYY_MM_DD_REGEX, 'Invalid date format'),
    shift_type: engineeringNoteShiftTypeSchema,
    issue_type: engineeringNoteIssueTypeSchema,
    severity: engineeringNoteSeveritySchema,
    machine_id: z.string().uuid('Invalid machine ID').nullable().optional().default(null),
    description: z.string().trim().min(1, 'Description is required').max(5000),
    action_taken: z
      .string()
      .max(5000)
      .nullable()
      .optional()
      .transform((value) => (typeof value === 'string' ? value.trim() : '')),
    requires_follow_up: z.boolean().default(false),
    status: z.literal('open').default('open'),
  })
  .strict();

export const updateEngineeringNoteStatusSchema = z
  .object({
    noteId: z.string().uuid('Invalid engineering note ID'),
    status: engineeringNoteStatusSchema,
    actionTaken: z.string().trim().max(5000).optional(),
    requiresFollowUp: z.boolean().optional(),
  })
  .strict();

export const overviewDelaysSchema = z.object({
  natural: z.number().min(0).max(12),
  blasting: z.number().min(0).max(12),
  lunches: z.number().min(0).max(12),
  safetyTalks: z.number().min(0).max(12),
  refueling: z.number().min(0).max(12),
  noOperator: z.number().min(0).max(12),
  standby: z.number().min(0).max(12),
  other: z.number().min(0).max(12),
  gesMaintenance: z.number().min(0).max(12),
  tyresTracks: z.number().min(0).max(12),
  greasingStartups: z.number().min(0).max(12),
  breakdown: z.number().min(0).max(12),
});

export const saveMachineOverviewRowSchema = z.object({
  departmentId: z.string().uuid('Invalid department ID'),
  machineId: z.string().uuid('Invalid machine ID'),
  machineName: z.string().min(1).max(200),
  machineType: z.string().min(1).max(100),
  serialNumber: z.string().max(120).nullable().optional(),
  siteId: z.string().uuid().nullable().optional(),
  shiftDate: z.string().regex(DATE_YYYY_MM_DD_REGEX, 'Invalid date format'),
  shiftType: engineeringNoteShiftTypeSchema,
  startSmr: z.number().min(0),
  stopSmr: z.number().min(0),
  operatorId: z.string().uuid().nullable().optional(),
  comment: z.string().max(3000),
  endsOnBreakdown: z.boolean().optional().default(false),
  delays: overviewDelaysSchema,
});

export const bookOutCarryOverBreakdownSchema = z.object({
  departmentId: z.string().uuid('Invalid department ID'),
  machineId: z.string().uuid('Invalid machine ID'),
  machineName: z.string().min(1).max(200),
  serialNumber: z.string().max(120).nullable().optional(),
  shiftDate: z.string().regex(DATE_YYYY_MM_DD_REGEX, 'Invalid date format'),
  repairNotes: z.string().max(2000).optional(),
});

export const breakdownAlertRequestSchema = z
  .object({
    breakdownId: z.string().uuid('Invalid breakdown ID'),
    equipmentId: z.string().trim().max(120).optional(),
    equipmentName: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().min(1, 'Description is required').max(2000),
    severity: engineeringNoteSeveritySchema.optional().default('critical'),
    departmentId: z.string().uuid().optional(),
  })
  .strict();

export type EngineeringNoteIssueType = z.infer<typeof engineeringNoteIssueTypeSchema>;
export type EngineeringNoteSeverity = z.infer<typeof engineeringNoteSeveritySchema>;
export type EngineeringNoteStatus = z.infer<typeof engineeringNoteStatusSchema>;
export type EngineeringNoteRecord = z.infer<typeof engineeringNoteSchema>;
export type CreateEngineeringNoteInput = z.input<typeof createEngineeringNoteSchema>;
export type UpdateEngineeringNoteStatusInput = z.input<typeof updateEngineeringNoteStatusSchema>;
export type OverviewDelaysInput = z.infer<typeof overviewDelaysSchema>;
export type SaveMachineOverviewRowInput = z.input<typeof saveMachineOverviewRowSchema>;
export type BookOutCarryOverBreakdownInput = z.input<typeof bookOutCarryOverBreakdownSchema>;
export type BreakdownAlertRequestInput = z.input<typeof breakdownAlertRequestSchema>;
