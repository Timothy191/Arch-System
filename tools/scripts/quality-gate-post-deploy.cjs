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
 * @file tools/scripts/quality-gate-post-deploy.cjs
 * @brief QG-X: Post-deploy verification gate — confirms production health
 *        after deployment: smoke tests, error rate, latency, and observability
 *        signal integrity.
 *
 * Trigger point: post-deploy (via QG-4 or CI deploy workflow).
 * Blocking: Yes — failed smoke / health checks fail the gate.
 *
 * Usage: node tools/scripts/quality-gate-post-deploy.cjs [--url=https://arch-system.vercel.app]
 *
 * Measurable criteria:
 *   - Production /login returns HTTP 200 within 30s
 *   - Production health endpoint returns HTTP 200
 *   - No 5xx errors in post-deploy smoke test responses
 *   - Observability signals (traces/logs) are being emitted
 */

'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const EVIDENCE_DIR = path.join(ROOT, '.ci-local');
const EVIDENCE_PATH = path.join(EVIDENCE_DIR, 'qg-post-deploy-evidence.json');

const SMOKE_TIMEOUT_MS = 30 * 1000;

let failures = 0;
const results = [];

function run(name, ok, detail = '') {
  const status = ok ? 'PASSED' : 'FAILED';
  results.push({ name, status, detail });
  if (!ok) {
    failures += 1;
    console.error(`\n❌ [QG-POST-DEPLOY FAIL] ${name}${detail ? `\n  ${detail}` : ''}`);
  } else {
    console.log(`✅ [QG-POST-DEPLOY PASS] ${name}`);
  }
}

const args = process.argv.slice(2);
const urlArg = args.find((a) => a.startsWith('--url='));
const baseUrl = urlArg ? urlArg.split('=')[1] : 'https://arch-system.vercel.app';

// ── Helper: HTTP status probe ──────────────────────────────────────────────

function probe(url) {
  const res = spawnSync(
    'curl',
    ['-sf', '-o', '/dev/null', '-w', '%{http_code}', '--max-time', '30', url],
    {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: SMOKE_TIMEOUT_MS,
    }
  );
  const code = (res.stdout || '').trim();
  return { status: res.status, code, output: res.stderr || res.stdout || '' };
}

// ── Check 1: Login page smoke test ─────────────────────────────────────────

const loginRes = probe(`${baseUrl}/login`);
const loginOk = loginRes.status === 0 && loginRes.code === '200';
run(
  'Production /login returns HTTP 200',
  loginOk,
  loginOk ? 'HTTP 200 on /login' : `HTTP ${loginRes.code || 'unreachable'} on /login`
);

// ── Check 2: Health endpoint ───────────────────────────────────────────────

const healthRes = probe(`${baseUrl}/api/health`);
const healthOk = healthRes.status === 0 && healthRes.code === '200';
run(
  'Production /api/health returns HTTP 200',
  healthOk,
  healthOk ? 'HTTP 200 on /api/health' : `HTTP ${healthRes.code || 'unreachable'} on /api/health`
);

// ── Check 3: No 5xx in smoke responses ─────────────────────────────────────

const no5xx =
  loginRes.code !== '' &&
  !loginRes.code.startsWith('5') &&
  healthRes.code !== '' &&
  !healthRes.code.startsWith('5');
run(
  'No 5xx errors in post-deploy smoke responses',
  no5xx,
  no5xx
    ? 'All smoke responses are non-5xx'
    : `Login: ${loginRes.code || 'n/a'}, Health: ${healthRes.code || 'n/a'}`
);

// ── Check 4: Observability signal integrity ────────────────────────────────

// Verify observability audit passes (traces, logs, Redis integration)
const obsRes = spawnSync('node', ['tools/audits/audit-observability-resilience.cjs'], {
  cwd: ROOT,
  encoding: 'utf8',
  timeout: 300 * 1000,
});
run(
  'Observability & resilience signals intact post-deploy',
  obsRes.status === 0,
  obsRes.status !== 0
    ? (obsRes.stderr || obsRes.stdout || '').slice(-2000)
    : 'Observability signals verified'
);

// ── Summary ────────────────────────────────────────────────────────────────

fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const passed = results.filter((r) => r.status === 'PASSED').length;
const total = results.length;

const evidence = {
  gate: 'QG-POST-DEPLOY',
  name: 'Post-Deploy Verification Gate',
  stage: 'post-deploy',
  enforcedAt: 'post-deployment (QG-4 / CI deploy workflow)',
  url: baseUrl,
  criteria: {
    loginHttp200: true,
    healthHttp200: true,
    no5xx: true,
    observabilitySignals: true,
  },
  measured: {
    loginHttpCode: loginRes.code,
    healthHttpCode: healthRes.code,
    loginReachable: loginRes.status === 0,
    healthReachable: healthRes.status === 0,
  },
  runId: `qg-post-deploy_${new Date().toISOString().replace(/[:.-]/g, '')}`,
  startedAt: new Date().toISOString(),
  overallStatus: failures === 0 ? 'PASSED' : 'FAILED',
  totalChecks: total,
  passedChecks: passed,
  failedChecks: failures,
  results,
};
fs.writeFileSync(EVIDENCE_PATH, JSON.stringify(evidence, null, 2) + '\n', 'utf8');

console.log('\n========================================================');
console.log(`🔍 [QG-POST-DEPLOY] ${passed}/${total} checks passed`);
console.log(`📋 Overall: ${evidence.overallStatus}`);
console.log(`📄 Evidence: ${EVIDENCE_PATH}`);
console.log('========================================================\n');

process.exit(failures === 0 ? 0 : 1);
