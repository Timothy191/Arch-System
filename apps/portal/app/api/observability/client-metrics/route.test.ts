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

import { NextRequest } from 'next/server';
import { POST } from './route';

jest.mock('@/lib/api/rate-limit-middleware', () => ({
  withRateLimit: jest.fn((_request: unknown, handler: () => Promise<unknown>) => handler()),
}));

jest.mock('@/lib/observability/metrics', () => ({
  recordClientOperationMetric: jest.fn(),
}));

const { recordClientOperationMetric } = jest.requireMock('@/lib/observability/metrics') as {
  recordClientOperationMetric: jest.Mock;
};

function makeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/observability/client-metrics', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('POST /api/observability/client-metrics', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('records sanitized client metrics and returns 204', async () => {
    const response = await POST(
      makeRequest({
        metrics: [
          { name: 'Load Persist!', duration: 120.5, timestamp: 1 },
          { name: 'bad name!!', value: 42, timestamp: 2 },
        ],
        vitals: [{ name: 'LCP', value: 1800, rating: 'good', timestamp: 3 }],
      })
    );

    expect(response.status).toBe(204);
    expect(recordClientOperationMetric).toHaveBeenCalledWith('load_persist', 120.5);
    expect(recordClientOperationMetric).toHaveBeenCalledWith('bad_name', 42);
    expect(recordClientOperationMetric).toHaveBeenCalledWith('vital_lcp', 1800);
  });

  it('skips malformed entries without failing the batch', async () => {
    const response = await POST(
      makeRequest({
        metrics: [
          { name: '', duration: 1 },
          { name: 'x'.repeat(101), duration: 1 },
          { name: 'no-duration' },
          { duration: 5 },
          'not-an-object',
          { name: 'valid', duration: -3 },
        ],
      })
    );

    expect(response.status).toBe(204);
    expect(recordClientOperationMetric).not.toHaveBeenCalled();
  });

  it('caps batch sizes', async () => {
    const metrics = Array.from({ length: 250 }, (_, i) => ({
      name: `m${i}`,
      duration: 1,
    }));
    const response = await POST(makeRequest({ metrics }));

    expect(response.status).toBe(204);
    expect(recordClientOperationMetric).toHaveBeenCalledTimes(200);
  });

  it('returns 400 for malformed JSON', async () => {
    const response = await POST(makeRequest('{not json'));
    expect(response.status).toBe(400);
  });
});
