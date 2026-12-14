'use server';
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

import { logger } from '@repo/logger/server';
import { revalidatePath } from 'next/cache';
import { DatabaseError } from '@/lib/errors/error-classes';
import {
  type AccessControlOperatorRosterSummary,
  type AvailabilityOperatorRecord,
  type ControlRoomOperatorLogin,
  type ExistingRosterEntry,
  isOperatorRole,
  reconcileAvailableControlRoomOperators,
} from '../lib/operator-roster-utils';
import { assertAccessControlRole } from './shared';

export type {
  AccessControlOperatorRosterItem,
  AccessControlOperatorRosterSummary,
  AvailabilityOperatorRecord,
  ControlRoomOperatorLogin,
  ExistingRosterEntry,
} from '../lib/operator-roster-utils';

function splitFullName(fullName: string): { firstName: string; surname: string } {
  const parts = fullName.trim().split(/\s+/);
  const firstName = parts[0] ?? 'Operator';
  const surname = parts.slice(1).join(' ') || 'Staff';
  return { firstName, surname };
}

async function fetchOperatorRosterInputs(
  supabase: Awaited<ReturnType<typeof assertAccessControlRole>>['supabase'],
  deptId: string
) {
  const [opsRes, activeSessionsRes, employeesRes, rosterRes] = await Promise.all([
    supabase
      .from('operators')
      .select('id, employee_code, full_name, role, active')
      .eq('active', true)
      .is('deleted_at', null)
      .limit(500),
    supabase
      .from('machine_operations')
      .select('operator_id, operator_name, start_time, operational_status')
      .is('end_time', null)
      .order('start_time', { ascending: false })
      .limit(500),
    supabase
      .from('employees')
      .select('id, employee_code, full_name, role')
      .is('deleted_at', null)
      .limit(500),
    supabase
      .from('personnel')
      .select('id, emp_code, first_name, surname')
      .eq('department_id', deptId)
      .limit(1000),
  ]);

  if (opsRes.error) {
    throw new DatabaseError('Failed to load Availability & Utilization operators', {
      operation: 'select',
      table: 'operators',
      context: { error: opsRes.error.message },
    });
  }

  return { opsRes, activeSessionsRes, employeesRes, rosterRes };
}

function mapInputsToReconcileParams(
  data: Awaited<ReturnType<typeof fetchOperatorRosterInputs>>
): Parameters<typeof reconcileAvailableControlRoomOperators>[0] {
  const opsById = new Map((data.opsRes.data ?? []).map((o) => [o.id, o]));
  const availableOperators: AvailabilityOperatorRecord[] = (data.opsRes.data ?? []).map((o) => ({
    id: o.id,
    empCode: o.employee_code,
    fullName: o.full_name,
    role: o.role ?? 'Operator',
    isAvailable: o.active === true,
    availabilityStatus: 'Available',
  }));

  const controlRoomLogins: ControlRoomOperatorLogin[] = [];
  for (const session of data.activeSessionsRes.data ?? []) {
    const op = session.operator_id ? opsById.get(session.operator_id) : undefined;
    if (!op) continue;
    controlRoomLogins.push({
      id: op.id,
      empCode: op.employee_code,
      fullName: op.full_name,
      role: op.role ?? 'Operator',
      sessionStartedAt: session.start_time,
    });
  }

  for (const emp of data.employeesRes.data ?? []) {
    if (!isOperatorRole(emp.role) || !emp.employee_code) continue;
    controlRoomLogins.push({
      id: emp.id,
      empCode: emp.employee_code,
      fullName: emp.full_name,
      role: emp.role,
      sessionStartedAt: new Date().toISOString(),
    });
  }

  const existingRoster: ExistingRosterEntry[] = (data.rosterRes.data ?? []).map((p) => ({
    id: p.id,
    empCode: p.emp_code,
    fullName: `${p.first_name} ${p.surname}`.trim(),
  }));

  return { controlRoomLogins, availableOperators, existingRoster };
}

export async function getAccessControlOperatorRoster(
  deptId: string
): Promise<AccessControlOperatorRosterSummary> {
  try {
    const { supabase } = await assertAccessControlRole();
    const raw = await fetchOperatorRosterInputs(supabase, deptId);
    return reconcileAvailableControlRoomOperators(mapInputsToReconcileParams(raw));
  } catch (err) {
    logger.error({ err, deptId }, 'Failed to get Access Control operator roster');
    throw err;
  }
}

export async function syncAvailableOperatorsToAccessControlRoster(
  deptId: string
): Promise<AccessControlOperatorRosterSummary> {
  try {
    const { supabase, employee } = await assertAccessControlRole();
    const raw = await fetchOperatorRosterInputs(supabase, deptId);
    const summary = reconcileAvailableControlRoomOperators(mapInputsToReconcileParams(raw));
    const pending = summary.roster.filter((item) => !item.inAccessControlRoster);

    if (pending.length > 0) {
      const rows = pending.map((item) => {
        const { firstName, surname } = splitFullName(item.fullName);
        return {
          department_id: deptId,
          emp_code: item.empCode,
          first_name: firstName,
          surname,
          id_number: item.empCode,
          job_title: item.role,
          record_type: 'Operator',
          status: 'Active',
        };
      });

      const { error } = await supabase.from('personnel').insert(rows);
      if (error) {
        throw new DatabaseError('Failed to sync available Operators to Access Control roster', {
          operation: 'insert',
          table: 'personnel',
          context: { error: error.message },
        });
      }

      logger.info(
        { deptId, syncedCount: rows.length, actorId: employee.id },
        'Synced available Control Room Operators to Access Control roster'
      );
      revalidatePath('/access-control');
    }

    const refreshed = await fetchOperatorRosterInputs(supabase, deptId);
    return reconcileAvailableControlRoomOperators(mapInputsToReconcileParams(refreshed));
  } catch (err) {
    logger.error({ err, deptId }, 'Failed to sync Access Control operator roster');
    throw err;
  }
}
