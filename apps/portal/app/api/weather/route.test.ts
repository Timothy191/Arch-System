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

import { triggerTrackedWorkflow } from '@/lib/jobs/workflow-runner';
import { POST } from './route';

jest.mock('@/lib/jobs/workflow-runner', () => ({
  triggerTrackedWorkflow: jest.fn(async () => undefined),
}));

describe('POST /api/weather', () => {
  const prevSecret = process.env.TELEMETRY_INGEST_SECRET;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.TELEMETRY_INGEST_SECRET = 'test-telemetry-secret-123456';
  });

  afterEach(() => {
    if (prevSecret === undefined) {
      delete process.env.TELEMETRY_INGEST_SECRET;
    } else {
      process.env.TELEMETRY_INGEST_SECRET = prevSecret;
    }
  });

  it('rejects unauthenticated requests with 401', async () => {
    const req = new Request('http://localhost/api/weather', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        alert_type: 'lightning',
        distance_km: 2,
        severity: 'critical',
        timestamp: '2026-12-14T05:00:00.000Z',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(triggerTrackedWorkflow).not.toHaveBeenCalled();
  });

  it('allows authorized telemetry ingest requests to trigger emergency muster', async () => {
    const req = new Request('http://localhost/api/weather', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-telemetry-secret': 'test-telemetry-secret-123456',
      },
      body: JSON.stringify({
        alert_type: 'lightning',
        distance_km: 2,
        severity: 'critical',
        timestamp: '2026-12-14T05:00:00.000Z',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(202);
    expect(triggerTrackedWorkflow).toHaveBeenCalledTimes(1);
  });
});
