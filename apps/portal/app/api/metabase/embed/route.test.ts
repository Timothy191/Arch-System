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
import { GET, OPTIONS } from './route';

jest.mock('@repo/supabase/server', () => ({
  createServerSupabaseClient: jest.fn().mockResolvedValue({}),
  getUserSafely: jest.fn(),
}));

jest.mock('@/lib/api/rate-limit-middleware', () => ({
  withRateLimit: jest.fn((_req, handler) => handler()),
}));

const { getUserSafely } = require('@repo/supabase/server');

describe('GET /api/metabase/embed', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = {
      ...originalEnv,
      NODE_ENV: 'production',
      NEXT_PUBLIC_SITE_URL: 'https://plantcorarch.app',
      METABASE_SECRET_KEY: 'test-metabase-secret-key-for-unit-tests',
    };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  it('returns 401 if user is unauthenticated', async () => {
    getUserSafely.mockResolvedValueOnce(null);

    const req = new NextRequest('http://localhost:3000/api/metabase/embed?dashboardId=1');
    const res = await GET(req);
    expect(res.status).toBe(401);

    const json = await res.json();
    expect(json.error).toBe('Unauthorized access');
  });

  it('returns 400 if dashboardId parameter is missing', async () => {
    getUserSafely.mockResolvedValueOnce({ id: 'usr_123' });

    const req = new NextRequest('http://localhost:3000/api/metabase/embed');
    const res = await GET(req);
    expect(res.status).toBe(400);

    const json = await res.json();
    expect(json.error).toBe('Missing dashboardId parameter');
  });

  it('generates a valid signed Metabase iframe URL with allowlisted CORS instead of wildcard', async () => {
    getUserSafely.mockResolvedValueOnce({ id: 'usr_123' });

    const req = new NextRequest(
      'https://plantcorarch.app/api/metabase/embed?dashboardId=42&departmentId=dept_drilling',
      { headers: { origin: 'https://plantcorarch.app' } }
    );

    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://plantcorarch.app');
    expect(res.headers.get('Vary')).toContain('Origin');

    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.iframeUrl).toContain('/embed/dashboard/');
    expect(json.expiresInSeconds).toBe(600);
  });

  it('omits Access-Control-Allow-Origin for untrusted origins instead of emitting wildcard', async () => {
    getUserSafely.mockResolvedValueOnce({ id: 'usr_123' });

    const req = new NextRequest('https://plantcorarch.app/api/metabase/embed?dashboardId=42', {
      headers: { origin: 'https://evil.example.com' },
    });

    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(res.headers.get('Vary')).toContain('Origin');
  });

  it('handles OPTIONS preflight via origin allowlist', async () => {
    const allowedReq = new NextRequest('https://plantcorarch.app/api/metabase/embed', {
      method: 'OPTIONS',
      headers: { origin: 'https://plantcorarch.app' },
    });
    const allowedRes = await OPTIONS(allowedReq);
    expect(allowedRes.status).toBe(204);
    expect(allowedRes.headers.get('Access-Control-Allow-Origin')).toBe('https://plantcorarch.app');

    const blockedReq = new NextRequest('https://plantcorarch.app/api/metabase/embed', {
      method: 'OPTIONS',
      headers: { origin: 'https://untrusted.example.com' },
    });
    const blockedRes = await OPTIONS(blockedReq);
    expect(blockedRes.status).toBe(204);
    expect(blockedRes.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
});
