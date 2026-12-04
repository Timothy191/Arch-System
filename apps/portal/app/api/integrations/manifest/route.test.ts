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

jest.mock('@repo/supabase', () => ({
  getAuthenticatedEmployee: jest.fn(),
}));

jest.mock('@/lib/integrations/service', () => ({
  listActiveMcpIntegrations: jest.fn(),
}));

const { getAuthenticatedEmployee } = jest.requireMock('@repo/supabase');
const { listActiveMcpIntegrations } = jest.requireMock('@/lib/integrations/service');

describe('GET /api/integrations/manifest', () => {
  const ORIGINAL_TOKEN = process.env.INTEGRATIONS_MANIFEST_TOKEN;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.INTEGRATIONS_MANIFEST_TOKEN = 'test-manifest-secret-token';
  });

  afterAll(() => {
    process.env.INTEGRATIONS_MANIFEST_TOKEN = ORIGINAL_TOKEN;
  });

  it('rejects unauthenticated requests without token or admin session', async () => {
    getAuthenticatedEmployee.mockResolvedValue(null);
    const req = new NextRequest('http://localhost:3000/api/integrations/manifest');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('emits env_refs only (never plaintext secrets) when authorized by token', async () => {
    listActiveMcpIntegrations.mockResolvedValue([
      {
        slug: 'sentry',
        catalog: { server_url: 'https://mcp.sentry.dev/mcp', auth_type: 'bearer' },
        installation: { config: {}, tool_cache: { tools: [{ name: 'issues' }] } },
        managed: { credentialCiphertext: 'encrypted-blob' },
      },
    ]);
    const req = new NextRequest('http://localhost:3000/api/integrations/manifest', {
      headers: { authorization: 'Bearer test-manifest-secret-token' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.env).toBeUndefined();
    expect(body.env_refs).toEqual(['ARCH_INTEGRATION_SENTRY']);
    expect(body.servers.sentry.headers).toEqual({
      Authorization: 'Bearer $' + '{ARCH_INTEGRATION_SENTRY}',
    });
  });
});
