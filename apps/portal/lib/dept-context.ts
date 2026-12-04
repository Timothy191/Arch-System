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

import { DEPARTMENTS } from '@repo/departments/data-access';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { getOperationalToday } from '@repo/utils';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getDeptId } from './dept-registry';

const getCachedDepartmentContextBySlug = cache(async (department: string) => {
  const dept = DEPARTMENTS.find((d) => d.name === department);
  if (!dept) notFound();

  const [deptId, supabase] = await Promise.all([
    getDeptId(department),
    createServerSupabaseClient(),
  ]);
  if (!deptId) notFound();

  const today = getOperationalToday();

  return {
    dept,
    deptId,
    supabase,
    today,
  };
});

export async function getDepartmentContext(params: { department: string }): Promise<{
  dept: (typeof DEPARTMENTS)[number];
  deptId: string;
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>;
  today: string;
}> {
  return getCachedDepartmentContextBySlug(params.department);
}

export function requireDepartment(departmentSlug: string, allowed: string | string[]) {
  const allowedList = Array.isArray(allowed) ? allowed : [allowed];
  if (!allowedList.includes(departmentSlug)) {
    notFound();
  }
}
