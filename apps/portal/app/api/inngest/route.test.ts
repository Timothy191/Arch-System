/**
 * @jest-environment node
 */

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
