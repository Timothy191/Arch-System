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
import { dateSchema, nonEmptyString, uuidSchema } from './common.schema';

export const EmployeeProfileUpdateSchema = z.object({
  first_name: nonEmptyString,
  last_name: nonEmptyString,
  national_id: nonEmptyString,
  job_title: nonEmptyString,
  areas: z.array(z.string()).default([]),
  medical_expiry_date: dateSchema.nullable().optional(),
  induction_expiry_date: dateSchema.nullable().optional(),
  qr_code_data: z.string().nullable().optional(),
  photo_url: z.string().url('Must be a valid URL').nullable().optional(),
});

export const PrintRequestSchema = z.object({
  employee_id: uuidSchema,
  magnetic_stripe_data: z.string().max(104, 'Magnetic stripe data is too long').optional(),
  holokote_id: z.string().optional(),
  print_copies: z.number().int().min(1).max(5).default(1),
});
