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
import { getCurrentShift, getOperationalToday } from '@repo/utils';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { getDeptId } from './dept-registry';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isValidUtcCalendarDate(year: number, month: number, day: number): boolean {
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

export function resolveOperationalShiftDate(
  rawDate: string | string[] | null | undefined,
  fallbackToday: string = getOperationalToday()
): string {
  const candidate = Array.isArray(rawDate) ? rawDate[0] : rawDate;
  const trimmed = candidate?.trim() ?? '';
  if (!ISO_DATE_PATTERN.test(trimmed)) {
    return fallbackToday;
  }
  const [year = 0, month = 0, day = 0] = trimmed.split('-').map(Number);
  return isValidUtcCalendarDate(year, month, day) ? trimmed : fallbackToday;
}

export function resolveOperationalShiftType(
  rawShift: string | string[] | null | undefined,
  fallbackShift: 'day' | 'night' = getCurrentShift()
): 'day' | 'night' {
  const candidate = Array.isArray(rawShift) ? rawShift[0] : rawShift;
  const normalized = candidate?.trim().toLowerCase();
  if (normalized === 'day' || normalized === 'night') {
    return normalized;
  }
  return fallbackShift;
}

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

export async function getDepartmentContext(params: {
  department: string;
  date?: string | string[] | null;
}): Promise<{
  dept: (typeof DEPARTMENTS)[number];
  deptId: string;
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>;
  today: string;
}> {
  const base = await getCachedDepartmentContextBySlug(params.department);
  if (params.date === undefined || params.date === null) {
    return base;
  }
  return {
    ...base,
    today: resolveOperationalShiftDate(params.date, base.today),
  };
}

export function requireDepartment(departmentSlug: string, allowed: string | string[]) {
  const allowedList = Array.isArray(allowed) ? allowed : [allowed];
  if (!allowedList.includes(departmentSlug)) {
    notFound();
  }
}
