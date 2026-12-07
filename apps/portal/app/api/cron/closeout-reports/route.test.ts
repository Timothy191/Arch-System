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

const mockAuthorizeCronRequest = jest.fn();
jest.mock('@/lib/api/cron-auth', () => ({
  authorizeCronRequest: (...args: unknown[]) => mockAuthorizeCronRequest(...args),
}));

const mockDrainShiftCloseoutReportJobs = jest.fn();
jest.mock('@/lib/jobs/closeout-report-queue', () => ({
  drainShiftCloseoutReportJobs: (...args: unknown[]) => mockDrainShiftCloseoutReportJobs(...args),
}));

const mockRecordJobExecution = jest.fn();
jest.mock('@/lib/observability/simple-metrics', () => ({
  recordJobExecution: (...args: unknown[]) => mockRecordJobExecution(...args),
}));

jest.mock('@repo/logger/server', () => ({
  logger: { error: jest.fn(), warn: jest.fn(), info: jest.fn() },
}));

import { GET } from './route';

describe('GET /api/cron/closeout-reports', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthorizeCronRequest.mockReturnValue(null);
  });

  it('passes through the cron auth rejection', async () => {
    mockAuthorizeCronRequest.mockReturnValue(
      NextResponse.json({ error: 'unauthorized' }, { status: 401 })
    );

    const res = await GET(new Request('http://localhost/api/cron/closeout-reports'));

    expect(res.status).toBe(401);
    expect(mockDrainShiftCloseoutReportJobs).not.toHaveBeenCalled();
    expect(mockRecordJobExecution).toHaveBeenCalledWith('cron.closeout-reports', 0, false);
  });

  it('drains the queue and reports counts', async () => {
    mockDrainShiftCloseoutReportJobs.mockResolvedValue({
      scanned: 2,
      completed: 2,
      retried: 0,
      failed: 0,
    });

    const res = await GET(new Request('http://localhost/api/cron/closeout-reports'));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ success: true, scanned: 2, completed: 2, retried: 0, failed: 0 });
    expect(mockDrainShiftCloseoutReportJobs).toHaveBeenCalledWith(3);
  });

  it('returns 500 when the drain throws', async () => {
    mockDrainShiftCloseoutReportJobs.mockRejectedValue(new Error('db down'));

    const res = await GET(new Request('http://localhost/api/cron/closeout-reports'));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body).toEqual({ success: false });
    expect(mockRecordJobExecution).toHaveBeenCalledWith(
      'cron.closeout-reports',
      expect.any(Number),
      false
    );
  });
});
