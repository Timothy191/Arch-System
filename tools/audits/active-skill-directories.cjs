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

const fs = require('node:fs');
const path = require('node:path');

function getActiveSkillDirectories(entries, baseDir) {
  return entries.filter((entry) => {
    if (entry.name.startsWith('.')) return false;
    if (entry.isDirectory()) return true;
    if (typeof entry.isSymbolicLink === 'function' && entry.isSymbolicLink() && baseDir) {
      try {
        return fs.statSync(path.join(baseDir, entry.name)).isDirectory();
      } catch {
        return false;
      }
    }
    return false;
  });
}

module.exports = { getActiveSkillDirectories };
