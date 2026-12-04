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

export const machineCapabilitiesSchema = z.object({
  requiresHourlyLoads: z.boolean(),
  tracksTonnage: z.boolean(),
  tracksCycleTime: z.boolean(),
  tracksFuel: z.boolean(),
  tracksBenchClearance: z.boolean(),
  tracksDrillDepth: z.boolean(),
});

export const machineTypeSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1),
  code: z.string().min(1),
  requiresHourlyLoads: z.boolean(),
  tracksTonnage: z.boolean(),
  tracksCycleTime: z.boolean(),
  tracksFuel: z.boolean(),
  tracksBenchClearance: z.boolean(),
  tracksDrillDepth: z.boolean(),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
});

export const machineTypesSchema = machineTypeSchema;

export type MachineCapabilities = z.infer<typeof machineCapabilitiesSchema>;
export type MachineType = z.infer<typeof machineTypeSchema>;
