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

import { writeFileSync } from 'node:fs';
import * as XLSX from 'xlsx';

/**
 * Server-side Excel export implementation using Node.js filesystem.
 *
 * This module is exclusively imported via the `@repo/utils/server` subpath
 * (see package.json exports mapping) and should never be imported from client
 * code or browser bundles.
 */
export async function exportToExcel(
  data: readonly Record<string, unknown>[],
  filename: string,
  sheetName: string
): Promise<void> {
  const workbook = XLSX.utils.book_new();
  const worksheet = XLSX.utils.json_to_sheet([...(data ?? [])]);
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
  const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });

  writeFileSync(filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`, buffer);
}
