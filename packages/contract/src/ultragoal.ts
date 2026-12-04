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

export const UltragoalStateSchema = z.enum([
  'PENDING',
  'IN_PROGRESS',
  'RE_LOOP_MAKER',
  'VERIFY_EVIDENCE',
  'COMPLETED',
  'ABORTED',
]);

export const VerifierEvidenceSchema = z.object({
  taskName: z.string(),
  commandExecuted: z.string(),
  stdoutSnippet: z.string(),
  exitStatus: z.number(),
  zeroAllocationVerified: z.boolean(),
  oomSignalDetected: z.boolean(),
  verdict: z.enum(['VERIFY_PASS', 'VERIFY_FAIL']),
});

export const CompilerResourceLimitsSchema = z.object({
  maxJobs: z.number(),
  targetCrate: z.string(),
  memoryThresholdMb: z.number(),
});
