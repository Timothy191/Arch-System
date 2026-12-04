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

import type { createServerSupabaseClient } from '@repo/supabase/server';
import { headers } from 'next/headers';

type SupabaseClient = Awaited<ReturnType<typeof createServerSupabaseClient>>;

/** Resolve employees.id from Supabase Auth user id (auth.users).
 *  Checks middleware header first to avoid redundant DB query.
 *  Falls back to DB query when headers() is unavailable (e.g. tests). */
export async function getEmployeeIdForAuthUser(
  supabase: SupabaseClient,
  authUserId: string
): Promise<string | null> {
  try {
    const headerEmployeeId = (await headers()).get('x-auth-employee-id');
    if (headerEmployeeId) return headerEmployeeId;
  } catch {
    // Called outside request scope (e.g. tests); fall through to DB query.
  }

  const { data } = await supabase
    .from('employees')
    .select('id')
    .eq('auth_id', authUserId)
    .maybeSingle();

  return data?.id ?? null;
}
