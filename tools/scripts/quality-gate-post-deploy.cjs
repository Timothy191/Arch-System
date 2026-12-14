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
 * @brief QG-POST-DEPLOY: Post-deploy verification gate — confirms live
 *        production health after deployment via retry-tolerant HTTP probes.
 *
 * Trigger point: post-deploy (via tools/scripts/vercel-deploy.sh or CI deploy workflow).
 * Blocking: Yes — failed smoke / health checks fail the gate (and trigger rollback in prod).
 *
 * Usage: node tools/scripts/quality-gate-post-deploy.cjs [--url=https://plantcorarch.app] [--expected-commit=<sha>]
 */

'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const EVIDENCE_DIR = path.join(ROOT, '.ci-local');
const EVIDENCE_PATH = path.join(EVIDENCE_DIR, 'qg-post-deploy-evidence.json');

const REQUEST_TIMEOUT_MS = 15000;
const MAX_LOGIN_LATENCY_MS = 10000;

let failures = 0;
const results = [];

function record(name, ok, detail = '', extra = {}) {
  const status = ok ? 'PASSED' : 'FAILED';
  results.push({ name, status, detail, ...extra });
  if (!ok) {
    failures += 1;
    console.error(`\n❌ [QG-POST-DEPLOY FAIL] ${name}${detail ? `\n  ${detail}` : ''}`);
  } else {
    console.log(`✅ [QG-POST-DEPLOY PASS] ${name}${detail ? ` (${detail})` : ''}`);
  }
}

function parseUrlArg(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--url=')) {
      return a.slice('--url='.length).replace(/\/+$/, '');
    }
    if (a === '--url' && argv[i + 1]) {
      return argv[i + 1].replace(/\/+$/, '');
    }
  }
  return (process.env.PRODUCTION_URL || 'https://plantcorarch.app').replace(/\/+$/, '');
}

function parseExpectedCommit(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--expected-commit=')) {
      const value = a.slice('--expected-commit='.length).trim();
      return value || null;
    }
    if (a === '--expected-commit' && argv[i + 1]) {
      return argv[i + 1].trim() || null;
    }
  }
  return null;
}

async function probeWithRetry(url, { attempts = 5, delayMs = 3000, expectJson = false } = {}) {
  let lastResult = {
    ok: false,
    status: 0,
    latencyMs: 0,
    json: null,
    serverTiming: null,
    error: '',
  };
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const start = Date.now();
    try {
      const res = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        headers: { 'cache-control': 'no-cache' },
      });
      const latencyMs = Date.now() - start;
      const serverTiming = res.headers.get('server-timing');
      let json = null;
      if (expectJson) {
        try {
          json = await res.json();
        } catch {
          json = null;
        }
      }
      lastResult = {
        ok: res.status === 200,
        status: res.status,
        latencyMs,
        json,
        serverTiming,
        error: '',
      };
      if (res.status === 200) {
        return lastResult;
      }
    } catch (err) {
      lastResult = {
        ok: false,
        status: 0,
        latencyMs: Date.now() - start,
        json: null,
        serverTiming: null,
        error: err.message || String(err),
      };
    }
    if (attempt < attempts) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  return lastResult;
}

async function main() {
  const argv = process.argv.slice(2);
  const baseUrl = parseUrlArg(argv);
  const expectedCommit = parseExpectedCommit(argv);
  let gitCommitSha = 'unknown';
  try {
    gitCommitSha = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: ROOT,
      encoding: 'utf8',
    }).trim();
  } catch {
    // ignore if not in git repo
  }

  const loginRes = await probeWithRetry(`${baseUrl}/login`);
  const loginOk = loginRes.status === 200 && loginRes.latencyMs <= MAX_LOGIN_LATENCY_MS;
  record(
    'Production /login returns HTTP 200 within latency budget',
    loginOk,
    loginOk
      ? `HTTP 200 in ${loginRes.latencyMs}ms`
      : `HTTP ${loginRes.status || 'unreachable'} in ${loginRes.latencyMs}ms${loginRes.error ? ` (${loginRes.error})` : ''}`,
    { httpStatus: loginRes.status, latencyMs: loginRes.latencyMs }
  );

  const liveRes = await probeWithRetry(`${baseUrl}/api/health/live`, { expectJson: true });
  const liveOk = liveRes.status === 200 && liveRes.json?.status !== 'unhealthy';
  record(
    'Production /api/health/live reports healthy',
    liveOk,
    liveOk
      ? `HTTP 200 status=${liveRes.json?.status} in ${liveRes.latencyMs}ms`
      : `HTTP ${liveRes.status || 'unreachable'} status=${liveRes.json?.status || 'n/a'}`,
    { httpStatus: liveRes.status, latencyMs: liveRes.latencyMs, bodyStatus: liveRes.json?.status }
  );

  const healthRes = await probeWithRetry(`${baseUrl}/api/health`, { expectJson: true });
  const healthStatus = healthRes.json?.status;
  const healthOk = healthRes.status === 200 && healthStatus !== 'unhealthy';
  record(
    'Production /api/health reports ready (non-unhealthy)',
    healthOk,
    healthOk
      ? `HTTP 200 status=${healthStatus || 'ok'} in ${healthRes.latencyMs}ms`
      : `HTTP ${healthRes.status || 'unreachable'} status=${healthStatus || 'n/a'}`,
    {
      httpStatus: healthRes.status,
      latencyMs: healthRes.latencyMs,
      bodyStatus: healthStatus,
      serverTiming: healthRes.serverTiming,
    }
  );

  const versionRes = await probeWithRetry(`${baseUrl}/api/version`, { expectJson: true });
  const liveVersion = versionRes.json;
  const liveCommitFull =
    typeof liveVersion?.commitFull === 'string' ? liveVersion.commitFull.toLowerCase() : '';
  const versionIdentityOk =
    versionRes.status === 200 &&
    liveVersion?.name === 'Arch-System Portal' &&
    typeof liveVersion?.commit === 'string' &&
    /^[0-9a-f]{7,40}$/i.test(liveVersion.commit) &&
    liveCommitFull.length === 40;
  record(
    'Live /api/version identifies Arch-System with a git commit stamp',
    versionIdentityOk,
    versionIdentityOk
      ? `name=${liveVersion.name} commit=${liveVersion.commitFull} in ${versionRes.latencyMs}ms`
      : `HTTP ${versionRes.status || 'unreachable'}; body=${JSON.stringify(liveVersion)?.slice(0, 120) ?? 'non-JSON'}`,
    { httpStatus: versionRes.status, latencyMs: versionRes.latencyMs, liveCommit: liveCommitFull }
  );

  if (expectedCommit) {
    const expected = expectedCommit.toLowerCase();
    const commitMatch =
      versionIdentityOk &&
      (liveCommitFull === expected ||
        liveCommitFull.startsWith(expected) ||
        expected.startsWith(liveCommitFull));
    record(
      'Live deployment commit matches the expected build commit',
      commitMatch,
      commitMatch
        ? `live=${liveCommitFull} expected=${expected}`
        : `live=${liveCommitFull || 'n/a'} expected=${expected}`,
      { expectedCommit: expected, liveCommit: liveCommitFull }
    );
  }

  const codes = [loginRes.status, liveRes.status, healthRes.status, versionRes.status];
  const no5xx = codes.every((c) => c > 0 && c < 500);
  record(
    'No 5xx or unreachable errors in post-deploy live probes',
    no5xx,
    no5xx ? `Statuses: ${codes.join(', ')}` : `Statuses: ${codes.join(', ')}`
  );

  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  const passed = results.filter((r) => r.status === 'PASSED').length;
  const total = results.length;

  const evidence = {
    gate: 'QG-POST-DEPLOY',
    name: 'Post-Deploy Verification Gate',
    stage: 'post-deploy',
    enforcedAt: 'post-deployment (tools/scripts/vercel-deploy.sh / CI deploy workflow)',
    url: baseUrl,
    gitCommitSha,
    expectedCommit: expectedCommit || null,
    liveCommit: liveCommitFull || null,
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
}

main().catch((err) => {
  console.error(`❌ [QG-POST-DEPLOY] Unexpected error: ${err.message || err}`);
  process.exit(1);
});
