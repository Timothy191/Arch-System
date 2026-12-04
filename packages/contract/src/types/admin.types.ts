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
  adminAddSiteSchema,
  adminDataDeleteSchema,
  adminDataQuerySchema,
  adminDataUpdateSchema,
  adminUpdateSiteSchema,
} from '../schemas/admin.schema.js';

export type AdminDataQueryInput = z.infer<typeof adminDataQuerySchema>;
export type AdminDataUpdateInput = z.infer<typeof adminDataUpdateSchema>;
export type AdminDataDeleteInput = z.infer<typeof adminDataDeleteSchema>;
export type AdminAddSiteInput = z.infer<typeof adminAddSiteSchema>;
export type AdminUpdateSiteInput = z.infer<typeof adminUpdateSiteSchema>;
