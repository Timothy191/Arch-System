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

import type { DrillOperationInput } from '@repo/contract/schemas/drill.schema';
import { drillOperationSchema } from '@repo/contract/schemas/drill.schema';
import { getAuthenticatedEmployee } from '@repo/supabase';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { revalidatePath } from 'next/cache';

interface ActionResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

// AGENT-TRACE: Server Action to validate and upsert drill operations daily shift log
export async function upsertDrillOperationAction(
  rawInput: DrillOperationInput
): Promise<ActionResult> {
  try {
    const supabase = await createServerSupabaseClient();
    const principal = await getAuthenticatedEmployee(supabase);

    if (!principal?.employee) {
      return { success: false, error: 'Unauthorized access' };
    }

    const parseResult = drillOperationSchema.safeParse(rawInput);
    if (!parseResult.success) {
      const errorMsg = parseResult.error.issues
        ? parseResult.error.issues.map((e: { message: string }) => e.message).join(', ')
        : parseResult.error.message || 'Invalid payload';
      return { success: false, error: `Validation error: ${errorMsg}` };
    }

    const payload = parseResult.data;
    const { user, employee } = principal;

    // Verify employee access if not global admin
    if (employee.role !== 'admin' && employee.department_id !== payload.department_id) {
      return { success: false, error: 'Forbidden: Department access denied' };
    }

    const upsertData = {
      ...payload,
      updated_at: new Date().toISOString(),
      updated_by: user.id,
      ...(payload.id ? {} : { created_by: user.id }),
    };

    const { data, error } = await supabase
      .from('drill_operations')
      .upsert(upsertData as unknown as Record<string, unknown>, {
        onConflict: 'machine_id,operation_date,shift_type',
      })
      .select()
      .single();

    if (error) {
      return { success: false, error: error.message || 'Failed to save drill operation' };
    }

    revalidatePath('/drilling');
    revalidatePath('/drilling/drilling-operations');

    return { success: true, data };
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Unexpected server error during drill operation upsert';
    return {
      success: false,
      error: message,
    };
  }
}
