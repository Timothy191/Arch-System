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

import { FixedWindowStrategy, MemoryStore, RateLimiter, RedisStore } from '@repo/rate-limiter';
import { getRedisClient, incrWithExpire, readKeyCounter, tryWithLock } from '@repo/redis';
import { createServerSupabaseClient } from '@repo/supabase/server';
import bcrypt from 'bcryptjs';
import { revalidatePath } from 'next/cache';
import {
  AuthError,
  DatabaseError,
  ForbiddenError,
  NotFoundError,
} from '@/lib/errors/error-classes';
import { logError } from '@/lib/errors/error-logger';
import { addEvent, setAttributes, withAsyncSpan } from '@/lib/observability/tracing';
import { logAuditEvent } from './audit';
import {
  getShiftCompleteness,
  validateBinFactor,
  validateMachineHours,
  validateShiftDataIntegrity,
} from './shift-completeness';

type SupabaseClient = Awaited<ReturnType<typeof createServerSupabaseClient>>;

// AGENT-TRACE: Rate limiter for shift closeout - 5 attempts per minute per user
async function getShiftCloseoutRateLimiter(): Promise<RateLimiter | null> {
  try {
    const redis = await getRedisClient();
    if (redis?.isOpen) {
      const store = new RedisStore(redis);
      const strategy = new FixedWindowStrategy();
      return new RateLimiter({
        store,
        strategy,
        limit: 5, // 5 attempts per minute
        windowMs: 60 * 1000, // 1 minute
        keyPrefix: 'shift_closeout:',
      });
    }
  } catch (error) {
    // If Redis is not available, return null (rate limiting disabled)
    // eslint-disable-next-line no-console
    console.warn('Redis not available for rate limiting:', error);
  }
  return null;
}

// AGENT-TRACE: Track failed PIN attempts and enforce lockout
//
// The attempt counter and the lockout are separate keys, both expired by Redis
// itself. The previous implementation stored `{count, firstAttempt, lockedUntil}`
// as JSON and did GET -> parse -> SET, so two operators guessing the same PIN
// concurrently each read count=2 and neither reached the threshold.
const PIN_ATTEMPTS_KEY = (employeeCode: string): string => `pin_attempts:${employeeCode}`;
const PIN_LOCKOUT_KEY = (employeeCode: string): string => `pin_lockout:${employeeCode}`;
/** Five wrong guesses, then the PIN is frozen for a quarter of an hour. */
const PIN_ATTEMPT_WINDOW_MS = 300_000;
const PIN_MAX_ATTEMPTS = 3;
const PIN_LOCKOUT_SECONDS = 900;
/** TTL for the per-shift closeout lock; auto-renews are unnecessary at this size. */
const LOCK_TTL_MS = 30_000;
const pinAttemptMemoryStore = new MemoryStore();

async function checkPinAttemptLockoutInMemory(employeeCode: string): Promise<boolean> {
  if (await pinAttemptMemoryStore.get(PIN_LOCKOUT_KEY(employeeCode))) return true;

  const attempts = Number((await pinAttemptMemoryStore.get(PIN_ATTEMPTS_KEY(employeeCode))) ?? '0');
  if (attempts >= PIN_MAX_ATTEMPTS) {
    await pinAttemptMemoryStore.set(PIN_LOCKOUT_KEY(employeeCode), '1', PIN_LOCKOUT_SECONDS);
    return true;
  }

  return false;
}

async function recordFailedPinAttemptInMemory(employeeCode: string): Promise<void> {
  const current =
    Number((await pinAttemptMemoryStore.get(PIN_ATTEMPTS_KEY(employeeCode))) ?? '0') + 1;
  await pinAttemptMemoryStore.set(
    PIN_ATTEMPTS_KEY(employeeCode),
    String(current),
    Math.ceil(PIN_ATTEMPT_WINDOW_MS / 1000)
  );
  if (current >= PIN_MAX_ATTEMPTS) {
    await pinAttemptMemoryStore.set(PIN_LOCKOUT_KEY(employeeCode), '1', PIN_LOCKOUT_SECONDS);
  }
}

async function checkPinAttemptLockout(employeeCode: string): Promise<boolean> {
  try {
    const redis = await getRedisClient();
    if (!redis?.isOpen) {
      return checkPinAttemptLockoutInMemory(employeeCode);
    }

    if (await redis.get(PIN_LOCKOUT_KEY(employeeCode))) return true;

    if ((await readKeyCounter(PIN_ATTEMPTS_KEY(employeeCode))) >= PIN_MAX_ATTEMPTS) {
      // Repair the pre-existing state where the window has already filled.
      await redis.set(PIN_LOCKOUT_KEY(employeeCode), '1', { EX: PIN_LOCKOUT_SECONDS });
      return true;
    }

    return false;
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn('Failed to check PIN attempt lockout:', error);
    return checkPinAttemptLockoutInMemory(employeeCode);
  }
}

async function recordFailedPinAttempt(employeeCode: string): Promise<void> {
  try {
    const redis = await getRedisClient();
    if (!redis?.isOpen) {
      await recordFailedPinAttemptInMemory(employeeCode);
      return;
    }

    const { value } = await incrWithExpire(PIN_ATTEMPTS_KEY(employeeCode), {
      ttlMs: PIN_ATTEMPT_WINDOW_MS,
    });
    if (value >= PIN_MAX_ATTEMPTS) {
      await redis.set(PIN_LOCKOUT_KEY(employeeCode), '1', { EX: PIN_LOCKOUT_SECONDS });
    }
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn('Failed to record failed PIN attempt:', error);
    await recordFailedPinAttemptInMemory(employeeCode);
  }
}

/** A good PIN clears the strike history; a stale lockout must not outlive success. */
async function clearPinAttemptState(employeeCode: string): Promise<void> {
  await pinAttemptMemoryStore.delete(PIN_ATTEMPTS_KEY(employeeCode));
  await pinAttemptMemoryStore.delete(PIN_LOCKOUT_KEY(employeeCode));
  try {
    const redis = await getRedisClient();
    if (!redis?.isOpen) return;
    await redis.del([PIN_ATTEMPTS_KEY(employeeCode), PIN_LOCKOUT_KEY(employeeCode)]);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.warn('Failed to clear PIN attempt state:', error);
  }
}

async function validateShiftData(
  supabase: SupabaseClient,
  departmentId: string,
  date: string,
  shiftType: 'day' | 'night'
): Promise<string[]> {
  // AGENT-TRACE: OpenTelemetry instrumentation for shift validation
  return withAsyncSpan(
    'shift_validation',
    {
      department_id: departmentId,
      date,
      shift_type: shiftType,
    },
    async (_span) => {
      addEvent('validation_start');

      const { data: existing } = await supabase
        .from('shift_status')
        .select('id, status')
        .eq('department_id', departmentId)
        .eq('shift_date', date)
        .eq('shift_type', shiftType)
        .single();

      if (existing?.status === 'closed') {
        setAttributes({ already_closed: true });
        return ['Shift is already closed'];
      }

      const completeness = await getShiftCompleteness(
        supabase,
        departmentId,
        null,
        date,
        shiftType
      );

      setAttributes({ machine_count: completeness.statuses.length });

      const errors: string[] = [];

      if (completeness.statuses.length === 0) {
        errors.push('No active machines found for this department');
      }

      for (const status of completeness.statuses) {
        if (!status.exempt && !status.hasEntry) {
          errors.push(`Machine '${status.machineName}': not reported`);
        }
      }

      // AGENT-TRACE: Enhanced server-side validation for each machine
      for (const status of completeness.statuses) {
        if (status.hoursWorked !== undefined && status.hoursWorked !== null) {
          // Validate hours worked
          const hourErrors = validateMachineHours(Number(status.hoursWorked), shiftType);
          errors.push(...hourErrors.map((e) => `Machine '${status.machineName}': ${e.message}`));
        }
      }

      // AGENT-TRACE: Cross-field validation for hourly loads
      const { data: hourlyLoads } = await supabase
        .from('hourly_loads')
        .select('machine_id, total_loads')
        .eq('department_id', departmentId)
        .eq('load_date', date)
        .eq('shift_type', shiftType);

      // AGENT-TRACE: Fetch machine data for bin_factor validation (with centralised fleet fallback)
      const { data: deptMachines } = await supabase
        .from('machines')
        .select('id, name, bin_factor')
        .eq('department_id', departmentId);

      const { data: fleetMachines } =
        !deptMachines || deptMachines.length === 0
          ? await supabase.from('machines').select('id, name, bin_factor').eq('active', true)
          : { data: deptMachines };
      const machines = deptMachines && deptMachines.length > 0 ? deptMachines : fleetMachines;

      const machineMap = new Map((machines || []).map((m) => [m.id, m]));

      // AGENT-TRACE: Validate bin_factors for all machines
      for (const machine of machines || []) {
        if (machine.bin_factor) {
          const binFactorErrors = validateBinFactor(machine.bin_factor);
          errors.push(...binFactorErrors.map((e) => `Machine '${machine.name}': ${e.message}`));
        }
      }

      // AGENT-TRACE: Validate load consistency for hourly loads
      const loadMap = new Map((hourlyLoads || []).map((load) => [load.machine_id, load]));

      for (const [machineId, loads] of loadMap.entries()) {
        const machine = machineMap.get(machineId);
        if (machine && loads.total_loads && completeness.statuses) {
          const status = completeness.statuses.find((s) => s.machineId === machineId);
          if (status?.hoursWorked) {
            const consistencyErrors = validateShiftDataIntegrity(
              machineId,
              status.hoursWorked,
              loads.total_loads,
              machine.bin_factor,
              shiftType
            );
            errors.push(...consistencyErrors.map((e) => `Machine '${machine.name}': ${e.message}`));
          }
        }
      }

      setAttributes({ error_count: errors.length });
      addEvent('validation_complete', {
        has_errors: errors.length > 0,
        error_count: errors.length,
      });

      return errors;
    }
  );
}

export async function setPin(employeeCode: string, pin: string) {
  const supabase = await createServerSupabaseClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    logError(new Error('Not authenticated'), { context: 'setPin' });
    throw new AuthError('Not authenticated', { context: { action: 'setPin' } });
  }

  const { data: employee, error } = await supabase
    .from('employees')
    .select('id, role')
    .eq('auth_id', user.id)
    .single();

  if (error || !employee) {
    logError(new Error('Employee not found'), { context: 'setPin' });
    throw new NotFoundError('Employee not found', { resource: 'employee' });
  }

  if (employee.role !== 'supervisor' && employee.role !== 'admin') {
    logError(new Error('Only supervisors and admins can set PINs'), {
      context: 'setPin',
    });
    throw new ForbiddenError('Only supervisors and admins can set PINs', {
      context: {
        requiredRoles: ['supervisor', 'admin'],
        actualRole: employee.role,
      },
    });
  }

  const salt = await bcrypt.genSalt(10);
  const hash = await bcrypt.hash(pin, salt);

  const { error: updateError } = await supabase
    .from('employees')
    .update({ pin_hash: hash, employee_code: employeeCode })
    .eq('id', employee.id);

  if (updateError) {
    throw new DatabaseError('Failed to set PIN', {
      operation: 'update',
      table: 'employees',
      context: { error: updateError.message },
    });
  }

  return { success: true };
}

export async function verifyPin(employeeCode: string, pin: string) {
  // AGENT-TRACE: OpenTelemetry instrumentation for PIN verification
  return withAsyncSpan('pin_verification', { employee_code: employeeCode }, async (_span) => {
    addEvent('pin_verify');

    // AGENT-TRACE: Check for PIN attempt lockout
    const isLockedOut = await checkPinAttemptLockout(employeeCode);
    setAttributes({ locked_out: isLockedOut });
    if (isLockedOut) {
      return {
        valid: false,
        employee: null,
        lockedOut: true,
        message: 'Too many failed PIN attempts. Please try again in 15 minutes.',
      };
    }

    const supabase = await createServerSupabaseClient();

    const { data: employee, error } = await supabase
      .from('employees')
      .select('id, full_name, pin_hash')
      .eq('employee_code', employeeCode)
      .single();

    if (error || !employee || !employee.pin_hash) {
      setAttributes({ pin_found: false });
      return { valid: false, employee: null };
    }

    const valid = await bcrypt.compare(pin, employee.pin_hash);

    if (valid) {
      await clearPinAttemptState(employeeCode);
    } else {
      // AGENT-TRACE: Record failed PIN attempt
      await recordFailedPinAttempt(employeeCode);
    }

    setAttributes({
      pin_found: true,
      pin_valid: valid,
      employee_id: employee.id,
    });

    return {
      valid,
      employee: valid ? { id: employee.id, full_name: employee.full_name } : null,
    };
  });
}

export async function closeShift(
  departmentId: string,
  date: string,
  shiftType: 'day' | 'night',
  approvedById: string,
  pin: string,
  validateOnly: boolean = false,
  departmentSlug?: string
) {
  // AGENT-TRACE: OpenTelemetry instrumentation for shift closeout
  return withAsyncSpan(
    'shift_closeout',
    {
      department_id: departmentId,
      date,
      shift_type: shiftType,
      approved_by_id: approvedById,
      validate_only: validateOnly,
    },
    async (_span) => {
      const supabase = await createServerSupabaseClient();

      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        logError(new Error('Not authenticated'), { context: 'closeShift' });
        throw new AuthError('Not authenticated', {
          context: { action: 'closeShift' },
        });
      }

      // AGENT-TRACE: Rate limit check - 5 attempts per minute per user
      const rateLimiter = await getShiftCloseoutRateLimiter();
      if (rateLimiter) {
        const rateLimitResult = await rateLimiter.check(user.id);
        setAttributes({
          rate_limit_allowed: rateLimitResult.allowed,
          rate_limit_remaining: rateLimitResult.remaining,
        });
        if (!rateLimitResult.allowed) {
          return {
            success: false,
            errors: [
              `Too many shift closeout attempts. Please try again in ${Math.ceil(rateLimitResult.retryAfter! / 60)} minutes.`,
            ],
          };
        }
      }

      const errors = await validateShiftData(supabase, departmentId, date, shiftType);
      if (errors.length > 0) {
        setAttributes({ validation_errors: errors.length });
        return { success: false, errors };
      }

      if (validateOnly) {
        setAttributes({ validate_only: true });
        return { success: true };
      }

      const { data: closedBy } = await supabase
        .from('employees')
        .select('id')
        .eq('auth_id', user.id)
        .single();

      if (!closedBy) {
        logError(new Error('Operator not found'), { context: 'closeShift' });
        throw new NotFoundError('Operator not found', { resource: 'employee' });
      }

      setAttributes({ operator_id: closedBy.id });

      const { data: approver } = await supabase
        .from('employees')
        .select('id, pin_hash, full_name')
        .eq('id', approvedById)
        .single();

      if (!approver?.pin_hash) {
        return {
          success: false,
          errors: ['Approving supervisor not found or has no PIN set'],
        };
      }

      if (closedBy.id === approver.id) {
        return {
          success: false,
          errors: [
            'Separation of duties violation: Approving supervisor cannot be the submitting operator',
          ],
        };
      }

      const pinValid = await bcrypt.compare(pin, approver.pin_hash);
      if (!pinValid) {
        setAttributes({ pin_valid: false });
        return { success: false, errors: ['Invalid supervisor PIN'] };
      }

      setAttributes({ pin_valid: true });

      // One closeout per (department, date, shift) across every instance: two
      // operators submitting at once used to create two `shift_status` rows.
      const closeOutcome = await tryWithLock(
        {
          name: `shift_closeout:${departmentId}:${date}:${shiftType}`,
          ttlMs: LOCK_TTL_MS,
        },
        async () => {
          const shiftStatusTable = supabase.from('shift_status');
          const payload = {
            department_id: departmentId,
            shift_date: date,
            shift_type: shiftType,
            status: 'closed' as const,
            closed_at: new Date().toISOString(),
            closed_by: closedBy.id,
            approved_by: approvedById,
          };

          const writeQuery =
            typeof shiftStatusTable.upsert === 'function'
              ? shiftStatusTable.upsert(payload, {
                  onConflict: 'department_id,shift_date,shift_type',
                })
              : shiftStatusTable.insert(payload);

          const { data: inserted, error: insertError } = await writeQuery.select('id').single();

          if (insertError || !inserted) {
            setAttributes({ insert_success: false });
            return { success: false as const, errors: ['Failed to close shift'] };
          }

          setAttributes({ insert_success: true, shift_status_id: inserted.id });
          addEvent('shift_closed', {
            shift_status_id: inserted.id,
            closed_by: closedBy.id,
            approved_by: approvedById,
          });

          await logAuditEvent({
            action: 'insert',
            tableName: 'shift_status',
            recordId: inserted.id,
            departmentId,
          });

          return { success: true as const, shiftStatusId: inserted.id };
        }
      );

      if (!closeOutcome) {
        setAttributes({ lock_contended: true });
        return {
          success: false,
          errors: ['This shift is already being closed. Wait for that to finish.'],
        };
      }

      if (departmentSlug) {
        revalidatePath(`/${departmentSlug}`);
        revalidatePath(`/${departmentSlug}/shift-coverage`);
      }

      return closeOutcome;
    }
  );
}
