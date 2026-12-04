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

import { GET } from './route';

// Define the mock functions INSIDE the factory to avoid jest.mock hoisting TDZ.
jest.mock('@repo/redis', () => {
  const keys = jest.fn();
  const mGet = jest.fn();
  const scan = jest.fn();
  return {
    getRedisClient: jest.fn().mockResolvedValue({ keys, mGet, scan }),
  };
});

interface MockClient {
  keys: jest.Mock;
  mGet: jest.Mock;
  scan: jest.Mock;
}
function getRedisMock(): { getRedisClient: jest.Mock } {
  return jest.requireMock('@repo/redis') as unknown as { getRedisClient: jest.Mock };
}
async function client(): Promise<MockClient> {
  return (await getRedisMock().getRedisClient()) as MockClient;
}

describe('GET /api/scada/tags (FUXA WebAPI source, reverse-flow)', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    const c = await client();
    c.keys.mockReset();
    c.mGet.mockReset();
    c.scan.mockReset();
  });

  it('returns FUXA WebAPI-shaped tag array from the Redis telemetry cache', async () => {
    const c = await client();
    // SCAN returns { cursor, keys }; cursor 0 ends iteration.
    c.scan.mockResolvedValueOnce({
      cursor: 0,
      keys: ['telemetry:last:machine_1_engine_rpm', 'telemetry:last:machine_2_engine_temp'],
    });
    c.mGet.mockResolvedValueOnce(['1500', '92.4']);

    const req = new Request('http://localhost:3000/api/scada/tags');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json).toEqual([
      { id: 'machine_1_engine_rpm', name: 'machine_1_engine_rpm', value: 1500, type: 'number' },
      { id: 'machine_2_engine_temp', name: 'machine_2_engine_temp', value: 92.4, type: 'number' },
    ]);
    // SCAN must be used, not KEYS (blocking)
    expect(c.scan).toHaveBeenCalledWith(0, { MATCH: 'telemetry:last:*', COUNT: 100 });
    expect(c.keys).not.toHaveBeenCalled();
    expect(c.mGet).toHaveBeenCalledWith([
      'telemetry:last:machine_1_engine_rpm',
      'telemetry:last:machine_2_engine_temp',
    ]);
  });

  it('returns an empty array when the cache has no telemetry keys', async () => {
    const c = await client();
    c.scan.mockResolvedValueOnce({ cursor: 0, keys: [] });

    const req = new Request('http://localhost:3000/api/scada/tags');
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
    expect(c.mGet).not.toHaveBeenCalled();
  });

  it('falls back to string type for non-numeric cached values', async () => {
    const c = await client();
    c.scan.mockResolvedValueOnce({ cursor: 0, keys: ['telemetry:last:machine_1_status'] });
    c.mGet.mockResolvedValueOnce(['RUNNING']);

    const req = new Request('http://localhost:3000/api/scada/tags');
    const res = await GET(req);
    const json = await res.json();
    expect(json[0]).toEqual({
      id: 'machine_1_status',
      name: 'machine_1_status',
      value: 'RUNNING',
      type: 'string',
    });
  });

  it('returns 500 when Redis is unavailable', async () => {
    const redisMock = getRedisMock();
    redisMock.getRedisClient.mockRejectedValueOnce(new Error('Redis down'));

    const req = new Request('http://localhost:3000/api/scada/tags');
    const res = await GET(req);
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error.message).toBe('Redis down');
  });

  it('fails closed with 503 in production when telemetry stream secret is not configured', async () => {
    const originalEnv = process.env.NODE_ENV;
    delete process.env.TELEMETRY_STREAM_SECRET;
    delete process.env.TELEMETRY_INGEST_SECRET;
    delete process.env.TELEMETRY_WEBHOOK_SECRET;
    Object.defineProperty(process.env, 'NODE_ENV', { value: 'production', configurable: true });

    try {
      const req = new Request('http://localhost:3000/api/scada/tags');
      const res = await GET(req);
      expect(res.status).toBe(503);
    } finally {
      Object.defineProperty(process.env, 'NODE_ENV', { value: originalEnv, configurable: true });
    }
  });

  it('returns 401 when TELEMETRY_STREAM_SECRET is configured and request lacks valid token', async () => {
    process.env.TELEMETRY_STREAM_SECRET = 'scada-secret-token';
    try {
      const req = new Request('http://localhost:3000/api/scada/tags');
      const res = await GET(req);
      expect(res.status).toBe(401);
    } finally {
      delete process.env.TELEMETRY_STREAM_SECRET;
    }
  });
});
