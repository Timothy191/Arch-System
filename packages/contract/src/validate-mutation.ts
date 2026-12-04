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

export function validateMutation<T>(schema: z.ZodType<T>, payload: unknown): T {
  // Use .strict() for object schemas when validating boundaries.
  // Falls back to standard parse for non-object ZodType instances.
  if (schema instanceof z.ZodObject) {
    return schema.strict().parse(payload) as T;
  }
  return schema.parse(payload);
}
