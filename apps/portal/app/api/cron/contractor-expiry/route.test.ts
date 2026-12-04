/** @jest-environment node */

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
import { NextResponse } from 'next/server';

const mockLte = jest.fn();
const mockNot = jest.fn(() => ({ lte: mockLte }));
const mockEq = jest.fn(() => ({ not: mockNot }));
const mockSelect = jest.fn(() => ({ eq: mockEq }));
const mockFrom = jest.fn(() => ({ select: mockSelect }));

jest.mock('@repo/supabase/service-role', () => ({
  createServiceRoleClient: jest.fn(() => ({
    from: mockFrom,
  })),
}));

jest.mock('@repo/logger/server', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}));

const mockSendOperationalAlert = jest.fn().mockResolvedValue({ acknowledged: true });
jest.mock('@repo/utils/novu', () => ({
  sendOperationalAlert: (...args: unknown[]) => mockSendOperationalAlert(...args),
}));

const mockTriggerTrackedWorkflow = jest.fn();
jest.mock('@/lib/jobs/workflow-runner', () => ({
  triggerTrackedWorkflow: (...args: unknown[]) => mockTriggerTrackedWorkflow(...args),
}));

import { resetAlertTriggerCooldowns } from '@/lib/alerts/operational-alert-triggers';
import { GET } from './route';

function makeRequest(url: string, headers?: Record<string, string>): Request {
  return {
    url,
    method: 'GET',
    headers: new Headers(headers),
  } as unknown as Request;
}

describe('GET /api/cron/contractor-expiry', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    resetAlertTriggerCooldowns();
    process.env = {
      ...originalEnv,
      CRON_SECRET: 'test-cron-secret',
      NOVU_API_KEY: 'test-novu-key',
    };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('returns 401 when cron secret is missing or invalid', async () => {
    const req = makeRequest('http://localhost/api/cron/contractor-expiry');
    const res = await GET(req);
    expect(res).toBeInstanceOf(NextResponse);
    expect(res.status).toBe(401);
  });

  it('returns 200 when authorized and fallback executes', async () => {
    mockLte.mockResolvedValueOnce({
      data: [{ id: 'badge-1', badge_number: 'B-001', expires_at: '2026-11-27T00:00:00Z' }],
      error: null,
    });

    mockTriggerTrackedWorkflow.mockImplementationOnce(
      async (
        _jobId: string,
        _path: string,
        _payload: unknown,
        options?: { fallback?: () => Promise<unknown> }
      ) => {
        const result = options?.fallback ? await options.fallback() : null;
        return { jobId: _jobId, status: 'completed', result };
      }
    );

    const req = makeRequest('http://localhost/api/cron/contractor-expiry', {
      authorization: 'Bearer test-cron-secret',
    });

    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.result.expiringCount).toBe(1);
    expect(mockSendOperationalAlert).toHaveBeenCalledWith(
      'access-control-ops',
      'contractor-expiry-alert',
      expect.objectContaining({ expiringCount: 1 })
    );
  });

  it('does not trigger sendOperationalAlert when expiringCount is zero', async () => {
    mockLte.mockResolvedValueOnce({
      data: [],
      error: null,
    });

    mockTriggerTrackedWorkflow.mockImplementationOnce(
      async (
        _jobId: string,
        _path: string,
        _payload: unknown,
        options?: { fallback?: () => Promise<unknown> }
      ) => {
        const result = options?.fallback ? await options.fallback() : null;
        return { jobId: _jobId, status: 'completed', result };
      }
    );

    const req = makeRequest('http://localhost/api/cron/contractor-expiry', {
      authorization: 'Bearer test-cron-secret',
    });

    const res = await GET(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.result.expiringCount).toBe(0);
    expect(mockSendOperationalAlert).not.toHaveBeenCalled();
  });
});
