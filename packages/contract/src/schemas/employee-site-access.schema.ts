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

/** A row grants one employee write authority on one site; absence of a row means read-only. */
export const employeeSiteAccessSchema = z.object({
  id: z.string().uuid(),
  employeeId: z.string().uuid(),
  siteId: z.string().uuid(),
  grantedAt: z.string().datetime().optional(),
  grantedBy: z.string().uuid().nullable().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export type EmployeeSiteAccess = z.infer<typeof employeeSiteAccessSchema>;

/** Site id -> write grant, as submitted by the Admin users tab. */
export const sitePermissionsMapSchema = z.record(z.string(), z.boolean());
export type SitePermissionsMap = z.infer<typeof sitePermissionsMapSchema>;
