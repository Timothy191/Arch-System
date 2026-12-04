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
 * @file tools/scripts/quality-gate-pre-deploy.cjs
 * @description QG-4 Pre-Deploy Quality Gate.
 *
 * Enforced at deployment via tools/scripts/vercel-deploy.sh.
 * Runs production readiness checks: Vercel preflight, portal build,
 * quality orchestrator (release mode), release certification, live E2E,
 * performance budgets, bundle size, observability, agent governance,
 * AI hallucination controls, code-intelligence integrity, production smoke,
 * and dust artifact size budget.
 * Exit non-zero blocks the deploy.
 *
 * See docs/quality-intelligence/quality-gate-specification.md for gate QG-4.
 */

'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const EVIDENCE_DIR = path.join(ROOT, '.ci-local');
const EVIDENCE_PATH = path.join(EVIDENCE_DIR, 'qg4-pre-deploy-evidence.json');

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
    console.error(`\n❌ [QG-4 FAIL] ${name} (exit ${exitCode}, ${durationMs}ms)`);
    if (output) {
      const tail = output.slice(-2000);
      console.error(tail);
    }
  } else {
    console.log(`✅ [QG-4 PASS] ${name} (${durationMs}ms)`);
  }
}

fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

// ── QG-4 Checks ──────────────────────────────────────────────────────────

run(
  'Vercel preflight (production, 6 tiers)',
  'node',
  ['tools/scripts/vercel-preflight.cjs', '--env=production'],
  true,
  120
);
run('Portal production build', 'pnpm', ['--filter', 'portal', 'build'], true, 600);
run(
  'Quality orchestrator (release mode)',
  'pnpm',
  ['quality:run', '--', '--mode', 'release', '--base', 'main'],
  true,
  900
);
run('Release certification (10 mandatory requirements)', 'pnpm', ['quality:release'], true, 60);

// Live E2E (requires RUN_LIVE_E2E=1 + portal running)
const liveE2E = process.env.RUN_LIVE_E2E === '1';
if (liveE2E) {
  run('Live browser Playwright E2E suite', 'pnpm', ['test:e2e'], true, 900);
} else {
  console.log('ℹ️ [QG-4 SKIP] Live E2E suite — set RUN_LIVE_E2E=1 and start portal to enable');
  results.push({
    name: 'Live browser Playwright E2E suite',
    command: 'RUN_LIVE_E2E=1 pnpm test:e2e',
    mandatory: true,
    status: 'UNAVAILABLE',
    exitCode: null,
    durationMs: 0,
    output: 'Skipped: RUN_LIVE_E2E not set or portal not running',
  });
}

run(
  'Performance & bundle budgets audit',
  'node',
  ['tools/audits/audit-performance-budgets.cjs'],
  true,
  120
);
run('Bundle size check', 'pnpm', ['bundlesize'], true, 120);
run(
  'Observability & resilience audit',
  'node',
  ['tools/audits/audit-observability-resilience.cjs'],
  true,
  300
);
run('Agent skill & governance integrity', 'bash', ['tools/audits/skill-spector.sh'], true, 120);
run(
  'AI output quality & hallucination controls',
  'node',
  ['tools/audits/audit-ai-hallucination.cjs'],
  true,
  120
);
run(
  'Post-deploy verification',
  'node',
  ['tools/scripts/quality-gate-post-deploy.cjs', '--url', 'https://arch-system.vercel.app'],
  true,
  300
);

run(
  'Code-Intelligence Substrate Integrity',
  'node',
  ['tools/audits/audit-code-intelligence-drift.cjs'],
  true,
  120
);

// Production smoke test
const smokeRes = spawnSync(
  'curl',
  ['-sf', '-o', '/dev/null', '-w', '%{http_code}', 'https://arch-system.vercel.app/login'],
  {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 30000,
  }
);
const smokeCode = (smokeRes.stdout || '').trim();
if (smokeCode === '200') {
  console.log('✅ [QG-4 PASS] Production smoke test — HTTP 200 on /login');
  results.push({
    name: 'Production smoke test',
    command: 'curl -sf https://arch-system.vercel.app/login',
    mandatory: true,
    status: 'PASSED',
    exitCode: 0,
    durationMs: 0,
    output: `HTTP ${smokeCode}`,
  });
} else {
  failures += 1;
  console.error(
    `\n❌ [QG-4 FAIL] Production smoke test — HTTP ${smokeCode || 'unreachable'} on /login`
  );
  results.push({
    name: 'Production smoke test',
    command: 'curl -sf https://arch-system.vercel.app/login',
    mandatory: true,
    status: 'FAILED',
    exitCode: smokeCode ? 1 : -1,
    durationMs: 0,
    output: `HTTP ${smokeCode || 'unreachable'}`,
  });
}

// Dust artifact size budget
const dustRes = spawnSync('dust', ['-b', '-n', '10', 'apps/portal/.next'], {
  cwd: ROOT,
  encoding: 'utf8',
});
if (dustRes.status === 0) {
  const output = dustRes.stdout || '';
  console.log('ℹ️ [QG-4 INFO] Dust artifact size budget:\n' + output.slice(0, 2000));
  // Check for directories exceeding 50MB
  const overBudget = output.split('\n').some((line) => {
    const match = line.match(/^(\d+)/);
    if (!match) return false;
    const bytes = parseInt(match[1], 10);
    return bytes > 50 * 1024 * 1024;
  });
  if (overBudget) {
    failures += 1;
    console.error('\n❌ [QG-4 FAIL] Dust artifact size budget — .next directory exceeds 50MB');
  } else {
    console.log('✅ [QG-4 PASS] Dust artifact size budget — within 50MB');
  }
} else {
  console.log('ℹ️ [QG-4 INFO] Dust not available for .next — skipping artifact size budget');
}

// ── Summary ──────────────────────────────────────────────────────────────

const passed = results.filter((r) => r.status === 'PASSED').length;
const total = results.length;

const evidence = {
  gate: 'QG-4',
  name: 'Pre-Deploy Quality Gate',
  stage: 'pre-deploy',
  enforcedAt: 'deployment (tools/scripts/vercel-deploy.sh)',
  runId: `qg4_${new Date().toISOString().replace(/[:.-]/g, '')}`,
  startedAt: new Date().toISOString(),
  overallStatus: failures === 0 ? 'PASSED' : 'FAILED',
  totalChecks: total,
  passedChecks: passed,
  failedChecks: failures,
  results,
};
fs.writeFileSync(EVIDENCE_PATH, JSON.stringify(evidence, null, 2) + '\n', 'utf8');

console.log(`\n========================================================`);
console.log(`🔍 [QG-4 PRE-DEPLOY] ${passed}/${total} checks passed`);
console.log(`📋 Overall: ${evidence.overallStatus}`);
console.log(`📄 Evidence: ${EVIDENCE_PATH}`);
console.log(`========================================================\n`);

process.exit(failures === 0 ? 0 : 1);
