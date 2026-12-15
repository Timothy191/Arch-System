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

import { POST } from './route';

jest.mock('@repo/logger', () => ({
  serverLogger: {
    error: jest.fn(),
    warn: jest.fn(),
    info: jest.fn(),
    debug: jest.fn(),
  },
}));

jest.mock('@/lib/api/rate-limit-middleware', () => ({
  withRateLimit: jest.fn((_req: Request, handler: () => Promise<Response>) => handler()),
}));

const { withRateLimit } = jest.requireMock('@/lib/api/rate-limit-middleware') as {
  withRateLimit: jest.Mock;
};
const { serverLogger } = jest.requireMock('@repo/logger');

function buildRequest(body: unknown): Request {
  return {
    json: async () => body,
  } as unknown as Request;
}

describe('POST /api/log', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('logs an error and returns success', async () => {
    const req = buildRequest({
      level: 'error',
      msg: 'boom',
      timestamp: '2026-09-07T00:00:00.000Z',
      data: { foo: 1 },
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(serverLogger.error).toHaveBeenCalledWith(
      { clientTimestamp: '2026-09-07T00:00:00.000Z', foo: 1 },
      '[CLIENT] boom'
    );
  });

  it('logs a warning and returns success', async () => {
    const req = buildRequest({
      level: 'warn',
      msg: 'heads up',
      timestamp: '2026-09-07T00:00:00.000Z',
      data: { bar: 2 },
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(serverLogger.warn).toHaveBeenCalledWith(
      { clientTimestamp: '2026-09-07T00:00:00.000Z', bar: 2 },
      '[CLIENT] heads up'
    );
  });

  it('logs info and returns success', async () => {
    const req = buildRequest({
      level: 'info',
      msg: 'note',
      timestamp: '2026-09-07T00:00:00.000Z',
      data: { baz: 3 },
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(serverLogger.info).toHaveBeenCalledWith(
      { clientTimestamp: '2026-09-07T00:00:00.000Z', baz: 3 },
      '[CLIENT] note'
    );
  });

  it('falls back to debug for unknown levels and returns success', async () => {
    const req = buildRequest({
      level: 'unknown',
      msg: 'fallback',
      timestamp: '2026-09-07T00:00:00.000Z',
      data: { qux: 4 },
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(serverLogger.debug).toHaveBeenCalledWith(
      { clientTimestamp: '2026-09-07T00:00:00.000Z', qux: 4 },
      '[CLIENT] fallback'
    );
  });

  it('returns 400 when the request body is not valid JSON', async () => {
    const req = {
      json: async () => {
        throw new Error('invalid json');
      },
    } as unknown as Request;

    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ success: false });
    expect(serverLogger.error).toHaveBeenCalledWith(
      { error: expect.any(Error) },
      'Failed to parse client log payload'
    );
  });

  it('returns 400 when msg is missing or exceeds bounded length', async () => {
    const res = await POST(buildRequest({ level: 'error', msg: '' }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ success: false });
  });

  it('strips reserved Pino keys from client data object', async () => {
    const req = buildRequest({
      level: 'info',
      msg: 'safe log',
      timestamp: '2026-09-07T00:00:00.000Z',
      data: { safeKey: 'ok', level: 99, pid: 12345 },
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(serverLogger.info).toHaveBeenCalledWith(
      { clientTimestamp: '2026-09-07T00:00:00.000Z', safeKey: 'ok' },
      '[CLIENT] safe log'
    );
  });

  it('enforces rate limiting via withRateLimit (60 req / 60s)', async () => {
    const req = buildRequest({ level: 'info', msg: 'rate limit test' });
    await POST(req);
    expect(withRateLimit).toHaveBeenCalledWith(req, expect.any(Function), {
      customLimit: { windowMs: 60_000, maxRequests: 60 },
    });

    withRateLimit.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Too many requests' }), { status: 429 })
    );
    const limitedRes = await POST(req);
    expect(limitedRes.status).toBe(429);
  });
});
