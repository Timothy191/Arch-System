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
 * @file tools/scripts/quality-gate-build-perf.cjs
 * @brief QG-X: Build performance gate — enforces build time budgets, bundle
 *        size budgets, and Turbopack compatibility on portal builds.
 *
 * Trigger point: pre-push (via QG-2) and pre-deploy (via QG-4).
 * Blocking: Yes — any budget overrun fails the gate.
 *
 * Usage: node tools/scripts/quality-gate-build-perf.cjs [--env=production|preview]
 *
 * Measurable criteria:
 *   - Portal production build completes within 600 seconds
 *   - Total JS bundle size <= 2,048 KB (2 MB) for app chunks
 *   - Total CSS bundle size <= 115 KB (enforced by pnpm lint:css-perf)
 *   - Turbopack compatibility check passes (audit:turbopack)
 *   - Zero build errors/warnings that violate performance budgets
 */

'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const EVIDENCE_DIR = path.join(ROOT, '.ci-local');
const EVIDENCE_PATH = path.join(EVIDENCE_DIR, 'qg-build-perf-evidence.json');

const BUILD_TIMEOUT_MS = 600 * 1000;
const JS_BUDGET_KB = 2048;
const CSS_BUDGET_KB = 115;

let failures = 0;
const results = [];

function run(name, ok, detail = '') {
  const status = ok ? 'PASSED' : 'FAILED';
  results.push({ name, status, detail });
  if (!ok) {
    failures += 1;
    console.error(`\n❌ [QG-BUILD-PERF FAIL] ${name}${detail ? `\n  ${detail}` : ''}`);
  } else {
    console.log(`✅ [QG-BUILD-PERF PASS] ${name}`);
  }
}

const args = process.argv.slice(2);
const envArg = args.find((a) => a.startsWith('--env='));
const env = envArg ? envArg.split('=')[1] : 'production';

// ── Check 1: Turbopack compatibility ───────────────────────────────────────

const turbopackRes = spawnSync('pnpm', ['audit:turbopack'], {
  cwd: ROOT,
  encoding: 'utf8',
  timeout: 120 * 1000,
});
run(
  'Turbopack compatibility',
  turbopackRes.status === 0,
  turbopackRes.status !== 0
    ? (turbopackRes.stderr || turbopackRes.stdout || '').slice(-2000)
    : 'Passed'
);

// ── Check 2: CSS performance budget (115 KB) ─────────────────────────────

const cssRes = spawnSync('pnpm', ['lint:css-perf'], {
  cwd: ROOT,
  encoding: 'utf8',
  timeout: 60 * 1000,
});
run(
  `CSS bundle size <= ${CSS_BUDGET_KB} KB`,
  cssRes.status === 0,
  cssRes.status !== 0 ? (cssRes.stderr || cssRes.stdout || '').slice(-2000) : 'Within budget'
);

// ── Check 3: Portal build time budget ─────────────────────────────────────

const buildStart = Date.now();
const buildRes = spawnSync('pnpm', ['--filter', 'portal', 'build'], {
  cwd: ROOT,
  encoding: 'utf8',
  timeout: BUILD_TIMEOUT_MS,
  maxBuffer: 64 * 1024 * 1024,
});
const buildDurationMs = Date.now() - buildStart;
const buildDurationSec = (buildDurationMs / 1000).toFixed(1);

run(
  `Portal build completes within ${BUILD_TIMEOUT_MS / 1000}s`,
  buildRes.status === 0,
  buildRes.status !== 0
    ? `Build failed after ${buildDurationSec}s: ${(buildRes.stderr || buildRes.stdout || '').slice(-2000)}`
    : `Completed in ${buildDurationSec}s`
);

// ── Check 4: JS bundle size budget ───────────────────────────────────────

let totalJsKB = 0;
const appChunksDir = path.join(ROOT, 'apps/portal/.next/static/chunks/app');
if (fs.existsSync(appChunksDir)) {
  const jsFiles = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.js')) jsFiles.push(full);
    }
  };
  walk(appChunksDir);
  for (const f of jsFiles) {
    totalJsKB += fs.statSync(f).size / 1024;
  }
}

const jsBudgetOk = totalJsKB <= JS_BUDGET_KB;
run(
  `App JS bundle size <= ${JS_BUDGET_KB} KB (current: ${totalJsKB.toFixed(1)} KB)`,
  jsBudgetOk,
  !jsBudgetOk
    ? `Total app JS: ${totalJsKB.toFixed(1)} KB exceeds ${JS_BUDGET_KB} KB budget`
    : 'Within budget'
);

// ── Summary ────────────────────────────────────────────────────────────────

fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const passed = results.filter((r) => r.status === 'PASSED').length;
const total = results.length;

const evidence = {
  gate: 'QG-BUILD-PERF',
  name: 'Build Performance Gate',
  stage: 'pre-push / pre-deploy',
  enforcedAt: 'git push (QG-2) / deployment (QG-4)',
  env,
  criteria: {
    buildTimeoutMs: BUILD_TIMEOUT_MS,
    jsBudgetKb: JS_BUDGET_KB,
    cssBudgetKb: CSS_BUDGET_KB,
  },
  measured: {
    buildDurationMs,
    buildDurationSec,
    totalJsKb: totalJsKB,
    cssBudgetKb: CSS_BUDGET_KB,
  },
  runId: `qg-build-perf_${new Date().toISOString().replace(/[:.-]/g, '')}`,
  startedAt: new Date().toISOString(),
  overallStatus: failures === 0 ? 'PASSED' : 'FAILED',
  totalChecks: total,
  passedChecks: passed,
  failedChecks: failures,
  results,
};
fs.writeFileSync(EVIDENCE_PATH, JSON.stringify(evidence, null, 2) + '\n', 'utf8');

console.log('\n========================================================');
console.log(`🔍 [QG-BUILD-PERF] ${passed}/${total} checks passed`);
console.log(`📋 Overall: ${evidence.overallStatus}`);
console.log(`📄 Evidence: ${EVIDENCE_PATH}`);
console.log('========================================================\n');

process.exit(failures === 0 ? 0 : 1);
