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

/**
 * Entity Types for Vercel Feature Flags
 * Maps context attributes to typed Entities for evaluation.
 */

export interface User {
  id?: string;
  email?: string;
  plan?: string;
  department?: string;
  role?: string;
}

export interface DepartmentEntity {
  id?: string;
  name?: string;
  site?: string;
}

export type Entities = {
  user?: User;
  department?: DepartmentEntity;
};
