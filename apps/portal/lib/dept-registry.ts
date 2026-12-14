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

import { createServerSupabaseClient } from '@repo/supabase/server';
import { cache } from 'react';

const deptCache = new Map<string, string>();

/**
 * Canonical department UUIDs from the production Supabase `departments` table.
 * Used as a 0ms fast-path in Edge/Node route access checks when an employee's
 * `department_id` or `accessible_departments` matches one of these IDs.
 */
export const STATIC_DEPT_UUIDS: Readonly<Record<string, string>> = {
  'control-room': '0f160914-d92e-45d9-9547-d3d1a11ef6a1',
  engineering: '1046533d-55a4-4dbd-a174-e57717d18812',
};

/** Virtual modules that fall back to the `production` department row. */
const PRODUCTION_FALLBACK_SLUGS = new Set([
  'plant-processing',
  'plant-inventory',
  'database',
  'overview',
  'availability-utilization',
  'office',
  'presentation',
  'audit-equipment',
]);

async function resolveDeptId(slug: string): Promise<string | null> {
  const cached = deptCache.get(slug);
  if (cached) {
    return cached;
  }

  const staticUuid = STATIC_DEPT_UUIDS[slug];
  if (staticUuid) {
    deptCache.set(slug, staticUuid);
    return staticUuid;
  }

  const supabase = await createServerSupabaseClient();
  const lookup = (name: string) =>
    supabase.from('departments').select('id').eq('name', name).single();

  // PERF: for virtual slugs, query the primary row and the fallback row in
  // parallel instead of waiting for the primary lookup to fail first.
  const shouldFallback = PRODUCTION_FALLBACK_SLUGS.has(slug);
  const [primary, fallback] = await Promise.all([
    lookup(slug),
    shouldFallback ? lookup('production') : Promise.resolve(null),
  ]);

  const resolvedId = (!primary.error && primary.data?.id) || fallback?.data?.id || null;
  if (!resolvedId) {
    return null;
  }

  deptCache.set(slug, resolvedId);
  return resolvedId;
}

export const getDeptId = cache(resolveDeptId);

export function clearDeptCache(): void {
  deptCache.clear();
}
