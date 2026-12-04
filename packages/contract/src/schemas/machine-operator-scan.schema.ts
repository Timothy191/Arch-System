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

const scannedCodeSchema = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:/ -]*$/);

export const machineOperatorScanRequestSchema = z
  .object({
    departmentId: z.string().uuid(),
    machineCode: scannedCodeSchema.optional(),
    machineId: z.string().uuid().optional(),
    operatorCode: scannedCodeSchema.optional(),
    operatorId: z.string().uuid().optional(),
    siteId: z.string().uuid().optional(),
  })
  .refine((value) => Boolean(value.machineId || value.machineCode), 'Select or scan a machine')
  .refine(
    (value) => !(value.machineId && value.machineCode),
    'Choose either a machine selection or machine scan'
  )
  .refine(
    (value) => !(value.operatorId && value.operatorCode),
    'Choose either an operator selection or operator badge scan'
  );

export const machineCapabilitiesSchema = z.object({
  requiresHourlyLoads: z.boolean(),
  tracksTonnage: z.boolean(),
  tracksCycleTime: z.boolean(),
  tracksFuel: z.boolean(),
  tracksBenchClearance: z.boolean(),
  tracksDrillDepth: z.boolean(),
});

export type MachineCapabilities = z.infer<typeof machineCapabilitiesSchema>;

export const scannedMachineSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  machineType: z.string(),
  siteId: z.string().uuid().nullable(),
  requiresHourlyLoads: z.boolean(),
  machineCapabilities: machineCapabilitiesSchema.optional(),
  capabilities: machineCapabilitiesSchema.optional(),
});

export const machineOperatorScanResponseSchema = z.discriminatedUnion('stage', [
  z.object({
    stage: z.literal('machine'),
    machine: scannedMachineSchema,
  }),
  z.object({
    stage: z.literal('operators'),
    machine: scannedMachineSchema,
    operators: z.array(
      z.object({
        id: z.string().uuid(),
        name: z.string(),
        jobTitle: z.string(),
      })
    ),
  }),
  z.object({
    stage: z.literal('assignment'),
    machine: scannedMachineSchema,
    operator: z.object({
      id: z.string().uuid(),
      name: z.string(),
    }),
    operationId: z.string().uuid(),
    assignedAt: z.string().datetime(),
    alreadyAssigned: z.boolean(),
    checks: z.object({
      machineActive: z.literal(true),
      badgeValid: z.boolean(),
      badgeScanned: z.boolean(),
      operatorActive: z.literal(true),
      medicalValid: z.literal(true),
      inductionValid: z.literal(true),
      machineQualification: z.literal('not_configured'),
    }),
  }),
]);

export type MachineOperatorScanRequest = z.infer<typeof machineOperatorScanRequestSchema>;
export type MachineOperatorScanResponse = z.infer<typeof machineOperatorScanResponseSchema>;
