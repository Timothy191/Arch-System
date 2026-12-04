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

export const syncPlaybackSchema = z.object({
  idempotencyKey: z.string().min(1),
  actionType: z.enum([
    'ADD_BREAKDOWN',
    'CREATE_BREAKDOWN',
    'RESOLVE_BREAKDOWN',
    'ADD_DAILY_LOG',
    'create_breakdown',
    'update_breakdown',
    'update_safety_incident',
    'create_daily_log',
    'update_daily_log',
  ]),
  payload: z.record(z.string(), z.unknown()),
  departmentId: z.string().min(1),
});
