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
export const CodemodResultSchema = z.object({
  modifiedFiles: z.array(z.string()),
  hooksReplacedCount: z.number(),
  importStatementsUpdated: z.number(),
  syntaxErrors: z.array(z.string()),
  compilationPassed: z.boolean(),
});
export const HookMigrationMappingSchema = z.object({
  targetHookName: z.string(),
  sourceLibrary: z.string(),
  replacementLibrary: z.literal('@repo/shared/hooks'),
  isNamedExport: z.boolean(),
});
