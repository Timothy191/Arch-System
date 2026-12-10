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

import { createServiceRoleClient } from '@repo/supabase/service-role';
import { authorizeCronRequest } from '@/lib/api/cron-auth';
import { recordJobExecution } from '@/lib/observability/simple-metrics';
import { GET } from './route';

jest.mock('@/lib/api/cron-auth', () => ({ authorizeCronRequest: jest.fn(() => null) }));
jest.mock('@/lib/observability/simple-metrics', () => ({ recordJobExecution: jest.fn() }));
jest.mock('@repo/logger/server', () => ({ logger: { error: jest.fn(), info: jest.fn() } }));
jest.mock('@repo/supabase/service-role', () => ({ createServiceRoleClient: jest.fn() }));

const mockAuthorize = jest.mocked(authorizeCronRequest);
const mockCreateClient = jest.mocked(createServiceRoleClient);
const mockRecordJobExecution = jest.mocked(recordJobExecution);

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const REQUEST_URL = 'http://localhost/api/cron/system-log-retention';

function wireDelete(result: { error: unknown; count: number | null }) {
  const lt = jest.fn().mockResolvedValue(result);
  const del = jest.fn().mockReturnValue({ lt });
  const from = jest.fn().mockReturnValue({ delete: del });
  mockCreateClient.mockReturnValue({ from } as unknown as ReturnType<
    typeof createServiceRoleClient
  >);
  return { lt, del };
}

describe('GET /api/cron/system-log-retention', () => {
  const originalRetention = process.env.SYSTEM_LOG_RETENTION_DAYS;

  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthorize.mockReturnValue(null);
    delete process.env.SYSTEM_LOG_RETENTION_DAYS;
  });

  afterAll(() => {
    if (originalRetention === undefined) {
      delete process.env.SYSTEM_LOG_RETENTION_DAYS;
    } else {
      process.env.SYSTEM_LOG_RETENTION_DAYS = originalRetention;
    }
  });

  it('rejects unauthorized requests without touching the database', async () => {
    mockAuthorize.mockReturnValueOnce(
      new Response(null, { status: 401 }) as unknown as ReturnType<typeof authorizeCronRequest>
    );

    const res = await GET(new Request(REQUEST_URL));

    expect(res.status).toBe(401);
    expect(mockRecordJobExecution).toHaveBeenCalledWith('cron.system-log-retention', 0, false);
    expect(mockCreateClient).not.toHaveBeenCalled();
  });

  it('deletes rows older than the default 90-day cutoff', async () => {
    const { lt } = wireDelete({ error: null, count: 7 });

    const res = await GET(new Request(REQUEST_URL));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toMatchObject({ success: true, deleted: 7, retentionDays: 90 });
    expect(lt).toHaveBeenCalledWith('created_at', expect.any(String));

    const cutoffMs = Date.parse(body.cutoff as string);
    const expectedCutoffMs = Date.now() - 90 * MS_PER_DAY;
    expect(Math.abs(cutoffMs - expectedCutoffMs)).toBeLessThan(60_000);
    expect(mockRecordJobExecution).toHaveBeenCalledWith(
      'cron.system-log-retention',
      expect.any(Number),
      true
    );
  });

  it('honours SYSTEM_LOG_RETENTION_DAYS within bounds', async () => {
    process.env.SYSTEM_LOG_RETENTION_DAYS = '30';
    wireDelete({ error: null, count: 0 });

    const res = await GET(new Request(REQUEST_URL));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.retentionDays).toBe(30);
  });

  it('clamps out-of-range retention values', async () => {
    process.env.SYSTEM_LOG_RETENTION_DAYS = '1';
    wireDelete({ error: null, count: 0 });

    const res = await GET(new Request(REQUEST_URL));
    const body = await res.json();

    expect(body.retentionDays).toBe(7);
  });

  it('returns 500 and records failure when the delete errors', async () => {
    wireDelete({ error: { message: 'boom' }, count: null });

    const res = await GET(new Request(REQUEST_URL));
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body).toEqual({ success: false });
    expect(mockRecordJobExecution).toHaveBeenCalledWith(
      'cron.system-log-retention',
      expect.any(Number),
      false
    );
  });
});
