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

import type { Identify } from 'flags';
import { dedupe } from 'flags/next';
import type { Entities } from './types';

/**
 * Identify function providing the evaluation context from cookies and headers.
 * Deduped per request to prevent redundant evaluations.
 */
export const identify: Identify<Entities> = dedupe(async ({ cookies, headers }) => {
  // Extract user authentication and contextual headers
  const authCookie = cookies.get('sb-access-token') || cookies.get('supabase-auth-token');
  const userId = headers.get('x-user-id') || (authCookie ? 'authenticated-operator' : undefined);
  const userPlan = headers.get('x-user-plan') || 'standard';
  const userDept = headers.get('x-user-department') || 'mining-operations';
  const userRole = headers.get('x-user-role') || 'operator';

  return {
    user: {
      id: userId,
      plan: userPlan,
      department: userDept,
      role: userRole,
    },
    department: {
      id: userDept,
      name: userDept,
      site: 'site-a',
    },
  };
});
