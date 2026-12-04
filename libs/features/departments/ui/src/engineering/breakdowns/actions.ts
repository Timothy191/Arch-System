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

import { AuthError, DatabaseError } from '@repo/errors';
import { serverLogger } from '@repo/logger';
import { cacheInvalidateTags } from '@repo/redis';
import { logAuditEvent } from '@repo/shared/data-access';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { revalidatePath } from 'next/cache';
import type { BookOutInput, CreateBreakdownInput, DirectCheckoutInput } from './types';

export async function createBreakdown(departmentId: string, input: CreateBreakdownInput) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new AuthError('Unauthorized', {
      context: { action: 'createBreakdown' },
    });
  }

  const { error } = await supabase.from('breakdowns').insert({
    department_id: departmentId,
    fleet_id: input.fleet_id.toUpperCase(),
    machine_name: input.machine_name || input.fleet_id.toUpperCase(),
    machine_type: input.machine_type,
    date_in: input.date_in,
    time_in: input.time_in,
    reason: input.reason,
    status: 'active',
    missing_book_in: false,
    created_by: user.id,
  });

  if (error) {
    throw new DatabaseError('Failed to create breakdown', {
      operation: 'insert',
      table: 'breakdowns',
      context: { error: error.message },
    });
  }

  // AGENT-TRACE: Concurrently execute audit logging and cache tag invalidation
  await Promise.all([
    logAuditEvent({
      action: 'insert',
      tableName: 'breakdowns',
      newData: { fleet_id: input.fleet_id.toUpperCase(), reason: input.reason },
      departmentId,
    }),
    cacheInvalidateTags(['table:breakdowns']),
  ]);

  revalidatePath('/engineering/breakdowns');
  revalidatePath('/control-room/engineering-notes');
  return { success: true };
}

export async function bookOutBreakdown(breakdownId: string, input: BookOutInput) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    serverLogger.error({ err: new Error('Unauthorized'), context: 'bookOutBreakdown' });
    throw new AuthError('Unauthorized', {
      context: { action: 'bookOutBreakdown' },
    });
  }

  const { data: before } = await supabase
    .from('breakdowns')
    .select('status, date_out, time_out, repair_notes')
    .eq('id', breakdownId)
    .single();

  const { error } = await supabase
    .from('breakdowns')
    .update({
      date_out: input.date_out,
      time_out: input.time_out,
      repair_notes: input.repair_notes || null,
      status: 'completed',
      completed_by: user.id,
    })
    .eq('id', breakdownId);

  if (error) {
    throw new DatabaseError('Failed to book out breakdown', {
      operation: 'update',
      table: 'breakdowns',
      context: { error: error.message },
    });
  }

  await Promise.all([
    logAuditEvent({
      action: 'update',
      tableName: 'breakdowns',
      recordId: breakdownId,
      oldData: before ?? undefined,
      newData: {
        status: 'completed',
        date_out: input.date_out,
        time_out: input.time_out,
        repair_notes: input.repair_notes || null,
      },
    }),
    cacheInvalidateTags(['table:breakdowns']),
  ]);

  revalidatePath('/engineering/breakdowns');
  revalidatePath('/control-room/engineering-notes');
  return { success: true };
}

export async function directCheckout(departmentId: string, input: DirectCheckoutInput) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    serverLogger.error({ err: new Error('Unauthorized'), context: 'directCheckout' });
    throw new AuthError('Unauthorized', {
      context: { action: 'directCheckout' },
    });
  }

  const { error } = await supabase.from('breakdowns').insert({
    department_id: departmentId,
    fleet_id: input.fleet_id.toUpperCase(),
    machine_type: input.machine_type,
    date_in: input.date_out,
    time_in: input.time_out,
    date_out: input.date_out,
    time_out: input.time_out,
    reason: input.reason,
    repair_notes: input.repair_notes || null,
    status: 'completed',
    missing_book_in: true,
    created_by: user.id,
    completed_by: user.id,
  });

  if (error) {
    throw new DatabaseError('Failed to create breakdown (direct checkout)', {
      operation: 'insert',
      table: 'breakdowns',
      context: { error: error.message },
    });
  }

  await Promise.all([
    logAuditEvent({
      action: 'insert',
      tableName: 'breakdowns',
      newData: {
        fleet_id: input.fleet_id.toUpperCase(),
        reason: input.reason,
        status: 'completed',
      },
      departmentId,
    }),
    cacheInvalidateTags(['table:breakdowns']),
  ]);

  revalidatePath('/engineering/breakdowns');
  revalidatePath('/control-room/engineering-notes');
  return { success: true };
}

export async function softDeleteBreakdown(breakdownId: string) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    serverLogger.error({ err: new Error('Unauthorized'), context: 'softDeleteBreakdown' });
    throw new AuthError('Unauthorized', {
      context: { action: 'softDeleteBreakdown' },
    });
  }

  const { data: before } = await supabase
    .from('breakdowns')
    .select('status, fleet_id, deleted_at')
    .eq('id', breakdownId)
    .single();

  const { error } = await supabase
    .from('breakdowns')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', breakdownId);

  if (error) {
    throw new DatabaseError('Failed to delete breakdown', {
      operation: 'update',
      table: 'breakdowns',
      context: { error: error.message },
    });
  }

  await Promise.all([
    logAuditEvent({
      action: 'delete',
      tableName: 'breakdowns',
      recordId: breakdownId,
      oldData: before ?? undefined,
      newData: { deleted_at: new Date().toISOString() },
    }),
    cacheInvalidateTags(['table:breakdowns']),
  ]);

  revalidatePath('/engineering/breakdowns');
  revalidatePath('/control-room/engineering-notes');
  return { success: true };
}
