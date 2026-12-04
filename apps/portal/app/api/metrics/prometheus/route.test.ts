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
import { GET } from './route';

// Mock the prom-client metrics generator
jest.mock('@/lib/observability/metrics', () => ({
  getMetrics: jest.fn().mockResolvedValue('mock_prometheus_metrics_data'),
}));

describe('GET /api/metrics/prometheus', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('returns 200 and metrics if no token is configured in environment', async () => {
    delete process.env.METRICS_SCRAPE_TOKEN;

    const req = new NextRequest('http://localhost/api/metrics/prometheus');
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toContain('text/plain');
    const text = await res.text();
    expect(text).toBe('mock_prometheus_metrics_data');
  });

  it('returns 401 if token is configured but not provided in request', async () => {
    process.env.METRICS_SCRAPE_TOKEN = 'secure-secret-token';

    const req = new NextRequest('http://localhost/api/metrics/prometheus');
    const res = await GET(req);

    expect(res.status).toBe(401);
    const text = await res.text();
    expect(text).toBe('Unauthorized');
  });

  it('returns 401 if token is configured but incorrect in query param', async () => {
    process.env.METRICS_SCRAPE_TOKEN = 'secure-secret-token';

    const req = new NextRequest('http://localhost/api/metrics/prometheus?token=wrong-token');
    const res = await GET(req);

    expect(res.status).toBe(401);
  });

  it('returns 200 if token is configured and correct in query param', async () => {
    process.env.METRICS_SCRAPE_TOKEN = 'secure-secret-token';

    const req = new NextRequest(
      'http://localhost/api/metrics/prometheus?token=secure-secret-token'
    );
    const res = await GET(req);

    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toBe('mock_prometheus_metrics_data');
  });

  it('returns 401 if token is configured but incorrect in Authorization header', async () => {
    process.env.METRICS_SCRAPE_TOKEN = 'secure-secret-token';

    const req = new NextRequest('http://localhost/api/metrics/prometheus', {
      headers: {
        Authorization: 'Bearer wrong-token',
      },
    });
    const res = await GET(req);

    expect(res.status).toBe(401);
  });

  it('returns 200 if token is configured and correct in Authorization header', async () => {
    process.env.METRICS_SCRAPE_TOKEN = 'secure-secret-token';

    const req = new NextRequest('http://localhost/api/metrics/prometheus', {
      headers: {
        Authorization: 'Bearer secure-secret-token',
      },
    });
    const res = await GET(req);

    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toBe('mock_prometheus_metrics_data');
  });
});
