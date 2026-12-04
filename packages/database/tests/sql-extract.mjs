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
 * Extract a single `CREATE OR REPLACE FUNCTION <name>(...) ... $$;` statement
 * (header, body and closing dollar quote) from a migration file.
 */
export function extractCreateFunction(sql, functionName) {
  const marker = `CREATE OR REPLACE FUNCTION ${functionName}`;
  const start = sql.indexOf(marker);
  if (start === -1) return null;

  const bodyOpen = sql.indexOf('$$', start);
  if (bodyOpen === -1) return null;

  const bodyClose = sql.indexOf('$$;', bodyOpen + 2);
  if (bodyClose === -1) return null;

  return sql.slice(start, bodyClose + 3).trim();
}
