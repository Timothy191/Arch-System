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

import { buildCspHeader, resolveGatewayConnectOrigin } from './csp';

function extractDirective(csp: string, name: string): string {
  return (
    csp
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${name} `)) ?? ''
  );
}

describe('Unified CSP builder', () => {
  it('enforces per-request nonce and strict-dynamic without unsafe-inline in production script-src', () => {
    const csp = buildCspHeader({
      isProduction: true,
      nonce: 'abc123',
    });

    const scriptSrc = extractDirective(csp, 'script-src');
    expect(scriptSrc).toContain("'self'");
    expect(scriptSrc).toContain("'nonce-abc123'");
    expect(scriptSrc).toContain("'strict-dynamic'");
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(scriptSrc).not.toContain("'unsafe-eval'");
    expect(scriptSrc).toContain('https://va.vercel-scripts.com');
    expect(scriptSrc).toContain('https://challenges.cloudflare.com');

    expect(csp).not.toContain('localhost');
    expect(csp).not.toContain('127.0.0.1');
    expect(csp).not.toContain('ngrok-free.app');
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it('includes unsafe-eval, local origins, and report-uri in development when requested', () => {
    const csp = buildCspHeader({
      isProduction: false,
      nonce: 'dev-nonce',
      reportUri: '/api/csp-violations',
    });

    const scriptSrc = extractDirective(csp, 'script-src');
    expect(scriptSrc).toContain("'nonce-dev-nonce'");
    expect(scriptSrc).toContain("'strict-dynamic'");
    expect(scriptSrc).toContain("'unsafe-eval'");
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(csp).toContain('http://localhost:*');
    expect(csp).toContain('http://127.0.0.1:*');
    expect(csp).toContain('https://*.ngrok-free.app');
    expect(csp).toContain('report-uri /api/csp-violations;');
  });

  it('omits unsafe-inline in production script-src even without a per-request nonce (next.config.mjs fallback)', () => {
    const csp = buildCspHeader({ isProduction: true });
    const scriptSrc = extractDirective(csp, 'script-src');
    expect(scriptSrc).toBe(
      "script-src 'self' https://va.vercel-scripts.com https://challenges.cloudflare.com"
    );
  });

  it('resolves HTTP and WebSocket origins from gateway URLs safely', () => {
    expect(resolveGatewayConnectOrigin(undefined)).toBe('');
    expect(resolveGatewayConnectOrigin('not-a-url')).toBe('');
    expect(resolveGatewayConnectOrigin('https://gw.example.com:8443/ws')).toBe(
      ' https://gw.example.com:8443 wss://gw.example.com:8443'
    );
    expect(resolveGatewayConnectOrigin('wss://gw.example.com')).toBe(' wss://gw.example.com');
  });
});
