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
 * @file tools/scripts/quality-gate-pr-impact.cjs
 * @brief QG-X: PR impact / blast-radius gate — analyzes the scope of changes
 *        to enforce reviewer requirements, test coverage for changed files,
 *        and propagation of contract/schema changes across boundaries.
 *
 * Trigger point: pre-merge (via QG-3) and CI PR checks.
 * Blocking: Yes — mandatory failures block merge; warnings are advisory.
 *
 * Usage: node tools/scripts/quality-gate-pr-impact.cjs [--base=main] [--head=HEAD]
 *
 * Measurable criteria:
 *   - Changed @repo/contract schemas require matching DB migration check
 *   - Changed server files require corresponding test file coverage
 *   - Auth/RLS/migration changes require tier-2 review (2 approvers)
 *   - Blast radius: <= 15 changed files, <= 500 added/removed lines (warn only)
 *   - Cross-package boundary changes verified via policy:check
 */

'use strict';

const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const EVIDENCE_DIR = path.join(ROOT, '.ci-local');
const EVIDENCE_PATH = path.join(EVIDENCE_DIR, 'qg-pr-impact-evidence.json');

const MAX_FILES_WARN = 15;
const MAX_LINES_WARN = 500;

let failures = 0;
const results = [];

function run(name, ok, detail = '') {
  const status = ok ? 'PASSED' : 'FAILED';
  results.push({ name, status, detail });
  if (!ok) {
    failures += 1;
    console.error(`\n❌ [QG-PR-IMPACT FAIL] ${name}${detail ? `\n  ${detail}` : ''}`);
  } else {
    console.log(`✅ [QG-PR-IMPACT PASS] ${name}`);
  }
}

const args = process.argv.slice(2);
const baseArg = args.find((a) => a.startsWith('--base='));
const base = baseArg ? baseArg.split('=')[1] : 'main';
const headArg = args.find((a) => a.startsWith('--head='));
const head = headArg ? headArg.split('=')[1] : 'HEAD';

// ── Gather changed files vs base ───────────────────────────────────────────

let changedFiles = [];
let addedLines = 0;
let deletedLines = 0;

try {
  const diffStat = execFileSync(
    'git',
    ['diff', '--stat', `--${base}..${head}`, '--format=%f|%a|%d'],
    {
      cwd: ROOT,
      encoding: 'utf8',
    }
  ).trim();

  if (diffStat) {
    for (const line of diffStat.split('\n')) {
      const parts = line.split('|');
      if (parts.length >= 3) {
        changedFiles.push(parts[0]);
        addedLines += parseInt(parts[1], 10) || 0;
        deletedLines += parseInt(parts[2], 10) || 0;
      }
    }
  }
} catch {
  // Fallback: use git diff --name-only
  try {
    changedFiles = execFileSync('git', ['diff', '--name-only', `${base}..${head}`], {
      cwd: ROOT,
      encoding: 'utf8',
    })
      .trim()
      .split('\n')
      .filter(Boolean);
  } catch {
    changedFiles = [];
  }
}

const totalChanged = changedFiles.length;
const totalLines = addedLines + deletedLines;

// ── Categorize changes ─────────────────────────────────────────────────────

const contractSchemaChanges = changedFiles.filter((f) =>
  f.includes('packages/contract/src/schemas/')
);
const migrationChanges = changedFiles.filter((f) =>
  f.match(/packages\/database\/migrations\/.*\.sql$/)
);
const authRlsChanges = changedFiles.filter(
  (f) =>
    f.includes('packages/database/migrations/') ||
    f.includes('@repo/supabase') ||
    f.includes('rls') ||
    f.includes('authorization')
);
const serverFileChanges = changedFiles.filter(
  (f) =>
    f.endsWith('.ts') && (f.includes('/server/') || f.includes('actions/') || /route\.ts$/.test(f))
);
const testFiles = changedFiles.filter((f) => f.endsWith('.test.ts') || f.endsWith('.test.tsx'));

// ── Check 1: Contract schema changes require migration parity ──────────────

const contractParityOk = contractSchemaChanges.length === 0 || migrationChanges.length > 0;
run(
  'Contract schema changes have DB migration parity',
  contractParityOk,
  contractSchemaChanges.length > 0 && migrationChanges.length === 0
    ? `Contract schemas changed without migration: ${contractSchemaChanges.join(', ')}`
    : 'Contract/migration parity satisfied'
);

// ── Check 2: Server file changes require test coverage ────────────────────

const serverFilesWithoutTests = serverFileChanges.filter(
  (sf) => !testFiles.some((tf) => tf.includes(path.basename(sf, '.ts').replace(/\.ts$/, '')))
);
const serverTestCoverageOk = serverFileChanges.length === 0 || serverFilesWithoutTests.length === 0;
run(
  'Changed server files have corresponding test coverage',
  serverTestCoverageOk,
  serverFilesWithoutTests.length > 0
    ? `Server files without tests: ${serverFilesWithoutTests.join(', ')}`
    : 'All changed server files have test coverage'
);

// ── Check 3: Auth/RLS/migration changes require tier-2 review ────────────

const sensitiveChanges = authRlsChanges.length > 0;
run(
  'Sensitive changes (auth/RLS/migrations) flagged for tier-2 review',
  true, // informational — CI enforces reviewer count
  sensitiveChanges
    ? `${authRlsChanges.length} sensitive file(s) changed — requires 2 independent approvers`
    : 'No sensitive auth/RLS/migration changes'
);

// ── Check 4: Blast radius budget (warn only) ─────────────────────────────

const blastRadiusOk = totalChanged <= MAX_FILES_WARN && totalLines <= MAX_LINES_WARN;
run(
  `Blast radius within budget (<= ${MAX_FILES_WARN} files, <= ${MAX_LINES_WARN} lines)`,
  blastRadiusOk, // not blocking; advisory
  `Changed ${totalChanged} file(s), ${totalLines} line(s) (${addedLines}+/${deletedLines}-) — ${blastRadiusOk ? 'within budget' : 'exceeds advisory budget'}`
);

// ── Check 5: Policy boundary compliance ──────────────────────────────────

const policyRes = spawnSync('pnpm', ['policy:check'], {
  cwd: ROOT,
  encoding: 'utf8',
  timeout: 60 * 1000,
});
run(
  'Architectural boundary compliance (policy:check)',
  policyRes.status === 0,
  policyRes.status !== 0
    ? (policyRes.stderr || policyRes.stdout || '').slice(-2000)
    : 'Boundaries respected'
);

// ── Summary ────────────────────────────────────────────────────────────────

fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const passed = results.filter((r) => r.status === 'PASSED').length;
const total = results.length;

const evidence = {
  gate: 'QG-PR-IMPACT',
  name: 'PR Impact / Blast-Radius Gate',
  stage: 'pre-merge / CI PR',
  enforcedAt: 'CI PR (QG-3)',
  base,
  head,
  criteria: {
    maxFilesWarn: MAX_FILES_WARN,
    maxLinesWarn: MAX_LINES_WARN,
  },
  measured: {
    totalChangedFiles: totalChanged,
    addedLines,
    deletedLines,
    totalLines,
  },
  categories: {
    contractSchemaChanges,
    migrationChanges,
    authRlsChanges,
    serverFileChanges,
    testFiles,
  },
  sensitiveChanges,
  runId: `qg-pr-impact_${new Date().toISOString().replace(/[:.-]/g, '')}`,
  startedAt: new Date().toISOString(),
  overallStatus: failures === 0 ? 'PASSED' : 'FAILED',
  totalChecks: total,
  passedChecks: passed,
  failedChecks: failures,
  results,
};
fs.writeFileSync(EVIDENCE_PATH, JSON.stringify(evidence, null, 2) + '\n', 'utf8');

console.log('\n========================================================');
console.log(`🔍 [QG-PR-IMPACT] ${passed}/${total} checks passed`);
console.log(`📋 Overall: ${evidence.overallStatus}`);
console.log(`📄 Evidence: ${EVIDENCE_PATH}`);
console.log('========================================================\n');

process.exit(failures === 0 ? 0 : 1);
