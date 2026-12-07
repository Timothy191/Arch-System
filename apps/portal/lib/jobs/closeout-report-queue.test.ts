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

const mockInsert = jest.fn();
const mockLimit = jest.fn();
const mockOrder = jest.fn();
const mockLte = jest.fn();
const mockContains = jest.fn();
const mockEqSelect = jest.fn();
const mockSelect = jest.fn();
const mockUpdateEq = jest.fn();
const mockUpdate = jest.fn();
const mockFrom = jest.fn();

jest.mock('@repo/supabase/service-role', () => ({
  createServiceRoleClient: jest.fn(() => ({ from: mockFrom })),
}));

const mockSend = jest.fn();
jest.mock('@repo/utils/inngest', () => ({
  inngest: { send: (...args: unknown[]) => mockSend(...args) },
  shiftCloseoutReportEvent: 'reports/shift-closeout',
}));

const mockRunShiftCloseoutReport = jest.fn();
jest.mock('@/lib/jobs/shift-closeout-report', () => ({
  runShiftCloseoutReport: (...args: unknown[]) => mockRunShiftCloseoutReport(...args),
}));

jest.mock('@/lib/errors/error-logger', () => ({
  logError: jest.fn(),
}));

import {
  CLOSEOUT_REPORT_JOB_KIND,
  drainShiftCloseoutReportJobs,
  enqueueShiftCloseoutReport,
  isInngestConfigured,
} from './closeout-report-queue';

const FUTURE = new Date(Date.now() + 60_000).toISOString();
const PAST = new Date(Date.now() - 60_000).toISOString();

function pendingRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'row-1',
    attempts: 0,
    next_attempt_at: PAST,
    payload: { kind: CLOSEOUT_REPORT_JOB_KIND, reportId: 'report-1' },
    ...overrides,
  };
}

describe('closeout-report-queue', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    jest.clearAllMocks();
    mockInsert.mockResolvedValue({ error: null });
    mockLimit.mockResolvedValue({ data: [], error: null });
    mockOrder.mockReturnValue({ limit: mockLimit });
    mockLte.mockReturnValue({ order: mockOrder });
    mockContains.mockReturnValue({ lte: mockLte });
    mockEqSelect.mockReturnValue({ contains: mockContains });
    mockSelect.mockReturnValue({ eq: mockEqSelect });
    mockUpdateEq.mockResolvedValue({ error: null });
    mockUpdate.mockReturnValue({ eq: mockUpdateEq });
    mockFrom.mockReturnValue({ insert: mockInsert, select: mockSelect, update: mockUpdate });
    mockRunShiftCloseoutReport.mockResolvedValue({ success: true });

    delete process.env.INNGEST_EVENT_KEY;
    delete process.env.INNGEST_SIGNING_KEY;
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe('isInngestConfigured', () => {
    it('requires both the event and signing keys', () => {
      process.env.INNGEST_EVENT_KEY = 'event-key';
      expect(isInngestConfigured()).toBe(false);
      process.env.INNGEST_SIGNING_KEY = 'signing-key';
      expect(isInngestConfigured()).toBe(true);
    });
  });

  describe('enqueueShiftCloseoutReport', () => {
    it('parks the job in the outbox when Inngest is unconfigured', async () => {
      const result = await enqueueShiftCloseoutReport('report-1');

      expect(result).toBe('outbox');
      expect(mockSend).not.toHaveBeenCalled();
      expect(mockInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: { kind: CLOSEOUT_REPORT_JOB_KIND, reportId: 'report-1' },
          target: CLOSEOUT_REPORT_JOB_KIND,
        })
      );
    });

    it('sends through Inngest when both keys are set', async () => {
      process.env.INNGEST_EVENT_KEY = 'event-key';
      process.env.INNGEST_SIGNING_KEY = 'signing-key';
      mockSend.mockResolvedValue({ ids: ['evt-1'] });

      const result = await enqueueShiftCloseoutReport('report-2');

      expect(result).toBe('inngest');
      expect(mockSend).toHaveBeenCalledWith({
        name: 'reports/shift-closeout',
        data: { reportId: 'report-2' },
      });
      expect(mockInsert).not.toHaveBeenCalled();
    });

    it('falls back to the outbox when the Inngest send fails', async () => {
      process.env.INNGEST_EVENT_KEY = 'event-key';
      process.env.INNGEST_SIGNING_KEY = 'signing-key';
      mockSend.mockRejectedValue(new Error('inngest unreachable'));

      const result = await enqueueShiftCloseoutReport('report-3');

      expect(result).toBe('outbox');
      expect(mockInsert).toHaveBeenCalled();
    });

    it('never throws when the outbox insert also fails', async () => {
      mockInsert.mockResolvedValue({ error: { message: 'rls denied' } });

      await expect(enqueueShiftCloseoutReport('report-4')).resolves.toBe('failed');
    });
  });

  describe('drainShiftCloseoutReportJobs', () => {
    it('only processes due closeout jobs', async () => {
      mockLimit.mockResolvedValue({
        data: [
          pendingRow(),
          pendingRow({ id: 'scada', payload: { meter: 'x' } }),
          pendingRow({ id: 'future', next_attempt_at: FUTURE }),
        ],
        error: null,
      });

      const result = await drainShiftCloseoutReportJobs();

      expect(result).toEqual({ scanned: 1, completed: 1, retried: 0, failed: 0 });
      expect(mockRunShiftCloseoutReport).toHaveBeenCalledWith('report-1');
      expect(mockUpdate).toHaveBeenCalledWith({ status: 'completed' });
      expect(mockContains).toHaveBeenCalledWith('payload', { kind: CLOSEOUT_REPORT_JOB_KIND });
      expect(mockLte).toHaveBeenCalledWith('next_attempt_at', expect.any(String));
    });

    it('reschedules failures with backoff', async () => {
      mockLimit.mockResolvedValue({ data: [pendingRow()], error: null });
      mockRunShiftCloseoutReport.mockRejectedValue(new Error('pdf render failed'));

      const result = await drainShiftCloseoutReportJobs();

      expect(result).toEqual({ scanned: 1, completed: 0, retried: 1, failed: 0 });
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'pending', attempts: 1 })
      );
    });

    it('marks the job failed after the final attempt', async () => {
      mockLimit.mockResolvedValue({ data: [pendingRow({ attempts: 4 })], error: null });
      mockRunShiftCloseoutReport.mockRejectedValue(new Error('still broken'));

      const result = await drainShiftCloseoutReportJobs();

      expect(result).toEqual({ scanned: 1, completed: 0, retried: 0, failed: 1 });
      expect(mockUpdate).toHaveBeenCalledWith({ status: 'failed', attempts: 5 });
    });

    it('throws when the outbox cannot be read', async () => {
      mockLimit.mockResolvedValue({ data: null, error: { message: 'db down' } });

      await expect(drainShiftCloseoutReportJobs()).rejects.toThrow(
        'Failed to load closeout report jobs: db down'
      );
    });
  });
});
