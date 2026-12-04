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
import { nonEmptyString, uuidSchema } from './common.schema';

export const telemetryPushSchema = z.object({
  name: nonEmptyString.max(200),
  value: z.union([z.number(), z.string()]),
  timestamp: z.string().datetime().optional(),
  machine_id: uuidSchema.optional(),
  department_id: uuidSchema.optional(),
  tags: z.record(z.string(), z.unknown()).optional(),
});

export const tkphAlertSchema = z.object({
  equipment_id: nonEmptyString,
  tkph_value: z.number().min(0),
  threshold_exceeded: z.boolean(),
  timestamp: z.string().datetime().optional(),
  location: z.string().optional(),
});
