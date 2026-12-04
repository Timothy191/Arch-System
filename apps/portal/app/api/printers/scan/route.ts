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

import { logger } from '@repo/logger/server';
import { getAuthenticatedEmployee } from '@repo/supabase';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { connection, NextResponse } from 'next/server';
import { detectAllPrinters } from '@/app/(departments)/access-control/lib/printer-detection';
import { withRateLimit } from '@/lib/api/rate-limit-middleware';

export async function GET(request?: Request) {
  await connection();
  const runScan = async () => {
    try {
      const principal = await getAuthenticatedEmployee();
      if (!principal?.employee) {
        return NextResponse.json(
          { success: false, error: { message: 'Unauthorized', code: 'API_ERROR' } },
          { status: 401 }
        );
      }
      if (!['admin', 'access_control'].includes(principal.employee.role)) {
        return NextResponse.json(
          { success: false, error: { message: 'Forbidden', code: 'API_ERROR' } },
          { status: 403 }
        );
      }

      const supabase = await createServerSupabaseClient();
      const detected = await detectAllPrinters();

      const { data: registered, error: regError } = await supabase
        .from('card_printers')
        .select('cups_name, id')
        .is('deleted_at', null);

      if (regError) throw regError;

      const registeredNames = new Set((registered ?? []).map((r) => r.cups_name));
      const results = detected.map((printer) => ({
        ...printer,
        isRegistered: registeredNames.has(printer.cupsName),
        dbId: registered?.find((r) => r.cups_name === printer.cupsName)?.id ?? null,
      }));

      return NextResponse.json({ printers: results, count: results.length });
    } catch (error) {
      logger.error({ event: 'printer_scan_failed', err: error }, 'Printer scan failed');
      return NextResponse.json(
        { error: 'Failed to scan printers', printers: [], count: 0 },
        { status: 500 }
      );
    }
  };
  return request
    ? withRateLimit(request, runScan, { customLimit: { windowMs: 60_000, maxRequests: 20 } })
    : runScan();
}
