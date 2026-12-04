/**
 * @jest-environment node
 */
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

import bcrypt from 'bcryptjs';

const mockGetUser = jest.fn();
const mockFrom = jest.fn();
jest.mock('@repo/supabase/server', () => ({
  createServerSupabaseClient: jest.fn(() => ({ from: mockFrom, auth: { getUser: mockGetUser } })),
}));

jest.mock('@/lib/observability/tracing', () => ({
  // Spans are transparent in tests: run the wrapped function, drop the trace.
  withAsyncSpan: jest.fn((...call: unknown[]) => {
    const run = call[call.length - 1] as () => unknown;
    return run();
  }),
  addEvent: jest.fn(),
  setAttributes: jest.fn(),
}));

const mockLogAuditEvent = jest.fn();
const mockRevalidatePath = jest.fn();
jest.mock('next/cache', () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

jest.mock('./audit', () => ({ logAuditEvent: (...args: unknown[]) => mockLogAuditEvent(...args) }));

const mockGetShiftCompleteness = jest.fn();
jest.mock('./shift-completeness', () => {
  const actual = jest.requireActual('./shift-completeness') as Record<string, unknown>;
  return {
    ...actual,
    getShiftCompleteness: (...args: unknown[]) => mockGetShiftCompleteness(...args),
  };
});

// Redis disabled by default (rate limiter + lockout bypassed); enabled per test.
const mockRedisGet = jest.fn();
const mockRedisSet = jest.fn();
const mockRedisDel = jest.fn();
const mockIncrWithExpire = jest.fn();
const mockReadKeyCounter = jest.fn();
// The mocked lock executes the body, so tests exercise the closeout itself;
// individual tests override it to simulate contention.
const mockTryWithLock = jest.fn(async (...args: unknown[]): Promise<unknown> => {
  const body = args[1] as (lock: unknown) => Promise<unknown>;
  return body({});
});
jest.mock('@repo/redis', () => ({
  getRedisClient: jest.fn(() =>
    Promise.resolve(
      redisEnabled.value
        ? { isOpen: true, get: mockRedisGet, set: mockRedisSet, del: mockRedisDel }
        : null
    )
  ),
  incrWithExpire: (...args: unknown[]) => mockIncrWithExpire(...args),
  readKeyCounter: (...args: unknown[]) => mockReadKeyCounter(...args),
  tryWithLock: (...args: unknown[]) => mockTryWithLock(...args),
}));
const redisEnabled: { value: boolean } = { value: false };

import { closeShift, setPin, verifyPin } from './shift-closeout';

// Single-result chain — single() resolves from a per-table FIFO queue so the
// same table can serve both the "existing record" and "inserted record" checks.
const singleQueues: Record<string, { data: unknown; error: unknown }[]> = {};
const insertCalls: { table: string; args: unknown }[] = [];
const updateCalls: { table: string; args: unknown }[] = [];

interface BuilderChain {
  select: jest.Mock;
  eq: jest.Mock;
  update: jest.Mock;
  insert: jest.Mock;
  single: jest.Mock;
  then: (..._args: unknown[]) => Promise<{ data: unknown; error: unknown }>;
}

function makeBuilder(table: string) {
  const terminal = Promise.resolve({ data: null, error: null });
  const chain: BuilderChain = {
    select: jest.fn(() => chain),
    eq: jest.fn(() => chain),
    update: jest.fn((args: unknown) => {
      updateCalls.push({ table, args });
      return chain;
    }),
    insert: jest.fn((args: unknown) => {
      insertCalls.push({ table, args });
      return chain;
    }),
    single: jest.fn(() => {
      const queue = singleQueues[table] ?? [];
      return Promise.resolve(queue.shift() ?? { data: null, error: null });
    }),
    // Non-single terminals (e.g. `.select(...).eq(...)` without `.single()`)
    // are awaited directly — make the chain awaitable to `{data: null}`.
    then: terminal.then.bind(terminal) as BuilderChain['then'],
  };
  return chain;
}

mockFrom.mockImplementation((table: string) => makeBuilder(table));

describe('setPin', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
    singleQueues.employees = [{ data: { id: 'e1', role: 'supervisor' }, error: null }];
  });

  it('throws AuthError when unauthenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    await expect(setPin('EMP-1', '1234')).rejects.toThrow('Not authenticated');
  });

  it('throws NotFoundError when the employee is missing', async () => {
    singleQueues.employees = [{ data: null, error: { message: 'not found' } }];
    await expect(setPin('EMP-1', '1234')).rejects.toThrow('Employee not found');
  });

  it('throws ForbiddenError for non-supervisor roles', async () => {
    singleQueues.employees = [{ data: { id: 'e1', role: 'operator' }, error: null }];
    await expect(setPin('EMP-1', '1234')).rejects.toThrow('Only supervisors and admins');
  });

  it('hashes the PIN and updates the employee', async () => {
    const result = await setPin('EMP-1', '4321');
    expect(result).toEqual({ success: true });
    expect(updateCalls).toHaveLength(1);
    expect(updateCalls[0]!.table).toBe('employees');
    expect(updateCalls[0]!.args).toEqual(
      expect.objectContaining({ employee_code: 'EMP-1', pin_hash: expect.any(String) })
    );
    const hash = (updateCalls[0]!.args as { pin_hash: string }).pin_hash;
    await expect(bcrypt.compare('4321', hash)).resolves.toBe(true);
  });
});

describe('verifyPin', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    redisEnabled.value = false;
  });

  it('returns lockedOut when the attempt lockout is active', async () => {
    redisEnabled.value = true;
    mockRedisGet.mockResolvedValue(
      JSON.stringify({ count: 3, firstAttempt: Date.now(), lockedUntil: Date.now() + 600000 })
    );

    const result = await verifyPin('EMP-1', '1234');
    expect(result).toEqual(expect.objectContaining({ valid: false, lockedOut: true }));
  });

  it('returns invalid when no employee matches the code', async () => {
    singleQueues.employees = [{ data: null, error: { message: 'missing' } }];
    const result = await verifyPin('EMP-1', '1234');
    expect(result).toEqual({ valid: false, employee: null });
  });

  it('rejects a wrong PIN and records the failed attempt', async () => {
    redisEnabled.value = true;
    mockRedisGet.mockResolvedValue(null);
    mockIncrWithExpire.mockResolvedValue({ value: 1, resetMs: 60_000 });
    const hash = await bcrypt.hash('1111', 4);
    singleQueues.employees = [
      { data: { id: 'e1', full_name: 'Jane', pin_hash: hash }, error: null },
    ];

    const result = await verifyPin('EMP-1', '9999');
    expect(result.valid).toBe(false);
    // Counting goes through the atomic primitive, never GET -> parse -> SET.
    expect(mockIncrWithExpire).toHaveBeenCalledWith(
      'pin_attempts:EMP-1',
      expect.objectContaining({ ttlMs: expect.any(Number) })
    );
    expect(mockRedisSet).not.toHaveBeenCalled();
  });

  it('locks the employee out once the attempt window is full', async () => {
    redisEnabled.value = true;
    mockRedisGet.mockResolvedValue(null);
    mockIncrWithExpire.mockResolvedValue({ value: 3, resetMs: 60_000 });
    const hash = await bcrypt.hash('1111', 4);
    singleQueues.employees = [
      { data: { id: 'e1', full_name: 'Jane', pin_hash: hash }, error: null },
    ];

    await verifyPin('EMP-1', '9999');
    expect(mockRedisSet).toHaveBeenCalledWith(
      'pin_lockout:EMP-1',
      '1',
      expect.objectContaining({ EX: expect.any(Number) })
    );
  });

  it('clears attempt state when the PIN is correct', async () => {
    redisEnabled.value = true;
    mockRedisGet.mockResolvedValue(null);
    const hash = await bcrypt.hash('1111', 4);
    singleQueues.employees = [
      { data: { id: 'e1', full_name: 'Jane', pin_hash: hash }, error: null },
    ];

    const result = await verifyPin('EMP-1', '1111');
    expect(result.valid).toBe(true);
    expect(mockRedisDel).toHaveBeenCalledWith(['pin_attempts:EMP-1', 'pin_lockout:EMP-1']);
  });

  it('accepts a correct PIN and returns the employee', async () => {
    const hash = await bcrypt.hash('1111', 4);
    singleQueues.employees = [
      { data: { id: 'e1', full_name: 'Jane', pin_hash: hash }, error: null },
    ];

    const result = await verifyPin('EMP-1', '1111');
    expect(result.valid).toBe(true);
    expect(result.employee).toEqual({ id: 'e1', full_name: 'Jane' });
  });

  it('enforces 3-attempt lockout via MemoryStore when Redis is unavailable', async () => {
    redisEnabled.value = false;
    const hash = await bcrypt.hash('1111', 4);
    singleQueues.employees = [
      { data: { id: 'e2', full_name: 'Bob', pin_hash: hash }, error: null },
      { data: { id: 'e2', full_name: 'Bob', pin_hash: hash }, error: null },
      { data: { id: 'e2', full_name: 'Bob', pin_hash: hash }, error: null },
    ];

    await expect(verifyPin('EMP-MEM-1', '9999')).resolves.toEqual({
      valid: false,
      employee: null,
    });
    await expect(verifyPin('EMP-MEM-1', '9999')).resolves.toEqual({
      valid: false,
      employee: null,
    });
    await expect(verifyPin('EMP-MEM-1', '9999')).resolves.toEqual({
      valid: false,
      employee: null,
    });

    const lockedResult = await verifyPin('EMP-MEM-1', '1111');
    expect(lockedResult).toEqual({
      valid: false,
      employee: null,
      lockedOut: true,
      message: 'Too many failed PIN attempts. Please try again in 15 minutes.',
    });
  });
});

describe('closeShift', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    redisEnabled.value = false;
    mockGetUser.mockResolvedValue({ data: { user: { id: 'u1' } } });
    singleQueues.shift_status = [{ data: null, error: null }];
    singleQueues.employees = [
      { data: { id: 'e1' }, error: null }, // closedBy
    ];
    mockGetShiftCompleteness.mockResolvedValue({
      statuses: [{ machineId: 'm1', machineName: 'D1', exempt: false, hasEntry: true }],
    });
    insertCalls.length = 0;
  });

  it('throws AuthError when unauthenticated', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    await expect(closeShift('d1', '2026-08-17', 'day', 'appr-1', '1234')).rejects.toThrow(
      'Not authenticated'
    );
  });

  it('rejects closeShift when per-user rate limit is exceeded', async () => {
    redisEnabled.value = true;
    mockRedisGet.mockResolvedValue(
      JSON.stringify({ count: 5, windowStart: Math.floor(Date.now() / 60_000) * 60_000 })
    );

    const result = await closeShift('d1', '2026-08-17', 'day', 'appr-1', '1234');
    expect(result.success).toBe(false);
    expect(result.errors?.[0]).toContain('Too many shift closeout attempts');
    expect(insertCalls).toHaveLength(0);
  });
  it('returns validation errors when machines are missing', async () => {
    mockGetShiftCompleteness.mockResolvedValue({
      statuses: [{ machineId: 'm1', machineName: 'D1', exempt: false, hasEntry: false }],
    });

    const result = await closeShift('d1', '2026-08-17', 'day', 'appr-1', '1234');
    expect(result.success).toBe(false);
    expect(result.errors).toContain("Machine 'D1': not reported");
    expect(insertCalls).toHaveLength(0);
  });

  it('short-circuits on validateOnly', async () => {
    const result = await closeShift('d1', '2026-08-17', 'day', 'appr-1', '1234', true);
    expect(result).toEqual({ success: true });
    expect(insertCalls).toHaveLength(0);
  });

  it('rejects when the approving supervisor has no PIN set', async () => {
    singleQueues.employees = [
      { data: { id: 'e1' }, error: null }, // closedBy
      { data: { id: 'appr-1', pin_hash: null }, error: null }, // approver
    ];

    const result = await closeShift('d1', '2026-08-17', 'day', 'appr-1', '1234');
    expect(result.success).toBe(false);
    expect(result.errors).toContain('Approving supervisor not found or has no PIN set');
  });

  it('rejects an invalid supervisor PIN', async () => {
    const hash = await bcrypt.hash('1111', 4);
    singleQueues.employees = [
      { data: { id: 'e1' }, error: null }, // closedBy
      { data: { id: 'appr-1', pin_hash: hash }, error: null }, // approver
    ];
    singleQueues.shift_status = [{ data: { id: 'ss-existing' }, error: null }];

    const result = await closeShift('d1', '2026-08-17', 'day', 'appr-1', '9999');
    expect(result.success).toBe(false);
    expect(result.errors).toContain('Invalid supervisor PIN');
  });

  it('refuses to insert when another instance holds the closeout lock', async () => {
    const hash = await bcrypt.hash('1111', 4);
    singleQueues.employees = [
      { data: { id: 'e1' }, error: null }, // closedBy
      { data: { id: 'appr-1', pin_hash: hash }, error: null }, // approver
    ];
    singleQueues.shift_status = [{ data: null, error: null }]; // no existing closeout
    mockTryWithLock.mockResolvedValueOnce(null); // lock held elsewhere

    const result = await closeShift('d1', '2026-08-17', 'day', 'appr-1', '1111');
    expect(result.success).toBe(false);
    expect(result.errors).toContain('This shift is already being closed. Wait for that to finish.');
    expect(insertCalls).toHaveLength(0);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it('rejects when Separation of Duties is violated (operator === approving supervisor)', async () => {
    const hash = await bcrypt.hash('1111', 4);
    singleQueues.employees = [
      { data: { id: 'same-emp-1' }, error: null }, // closedBy
      { data: { id: 'same-emp-1', pin_hash: hash, full_name: 'Self Approver' }, error: null }, // approver
    ];
    singleQueues.shift_status = [{ data: null, error: null }];

    const result = await closeShift('d1', '2026-08-17', 'day', 'same-emp-1', '1111');
    expect(result.success).toBe(false);
    expect(result.errors).toContain(
      'Separation of duties violation: Approving supervisor cannot be the submitting operator'
    );
    expect(insertCalls).toHaveLength(0);
  });

  it('rejects when shift is already closed', async () => {
    singleQueues.shift_status = [{ data: { id: 'ss-closed', status: 'closed' }, error: null }];

    const result = await closeShift('d1', '2026-08-17', 'day', 'appr-1', '1111');
    expect(result.success).toBe(false);
    expect(result.errors).toContain('Shift is already closed');
  });

  it('closes the shift, audits, and returns the shift status id', async () => {
    const hash = await bcrypt.hash('1111', 4);
    singleQueues.employees = [
      { data: { id: 'e1' }, error: null }, // closedBy
      { data: { id: 'appr-1', pin_hash: hash }, error: null }, // approver
    ];
    singleQueues.shift_status = [
      { data: null, error: null }, // existing check
      { data: { id: 'ss-1' }, error: null }, // inserted
    ];

    const result = await closeShift(
      'd1',
      '2026-08-17',
      'day',
      'appr-1',
      '1111',
      false,
      'control-room'
    );
    expect(result).toEqual({ success: true, shiftStatusId: 'ss-1' });

    expect(mockTryWithLock).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'shift_closeout:d1:2026-08-17:day',
        ttlMs: expect.any(Number),
      }),
      expect.any(Function)
    );
    expect(insertCalls).toHaveLength(1);
    expect(insertCalls[0]!.args).toEqual(
      expect.objectContaining({
        department_id: 'd1',
        shift_date: '2026-08-17',
        shift_type: 'day',
        status: 'closed',
        closed_by: 'e1',
        approved_by: 'appr-1',
      })
    );
    expect(mockLogAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'insert', tableName: 'shift_status', recordId: 'ss-1' })
    );
    expect(mockRevalidatePath).toHaveBeenCalledWith('/control-room');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/control-room/shift-coverage');
  });
});
