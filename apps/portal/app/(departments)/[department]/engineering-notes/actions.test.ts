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
import { AuthError, ForbiddenError } from '@repo/errors';
import { getRedisClient } from '@repo/redis';
import { getAuthenticatedEmployee } from '@repo/supabase';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { revalidatePath } from 'next/cache';
import { logAuditEvent } from '@/lib/audit';
import { updateTags } from '@/lib/server-cache';
import { saveMachineOverviewRow } from './actions';

jest.mock('@repo/supabase/server', () => ({
  createServerSupabaseClient: jest.fn(),
}));

jest.mock('@repo/supabase', () => ({
  getAuthenticatedEmployee: jest.fn(),
  getRedisClient: jest.fn(),
}));

jest.mock('@repo/redis', () => ({
  getRedisClient: jest.fn(),
}));

jest.mock('next/cache', () => ({
  revalidatePath: jest.fn(),
}));

jest.mock('@/lib/audit', () => ({
  logAuditEvent: jest.fn(async () => undefined),
}));

jest.mock('@/lib/server-cache', () => ({
  updateTags: jest.fn(async () => undefined),
}));

const mockCreateServerSupabaseClient = createServerSupabaseClient as jest.Mock;
const mockGetAuthenticatedEmployee = getAuthenticatedEmployee as jest.Mock;
const mockGetRedisClient = getRedisClient as unknown as jest.Mock;
const mockLogAuditEvent = logAuditEvent as jest.Mock;
const mockUpdateTags = updateTags as jest.Mock;

const DEPT_ID = '00000000-0000-4000-8000-0000000000a1';
const MACHINE_ID = '00000000-0000-4000-8000-0000000000b2';
const CATEGORY_ID = '00000000-0000-4000-8000-0000000000c3';
const EMPLOYEE_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';

const SUPERVISOR = {
  id: USER_ID,
  user: { id: USER_ID, email: 'supervisor@example.com', user_metadata: {} },
  employee: {
    id: EMPLOYEE_ID,
    auth_id: USER_ID,
    role: 'supervisor',
    department_id: DEPT_ID,
    accessible_departments: [DEPT_ID],
    full_name: 'Thabo Mokoena',
  },
} as never;

interface InsertCapture {
  table: string;
  payload: Record<string, unknown>;
}

interface MockSupabaseOptions {
  existingOperations?: Array<{ id: string }>;
  activeBreakdown?: Array<{ id: string; reason: string }>;
  delayCategories?: Array<{ id: string; name: string }>;
  previousClosingSmr?: number | null;
}

function createChainBase(
  inserts: InsertCapture[],
  updates: InsertCapture[],
  table: string,
  resolvedData: unknown = null
) {
  const chain: Record<string, unknown> = {};
  const chainReturn = () => chain;
  chain.select = jest.fn(chainReturn);
  chain.eq = jest.fn(chainReturn);
  chain.is = jest.fn(chainReturn);
  chain.in = jest.fn(chainReturn);
  chain.lt = jest.fn(chainReturn);
  chain.not = jest.fn(chainReturn);
  chain.order = jest.fn(chainReturn);
  chain.limit = jest.fn(chainReturn);
  chain.insert = jest.fn((payload: Record<string, unknown>) => {
    inserts.push({ table, payload });
    return chain;
  });
  chain.update = jest.fn((payload: Record<string, unknown>) => {
    updates.push({ table, payload });
    return chain;
  });
  chain.maybeSingle = jest.fn(() => Promise.resolve({ data: null, error: null }));
  chain.single = jest.fn(() => Promise.resolve({ data: { id: 'new-row-id' }, error: null }));
  chain.then = (resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) =>
    Promise.resolve({ data: resolvedData, error: null }).then(resolve, reject);
  return chain;
}

function createMachineOperationsChain(
  inserts: InsertCapture[],
  updates: InsertCapture[],
  options: MockSupabaseOptions
) {
  const chain = createChainBase(inserts, updates, 'machine_operations', []);
  const prevSmrData =
    options.previousClosingSmr == null ? null : { end_smu: options.previousClosingSmr };
  const existingData = options.existingOperations?.[0] ?? null;
  chain.maybeSingle = jest.fn(() =>
    Promise.resolve({
      data: options.previousClosingSmr !== undefined ? prevSmrData : existingData,
      error: null,
    })
  );
  chain.single = jest.fn(() => Promise.resolve({ data: { id: 'op-1' }, error: null }));
  return chain;
}

function buildSupabaseMock(options: MockSupabaseOptions = {}) {
  const inserts: InsertCapture[] = [];
  const updates: InsertCapture[] = [];
  const defaultCategories = options.delayCategories ?? [{ id: CATEGORY_ID, name: 'Breakdown' }];

  const tableBuilders: Record<string, () => Record<string, unknown>> = {
    machine_operations: () => createMachineOperationsChain(inserts, updates, options),
    delay_categories: () =>
      createChainBase(inserts, updates, 'delay_categories', defaultCategories),
    delay_entries: () =>
      createChainBase(inserts, updates, 'delay_entries', [{ id: 'delay-1' }, { id: 'delay-2' }]),
    breakdowns: () =>
      createChainBase(inserts, updates, 'breakdowns', options.activeBreakdown ?? []),
  };

  const mock = {
    from: jest.fn((table: string) => {
      const builder = tableBuilders[table];
      return builder ? builder() : createChainBase(inserts, updates, table);
    }),
    auth: {
      getUser: jest.fn().mockResolvedValue({
        data: { user: { id: USER_ID } },
        error: null,
      }),
    },
  };

  return { mock, inserts, updates };
}

const EMPTY_DELAYS = {
  natural: 0,
  blasting: 0,
  lunches: 0,
  safetyTalks: 0,
  refueling: 0,
  noOperator: 0,
  standby: 0,
  other: 0,
  gesMaintenance: 0,
  tyresTracks: 0,
  greasingStartups: 0,
  breakdown: 0,
};

function buildPayload(overrides: Record<string, unknown> = {}) {
  return {
    departmentId: DEPT_ID,
    machineId: MACHINE_ID,
    machineName: 'T-240 Loader',
    machineType: 'Loader',
    serialNumber: 'SN-240-001',
    siteId: null,
    shiftDate: '2026-12-05',
    shiftType: 'day' as const,
    startSmr: 1000,
    stopSmr: 1005,
    operatorId: null,
    comment: 'Machine broke down on the pit bench',
    endsOnBreakdown: false,
    delays: { ...EMPTY_DELAYS },
    ...overrides,
  };
}

describe('saveMachineOverviewRow breakdown attribution', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCreateServerSupabaseClient.mockResolvedValue(undefined);
    mockGetAuthenticatedEmployee.mockResolvedValue(SUPERVISOR);
    mockGetRedisClient.mockReturnValue({ isOpen: false });
    mockLogAuditEvent.mockResolvedValue(undefined);
    mockUpdateTags.mockResolvedValue(undefined);
    (revalidatePath as jest.Mock).mockImplementation(() => undefined);
  });

  it('rejects unauthenticated requests', async () => {
    mockGetAuthenticatedEmployee.mockResolvedValueOnce(null);

    await expect(saveMachineOverviewRow(buildPayload())).rejects.toThrow(AuthError);
  });

  it('rejects viewers', async () => {
    mockGetAuthenticatedEmployee.mockResolvedValueOnce({
      ...SUPERVISOR,
      employee: { ...SUPERVISOR.employee, role: 'viewer' },
    } as unknown as typeof SUPERVISOR);

    await expect(saveMachineOverviewRow(buildPayload())).rejects.toThrow(ForbiddenError);
  });

  it('creates a breakdown attributed to the auth user, not the employee record', async () => {
    const { mock, inserts } = buildSupabaseMock({
      existingOperations: undefined,
      activeBreakdown: [],
      previousClosingSmr: 1000,
    });
    mockCreateServerSupabaseClient.mockResolvedValue(mock);

    const result = await saveMachineOverviewRow(
      buildPayload({ endsOnBreakdown: true, comment: 'Hydraulic pump failure' })
    );

    expect(result.success).toBe(true);

    const breakdownInsert = inserts.find((i) => i.table === 'breakdowns');
    expect(breakdownInsert).toBeDefined();
    expect(breakdownInsert?.payload).toMatchObject({
      created_by: USER_ID,
      department_id: DEPT_ID,
      machine_id: MACHINE_ID,
      status: 'active',
      date_in: '2026-12-05',
    });
    // created_by must be the auth user id, never the employees.id
    expect(breakdownInsert?.payload.created_by).not.toBe(EMPLOYEE_ID);
    expect(breakdownInsert?.payload.created_by).toBe(USER_ID);
  });

  it('reuses an existing active breakdown instead of creating a duplicate', async () => {
    const { mock, inserts } = buildSupabaseMock({
      activeBreakdown: [{ id: 'bd-existing', reason: 'Existing failure' }],
      previousClosingSmr: 1000,
    });
    mockCreateServerSupabaseClient.mockResolvedValue(mock);

    await saveMachineOverviewRow(buildPayload({ endsOnBreakdown: true }));

    expect(inserts.find((i) => i.table === 'breakdowns')).toBeUndefined();
  });

  it('attributes delay_entries to the employee id', async () => {
    const { mock, inserts } = buildSupabaseMock({
      activeBreakdown: [],
      previousClosingSmr: 1000,
    });
    mockCreateServerSupabaseClient.mockResolvedValue(mock);

    await saveMachineOverviewRow(
      buildPayload({
        endsOnBreakdown: true,
        delays: { ...EMPTY_DELAYS, breakdown: 3 },
      })
    );

    const delayInsert = inserts.find((i) => i.table === 'delay_entries');
    expect(delayInsert).toBeDefined();
    const payload = delayInsert?.payload as Record<string, unknown>;
    expect(Array.isArray(payload)).toBe(true);
    const entries = payload as unknown as Array<Record<string, unknown>>;
    expect(entries.length).toBeGreaterThan(0);
    for (const entry of entries) {
      expect(entry.created_by).toBe(EMPLOYEE_ID);
    }
  });

  it('uses the given shift date for the breakdown start', async () => {
    const { mock, inserts } = buildSupabaseMock({
      activeBreakdown: [],
      previousClosingSmr: 1000,
    });
    mockCreateServerSupabaseClient.mockResolvedValue(mock);

    await saveMachineOverviewRow(
      buildPayload({
        shiftDate: '2026-11-28',
        endsOnBreakdown: true,
        delays: { ...EMPTY_DELAYS, breakdown: 3 },
      })
    );

    const breakdownInsert = inserts.find((i) => i.table === 'breakdowns');
    expect(breakdownInsert?.payload.date_in).toBe('2026-11-28');
  });
});
