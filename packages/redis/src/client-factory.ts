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

// packages/redis/src/client-factory.ts
export interface PooledClientOptions {
  highWatermark?: number;
  lowWatermark?: number;
  maxReconnectAttempts?: number;
  baseBackoffMs?: number;
  maxBackoffMs?: number;
}

export interface PooledClient {
  config: Required<PooledClientOptions>;
  connect: () => Promise<void>;
  disconnect: () => Promise<void>;
  isConnected: () => boolean;
}

const DEFAULTS: Required<PooledClientOptions> = {
  highWatermark: 100,
  lowWatermark: 10,
  maxReconnectAttempts: 10,
  baseBackoffMs: 100,
  maxBackoffMs: 30_000,
};

export function createPooledClient(options: PooledClientOptions = {}): PooledClient {
  const config = { ...DEFAULTS, ...options };
  let connected = false;
  return {
    config,
    connect: async () => {
      connected = true;
    },
    disconnect: async () => {
      connected = false;
    },
    isConnected: () => connected,
  };
}

export function computeBackoff(attempt: number, baseMs: number, maxMs: number): number {
  const exp = Math.min(maxMs, baseMs * 2 ** attempt);
  return exp + Math.floor(Math.random() * exp * 0.25);
}
