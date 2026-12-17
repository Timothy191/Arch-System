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

const SUPABASE_HTTP_ORIGINS = 'https://*.supabase.co https://*.supabase.in';
const SUPABASE_WS_ORIGINS = 'wss://*.supabase.co wss://*.supabase.in';
const WHATSAPP_MEDIA_ORIGINS = 'https://*.whatsapp.net https://*.whatsapp.com';
const WHATSAPP_CONNECT_ORIGINS =
  'https://web.whatsapp.com https://*.whatsapp.com wss://*.whatsapp.com wss://*.web.whatsapp.com';

const PROD_CONNECT_ORIGINS = [
  SUPABASE_HTTP_ORIGINS,
  SUPABASE_WS_ORIGINS,
  'https://us.cloud.langfuse.com',
  'https://*.r2.cloudflarestorage.com',
  'https://*.grafana.net',
  'https://api.open-meteo.com',
  'https://arch-system-nest-proxy.vercel.app',
  'wss://arch-system-nest-proxy.vercel.app',
  'https://plantcor-redis-serverless.vercel.app',
  'https://n8n-vercel-alpha.vercel.app',
  'https://va.vercel-scripts.com',
  WHATSAPP_CONNECT_ORIGINS,
].join(' ');

const PROD_FRAME_ORIGINS = [
  SUPABASE_HTTP_ORIGINS,
  'https://challenges.cloudflare.com',
  'https://*.grafana.net',
  'https://arch-system-nest-proxy.vercel.app',
  'https://n8n-vercel-alpha.vercel.app',
  'https://web.whatsapp.com',
  'https://*.whatsapp.com',
  'https://calendar.google.com',
  'https://docs.google.com',
  'https://drive.google.com',
].join(' ');

/**
 * Resolves HTTP + WebSocket origins for the remote desktop gateway URL.
 *
 * @param {string | undefined} rawGatewayUrl
 * @returns {string}
 */
export function resolveGatewayConnectOrigin(rawGatewayUrl) {
  if (!rawGatewayUrl) return '';
  try {
    const parsedGateway = new URL(rawGatewayUrl);
    const httpOrigin = parsedGateway.origin;
    const wsProtocol =
      parsedGateway.protocol === 'https:' || parsedGateway.protocol === 'wss:' ? 'wss:' : 'ws:';
    const wsOrigin = `${wsProtocol}//${parsedGateway.host}`;
    return httpOrigin === wsOrigin ? ` ${wsOrigin}` : ` ${httpOrigin} ${wsOrigin}`;
  } catch {
    return '';
  }
}

/**
 * Builds the canonical Content-Security-Policy header value shared by
 * `apps/portal/proxy.ts` (per-request headers) and `apps/portal/next.config.mjs`.
 *
 * Uses `'unsafe-inline'` for `script-src` instead of a per-request nonce:
 * nonce-based CSP is incompatible with Partial Prerendering, and this portal
 * runs with `cacheComponents: true`, so prerendered shells bake a stale nonce
 * that never matches the request header. See the bundled Next.js CSP guide.
 *
 * @param {{ isProduction: boolean; gatewayConnectOrigin?: string; reportUri?: string }} options
 * @returns {string}
 */
export function buildCspHeader({ isProduction, gatewayConnectOrigin = '', reportUri }) {
  const scriptTokens = ["'self'", "'unsafe-inline'"];
  if (!isProduction) {
    scriptTokens.push("'unsafe-eval'");
  }
  scriptTokens.push('https://va.vercel-scripts.com', 'https://challenges.cloudflare.com');

  const devConnectPrefix = isProduction
    ? ''
    : 'http://localhost:* ws://localhost:* http://127.0.0.1:* ws://127.0.0.1:* ';
  const devFramePrefix = isProduction
    ? ''
    : 'http://localhost:* http://127.0.0.1:* https://*.ngrok-free.app ';

  const directives = [
    "default-src 'self'",
    `script-src ${scriptTokens.join(' ')}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${SUPABASE_HTTP_ORIGINS} ${WHATSAPP_MEDIA_ORIGINS} https://res.cloudinary.com`,
    `media-src 'self' data: blob: ${SUPABASE_HTTP_ORIGINS} https://res.cloudinary.com`,
    `connect-src 'self' ${devConnectPrefix}${PROD_CONNECT_ORIGINS}${gatewayConnectOrigin}`,
    `frame-src 'self' ${devFramePrefix}${PROD_FRAME_ORIGINS}`,
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ];

  if (reportUri) {
    directives.push(`report-uri ${reportUri}`);
  }

  return `${directives.join('; ')};`;
}
