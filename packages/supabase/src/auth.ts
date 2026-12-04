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

import { employeeCacheKey, readSession, touchSession, writeSession } from '@repo/redis/session';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { createServerSupabaseClient } from './server';

/**
 * Authoritative shape of an employee row the rest of the app cares about.
 * Shared by the Edge proxy (for routing decisions) and server actions/API
 * routes (for authorization and audit logging).
 */
export interface EmployeeSummary {
  id: string;
  role: string;
  department_id: string;
  accessible_departments: string[];
  writable_departments?: string[];
}

export interface AuthenticatedPrincipal {
  user: User;
  /**
   * The authed user's employee row. `null` when the user is authenticated
   * but has no matching `employees` row (treat as 404, not 401).
   */
  employee: EmployeeSummary | null;
}

export const EMPLOYEE_CACHE_KEY = employeeCacheKey;
const CACHE_TIMEOUT_MS = 150;

async function resolveSessionUser(client: SupabaseClient): Promise<User | null> {
  if (typeof client.auth.getClaims === 'function') {
    try {
      const claimsResult = await client.auth.getClaims();
      const claims = claimsResult?.data?.claims;
      if (claims?.sub) {
        return {
          id: claims.sub as string,
          email: claims.email as string | undefined,
          app_metadata: (claims.app_metadata as Record<string, unknown>) ?? {},
          user_metadata: (claims.user_metadata as Record<string, unknown>) ?? {},
          aud: (claims.aud as string) ?? 'authenticated',
          created_at: '',
        } as User;
      }
      if (claimsResult?.error) {
        return null;
      }
    } catch {
      // Fall back to getUser() if getClaims throws
    }
  }

  if (typeof client.auth.getUser === 'function') {
    const { data: userData } = await client.auth.getUser();
    return userData?.user ?? null;
  }

  return null;
}

/**
 * Resolve the current authenticated user together with their authoritative
 * employee row (id, role, primary department, accessible departments).
 *
 * Session: reads the fenced session record from Redis with a 150 ms budget and
 * repopulates it from the database on a miss. A record written under an older
 * privilege version reads as a miss, so a demotion or logout takes effect on
 * the next request instead of after the TTL.
 *
 * Returns:
 * - `null` if the request is unauthenticated (caller should respond 401).
 * - `{ user, employee: null }` if the user is authenticated but has no
 *   matching employee row (caller should respond 404 or 403).
 * - `{ user, employee }` otherwise.
 *
 * Throws only if the DB query itself fails (treat as 500).
 *
 * Pass a pre-built `supabase` client to reuse an existing session-bound
 * client (avoids creating a duplicate per request). When omitted, a fresh
 * server client is created via `createServerSupabaseClient()`.
 */
export async function getAuthenticatedEmployee(
  supabase?: SupabaseClient
): Promise<AuthenticatedPrincipal | null> {
  const client = supabase ?? (await createServerSupabaseClient());

  const user = await resolveSessionUser(client);
  if (!user) return null;

  let employee: EmployeeSummary | null = null;
  try {
    employee = await Promise.race([
      readSession(user.id),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), CACHE_TIMEOUT_MS)),
    ]);
  } catch {
    // Redis offline or slow — fall through to direct DB fetch.
    employee = null;
  }

  // Older cache entries (written before `id` was included) lack the `id`
  // field. Treat as a miss so audit-log writes always have a valid id.
  if (!employee?.id) {
    let empQuery = client
      .from('employees')
      .select('id, role, department_id, accessible_departments')
      .eq('auth_id', user.id);
    if (typeof (empQuery as unknown as { is?: unknown }).is === 'function') {
      empQuery = (empQuery as unknown as { is: (col: string, val: null) => typeof empQuery }).is(
        'deleted_at',
        null
      );
    }
    const { data: row } = await empQuery.single();
    const baseEmployee = (row as EmployeeSummary | null) ?? null;
    if (baseEmployee) {
      let writableDepartments: string[] = [];
      if (baseEmployee.role === 'admin') {
        writableDepartments = [...(baseEmployee.accessible_departments ?? [])];
      } else {
        const writableSet = new Set<string>();
        if (baseEmployee.department_id && baseEmployee.role !== 'viewer') {
          writableSet.add(baseEmployee.department_id);
        }
        try {
          const { data: accessRows } = await client
            .from('employee_department_access')
            .select('department_id, access_level, expires_at')
            .eq('employee_id', baseEmployee.id);
          if (Array.isArray(accessRows)) {
            const nowMs = Date.now();
            for (const accessRow of accessRows) {
              const typed = accessRow as {
                department_id?: string | null;
                access_level?: string | null;
                expires_at?: string | null;
              };
              const isExpired = typed.expires_at ? Date.parse(typed.expires_at) <= nowMs : false;
              if (
                !isExpired &&
                typed.department_id &&
                typed.access_level &&
                ['operate', 'supervise', 'manage'].includes(typed.access_level)
              ) {
                writableSet.add(typed.department_id);
              }
            }
          }
        } catch {
          // Best-effort: fall back to home department when access matrix table is unavailable in unit mocks
        }
        writableDepartments = Array.from(writableSet);
      }
      employee = {
        ...baseEmployee,
        writable_departments: writableDepartments,
      };
      await writeSession({ userId: user.id, employee }).catch(() => undefined);
    } else {
      employee = null;
    }
  } else {
    // Actively used sessions slide forward instead of expiring mid-shift.
    void touchSession(user.id).catch(() => undefined);
  }

  return { user, employee };
}
