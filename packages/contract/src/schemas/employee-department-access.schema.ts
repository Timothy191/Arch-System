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

export const departmentAccessLevelSchema = z.enum(['read', 'operate', 'supervise', 'manage']);

export const employeeDepartmentAccessSchema = z.object({
  id: z.string().uuid(),
  employeeId: z.string().uuid(),
  departmentId: z.string().uuid(),
  accessLevel: departmentAccessLevelSchema,
  grantedAt: z.string().datetime().optional(),
  grantedBy: z.string().uuid().nullable().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export type DepartmentAccessLevel = z.infer<typeof departmentAccessLevelSchema>;
export type EmployeeDepartmentAccess = z.infer<typeof employeeDepartmentAccessSchema>;
