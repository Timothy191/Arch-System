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

import type { IStore, IStrategy, RateLimitOptions, RateLimitResult } from './interfaces';

export * from './interfaces';
export * from './stores/memory.store';
export * from './stores/redis.store';
export * from './strategies/fixed-window';
export * from './strategies/sliding-window';
export * from './strategies/token-bucket';

export class RateLimiter {
  private store: IStore;
  private strategy: IStrategy;
  private limit: number;
  private windowMs: number;
  private keyPrefix: string;

  constructor(options: RateLimitOptions) {
    this.store = options.store;
    this.strategy = options.strategy;
    this.limit = options.limit;
    this.windowMs = options.windowMs;
    this.keyPrefix = options.keyPrefix || 'ratelimit:';
  }

  async check(identifier: string): Promise<RateLimitResult> {
    const key = `${this.keyPrefix}${identifier}`;
    return this.strategy.check(key, this.limit, this.windowMs, this.store);
  }
}
