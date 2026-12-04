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
  bookOutSchema,
  coalMaterialSubCategorySchema,
  createBreakdownSchema,
  dailyLogSchema,
  directCheckoutSchema,
  dozerRollSchema,
  drillingDailyLogSchema,
  excavatorActivityMaterialTypeSchema,
  materialSubCategorySchema,
  monthlyReportInputSchema,
  productionDailyLogSchema,
  quickAddMineBlockSchema,
  saveExcavatorActivitySchema,
  saveHourlyLoadSchema,
  splitHourlyLoadSchema,
  updateExcavatorAssignmentConfigSchema,
  updateHourlyLoadExcavatorSchema,
  updateMachineSiteSchema,
  wasteMaterialSubCategorySchema,
} from '../schemas/form.schema.js';

export type DailyLogFormValues = z.infer<typeof dailyLogSchema>;
export type DrillingDailyLogFormValues = z.infer<typeof drillingDailyLogSchema>;
export type ProductionDailyLogFormValues = z.infer<typeof productionDailyLogSchema>;
export type DozerRollFormValues = z.infer<typeof dozerRollSchema>;
export type CreateBreakdownInput = z.infer<typeof createBreakdownSchema>;
export type BookOutInput = z.infer<typeof bookOutSchema>;
export type DirectCheckoutInput = z.infer<typeof directCheckoutSchema>;
export type MonthlyReportInput = z.infer<typeof monthlyReportInputSchema>;
export type UpdateMachineSiteInput = z.infer<typeof updateMachineSiteSchema>;
export type UpdateHourlyLoadExcavatorInput = z.infer<typeof updateHourlyLoadExcavatorSchema>;
export type SplitHourlyLoadInput = z.infer<typeof splitHourlyLoadSchema>;
export type SaveHourlyLoadInput = z.infer<typeof saveHourlyLoadSchema>;
export type SaveExcavatorActivityInput = z.infer<typeof saveExcavatorActivitySchema>;
export type CoalMaterialSubCategory = z.infer<typeof coalMaterialSubCategorySchema>;
export type WasteMaterialSubCategory = z.infer<typeof wasteMaterialSubCategorySchema>;
export type MaterialSubCategory = z.infer<typeof materialSubCategorySchema>;
export type ExcavatorActivityMaterialType = z.infer<typeof excavatorActivityMaterialTypeSchema>;
export type QuickAddMineBlockInput = z.infer<typeof quickAddMineBlockSchema>;
export type UpdateExcavatorAssignmentConfigInput = z.infer<
  typeof updateExcavatorAssignmentConfigSchema
>;
