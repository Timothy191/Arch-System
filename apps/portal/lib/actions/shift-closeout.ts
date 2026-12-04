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

import type { ShiftCloseoutInput } from '@repo/contract/schemas/control-room.schema';
import { shiftCloseoutSchema } from '@repo/contract/schemas/control-room.schema';
import {
  AuthError,
  DatabaseError,
  isAppError,
  RateLimitError,
  ValidationError,
} from '@repo/errors';
import { getRedisClient } from '@repo/redis';
import { createServerSupabaseClient } from '@repo/supabase/server';

export interface ShiftCloseoutResult {
  success: boolean;
  data?: unknown;
  error?: string;
  code?: string;
}

// Memory fallback store for rate limiting if Redis client is disconnected
const memoryRateLimit = new Map<string, { count: number; resetAt: number }>();

async function checkRateLimit(supervisorId: string): Promise<boolean> {
  const windowMs = 60 * 1000; // 1 minute window
  const maxAttempts = 5; // 5 attempts per minute

  try {
    const redis = await getRedisClient();
    if (redis?.isOpen) {
      const key = `arch:ratelimit:shift_closeout:${supervisorId}`;
      const current = await redis.incr(key);
      if (current === 1) {
        await redis.expire(key, 60);
      }
      return current <= maxAttempts;
    }
  } catch {
    // Fall back to in-memory rate limiting
  }

  const now = Date.now();
  const entry = memoryRateLimit.get(supervisorId);
  if (!entry || now > entry.resetAt) {
    memoryRateLimit.set(supervisorId, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxAttempts) {
    return false;
  }
  entry.count += 1;
  return true;
}

/**
 * Server action to process shift closeouts securely with Zod contract validation,
 * Redis rate-limiting (5 req/min), and pgcrypto supervisor PIN verification RPC.
 */
export async function submitShiftCloseout(
  rawInput: ShiftCloseoutInput
): Promise<ShiftCloseoutResult> {
  try {
    // 1. Instantiate Supabase server client and verify caller authentication first
    const supabase = await createServerSupabaseClient();
    if (supabase?.auth?.getUser) {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();
      if (authError || !user) {
        throw new AuthError('Unauthorized: active session required for shift closeout.');
      }
    }

    // 2. Validate input payload against canonical Zod schema
    const parseResult = shiftCloseoutSchema.safeParse(rawInput);
    if (!parseResult.success) {
      const firstIssue = parseResult.error.issues[0]?.message || 'Invalid shift closeout payload';
      throw new ValidationError(firstIssue, { field: parseResult.error.issues[0]?.path.join('.') });
    }

    const payload = parseResult.data;

    // 3. Rate limiting check (5 attempts per user per minute)
    const allowed = await checkRateLimit(payload.supervisorId);
    if (!allowed) {
      throw new RateLimitError(
        'Rate limit exceeded. Maximum 5 shift closeout attempts allowed per minute.',
        {
          context: { supervisorId: payload.supervisorId },
        }
      );
    }

    // 4. Verify supervisor PIN via pgcrypto SECURITY DEFINER RPC
    const { data: isValidPin, error: rpcError } = await supabase.rpc('verify_supervisor_pin', {
      p_user_id: payload.supervisorId,
      p_pin: payload.supervisorPin,
    });

    if (rpcError) {
      if (rpcError.message?.includes('temporarily locked')) {
        throw new AuthError(rpcError.message, { context: { supervisorId: payload.supervisorId } });
      }
      throw new AuthError('Supervisor PIN verification failed.', {
        cause: new Error(rpcError.message),
      });
    }

    if (!isValidPin) {
      throw new AuthError('Invalid supervisor PIN.', {
        context: { supervisorId: payload.supervisorId },
      });
    }

    // 5. Resolve supervisor's department_id when available and update shift status to closed
    let resolvedDepartmentId = payload.supervisorId;
    try {
      const empQuery = supabase
        .from('employees')
        .select?.('department_id')
        ?.eq?.('id', payload.supervisorId)
        ?.maybeSingle?.();
      if (empQuery) {
        const { data: empRow } = await empQuery;
        if (empRow && typeof (empRow as { department_id?: string }).department_id === 'string') {
          resolvedDepartmentId = (empRow as { department_id: string }).department_id;
        }
      }
    } catch {
      // Preserve fallback to payload.supervisorId when employee lookup is unavailable
    }

    // Check if shift entry exists in control_room_shift_reports or shifts table
    const { data: shiftData, error: updateError } = await supabase
      .from('control_room_shift_reports')
      .upsert(
        {
          department_id: resolvedDepartmentId,
          report_date: new Date().toISOString().split('T')[0],
          shift_type: 'day',
          operator_name: 'Control Room Operator',
          summary_notes: payload.operatorNotes || '',
          supervisor_signature: `Verified:${payload.supervisorId}`,
          completed_checklist_count: payload.totalLoads,
          total_checklist_count: payload.totalLoads,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'department_id,report_date,shift_type' }
      )
      .select()
      .single();

    if (updateError) {
      // Fallback update to canonical shift_status table if control_room_shift_reports query fails
      const { data: fallbackData, error: fallbackError } = await supabase
        .from('shift_status')
        .update({
          status: 'closed',
          closeout_note: payload.operatorNotes || '',
          closed_by: payload.supervisorId,
          closed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', payload.shiftId)
        .select()
        .single();

      if (fallbackError) {
        throw new DatabaseError('Failed to persist shift closeout to database.', {
          cause: new Error(fallbackError.message),
          context: { shiftId: payload.shiftId, supervisorId: payload.supervisorId },
        });
      }

      return {
        success: true,
        data: fallbackData,
      };
    }

    return {
      success: true,
      data: shiftData,
    };
  } catch (err: unknown) {
    if (isAppError(err)) {
      return {
        success: false,
        error: err.message,
        code: err.code || 'APP_ERROR',
      };
    }

    const message =
      err instanceof Error ? err.message : 'An unexpected error occurred during shift closeout';
    return {
      success: false,
      error: message,
      code: 'INTERNAL_SERVER_ERROR',
    };
  }
}
