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

/**
 * Rate limiting configuration for different API endpoint types
 */

interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
}

const RATE_LIMIT_CONFIGS = {
  // AI endpoints - most restrictive
  ai: {
    windowMs: 60_000, // 1 minute
    maxRequests: 30,
  } as RateLimitConfig,

  // Authentication endpoints - restrictive to prevent brute force
  auth: {
    windowMs: 15 * 60_000, // 15 minutes
    maxRequests: 10,
  } as RateLimitConfig,

  // Data export endpoints - moderate restriction
  export: {
    windowMs: 60_000, // 1 minute
    maxRequests: 20,
  } as RateLimitConfig,

  // Admin operations - moderate restriction
  admin: {
    windowMs: 60_000, // 1 minute
    maxRequests: 100,
  } as RateLimitConfig,

  // Remote support endpoints - moderate restriction
  support: {
    windowMs: 60_000, // 1 minute
    maxRequests: 60,
  } as RateLimitConfig,

  // Webhook endpoints - higher limit for external services
  webhooks: {
    windowMs: 60_000, // 1 minute
    maxRequests: 200,
  } as RateLimitConfig,

  // General API endpoints - permissive default
  general: {
    windowMs: 60_000, // 1 minute
    maxRequests: 1000,
  } as RateLimitConfig,

  // Hardware API endpoints (c66) - very permissive for high-frequency data
  hardware: {
    windowMs: 60_000, // 1 minute
    maxRequests: 10000,
  } as RateLimitConfig,
} as const;

type RateLimitType = keyof typeof RATE_LIMIT_CONFIGS;

/**
 * Determine rate limit type based on API route path
 */
function getRateLimitType(path: string): RateLimitType {
  if (path.startsWith('/api/ai/')) return 'ai';
  if (path.startsWith('/api/auth/') || path.includes('/login') || path.includes('/reset-password'))
    return 'auth';
  if (path.startsWith('/api/export/')) return 'export';
  if (path.startsWith('/api/admin/')) return 'admin';
  if (path.startsWith('/api/support/')) return 'support';
  if (path.startsWith('/api/webhooks/')) return 'webhooks';
  if (path.startsWith('/api/c66')) return 'hardware';
  return 'general';
}

/**
 * Get rate limit configuration for a specific path
 */
export function getRateLimitConfig(path: string): RateLimitConfig {
  const type = getRateLimitType(path);
  return RATE_LIMIT_CONFIGS[type];
}
