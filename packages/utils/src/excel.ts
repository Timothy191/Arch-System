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

import * as XLSX from 'xlsx';

/**
 * Exports data to an Excel (.xlsx) file via a browser Blob download.
 *
 * This module is the browser-only entry point and must never import Node.js
 * APIs such as `node:fs`; the server-side filesystem variant lives in
 * `excel.server.ts` (exposed via the `@repo/utils/server` subpath).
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

  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = window.URL.createObjectURL(blob);
  const a = window.document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  a.style.display = 'none';
  window.document.body.appendChild(a);
  a.click();
  window.document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
}

/**
 * Parses an Excel file into an array of row objects.
 *
 * The first row is treated as the header row. Returns an empty array if the
 * file has no sheets or no data.
 */
export async function parseExcel(file: File): Promise<Record<string, unknown>[]> {
  const arrayBuffer = await file.arrayBuffer();
  const workbook = XLSX.read(arrayBuffer, { type: 'array' });

  if (workbook.SheetNames.length === 0) {
    return [];
  }

  const firstSheet = workbook.SheetNames[0];
  if (!firstSheet) {
    return [];
  }
  const worksheet = workbook.Sheets[firstSheet];
  if (!worksheet) {
    return [];
  }
  const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
    defval: '',
    raw: true,
  });

  return json;
}
