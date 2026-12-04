#!/usr/bin/env node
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
 * Validates every tracked *.json file parses cleanly.
 * Catches syntax errors (trailing commas, comments in strict JSON, etc.)
 * that Biome's formatter may not surface as a hard failure.
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';

function stripJsonComments(text) {
  // Strip // line comments and /* */ block comments (JSONC support for tsconfig etc.)
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

const jsonFiles = execSync('git ls-files "*.json"', { encoding: 'utf8' })
  .split('\n')
  .filter(Boolean)
  .filter((f) => !f.includes('node_modules') && fs.existsSync(f));

// Also cover JSONC-style configs used by TS/Next.js toolchains.
const jsoncFiles = execSync('git ls-files "*.jsonc" "tsconfig*.json" "jsconfig*.json"', {
  encoding: 'utf8',
})
  .split('\n')
  .filter(Boolean)
  .filter((f) => !f.includes('node_modules') && fs.existsSync(f));

let failed = 0;
let total = 0;
for (const file of jsonFiles) {
  total += 1;
  try {
    JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    failed += 1;
    console.error(`INVALID JSON: ${file}\n  ${error.message}`);
  }
}
for (const file of jsoncFiles) {
  if (jsonFiles.includes(file)) continue;
  total += 1;
  try {
    JSON.parse(stripJsonComments(fs.readFileSync(file, 'utf8')));
  } catch (error) {
    failed += 1;
    console.error(`INVALID JSONC: ${file}\n  ${error.message}`);
  }
}
if (failed > 0) {
  console.error(`\n${failed} invalid JSON/JSONC file(s).`);
  process.exit(1);
}
console.log(`OK: ${total} JSON/JSONC files validated (incl. TS/Next.js configs).`);
