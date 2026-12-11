/**
 * @jest-environment jsdom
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

import { flushClientTelemetry, installClientTelemetryFlusher } from './client-telemetry';

jest.mock('@repo/shared/hooks', () => ({
  getClientMetrics: jest.fn(() => []),
  clearClientMetrics: jest.fn(),
  trackClientMetric: jest.fn(),
}));

const { getClientMetrics, clearClientMetrics } = jest.requireMock('@repo/shared/hooks') as {
  getClientMetrics: jest.Mock;
  clearClientMetrics: jest.Mock;
};

describe('client-telemetry flusher', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    window.sessionStorage.clear();
    global.fetch = fetchMock as unknown as typeof fetch;
    fetchMock.mockResolvedValue({ ok: true } as Response);
    getClientMetrics.mockReturnValue([]);
  });

  it('does not POST when there is nothing to send', async () => {
    await flushClientTelemetry();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('posts buffered metrics and clears them on success', async () => {
    getClientMetrics.mockReturnValue([{ name: 'op', duration: 12, timestamp: 1 }]);

    await flushClientTelemetry();

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/observability/client-metrics',
      expect.objectContaining({ method: 'POST', keepalive: true })
    );
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body.metrics).toHaveLength(1);
    expect(clearClientMetrics).toHaveBeenCalled();
  });

  it('keeps metrics when the ingest returns an error status', async () => {
    getClientMetrics.mockReturnValue([{ name: 'op', duration: 5, timestamp: 1 }]);
    fetchMock.mockResolvedValue({ ok: false, status: 429 } as Response);

    await flushClientTelemetry();

    expect(clearClientMetrics).not.toHaveBeenCalled();
  });

  it('sends only new web vitals entries across flushes', async () => {
    window.sessionStorage.setItem(
      'wv:LCP',
      JSON.stringify([
        { value: 1000, rating: 'good', timestamp: 10 },
        { value: 1200, rating: 'good', timestamp: 20 },
      ])
    );

    await flushClientTelemetry();
    await flushClientTelemetry();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body as string);
    expect(body.vitals).toEqual([
      { name: 'LCP', value: 1000, rating: 'good', timestamp: 10 },
      { name: 'LCP', value: 1200, rating: 'good', timestamp: 20 },
    ]);
  });

  it('installClientTelemetryFlusher registers cleanup', () => {
    const cleanup = installClientTelemetryFlusher();
    expect(typeof cleanup).toBe('function');
    cleanup();
  });
});
