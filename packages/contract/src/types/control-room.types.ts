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
  controlRoomChecklistItemSchema,
  controlRoomChecklistSchema,
  controlRoomShiftReportSchema,
  shiftCompletenessSchema,
} from '../schemas/control-room.schema.js';

export type ShiftCompletenessInput = z.infer<typeof shiftCompletenessSchema>;
export type ControlRoomChecklistItem = z.infer<typeof controlRoomChecklistItemSchema>;
export type ControlRoomChecklistInput = z.infer<typeof controlRoomChecklistSchema>;
export type ControlRoomShiftReportInput = z.infer<typeof controlRoomShiftReportSchema>;
