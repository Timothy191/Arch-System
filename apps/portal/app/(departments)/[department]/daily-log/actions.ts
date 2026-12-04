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

import { AuthError, DatabaseError, ForbiddenError, ValidationError } from '@repo/errors';
import { cacheInvalidateTags } from '@repo/redis';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { getOperationalToday } from '@repo/utils';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { triggerPluginHook } from '@/lib/plugins/consumers';

const MAX_DAILY_LOG_NOTES_LENGTH = 2000;
const DATE_YYYY_MM_DD_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const createDailyLogSchema = z.object({
  departmentId: z.string().uuid('Invalid department ID'),
  today: z
    .string()
    .regex(DATE_YYYY_MM_DD_REGEX, 'Invalid date format (expected YYYY-MM-DD)')
    .optional(),
  shift: z.enum(['day', 'night']),
  notes: z
    .string()
    .max(MAX_DAILY_LOG_NOTES_LENGTH, 'Notes cannot exceed 2000 characters')
    .nullable(),
  isProduction: z.boolean().optional(),
  actualCoalTonnes: z.number().finite().min(0, 'Coal tonnage must be >= 0').optional(),
  actualWasteTonnes: z.number().finite().min(0, 'Waste tonnage must be >= 0').optional(),
});

export interface CreateDailyLogPayload {
  departmentId: string;
  today?: string;
  shift: 'day' | 'night';
  notes: string | null;
  isProduction?: boolean;
  actualCoalTonnes?: number;
  actualWasteTonnes?: number;
}

export async function createDailyLog(payload: CreateDailyLogPayload) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new AuthError('Unauthorized', {
      context: { action: 'createDailyLog' },
    });
  }

  const parsed = createDailyLogSchema.safeParse(payload);
  if (!parsed.success) {
    throw new ValidationError(parsed.error.issues[0]?.message ?? 'Invalid daily log payload', {
      context: { action: 'createDailyLog' },
    });
  }

  const { data: employee, error: employeeError } = await supabase
    .from('employees')
    .select('id, role, department_id, accessible_departments')
    .eq('auth_id', user.id)
    .single();

  const isAuthorized =
    !employeeError &&
    employee !== null &&
    (employee.role === 'admin' ||
      employee.role === 'manager' ||
      employee.department_id === parsed.data.departmentId ||
      (Array.isArray(employee.accessible_departments) &&
        employee.accessible_departments.includes(parsed.data.departmentId)));

  if (!isAuthorized) {
    throw new ForbiddenError('Forbidden: insufficient department access for daily log', {
      context: { action: 'createDailyLog', departmentId: parsed.data.departmentId },
    });
  }

  const normalizedNotes = parsed.data.notes === '' ? null : parsed.data.notes;
  const effectiveLogDate =
    parsed.data.today ??
    (typeof getOperationalToday === 'function' ? getOperationalToday() : undefined) ??
    new Date().toISOString().slice(0, 10);

  const { data: logData, error } = await supabase
    .from('daily_logs')
    .insert({
      department_id: parsed.data.departmentId,
      log_date: effectiveLogDate,
      shift: parsed.data.shift,
      notes: normalizedNotes,
      ...(employee.id ? { created_by: employee.id } : {}),
    })
    .select('id, log_date')
    .single();

  if (error) {
    throw new DatabaseError('Failed to create daily log', {
      operation: 'insert',
      table: 'daily_logs',
      context: { error: error.message },
    });
  }

  if (parsed.data.isProduction && logData) {
    const dailyLogDate =
      (logData as { id: string; log_date?: string }).log_date ?? effectiveLogDate;
    const { error: prodError } = await supabase.from('production_logs').insert({
      daily_log_id: logData.id,
      daily_log_date: dailyLogDate,
      coal_tonnes: parsed.data.actualCoalTonnes ?? 0,
      waste_tonnes: parsed.data.actualWasteTonnes ?? 0,
      ...(employee.id ? { created_by: employee.id } : {}),
    });
    if (prodError) {
      throw new DatabaseError('Saved daily log, but failed to save production metrics', {
        operation: 'insert',
        table: 'production_logs',
        context: { error: prodError.message },
      });
    }
  }

  await cacheInvalidateTags([
    'table:daily_logs',
    ...(parsed.data.isProduction ? ['table:production_logs'] : []),
  ]);
  await triggerPluginHook('onLogCreated', {
    id: logData?.id,
    department_id: parsed.data.departmentId,
    log_date: effectiveLogDate,
    shift: parsed.data.shift,
    notes: normalizedNotes,
    is_production: parsed.data.isProduction ?? false,
  });
  revalidatePath('/');
  if (parsed.data.isProduction) {
    revalidatePath('/production');
    revalidatePath('/production/history');
    revalidatePath('/production/reports');
    revalidatePath('/control-room');
    revalidatePath('/hub');
  }
  return { success: true, id: logData?.id };
}
