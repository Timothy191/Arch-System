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

export const scannerBadgeSchema = z.object({
  code: z.string().min(1).max(256).optional(),
  barcode: z.string().min(1).max(256).optional(),
  barcodeData: z.string().min(1).max(256).optional(),
  data: z.string().min(1).max(256).optional(),
  qr_code: z.string().min(1).max(256).optional(),
  rfid_code: z.string().min(1).max(256).optional(),
  tag: z.string().min(1).max(256).optional(),
  epc: z.string().min(1).max(256).optional(),
  uid: z.string().min(1).max(256).optional(),
  access_type: z.enum(['gate_entry', 'gate_exit', 'boom_entry']).optional(),
  gate: z.string().max(100).optional(),
  gate_location: z.string().max(100).optional(),
  operator: z.string().max(100).optional(),
  alcohol_tested: z.enum(['Approved', 'Failed', 'Not Tested']).optional(),
  device_id: z.string().max(100).optional(),
  scanner_id: z.string().max(100).optional(),
  direction: z.enum(['IN', 'OUT']).optional(),
  scanned_at: z.union([z.string(), z.number()]).optional(),
});

export const scannerBatchPayloadSchema = z.object({
  scans: z.array(scannerBadgeSchema).min(1).max(100),
});

export const scannerPayloadSchema = z.union([
  scannerBatchPayloadSchema,
  z.array(scannerBadgeSchema).min(1).max(100),
  scannerBadgeSchema,
]);
