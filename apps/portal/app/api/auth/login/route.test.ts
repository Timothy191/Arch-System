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

// Auth is fully mocked below, so this never authenticates against a real account.
// It is a placeholder that must not equal any real credential, and must never be
// read from the environment — a unit test must behave identically on every machine.
const TEST_PASSWORD = 'placeholder-not-a-real-password';

const mockSignInWithPassword = jest.fn();

jest.mock('@repo/supabase/server', () => ({
  createServerSupabaseClient: jest.fn(async () => ({
    auth: {
      signInWithPassword: mockSignInWithPassword,
    },
  })),
}));

jest.mock('@/lib/api/rate-limit-middleware', () => ({
  withRateLimit: jest.fn(async (_req: Request, handler: () => Promise<Response>) => handler()),
}));

jest.mock('@repo/redis', () => ({
  getRedisClient: jest.fn(async () => ({
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue('OK'),
    del: jest.fn().mockResolvedValue(1),
    incr: jest.fn().mockResolvedValue(1),
    expire: jest.fn().mockResolvedValue(1),
  })),
}));

function createRequest(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('POST /api/auth/login', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns 415 when Content-Type is not application/json', async () => {
    const req = new NextRequest('http://localhost:3000/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'text/plain' },
      body: 'plain text',
    });

    const res = await POST(req);
    expect(res.status).toBe(415);
    const json = await res.json();
    expect(json.error).toBe('Content-Type must be application/json');
  });

  it('returns 400 when email or password is missing', async () => {
    const req = createRequest({ email: 'admin@plantcormining.os' });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('Email and password are required');
  });

  it('returns 200 on successful credentials', async () => {
    mockSignInWithPassword.mockResolvedValueOnce({
      data: { user: { id: 'user-123', email: 'admin@plantcormining.os' } },
      error: null,
    });

    const req = createRequest({
      email: 'admin@plantcormining.os',
      password: TEST_PASSWORD,
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.redirectTo).toBe('/');
  });

  it('returns 401 on invalid login credentials', async () => {
    mockSignInWithPassword.mockResolvedValueOnce({
      data: { user: null },
      error: {
        message: 'Invalid login credentials',
        status: 400,
      },
    });

    const req = createRequest({
      email: 'admin@plantcormining.os',
      password: 'WrongPassword',
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe('Invalid credentials');
  });

  it('returns 429 when Supabase reports rate limit', async () => {
    mockSignInWithPassword.mockResolvedValueOnce({
      data: { user: null },
      error: {
        message: 'Email rate limit exceeded',
        status: 429,
      },
    });

    const req = createRequest({
      email: 'admin@plantcormining.os',
      password: TEST_PASSWORD,
    });

    const res = await POST(req);
    expect(res.status).toBe(429);
    const json = await res.json();
    expect(json.error).toContain('Too many attempts');
  });

  it('returns 503 when Supabase returns upstream 500 error or fetch failed', async () => {
    mockSignInWithPassword.mockResolvedValueOnce({
      data: { user: null },
      error: {
        message: 'fetch failed',
        status: 503,
      },
    });

    const req = createRequest({
      email: 'admin@plantcormining.os',
      password: TEST_PASSWORD,
    });

    const res = await POST(req);
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.error).toContain('Authentication service is temporarily unavailable');
  });

  it('returns 503 when network connection throws an unhandled error', async () => {
    mockSignInWithPassword.mockRejectedValueOnce(
      new Error('fetch failed: ECONNREFUSED https://mrwhtxbhrzyttlsyuofc.supabase.co')
    );

    const req = createRequest({
      email: 'admin@plantcormining.os',
      password: TEST_PASSWORD,
    });

    const res = await POST(req);
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.error).toContain('Authentication service is temporarily unavailable');
  });

  describe('production CSRF origin check', () => {
    const env = process.env as Record<string, string | undefined>;
    const originalNodeEnv = env.NODE_ENV;
    const originalAppUrl = env.NEXT_PUBLIC_APP_URL;

    beforeEach(() => {
      env.NODE_ENV = 'production';
      env.NEXT_PUBLIC_APP_URL = 'https://www.app.example.com';
      mockSignInWithPassword.mockResolvedValue({
        data: { user: { id: 'user-123', email: 'admin@plantcormining.os' } },
        error: null,
      });
    });

    afterEach(() => {
      env.NODE_ENV = originalNodeEnv;
      if (originalAppUrl === undefined) {
        delete env.NEXT_PUBLIC_APP_URL;
      } else {
        env.NEXT_PUBLIC_APP_URL = originalAppUrl;
      }
    });

    it('accepts the apex origin when the request arrives on the www host (308 redirect)', async () => {
      const req = createRequest(
        { email: 'admin@plantcormining.os', password: TEST_PASSWORD },
        { origin: 'https://app.example.com', 'x-forwarded-host': 'www.app.example.com' }
      );

      const res = await POST(req);
      expect(res.status).toBe(200);
    });

    it('accepts an apex referer when the request arrives on the www host', async () => {
      const req = createRequest(
        { email: 'admin@plantcormining.os', password: TEST_PASSWORD },
        {
          referer: 'https://app.example.com/login',
          'x-forwarded-host': 'www.app.example.com',
        }
      );

      const res = await POST(req);
      expect(res.status).toBe(200);
    });

    it('rejects an unrelated origin', async () => {
      const req = createRequest(
        { email: 'admin@plantcormining.os', password: TEST_PASSWORD },
        { origin: 'https://evil.example', 'x-forwarded-host': 'www.app.example.com' }
      );

      const res = await POST(req);
      expect(res.status).toBe(403);
      expect(mockSignInWithPassword).not.toHaveBeenCalled();
    });

    it('still rejects a subdomain-suffix attack via referer', async () => {
      const req = createRequest(
        { email: 'admin@plantcormining.os', password: TEST_PASSWORD },
        { referer: 'https://www.app.example.com.evil.example/login' }
      );

      const res = await POST(req);
      expect(res.status).toBe(403);
    });
  });
});
