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

import { logAuditEvent } from './audit';

jest.mock('@repo/supabase/server', () => ({
  createServerSupabaseClient: jest.fn(),
}));

const { createServerSupabaseClient } = jest.requireMock('@repo/supabase/server');

function buildMockSupabase({
  userId = 'auth-user-1',
  employeeId = 'emp-1',
  insertError = null,
}: {
  userId?: string;
  employeeId?: string | null;
  insertError?: unknown;
} = {}) {
  const mockInsert = jest.fn().mockResolvedValue({ error: insertError });

  const mock = {
    auth: {
      getUser: jest.fn().mockResolvedValue({ data: { user: { id: userId } } }),
    },
    from: jest.fn().mockImplementation((table: string) => {
      if (table === 'employees') {
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: employeeId ? { id: employeeId } : null,
              }),
            }),
          }),
        };
      }
      if (table === 'audit_logs') {
        return { insert: mockInsert };
      }
      return {};
    }),
  };

  createServerSupabaseClient.mockResolvedValue(mock);
  return { mockInsert };
}

describe('logAuditEvent', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('inserts an audit log with correct fields', async () => {
    const { mockInsert } = buildMockSupabase();

    await logAuditEvent({
      action: 'insert',
      tableName: 'daily_logs',
      recordId: 'record-123',
      newData: { foo: 'bar' },
      departmentId: 'dept-abc',
    });

    expect(mockInsert).toHaveBeenCalledTimes(1);
    const payload = mockInsert.mock.calls[0][0];
    expect(payload.action).toBe('insert');
    expect(payload.table_name).toBe('daily_logs');
    expect(payload.record_id).toBe('record-123');
    expect(payload.new_data).toEqual({ foo: 'bar' });
    expect(payload.performed_by).toBe('emp-1');
    expect(payload.department_id).toBe('dept-abc');
  });

  it('sets performed_by to null when employee is not found', async () => {
    const { mockInsert } = buildMockSupabase({ employeeId: null });

    await logAuditEvent({
      action: 'delete',
      tableName: 'machines',
      recordId: 'machine-1',
    });

    const payload = mockInsert.mock.calls[0][0];
    expect(payload.performed_by).toBeNull();
    expect(payload.department_id).toBeNull();
  });

  it('sets old_data and new_data for update actions', async () => {
    const { mockInsert } = buildMockSupabase();

    await logAuditEvent({
      action: 'update',
      tableName: 'breakdowns',
      recordId: 'bd-5',
      oldData: { status: 'open' },
      newData: { status: 'closed' },
      departmentId: 'dept-eng',
    });

    const payload = mockInsert.mock.calls[0][0];
    expect(payload.action).toBe('update');
    expect(payload.old_data).toEqual({ status: 'open' });
    expect(payload.new_data).toEqual({ status: 'closed' });
  });

  it('handles missing optional fields gracefully', async () => {
    const { mockInsert } = buildMockSupabase();

    await logAuditEvent({
      action: 'delete',
      tableName: 'audit_logs',
    });

    const payload = mockInsert.mock.calls[0][0];
    expect(payload.record_id).toBeUndefined();
    expect(payload.old_data).toBeUndefined();
    expect(payload.department_id).toBeNull();
  });
});
