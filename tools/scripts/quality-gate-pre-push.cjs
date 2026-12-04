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
 * @file tools/scripts/quality-gate-pre-push.cjs
 * @description QG-2 Pre-Push Quality Gate.
 *
 * Enforced at `git push` via .husky/pre-push. Verifies affected packages
 * build, type-check, and test before sharing. Runs the 29-gate agent
 * verification suite, coverage ratchet, and dust size budget.
 * Exit non-zero blocks the push.
 *
 * See docs/quality-intelligence/quality-gate-specification.md for gate QG-2.
 */

'use strict';

const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const EVIDENCE_DIR = path.join(ROOT, '.ci-local');
const EVIDENCE_PATH = path.join(EVIDENCE_DIR, 'qg2-pre-push-evidence.json');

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
    console.error(`\n❌ [QG-2 FAIL] ${name} (exit ${exitCode}, ${durationMs}ms)`);
    if (output) {
      const tail = output.slice(-2000);
      console.error(tail);
    }
  } else {
    console.log(`✅ [QG-2 PASS] ${name} (${durationMs}ms)`);
  }
}

fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

// Fast-path: skip if valid evidence cache < 15 min and clean tree
let fastPathSkipped = false;
const evidencePath = path.join(ROOT, '.ci-local', 'agent-verify-evidence.json');
try {
  const headTree = execFileSync('git', ['rev-parse', 'HEAD^{tree}'], {
    cwd: ROOT,
    encoding: 'utf8',
  }).trim();
  const clean =
    execFileSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).trim() === '';
  const ev = JSON.parse(fs.readFileSync(evidencePath, 'utf8'));
  const ageMs = Date.now() - new Date(ev.completedAt || 0).getTime();
  if (
    headTree &&
    ev.gitTreeHash === headTree &&
    ev.passedGates === ev.totalGates &&
    ev.failedGates === 0 &&
    ageMs >= 0 &&
    ageMs <= 900000 &&
    clean
  ) {
    console.log(
      `⚡ [QG-2 FAST-PATH] Verified ${ev.passedGates}/${ev.totalGates} gate evidence (${Math.round(ageMs / 1000)}s old, runId=${ev.runId}) — skipping redundant second run.`
    );
    fastPathSkipped = true;
  }
} catch {
  // No valid cache — proceed with full run
}

if (!fastPathSkipped) {
  run('Turbo affected type-check', 'pnpm', ['turbo:affected:type-check'], true, 300);
  run(
    'Biome parse guard (pre-push)',
    'node',
    ['tools/scripts/biome-parse-guard.cjs', '--pre-push'],
    true,
    60
  );
  run('29-gate agent verification suite', 'bash', ['tools/scripts/agent-verify.sh'], true, 900);
  run(
    'Build performance & bundle budgets',
    'node',
    ['tools/scripts/quality-gate-build-perf.cjs', '--env=production'],
    true,
    900
  );

  // Coverage ratchet (warn only in QG-2)
  const covRes = spawnSync('node', ['tools/scripts/coverage-ratchet.cjs'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  if (covRes.status !== 0) {
    console.warn(
      `\n⚠️ [QG-2 WARN] Coverage ratchet reported regression (warn only, enforced in QG-3)`
    );
    console.warn((covRes.stdout || '').slice(-2000));
  } else {
    console.log('✅ [QG-2 PASS] Coverage ratchet — no regression');
  }

  // Dust size budget (informational)
  const dustRes = spawnSync('dust', ['-b', '-n', '20', '.'], { cwd: ROOT, encoding: 'utf8' });
  if (dustRes.status === 0) {
    console.log('ℹ️ [QG-2 INFO] Dust size budget:\n' + (dustRes.stdout || '').slice(0, 2000));
  } else {
    console.log('ℹ️ [QG-2 INFO] Dust not available — skipping size budget');
  }
}

// ── Summary ──────────────────────────────────────────────────────────────

const passed = results.filter((r) => r.status === 'PASSED').length;
const total = results.length;

const evidence = {
  gate: 'QG-2',
  name: 'Pre-Push Quality Gate',
  stage: 'pre-push',
  enforcedAt: 'git push (.husky/pre-push)',
  fastPathSkipped,
  runId: `qg2_${new Date().toISOString().replace(/[:.-]/g, '')}`,
  startedAt: new Date().toISOString(),
  overallStatus: failures === 0 ? 'PASSED' : 'FAILED',
  totalChecks: total,
  passedChecks: passed,
  failedChecks: failures,
  results,
};
fs.writeFileSync(EVIDENCE_PATH, JSON.stringify(evidence, null, 2) + '\n', 'utf8');

console.log(`\n========================================================`);
console.log(`🔍 [QG-2 PRE-PUSH] ${passed}/${total} checks passed`);
console.log(`📋 Overall: ${evidence.overallStatus}`);
console.log(`📄 Evidence: ${EVIDENCE_PATH}`);
console.log(`========================================================\n`);

process.exit(failures === 0 ? 0 : 1);
