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
  ancillaryReportEntrySchema,
  breakdownReportEntrySchema,
  bredellReportEntrySchema,
  dozerRolloverEntrySchema,
  excavatorHaulSchema,
  fleetSmuEntrySchema,
  multiSiteShiftReportSchema,
  operationalStatusEnum,
  truckTallySchema,
} from '../schemas/multi-site-production.schema.js';

export type MachineOperationalStatus = z.infer<typeof operationalStatusEnum>;
export type TruckTally = z.infer<typeof truckTallySchema>;
export type ExcavatorHaul = z.infer<typeof excavatorHaulSchema>;
export type DozerRolloverEntry = z.infer<typeof dozerRolloverEntrySchema>;
export type FleetSmuEntry = z.infer<typeof fleetSmuEntrySchema>;
export type BreakdownReportEntry = z.infer<typeof breakdownReportEntrySchema>;
export type AncillaryReportEntry = z.infer<typeof ancillaryReportEntrySchema>;
export type BredellReportEntry = z.infer<typeof bredellReportEntrySchema>;
export type MultiSiteShiftReport = z.infer<typeof multiSiteShiftReportSchema>;
