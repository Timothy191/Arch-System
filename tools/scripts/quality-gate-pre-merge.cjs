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
 * @file tools/scripts/quality-gate-pre-merge.cjs
 * @description QG-3 Pre-Merge / PR Quality Gate.
 *
 * Enforced at pull request via .github/workflows/quality-intelligence.yml.
 * Runs full monorepo verification (changed/PR mode): policy, contract drift,
 * compliance, security, database, UI, performance, dependency, pre-commit
 * framework, uv Python environment, and coverage ratchet.
 * Exit non-zero blocks the merge.
 *
 * See docs/quality-intelligence/quality-gate-specification.md for gate QG-3.
 */

'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const EVIDENCE_DIR = path.join(ROOT, '.ci-local');
const EVIDENCE_PATH = path.join(EVIDENCE_DIR, 'qg3-pre-merge-evidence.json');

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
    console.error(`\n❌ [QG-3 FAIL] ${name} (exit ${exitCode}, ${durationMs}ms)`);
    if (output) {
      const tail = output.slice(-2000);
      console.error(tail);
    }
  } else {
    console.log(`✅ [QG-3 PASS] ${name} (${durationMs}ms)`);
  }
}

fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

// ── QG-3 Checks ──────────────────────────────────────────────────────────

run(
  'Quality orchestrator (PR mode)',
  'pnpm',
  ['quality:changed', '--', '--base', 'main'],
  true,
  900
);
run('Policy check (layering & boundaries)', 'pnpm', ['policy:check'], true, 60);
run('Contract drift audit', 'pnpm', ['audit:drift'], true, 120);
run('Static invariant compliance audit', 'pnpm', ['audit:compliance'], true, 300);
run('Supply chain & secret hygiene audit', 'pnpm', ['audit:supply-chain'], true, 120);
run('RBAC & auth matrix audit', 'pnpm', ['audit:auth-matrix'], true, 120);
run('Migration lint (Squawk + RLS)', 'pnpm', ['lint:migrations'], true, 60);
run('Database RLS & rollback tests', 'pnpm', ['--filter', '@repo/database', 'test'], true, 300);
run('CSS bundle size budget', 'pnpm', ['lint:css-perf'], true, 60);
run('Tailwind utility budget audit', 'pnpm', ['audit:tailwind'], true, 60);
run('Light-mode design token audit', 'pnpm', ['audit:tokens'], true, 60);
run('Next image accessibility audit', 'pnpm', ['audit:images'], true, 60);
run('SSR-safe React hooks audit', 'pnpm', ['audit:hooks'], true, 60);
run('Circular dependency check', 'pnpm', ['cycles'], true, 60);
run('Dependency sync lint', 'pnpm', ['deps:lint'], true, 60);
run('Dead code & unused exports (knip)', 'pnpm', ['knip'], true, 120);
run('E2E journey coverage audit', 'node', ['tools/audits/audit-e2e-journeys.cjs'], true, 120);
run('Coverage ratchet (enforced)', 'node', ['tools/scripts/coverage-ratchet.cjs'], true, 30);

// pre-commit framework validation
run(
  'pre-commit framework config validation',
  'pre-commit',
  ['run', '--all-files', '--show-diff-on-failure'],
  true,
  300
);

// uv Python environment validation
run('uv Python environment validation', 'uv', ['--version'], true, 60);
run('uv sync check', 'uv', ['sync', '--check'], true, 60);
run(
  'PR impact & blast radius analysis',
  'node',
  ['tools/scripts/quality-gate-pr-impact.cjs', '--base', 'main'],
  true,
  300
);

// repomix (informational)
const repomixRes = spawnSync('repomix', ['--validate'], { cwd: ROOT, encoding: 'utf8' });
if (repomixRes.status === 0) {
  console.log('✅ [QG-3 INFO] repomix AI context bundle validated');
} else {
  console.log('ℹ️ [QG-3 INFO] repomix not available or validation skipped');
}

// uipro (informational)
const uiproRes = spawnSync('uipro', ['--check'], { cwd: ROOT, encoding: 'utf8' });
if (uiproRes.status === 0) {
  console.log('✅ [QG-3 INFO] uipro UI review check passed');
} else {
  console.log('ℹ️ [QG-3 INFO] uipro not available or check skipped');
}

// ── Summary ──────────────────────────────────────────────────────────────

const passed = results.filter((r) => r.status === 'PASSED').length;
const total = results.length;

const evidence = {
  gate: 'QG-3',
  name: 'Pre-Merge / PR Quality Gate',
  stage: 'pre-merge',
  enforcedAt: 'pull request (.github/workflows/quality-intelligence.yml)',
  runId: `qg3_${new Date().toISOString().replace(/[:.-]/g, '')}`,
  startedAt: new Date().toISOString(),
  overallStatus: failures === 0 ? 'PASSED' : 'FAILED',
  totalChecks: total,
  passedChecks: passed,
  failedChecks: failures,
  results,
};
fs.writeFileSync(EVIDENCE_PATH, JSON.stringify(evidence, null, 2) + '\n', 'utf8');

console.log(`\n========================================================`);
console.log(`🔍 [QG-3 PRE-MERGE] ${passed}/${total} checks passed`);
console.log(`📋 Overall: ${evidence.overallStatus}`);
console.log(`📄 Evidence: ${EVIDENCE_PATH}`);
console.log(`========================================================\n`);

process.exit(failures === 0 ? 0 : 1);
