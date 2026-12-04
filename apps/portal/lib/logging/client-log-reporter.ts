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
 * Client-side reporter for system logs.
 *
 * Posts structured entries to POST /api/logs so browser runtime errors,
 * CSP violations surfaced client-side, and circuit-breaker events land in
 * public.system_logs for the Administration "System Logs" console.
 *
 * Safe to call from any client component: no-ops during SSR, never throws,
 * and uses keepalive so reports survive page unload.
 */

import type { CreateSystemLogEntry } from '@repo/contract';

const LOGS_ENDPOINT = '/api/logs';

export function reportClientLog(entry: CreateSystemLogEntry): void {
  if (typeof window === 'undefined') return;

  try {
    void fetch(LOGS_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
      keepalive: true,
    }).catch(() => {
      // Telemetry must never surface errors to the user.
    });
  } catch {
    // Serialization or fetch construction failed — ignore.
  }
}
