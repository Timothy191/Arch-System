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

jest.mock('@repo/supabase/server', () => ({
  createServerSupabaseClient: jest.fn(),
}));

jest.mock('@repo/redis', () => ({
  cacheWrap: jest.fn(async (_key: string, fn: () => Promise<unknown>, _ttlSeconds: number) => fn()),
}));

const { createServerSupabaseClient } = jest.requireMock('@repo/supabase/server');
const { cacheWrap } = jest.requireMock('@repo/redis');

describe('GET /api/tools/status', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns 401 when the user is not authenticated', async () => {
    createServerSupabaseClient.mockResolvedValue({
      auth: {
        getUser: jest.fn().mockResolvedValue({ data: { user: null }, error: null }),
      },
    });

    const req = new Request('http://localhost:3000/api/tools/status');
    const res = await GET(req);

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      success: false,
      error: { code: 'API_ERROR', message: 'Unauthorized' },
    });
    expect(cacheWrap).not.toHaveBeenCalled();
  });

  it('returns 200 with tool statuses when authenticated and all tools are online', async () => {
    createServerSupabaseClient.mockResolvedValue({
      auth: {
        getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null }),
      },
    });

    global.fetch = jest.fn().mockResolvedValue({ ok: true });

    const req = new Request('http://localhost:3000/api/tools/status');
    const res = await GET(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.tools).toHaveLength(3);
    expect(json.tools).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'n8n', status: 'online' }),
        expect.objectContaining({ name: 'redisinsight', status: 'online' }),
        expect.objectContaining({ name: 'flowise', status: 'online' }),
      ])
    );
    expect(cacheWrap).toHaveBeenCalledWith('tools:status', expect.any(Function), 60);
  });

  it('marks a tool offline when the health check request rejects', async () => {
    createServerSupabaseClient.mockResolvedValue({
      auth: {
        getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null }),
      },
    });

    global.fetch = jest.fn().mockRejectedValue(new Error('Connection refused'));

    const req = new Request('http://localhost:3000/api/tools/status');
    const res = await GET(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.tools).toHaveLength(3);
    expect(json.tools[0].status).toBe('offline');
    expect(json.tools[1].status).toBe('offline');
    expect(json.tools[2].status).toBe('offline');
    expect(json.tools[0].responseTime).toBeGreaterThanOrEqual(0);
  });

  it('marks a tool offline when the health check responds with a non-ok status', async () => {
    createServerSupabaseClient.mockResolvedValue({
      auth: {
        getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null }),
      },
    });

    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 502 });

    const req = new Request('http://localhost:3000/api/tools/status');
    const res = await GET(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.tools[0].status).toBe('offline');
    expect(json.tools[1].status).toBe('offline');
    expect(json.tools[2].status).toBe('offline');
  });

  it('uses the cache wrapper with the expected key and TTL', async () => {
    createServerSupabaseClient.mockResolvedValue({
      auth: {
        getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null }),
      },
    });

    global.fetch = jest.fn().mockResolvedValue({ ok: true });

    const req = new Request('http://localhost:3000/api/tools/status');
    await GET(req);

    expect(cacheWrap).toHaveBeenCalledTimes(1);
    expect(cacheWrap).toHaveBeenCalledWith('tools:status', expect.any(Function), 60);
  });
});
