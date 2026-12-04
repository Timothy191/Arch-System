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

'use strict';

/**
 * Shared filesystem metrics helpers for build-time governance scripts
 * (token-tracker, context-debloat, agents-cleanup).
 */

const fs = require('node:fs');
const path = require('node:path');

/**
 * Recursively sums file sizes (bytes) under `dirPath`.
 * @param {string} dirPath
 * @param {readonly string[]} [excludeDirs] directory basenames to skip
 * @returns {number}
 */
function getDirSize(dirPath, excludeDirs = []) {
  if (!fs.existsSync(dirPath)) return 0;

  let totalSize = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (excludeDirs.includes(entry.name)) continue;
      totalSize += getDirSize(fullPath, excludeDirs);
      continue;
    }
    try {
      totalSize += fs.statSync(fullPath).size;
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
    }
  }
  return totalSize;
}

module.exports = { getDirSize };
