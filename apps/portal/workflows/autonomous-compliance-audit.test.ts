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

const mockFrom = jest.fn();
const mockDispatchOperationalAlert = jest.fn();
const mockLogError = jest.fn();

jest.mock('@repo/supabase/service-role', () => ({
  createServiceRoleClient: () => ({ from: mockFrom }),
}));

jest.mock('@repo/utils/novu', () => ({
  dispatchOperationalAlert: (...args: unknown[]) => mockDispatchOperationalAlert(...args),
}));

jest.mock('@/lib/errors/error-logger', () => ({
  logError: (...args: unknown[]) => mockLogError(...args),
}));

import { handleAutonomousComplianceAudit } from './autonomous-compliance-audit';

function createSystemLogsChain(result: { data: unknown; error: unknown }, eqSpy?: jest.Mock) {
  const orderChain = {
    order: jest.fn().mockReturnValue({
      limit: jest.fn().mockResolvedValue(result),
    }),
  };
  const gteChain = {
    ...orderChain,
    eq: jest.fn((...args: unknown[]) => {
      eqSpy?.(...args);
      return orderChain;
    }),
  };
  return {
    select: jest.fn().mockReturnValue({
      in: jest.fn().mockReturnValue({
        eq: jest.fn().mockReturnValue({
          gte: jest.fn().mockReturnValue(gteChain),
        }),
      }),
    }),
  };
}

describe('handleAutonomousComplianceAudit', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.NOVU_API_KEY;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('completes nominal audit without calling Novu when log count is below threshold', async () => {
    const mockInsert = jest.fn().mockResolvedValue({ error: null });
    mockFrom.mockImplementation((table: string) => {
      if (table === 'system_logs') {
        return createSystemLogsChain({
          data: [
            {
              id: 'log-1',
              level: 'error',
              category: 'auth',
              message: 'minor error',
              created_at: new Date().toISOString(),
            },
          ],
          error: null,
        });
      }
      if (table === 'audit_logs') {
        return { insert: mockInsert };
      }
      return {};
    });

    const result = await handleAutonomousComplianceAudit({ maxErrorLogs: 5 });

    expect(result).toMatchObject({
      workflow: 'autonomous-compliance-audit',
      status: 'completed',
      logsScanned: 1,
      driftDetected: false,
      severity: 'nominal',
      notified: false,
      provider: 'skipped',
    });
    expect(mockDispatchOperationalAlert).not.toHaveBeenCalled();
    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'COMPLIANCE_AUDIT_COMPLETED',
        table_name: 'system_logs',
      })
    );
  });

  it('dispatches Novu alert on drift when NOVU_API_KEY is configured', async () => {
    process.env.NOVU_API_KEY = 'test-novu-key';
    const mockInsert = jest.fn().mockResolvedValue({ error: null });
    mockDispatchOperationalAlert.mockResolvedValue({
      acknowledged: true,
      transactionId: 'tx-drift-1',
    });

    const logs = Array.from({ length: 6 }, (_, i) => ({
      id: `log-${i}`,
      level: 'critical',
      category: 'scada',
      message: `SCADA fault ${i}`,
      created_at: new Date().toISOString(),
    }));

    const deptEqSpy = jest.fn();
    mockFrom.mockImplementation((table: string) => {
      if (table === 'departments') {
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: { id: 'dept-cr-1' },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'system_logs') {
        return createSystemLogsChain({ data: logs, error: null }, deptEqSpy);
      }
      if (table === 'audit_logs') {
        return { insert: mockInsert };
      }
      return {};
    });

    const result = await handleAutonomousComplianceAudit({
      maxErrorLogs: 5,
      department: 'control-room',
      subscriberId: 'control-room-lead',
    });

    expect(deptEqSpy).toHaveBeenCalledWith('department_id', 'dept-cr-1');

    expect(result).toMatchObject({
      workflow: 'autonomous-compliance-audit',
      status: 'completed',
      logsScanned: 6,
      driftDetected: true,
      severity: 'warning',
      notified: true,
      provider: 'novu',
    });
    expect(mockDispatchOperationalAlert).toHaveBeenCalledWith(
      expect.objectContaining({
        subscriberId: 'control-room-lead',
        workflowId: 'compliance-drift-alert',
      })
    );
    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'COMPLIANCE_DRIFT_ALERT',
      })
    );
  });

  it('falls back gracefully without throwing when NOVU_API_KEY is unset on drift', async () => {
    const mockInsert = jest.fn().mockResolvedValue({ error: null });
    const logs = Array.from({ length: 10 }, (_, i) => ({
      id: `log-${i}`,
      level: 'fatal',
      category: 'database',
      message: `DB fault ${i}`,
      created_at: new Date().toISOString(),
    }));

    mockFrom.mockImplementation((table: string) => {
      if (table === 'system_logs') {
        return createSystemLogsChain({ data: logs, error: null });
      }
      if (table === 'audit_logs') {
        return { insert: mockInsert };
      }
      return {};
    });

    const result = await handleAutonomousComplianceAudit({ maxErrorLogs: 5 });

    expect(result).toMatchObject({
      workflow: 'autonomous-compliance-audit',
      status: 'completed',
      logsScanned: 10,
      driftDetected: true,
      severity: 'critical',
      notified: false,
      provider: 'unconfigured',
    });
    expect(mockDispatchOperationalAlert).not.toHaveBeenCalled();
    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'COMPLIANCE_DRIFT_ALERT',
      })
    );
  });

  it('enforces zero-tolerance when maxErrorLogs is 0', async () => {
    const mockInsert = jest.fn().mockResolvedValue({ error: null });
    mockFrom.mockImplementation((table: string) => {
      if (table === 'system_logs') {
        return createSystemLogsChain({
          data: [
            {
              id: 'log-zero-1',
              level: 'error',
              category: 'safety',
              message: 'Zero tolerance breach',
              created_at: new Date().toISOString(),
            },
          ],
          error: null,
        });
      }
      if (table === 'audit_logs') {
        return { insert: mockInsert };
      }
      return {};
    });

    const breachResult = await handleAutonomousComplianceAudit({ maxErrorLogs: 0 });
    expect(breachResult).toMatchObject({
      driftDetected: true,
      severity: 'critical',
      logsScanned: 1,
    });
  });

  it('logs error and returns notified: false when Novu transport rejects', async () => {
    process.env.NOVU_API_KEY = 'test-novu-key';
    mockDispatchOperationalAlert.mockRejectedValueOnce(new Error('network timeout'));
    const mockInsert = jest.fn().mockResolvedValue({ error: null });
    const logs = Array.from({ length: 5 }, (_, i) => ({
      id: `log-${i}`,
      level: 'error',
      category: 'scada',
      message: `SCADA error ${i}`,
      created_at: new Date().toISOString(),
    }));

    mockFrom.mockImplementation((table: string) => {
      if (table === 'system_logs') {
        return createSystemLogsChain({ data: logs, error: null });
      }
      if (table === 'audit_logs') {
        return { insert: mockInsert };
      }
      return {};
    });

    const result = await handleAutonomousComplianceAudit({ maxErrorLogs: 5 });

    expect(result).toMatchObject({
      status: 'completed',
      driftDetected: true,
      notified: false,
      provider: 'novu',
    });
    expect(mockLogError).toHaveBeenCalled();
  });

  it('handles missing system_logs table (42P01) without logging an error', async () => {
    const mockInsert = jest
      .fn()
      .mockResolvedValue({ error: { code: '42P01', message: 'missing' } });
    mockFrom.mockImplementation((table: string) => {
      if (table === 'system_logs') {
        return createSystemLogsChain({
          data: null,
          error: { code: '42P01', message: 'relation does not exist' },
        });
      }
      if (table === 'audit_logs') {
        return { insert: mockInsert };
      }
      return {};
    });

    const result = await handleAutonomousComplianceAudit({});

    expect(result).toMatchObject({
      status: 'completed',
      logsScanned: 0,
      driftDetected: false,
    });
    expect(mockLogError).not.toHaveBeenCalled();
  });
});
