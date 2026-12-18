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
 * @file tools/scripts/vercel-prebuilt-sanitize.cjs
 * @description Removes `.env*` and `codemap.md` entries (at any depth) from prebuilt function filePathMaps.
 *
 * `@vercel/next` adds `.env*` and `codemap.md` files present on disk (at any depth) to each
 * function's `filePathMap`, while `.vercelignore` intentionally excludes them from uploads.
 * The prebuilt uploader then resolves each mapped path and dies with ENOENT.
 * Hosted (remote) builds never include these ignored files, so stripping these map
 * entries restores parity with the remote build artifact. Runtime env comes from
 * the Vercel project environment, not from bundled files.
 */

const fs = require('node:fs');
const path = require('node:path');

const FUNCTIONS_ROOT = path.resolve('.vercel/output/functions');
const IGNORED_ENTRY = /(^|\/)(\.env(\.|$)|codemap\.md$)/;

function collectConfigs(dir, acc) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectConfigs(full, acc);
    else if (entry.name === '.vc-config.json') acc.push(full);
  }
  return acc;
}

function normalizeEntryPath(entry) {
  return String(entry).replace(/\\/g, '/');
}

function isIgnoredEntry(key, value) {
  if (IGNORED_ENTRY.test(normalizeEntryPath(key))) return true;
  return typeof value === 'string' && IGNORED_ENTRY.test(normalizeEntryPath(value));
}

function stripIgnoredEntries(configPath) {
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const map = config.filePathMap;
  if (!map || typeof map !== 'object') return 0;
  const ignoredKeys = Object.keys(map).filter((key) => isIgnoredEntry(key, map[key]));
  for (const key of ignoredKeys) delete map[key];
  if (ignoredKeys.length > 0) {
    fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
  }
  return ignoredKeys.length;
}

function sanitizeFunctionsDir(functionsRoot = FUNCTIONS_ROOT) {
  if (!fs.existsSync(functionsRoot)) {
    return { found: false, configs: 0, stripped: 0 };
  }
  let configs = 0;
  let stripped = 0;
  for (const configPath of collectConfigs(functionsRoot, [])) {
    configs += 1;
    stripped += stripIgnoredEntries(configPath);
  }
  return { found: true, configs, stripped };
}

if (require.main === module) {
  const result = sanitizeFunctionsDir(FUNCTIONS_ROOT);
  if (!result.found) {
    console.warn(`⚠️  [PREBUILT SANITIZE] ${FUNCTIONS_ROOT} not found; nothing to sanitize.`);
    process.exit(0);
  }
  console.log(
    `✅ [PREBUILT SANITIZE] Removed ${result.stripped} ignored (.env* / codemap.md) filePathMap entries across ${result.configs} function config(s).`
  );
}

module.exports = {
  FUNCTIONS_ROOT,
  IGNORED_ENTRY,
  collectConfigs,
  isIgnoredEntry,
  stripIgnoredEntries,
  sanitizeFunctionsDir,
};
