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
 * @file tools/scripts/quality-gate-pre-commit.cjs
 * @description QG-1 Pre-Commit Quality Gate.
 *
 * Enforced at `git commit` via .husky/pre-commit. Runs targeted static
 * analysis, lint, type-check, and secret scan on staged files.
 * Exit non-zero blocks the commit.
 *
 * See docs/quality-intelligence/quality-gate-specification.md for gate QG-1.
 */

'use strict';

const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const EVIDENCE_DIR = path.join(ROOT, '.ci-local');
const EVIDENCE_PATH = path.join(EVIDENCE_DIR, 'qg1-pre-commit-evidence.json');

let failures = 0;
const results = [];

function run(name, cmd, args = [], mandatory = true, maxSeconds = 60) {
  const start = Date.now();
  let status = 'PASSED';
  let exitCode = null;
  let output = '';

  try {
    const res = spawnSync(cmd, args, {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      timeout: maxSeconds * 1000,
    });
    exitCode = res.status === null ? -1 : res.status;
    output = (res.stdout || '') + (res.stderr || '');
    if (res.status === null) {
      status = res.signal === 'SIGTERM' ? 'BLOCKED' : 'FAILED';
    } else if (res.status !== 0) {
      status = 'FAILED';
    }
  } catch (err) {
    status = 'FAILED';
    exitCode = -1;
    output = err.message || String(err);
  }

  const durationMs = Date.now() - start;
  results.push({
    name,
    command: [cmd, ...args].join(' '),
    mandatory,
    status,
    exitCode,
    durationMs,
    output,
  });

  if (status === 'FAILED' || status === 'BLOCKED') {
    failures += 1;
    console.error(`\n❌ [QG-1 FAIL] ${name} (exit ${exitCode}, ${durationMs}ms)`);
    if (output) {
      const tail = output.slice(-2000);
      console.error(tail);
    }
  } else {
    console.log(`✅ [QG-1 PASS] ${name} (${durationMs}ms)`);
  }
}

// ── QG-1 Checks ──────────────────────────────────────────────────────────

fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

run(
  'Biome parse guard (staged)',
  'node',
  ['tools/scripts/biome-parse-guard.cjs', '--staged'],
  true,
  60
);
run('lint-staged', 'pnpm', ['lint-staged', '--quiet'], true, 120);
run('Pre-commit guards', 'node', ['tools/scripts/pre-commit-guards.cjs'], true, 30);
run('Skills pre-commit audit', 'node', ['tools/scripts/skills-pre-commit.mjs'], true, 30);
run('JSON validation', 'pnpm', ['validate:json'], true, 30);
run('Enforcement integrity', 'node', ['tools/scripts/check-enforcement-integrity.cjs'], true, 30);
run(
  'Agentic engineer staged gate',
  'node',
  ['tools/agentic-engineer/bin/agentic-engineer.cjs', 'gate', '--staged'],
  true,
  60
);
run('Turbo affected lint', 'pnpm', ['turbo:affected:lint'], true, 180);
run(
  'Code complexity (staged)',
  'node',
  ['tools/scripts/quality-gate-complexity.cjs', '--staged'],
  true,
  120
);
run(
  'Observability instrumentation (staged)',
  'node',
  ['tools/scripts/quality-gate-observability.cjs', '--staged'],
  true,
  120
);

// Secret scan on staged files
// The gate definition and this scanner both embed the secret-pattern regex, so they
// always self-match and must be excluded from the content scan.
const SECRET_SCAN_EXEMPT = new Set([
  '.pre-commit-config.yaml',
  path.relative(ROOT, __filename).split(path.sep).join('/'),
]);
const staged = execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACM'], {
  cwd: ROOT,
  encoding: 'utf8',
})
  .trim()
  .split('\n')
  .filter(Boolean)
  .filter((file) => !SECRET_SCAN_EXEMPT.has(file));

if (staged.length > 0) {
  const secretPatterns = [
    'sk_live',
    'sk_test',
    'sk_prod',
    'AKIA[0-9A-Z]{16}',
    'ghp_[A-Za-z0-9]{36}',
    'eyJ[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+',
  ];
  const grepArgs = ['-rn', '-iE', secretPatterns.join('|'), '--', ...staged];
  const res = spawnSync('grep', grepArgs, { cwd: ROOT, encoding: 'utf8' });
  // grep exit 1 = no matches (good), exit 0 = matches found (bad)
  const secretStatus = res.status === 0 ? 'FAILED' : 'PASSED';
  const secretOutput = res.stdout || '';
  results.push({
    name: 'Secret scan (staged files)',
    command: 'grep -rn -iE <secret-patterns> -- <staged files>',
    mandatory: true,
    status: secretStatus,
    exitCode: res.status === 1 ? 0 : res.status,
    durationMs: 0,
    output: secretOutput,
  });
  if (secretStatus === 'FAILED') {
    failures += 1;
    console.error('\n❌ [QG-1 FAIL] Secret scan (staged files) — production secrets detected');
    console.error(secretOutput.slice(-2000));
  } else {
    console.log('✅ [QG-1 PASS] Secret scan (staged files) — no secrets detected');
  }
} else {
  console.log('✅ [QG-1 PASS] Secret scan (staged files) — no staged files');
}

// ── Summary ──────────────────────────────────────────────────────────────

const passed = results.filter((r) => r.status === 'PASSED').length;
const total = results.length;

const evidence = {
  gate: 'QG-1',
  name: 'Pre-Commit Quality Gate',
  stage: 'pre-commit',
  enforcedAt: 'git commit (.husky/pre-commit)',
  runId: `qg1_${new Date().toISOString().replace(/[:.-]/g, '')}`,
  startedAt: new Date().toISOString(),
  overallStatus: failures === 0 ? 'PASSED' : 'FAILED',
  totalChecks: total,
  passedChecks: passed,
  failedChecks: failures,
  results,
};
fs.writeFileSync(EVIDENCE_PATH, JSON.stringify(evidence, null, 2) + '\n', 'utf8');

console.log(`\n========================================================`);
console.log(`🔍 [QG-1 PRE-COMMIT] ${passed}/${total} checks passed`);
console.log(`📋 Overall: ${evidence.overallStatus}`);
console.log(`📄 Evidence: ${EVIDENCE_PATH}`);
console.log(`========================================================\n`);

process.exit(failures === 0 ? 0 : 1);
