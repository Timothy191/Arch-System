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

'use strict';

/**
 * @file tools/scripts/gen-env-example.cjs
 * @description Keeps apps/portal/.env.example in sync with the Zod env contract in
 * libs/shared/utils/src/env.ts. Never writes secret values — only key names.
 *
 * Usage:
 *   node tools/scripts/gen-env-example.cjs          # append missing keys
 *   node tools/scripts/gen-env-example.cjs --check  # exit 1 when drift exists
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const ENV_SCHEMA_PATH = path.join(ROOT, 'libs', 'shared', 'utils', 'src', 'env.ts');
const TEMPLATE_PATH = path.join(ROOT, 'apps', 'portal', '.env.example');
const SCHEMA_KEY_RE = /^\s+([A-Z][A-Z0-9_]+):\s*z\./gm;
const TEMPLATE_KEY_RE = /^#?\s*([A-Z][A-Z0-9_]+)=/gm;

function collectSchemaKeys() {
  const source = fs.readFileSync(ENV_SCHEMA_PATH, 'utf8');
  const keys = [];
  for (const match of source.matchAll(SCHEMA_KEY_RE)) {
    if (!keys.includes(match[1])) keys.push(match[1]);
  }
  return keys;
}

function collectTemplateKeys() {
  const source = fs.readFileSync(TEMPLATE_PATH, 'utf8');
  const keys = new Set();
  for (const match of source.matchAll(TEMPLATE_KEY_RE)) keys.add(match[1]);
  return keys;
}

const checkMode = process.argv.includes('--check');
const schemaKeys = collectSchemaKeys();
const templateKeys = collectTemplateKeys();
const missing = schemaKeys.filter((key) => !templateKeys.has(key));
const templateOnly = [...templateKeys].filter((key) => !schemaKeys.includes(key));

if (checkMode) {
  if (missing.length > 0) {
    console.error(
      `❌ [ENV-EXAMPLE] ${missing.length} schema key(s) missing from apps/portal/.env.example:`
    );
    for (const key of missing) console.error(`  - ${key}`);
    console.error('Run: node tools/scripts/gen-env-example.cjs');
    process.exit(1);
  }
  console.log(
    `✅ [ENV-EXAMPLE] Template covers all ${schemaKeys.length} schema keys` +
      (templateOnly.length > 0 ? ` (${templateOnly.length} template-only entries ignored)` : '')
  );
  process.exit(0);
}

if (missing.length === 0) {
  console.log(`✅ [ENV-EXAMPLE] No drift; template already covers all ${schemaKeys.length} keys.`);
  process.exit(0);
}

const banner = [
  '',
  '# ──────────────────────────────────────────────',
  '# Additional schema keys (generated from libs/shared/utils/src/env.ts)',
  '# Validate/migrate with: pnpm env:check',
  '# ──────────────────────────────────────────────',
];
const lines = [...banner, ...missing.map((key) => `${key}=`), ''];
fs.appendFileSync(TEMPLATE_PATH, lines.join('\n'), 'utf8');
console.log(
  `✅ [ENV-EXAMPLE] Appended ${missing.length} missing key(s) to apps/portal/.env.example.`
);
