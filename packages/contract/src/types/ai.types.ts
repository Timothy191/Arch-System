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
  aiChatSchema,
  aiHandoffSchema,
  aiPredictSchema,
  aiSafetySchema,
  complianceResultSchema,
  riskAssessmentSchema,
} from '../schemas/ai.schema.js';

export type AiChatInput = z.infer<typeof aiChatSchema>;
export type AiSafetyInput = z.infer<typeof aiSafetySchema>;
export type AiPredictInput = z.infer<typeof aiPredictSchema>;
export type AiHandoffInput = z.infer<typeof aiHandoffSchema>;
export type RiskAssessment = z.infer<typeof riskAssessmentSchema>;
export type ComplianceResult = z.infer<typeof complianceResultSchema>;
