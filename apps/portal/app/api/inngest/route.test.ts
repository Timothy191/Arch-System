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
import { GET, POST, PUT } from './route';

function buildRequest(method: 'GET' | 'POST' | 'PUT', url = 'http://localhost:3000/api/inngest') {
  return new NextRequest(url, { method, headers: { accept: 'application/json' } });
}

describe('app/api/inngest/route', () => {
  let consoleErrorSpy: jest.SpyInstance;
  const originalConsoleError = console.error;

  beforeEach(() => {
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      if (
        args.some(
          (arg) => typeof arg === 'string' && arg.includes('In cloud mode but no signing key found')
        )
      ) {
        return;
      }
      originalConsoleError(...args);
    });
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });
  it('exports GET, POST, and PUT handlers', () => {
    expect(typeof GET).toBe('function');
    expect(typeof POST).toBe('function');
    expect(typeof PUT).toBe('function');
  });

  describe('GET', () => {
    it('responds without throwing', async () => {
      const response = await GET(buildRequest('GET'));
      expect(response).toBeDefined();
      expect(typeof response.status).toBe('number');
    });

    it('returns an explicit 503 when Inngest keys are absent', async () => {
      const saved = {
        signing: process.env.INNGEST_SIGNING_KEY,
        event: process.env.INNGEST_EVENT_KEY,
        dev: process.env.INNGEST_DEV,
      };
      delete process.env.INNGEST_SIGNING_KEY;
      delete process.env.INNGEST_EVENT_KEY;
      delete process.env.INNGEST_DEV;
      try {
        const response = await GET(buildRequest('GET'));
        const body = await response.json();
        expect(response.status).toBe(503);
        expect(body.success).toBe(false);
        expect(body.error).toContain('INNGEST_SIGNING_KEY');
      } finally {
        for (const [key, value] of [
          ['INNGEST_SIGNING_KEY', saved.signing],
          ['INNGEST_EVENT_KEY', saved.event],
          ['INNGEST_DEV', saved.dev],
        ] as const) {
          if (value === undefined) delete process.env[key];
          else process.env[key] = value;
        }
      }
    });
  });

  describe('POST', () => {
    it('responds without throwing', async () => {
      const response = await POST(buildRequest('POST'));
      expect(response).toBeDefined();
      expect(typeof response.status).toBe('number');
    });
  });

  describe('PUT', () => {
    it('responds without throwing', async () => {
      const response = await PUT(buildRequest('PUT'));
      expect(response).toBeDefined();
      expect(typeof response.status).toBe('number');
    });
  });
});
