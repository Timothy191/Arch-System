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
import dns from 'node:dns/promises';
import { assertSafeResolvedUrl, assertSafeUrl } from './ssrf-guard';

describe('ssrf-guard assertSafeUrl', () => {
  it('allows public https endpoints', () => {
    expect(() => assertSafeUrl('https://mcp.sentry.dev/mcp')).not.toThrow();
    expect(() => assertSafeUrl('https://mcp.grafana.com/mcp')).not.toThrow();
  });

  it('blocks loopback, RFC1918 private IPs, and cloud metadata', () => {
    expect(() => assertSafeUrl('http://localhost:3000/mcp')).toThrow();
    expect(() => assertSafeUrl('http://127.0.0.1:8080/mcp')).toThrow();
    expect(() => assertSafeUrl('http://10.0.0.5/mcp')).toThrow();
    expect(() => assertSafeUrl('http://192.168.1.10/mcp')).toThrow();
    expect(() => assertSafeUrl('http://172.16.0.1/mcp')).toThrow();
    expect(() => assertSafeUrl('http://169.254.169.254/latest/meta-data/')).toThrow();
    expect(() => assertSafeUrl('http://service.internal/mcp')).toThrow();
  });

  it('blocks non-http protocols and malformed URLs', () => {
    expect(() => assertSafeUrl('file:///etc/passwd')).toThrow();
    expect(() => assertSafeUrl('not-a-url')).toThrow();
  });
});

describe('ssrf-guard assertSafeResolvedUrl', () => {
  it('fails closed on DNS lookup errors in production', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    const lookupSpy = jest.spyOn(dns, 'lookup').mockRejectedValue(new Error('ENOTFOUND'));

    try {
      await expect(
        assertSafeResolvedUrl('https://nonexistent.example.invalid/mcp')
      ).rejects.toThrow('DNS resolution failed for target host');
    } finally {
      lookupSpy.mockRestore();
      (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
    }
  });
});
