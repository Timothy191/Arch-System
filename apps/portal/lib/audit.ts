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

import { type AuditLogInput, logAuditEvent as persistAuditEvent } from '@repo/shared/data-access';
import { after } from 'next/server';

export async function logAuditEvent(input: AuditLogInput): Promise<void> {
  try {
    after(async () => {
      await persistAuditEvent(input);
    });
  } catch {
    // Fallback when called outside a Next.js request scope (e.g. Jest tests, background jobs)
    await persistAuditEvent(input);
  }
}
