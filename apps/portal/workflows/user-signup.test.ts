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
const mockSleep = jest.fn().mockResolvedValue(undefined);
const mockLogError = jest.fn();

jest.mock('@repo/supabase/service-role', () => ({
  createServiceRoleClient: () => ({ from: mockFrom }),
}));

jest.mock('@repo/utils/novu', () => ({
  dispatchOperationalAlert: (...args: unknown[]) => mockDispatchOperationalAlert(...args),
}));

jest.mock('workflow', () => ({
  sleep: (...args: unknown[]) => mockSleep(...args),
}));

jest.mock('@/lib/errors/error-logger', () => ({
  logError: (...args: unknown[]) => mockLogError(...args),
}));

import { handleUserSignup } from './user-signup';

describe('handleUserSignup', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
    delete process.env.NOVU_API_KEY;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('dispatches welcome and onboarding notifications via Novu when configured', async () => {
    process.env.NOVU_API_KEY = 'test-novu-key';
    const mockInsert = jest.fn().mockResolvedValue({ error: null });
    mockDispatchOperationalAlert.mockResolvedValue({
      acknowledged: true,
      transactionId: 'tx-signup-1',
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'employees') {
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({
                data: { id: 'emp-42', employee_code: 'ada@arch.local', full_name: 'Ada' },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'audit_logs') {
        return { insert: mockInsert };
      }
      return {};
    });

    const result = await handleUserSignup('ada@arch.local');

    expect(result).toEqual({
      userId: 'emp-42',
      status: 'onboarded',
      welcomeSent: true,
      onboardingSent: true,
    });
    expect(mockSleep).toHaveBeenCalledWith('5s');
    expect(mockDispatchOperationalAlert).toHaveBeenCalledTimes(2);
    expect(mockDispatchOperationalAlert).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ subscriberId: 'emp-42', workflowId: 'user-welcome' })
    );
    expect(mockDispatchOperationalAlert).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        subscriberId: 'emp-42',
        workflowId: 'user-onboarding-quickstart',
      })
    );
    expect(mockInsert).toHaveBeenCalledTimes(2);
  });

  it('returns sent: false without throwing when NOVU_API_KEY is unset', async () => {
    const mockInsert = jest.fn().mockResolvedValue({ error: null });
    mockFrom.mockImplementation((table: string) => {
      if (table === 'employees') {
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            }),
          }),
        };
      }
      if (table === 'audit_logs') {
        return { insert: mockInsert };
      }
      return {};
    });

    const result = await handleUserSignup('new-operator@arch.local');

    expect(result.status).toBe('onboarded');
    expect(result.welcomeSent).toBe(false);
    expect(result.onboardingSent).toBe(false);
    expect(mockDispatchOperationalAlert).not.toHaveBeenCalled();
    expect(mockInsert).toHaveBeenCalledTimes(2);
  });

  it('logs error and returns sent: false without throwing when Novu transport rejects', async () => {
    process.env.NOVU_API_KEY = 'test-novu-key';
    mockDispatchOperationalAlert.mockRejectedValue(new Error('novu timeout'));
    const mockInsert = jest.fn().mockResolvedValue({ error: null });

    mockFrom.mockImplementation((table: string) => {
      if (table === 'employees') {
        return {
          select: jest.fn().mockReturnValue({
            eq: jest.fn().mockReturnValue({
              maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }),
            }),
          }),
        };
      }
      if (table === 'audit_logs') {
        return { insert: mockInsert };
      }
      return {};
    });

    const result = await handleUserSignup('resilient@arch.local');

    expect(result.status).toBe('onboarded');
    expect(result.welcomeSent).toBe(false);
    expect(result.onboardingSent).toBe(false);
    expect(mockLogError).toHaveBeenCalledTimes(2);
    expect(mockInsert).toHaveBeenCalledTimes(2);
  });
});
