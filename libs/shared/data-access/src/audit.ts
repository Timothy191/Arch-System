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

import { AuthError } from '@repo/errors';
import { cacheInvalidateTags } from '@repo/redis';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { revalidateTag } from 'next/cache';

type AuditAction = 'insert' | 'update' | 'delete';

export interface AuditLogInput {
  action: AuditAction;
  tableName: string;
  recordId?: string;
  oldData?: Record<string, unknown>;
  newData?: Record<string, unknown>;
  departmentId?: string;
}

export async function logAuditEvent(input: AuditLogInput) {
  const supabase = await createServerSupabaseClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    throw new AuthError('Unauthorized: valid session required', {
      context: { operation: 'logAuditEvent' },
    });
  }

  const { data: employee } = await supabase
    .from('employees')
    .select('id')
    .eq('auth_id', user.id)
    .maybeSingle();

  await supabase.from('audit_logs').insert({
    action: input.action,
    table_name: input.tableName,
    record_id: input.recordId,
    old_data: input.oldData,
    new_data: input.newData,
    performed_by: employee?.id ?? null,
    department_id: input.departmentId ?? null,
  });

  if (input.tableName) {
    cacheInvalidateTags([`table:${input.tableName}`]).catch(() => {});
    try {
      revalidateTag(`table:${input.tableName}`, 'max');
    } catch {
      // Ignore if not in rendering/action context
    }
  }
}
