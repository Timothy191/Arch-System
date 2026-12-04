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

export interface XFetchWrapper<T> {
  value: T;
  ttl: number;
  delta: number;
  computedAt: number;
  __isXFetchWrapper: boolean;
}

/**
 * XFetch probabilistic early expiration (Vattani, Chierichetti & Lowenstein,
 * VLDB 2015 — "Optimal Probabilistic Cache Stampede Prevention").
 *
 * The reference decision is:
 *     now − Δ·β·log(rand()) ≥ expiry
 *
 * `rand()` must be uniform on (0, 1] for `−log(rand())` to be exponentially
 * distributed with mean 1. `Math.random()` can return exactly 0, which makes
 * `log(0) = -Infinity` and forces a refresh on *every* read; clamping to
 * `Number.MIN_VALUE` keeps the sample strictly positive.
 *
 * Both `ttl` and `delta` are milliseconds, so the comparison is unit-consistent.
 */
export function applyTtlJitter(ttlSeconds: number, jitterRatio = DEFAULT_TTL_JITTER_RATIO): number {
  return Math.max(1, Math.round(ttlSeconds * (1 + (Math.random() - 0.5) * 2 * jitterRatio)));
}

export const DEFAULT_TTL_JITTER_RATIO = 0.1; // +10% / -10%

export function shouldEarlyExpire(wrapper: XFetchWrapper<unknown>, beta?: number): boolean {
  const ttlRemaining = wrapper.computedAt + wrapper.ttl * 1000 - Date.now();
  if (ttlRemaining <= 0) return true; // already expired

  const b = beta ?? 1.0;
  const u = Math.max(Math.random(), Number.MIN_VALUE);
  return -b * wrapper.delta * Math.log(u) > ttlRemaining;
}

export function enforceHotKeyTtlFloor(ttlSeconds: number, floorSeconds = 15): number {
  return Math.max(floorSeconds, Math.ceil(ttlSeconds));
}
