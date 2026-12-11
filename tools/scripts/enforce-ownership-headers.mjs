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
 * Gate: Source Code Header Policy — Ownership Declaration.
 *
 * Verifies that every git-tracked .ts/.tsx/.js/.mjs/.cjs file under apps/, packages/,
 * libs/, tools/, and scripts/ carries the canonical ownership declaration immediately
 * after any framework-required directive ('use client' / 'use server') or shebang.
 *
 * Generated and tool-protected files are exempt (see tools/scripts/protect-paths.sh and
 * docs/source-header-policy.md).
 *
 * Usage:
 *   node tools/scripts/enforce-ownership-headers.mjs           # check (CI default)
 *   node tools/scripts/enforce-ownership-headers.mjs --fix     # insert missing headers
 *   node tools/scripts/enforce-ownership-headers.mjs --staged  # only staged files
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const SOURCE_ROOTS = ['apps', 'packages', 'libs', 'tools', 'scripts'];
const EXTENSIONS = /\.[cm]?[jt]sx?$/;
const HEADER_SIGNATURE = "Copyright (c) 2025 Timothy Angelo O'Neil. All rights reserved.";
const HEADER_LINES = [
  "// Copyright (c) 2025 Timothy Angelo O'Neil. All rights reserved.",
  "// This software is the original work of Timothy Angelo O'Neil. Timothy Angelo O'Neil is",
  '// the original creator and sole owner of this design and system.',
  '//',
  '// All patent rights associated with this work belong exclusively to Timothy Angelo',
  "// O'Neil, independent of any corporate entity affiliation.",
  '//',
  '// THIS SOFTWARE AND ALL ASSOCIATED DOCUMENTATION ARE THE SOLE PROPERTY OF TIMOTHY',
  "// ANGELO O'NEIL. UNAUTHORIZED USE, REPRODUCTION, MODIFICATION, DISTRIBUTION, OR PUBLIC",
  '// DISPLAY IS STRICTLY PROHIBITED AND MAY RESULT IN LEGAL ACTION.',
];
const EXEMPT_PATHS = [
  'packages/supabase/src/database.types.ts',
  'packages/theme/src/tokens/generated.ts',
  'packages/theme/src/tokens/generated-sd.ts',
  'apps/portal/next-env.d.ts',
];

function isExempt(file) {
  if (EXEMPT_PATHS.includes(file)) return true;
  if (/\.generated\./.test(file)) return true;
  if (file.includes('/generated/')) return true;
  if (file.includes('/.well-known/')) return true;
  if (file.includes('/.venv/') || file.includes('/node_modules/')) return true;
  return false;
}

function trackedSourceFiles({ staged = false } = {}) {
  const args = staged
    ? ['diff', '--cached', '--name-only', '--diff-filter=ACMR']
    : ['ls-files', '--'];
  const output = execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  return output
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .filter((file) => SOURCE_ROOTS.some((root) => file.startsWith(root + '/')))
    .filter((file) => EXTENSIONS.test(file))
    .filter((file) => !isExempt(file))
    .sort();
}

function insertionIndex(lines) {
  let index = 0;
  if (lines[0]?.startsWith('#!')) index = 1;
  while (index < lines.length && /^\s*(['"])use (client|server)\1;?\s*$/.test(lines[index])) {
    index += 1;
  }
  // Preserve a leading docblock pragma (e.g. Jest's @jest-environment) as the first
  // comment in the file; Jest ignores the pragma unless it leads the file.
  if (lines[index]?.trim().startsWith('/*')) {
    let end = index;
    while (end < lines.length && !lines[end].includes('*/')) end += 1;
    if (end < lines.length) index = end + 1;
  }
  while (index < lines.length && lines[index].trim() === '') index += 1;
  return index;
}

function insertHeader(content) {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const bom = content.startsWith('\uFEFF') ? '\uFEFF' : '';
  const body = bom ? content.slice(1) : content;
  const lines = body.split(/\r?\n/);
  let index = insertionIndex(lines);
  while (index < lines.length && lines[index].trim() === '') index += 1;
  const header = [...HEADER_LINES, ''];
  const next = [...lines.slice(0, index), ...header, ...lines.slice(index)];
  return bom + next.join(eol);
}

function hasHeader(file) {
  const content = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const body = content.startsWith('\uFEFF') ? content.slice(1) : content;
  const lines = body.split(/\r?\n/);
  // The declaration must lead the file (after directives/shebang/docblock pragma),
  // not merely appear somewhere near the top (e.g. inside a rendered footer string).
  const index = insertionIndex(lines);
  return Boolean(lines[index]?.includes(HEADER_SIGNATURE));
}

const fix = process.argv.includes('--fix');
const staged = process.argv.includes('--staged');
// `git ls-files` lists tracked paths even when the working-tree file is
// deleted (staged deletion or rm'd before commit) — there is nothing to
// check or fix in a missing file, so filter to what actually exists.
const files = trackedSourceFiles({ staged }).filter((file) => fs.existsSync(path.join(ROOT, file)));
const missing = files.filter((file) => !hasHeader(file));

if (missing.length === 0) {
  console.log(
    `\n✅ [OWNERSHIP HEADERS] ${files.length} tracked source files carry the ownership declaration.\n`
  );
  process.exit(0);
}

if (!fix) {
  console.error(
    `\n❌ [OWNERSHIP HEADERS] ${missing.length} of ${files.length} tracked source files are missing the ownership declaration:\n`
  );
  for (const file of missing.slice(0, 25)) console.error(`   - ${file}`);
  if (missing.length > 25) console.error(`   ... and ${missing.length - 25} more`);
  console.error(
    '\nRun `pnpm audit:headers --fix` to insert the header (see docs/source-header-policy.md).\n'
  );
  process.exit(1);
}

for (const file of missing) {
  const absolute = path.join(ROOT, file);
  fs.writeFileSync(absolute, insertHeader(fs.readFileSync(absolute, 'utf8')));
}
console.log(
  `\n✅ [OWNERSHIP HEADERS] Inserted the ownership declaration in ${missing.length} file(s).\n`
);
