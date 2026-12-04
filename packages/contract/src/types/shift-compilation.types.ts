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
  lockAndSignShiftSchema,
  machinePerformanceSchema,
  shiftBreakdownSummarySchema,
  shiftTireEventSchema,
  unifiedShiftReportSchema,
} from '../schemas/shift-compilation.schema.js';

export type MachinePerformance = z.infer<typeof machinePerformanceSchema>;
export type ShiftBreakdownSummary = z.infer<typeof shiftBreakdownSummarySchema>;
export type ShiftTireEvent = z.infer<typeof shiftTireEventSchema>;
export type UnifiedShiftReport = z.infer<typeof unifiedShiftReportSchema>;
export type LockAndSignShiftInput = z.infer<typeof lockAndSignShiftSchema>;
