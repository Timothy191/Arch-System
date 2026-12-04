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

import type { z } from 'zod';
import type {
  createTireSchema,
  logTireInspectionSchema,
  replaceTireSchema,
  tireConditionSchema,
  tireInspectionSchema,
  tireSchema,
  tireStatusSchema,
} from '../schemas/tire-management.schema.js';

export type Tire = z.infer<typeof tireSchema>;
export type TireInspection = z.infer<typeof tireInspectionSchema>;
export type CreateTireInput = z.infer<typeof createTireSchema>;
export type LogTireInspectionInput = z.infer<typeof logTireInspectionSchema>;
export type ReplaceTireInput = z.infer<typeof replaceTireSchema>;
export type TireStatus = z.infer<typeof tireStatusSchema>;
export type TireCondition = z.infer<typeof tireConditionSchema>;
