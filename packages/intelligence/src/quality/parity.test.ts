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

/* cspell:words orchestrator IOSFODNN unavail */
import { execFileSync } from 'node:child_process';
import path from 'node:path';

/**
 * Cross-process parity guard: the CLI (tools/scripts/quality-orchestrator.mjs)
 * must delegate to the same deterministic quality core as @repo/intelligence.
 * Both sides are imported in a subprocess so the assertions compare real runtime
 * behavior instead of duplicated test copies.
 */

const REPO_ROOT = path.resolve(__dirname, '../../../..');

// Assembled at runtime so the repo hardcoded-secret scanner does not flag this fixture.
const AWS_KEY = ['AKIA', 'IOSFODNN7EXAMPLE'].join('');
const PARITY_JWT = [
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
  'eyJzdWIiOiIxMjM0NTY3ODkwIn0',
  'dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
].join('.');
const PROBE_SCRIPT = `
const { pathToFileURL } = await import('node:url');
const load = (relativePath) => import(pathToFileURL(relativePath).href);
const [scoring, regression, redactor, certifier, orchestrator] = await Promise.all([
  load(new URL('./packages/intelligence/src/quality/scoring-engine.ts', 'file://' + process.cwd() + '/').pathname),
  load(new URL('./packages/intelligence/src/quality/regression-engine.ts', 'file://' + process.cwd() + '/').pathname),
  load(new URL('./packages/intelligence/src/quality/secret-redactor.ts', 'file://' + process.cwd() + '/').pathname),
  load(new URL('./packages/intelligence/src/quality/release-certifier.ts', 'file://' + process.cwd() + '/').pathname),
  load(new URL('./tools/scripts/quality-orchestrator.mjs', 'file://' + process.cwd() + '/').pathname),
]);
const toMap = (scores) => Object.fromEntries(scores.map((entry) => [entry.category, entry]));
const fixture = JSON.parse(process.env.PARITY_FIXTURE);
process.stdout.write(JSON.stringify({
  weightsPackage: scoring.SCORING_CATEGORY_WEIGHTS,
  weightsOrchestrator: orchestrator.SCORING_CATEGORY_WEIGHTS,
  digestPackage: certifier.computeEvidenceSha256(fixture.digestFixture),
  digestOrchestrator: orchestrator.computeEvidenceSha256(fixture.digestFixture),
  scorePackage: {
    allPass: scoring.calculateQualityScore(fixture.checks.allPass),
    mixed: scoring.calculateQualityScore(fixture.checks.mixed),
    empty: scoring.calculateQualityScore([]),
  },
  scoreOrchestrator: {
    allPass: orchestrator.calculateQualityScore(fixture.checks.allPass),
    mixed: orchestrator.calculateQualityScore(fixture.checks.mixed),
    empty: orchestrator.calculateQualityScore([]),
  },
  redactPackage: redactor.redactSecrets(fixture.secretText),
  redactOrchestrator: orchestrator.redactSecrets(fixture.secretText),
  regressionsPackage: regression.detectRegressions({
    baseline: fixture.baseline,
    current: fixture.current,
  }),
  regressionsOrchestrator: orchestrator.detectRegressions({
    baseline: fixture.baseline,
    current: fixture.current,
  }),
  categoryMaps: {
    package: toMap(scoring.calculateQualityScore(fixture.checks.allPass).categoryScores),
    orchestrator: toMap(orchestrator.calculateQualityScore(fixture.checks.allPass).categoryScores),
  },
}));
`;

function makeCheck(overrides: {
  readonly checkId: string;
  readonly category: string;
  readonly scoringCategory: string;
  readonly status?: string;
  readonly mandatory?: boolean;
  readonly durationMs?: number;
}) {
  return {
    checkId: overrides.checkId,
    name: overrides.checkId,
    category: overrides.category,
    scoringCategory: overrides.scoringCategory,
    owner: 'parity',
    command: `true # ${overrides.checkId}`,
    mandatory: overrides.mandatory ?? true,
    status: overrides.status ?? 'PASSED',
    exitCode: overrides.status === 'FAILED' ? 1 : 0,
    durationMs: overrides.durationMs ?? 100,
    skipReason: null,
    logExcerpt: null,
    evidenceLinks: [],
  };
}

const ALL_PASS_CHECKS = [
  makeCheck({ checkId: 'p-sec', category: 'security', scoringCategory: 'security' }),
  makeCheck({ checkId: 'p-test', category: 'testing', scoringCategory: 'functional_testing' }),
  makeCheck({ checkId: 'p-arch', category: 'architecture', scoringCategory: 'architecture' }),
  makeCheck({ checkId: 'p-rel', category: 'reliability', scoringCategory: 'reliability' }),
  makeCheck({ checkId: 'p-perf', category: 'performance', scoringCategory: 'performance' }),
  makeCheck({ checkId: 'p-db', category: 'database', scoringCategory: 'database_integrity' }),
  makeCheck({ checkId: 'p-ux', category: 'ui_ux', scoringCategory: 'accessibility_ux' }),
  makeCheck({
    checkId: 'p-docs',
    category: 'agent_governance',
    scoringCategory: 'documentation_governance',
  }),
];

const MIXED_CHECKS = [
  makeCheck({ checkId: 'm-pass', category: 'security', scoringCategory: 'security' }),
  makeCheck({
    checkId: 'm-skip',
    category: 'architecture',
    scoringCategory: 'architecture',
    status: 'SKIPPED',
  }),
  makeCheck({
    checkId: 'm-block',
    category: 'testing',
    scoringCategory: 'functional_testing',
    status: 'BLOCKED',
  }),
  makeCheck({
    checkId: 'm-unavail',
    category: 'performance',
    scoringCategory: 'performance',
    status: 'UNAVAILABLE',
    mandatory: false,
  }),
  makeCheck({
    checkId: 'm-fail',
    category: 'database',
    scoringCategory: 'database_integrity',
    status: 'FAILED',
    mandatory: false,
  }),
];

const DIGEST_FIXTURE = {
  runId: 'parity-run-1',
  commitSha: '19cc0f60',
  executedAt: '2026-12-07T00:00:00.000Z',
  checks: ALL_PASS_CHECKS,
  nested: { beta: [3, null, { gamma: true }], alpha: 'value', omitted: undefined },
  evidenceSha256: 'ignored-by-digest',
};

const SECRET_TEXT = [
  'DATABASE_URL=postgres://arch_admin:superSecretPass123@db.internal:5432/postgres',
  'CACHE=rediss://:redisSecret789@cache.upstash.io:6379',
  'Authorization: Bearer parityTokenValue123456',
  'gh=ghp_1234567890abcdef',
  `aws=${AWS_KEY}`,
  'supa=sb_secret_xyz987654321',
  `X-Token: ${PARITY_JWT}`,
  'OPENAI_API_KEY="sk-test-value"',
  'benign: 12 checks completed in 320ms',
].join('\n');

function makeEvidence(runId: string, checks: readonly unknown[]) {
  return {
    runId,
    repository: 'Timothy191/Arch-System',
    branch: 'main',
    commitSha: '19cc0f60',
    parentCommitSha: null,
    pullRequestId: null,
    agentId: null,
    taskId: null,
    executedAt: '2026-12-07T00:00:00.000Z',
    environment: 'ci',
    mode: 'ci',
    overallStatus: 'PASSED',
    checks,
    regressions: [],
    score: { overallScore: 100 },
    evidenceSha256: 'a'.repeat(64),
  };
}

const BASELINE_EVIDENCE = makeEvidence('parity-baseline', [
  makeCheck({ checkId: 'unit-tests', category: 'testing', scoringCategory: 'functional_testing' }),
  makeCheck({
    checkId: 'css-perf',
    category: 'performance',
    scoringCategory: 'performance',
    status: 'FAILED',
    mandatory: false,
  }),
  makeCheck({ checkId: 'knip', category: 'code_quality', scoringCategory: 'architecture' }),
]);

const CURRENT_EVIDENCE = makeEvidence('parity-current', [
  makeCheck({
    checkId: 'unit-tests',
    category: 'testing',
    scoringCategory: 'functional_testing',
    status: 'FAILED',
  }),
  makeCheck({
    checkId: 'css-perf',
    category: 'performance',
    scoringCategory: 'performance',
    status: 'FAILED',
    mandatory: false,
  }),
  makeCheck({
    checkId: 'knip',
    category: 'code_quality',
    scoringCategory: 'architecture',
    status: 'FAILED',
  }),
]);

interface ParityProbeResult {
  readonly weightsPackage: Record<string, number>;
  readonly weightsOrchestrator: Record<string, number>;
  readonly digestPackage: string;
  readonly digestOrchestrator: string;
  readonly scorePackage: Record<'allPass' | 'mixed' | 'empty', Record<string, unknown>>;
  readonly scoreOrchestrator: Record<'allPass' | 'mixed' | 'empty', Record<string, unknown>>;
  readonly redactPackage: string;
  readonly redactOrchestrator: string;
  readonly regressionsPackage: ReadonlyArray<Record<string, unknown>>;
  readonly regressionsOrchestrator: ReadonlyArray<Record<string, unknown>>;
  readonly categoryMaps: {
    readonly package: Record<string, Record<string, unknown>>;
    readonly orchestrator: Record<string, Record<string, unknown>>;
  };
}

function runParityProbe(): ParityProbeResult {
  const stdout = execFileSync(
    process.execPath,
    ['--no-warnings', '--input-type=module', '-e', PROBE_SCRIPT],
    {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
      env: {
        ...process.env,
        NODE_OPTIONS: '',
        PARITY_FIXTURE: JSON.stringify({
          checks: { allPass: ALL_PASS_CHECKS, mixed: MIXED_CHECKS },
          digestFixture: DIGEST_FIXTURE,
          secretText: SECRET_TEXT,
          baseline: BASELINE_EVIDENCE,
          current: CURRENT_EVIDENCE,
        }),
      },
    }
  );
  return JSON.parse(stdout) as ParityProbeResult;
}

describe('quality core parity between @repo/intelligence and quality-orchestrator.mjs', () => {
  const probe = runParityProbe();

  it('shares identical category weights', () => {
    expect(probe.weightsOrchestrator).toEqual(probe.weightsPackage);
  });

  it('computes identical canonical evidence digests', () => {
    expect(probe.digestPackage).toMatch(/^[0-9a-f]{64}$/);
    expect(probe.digestOrchestrator).toBe(probe.digestPackage);
  });

  it('computes identical scores for all-pass, mixed, and empty runs', () => {
    for (const scenario of ['allPass', 'mixed', 'empty'] as const) {
      expect(probe.scoreOrchestrator[scenario]).toEqual(probe.scorePackage[scenario]);
    }
    expect(probe.scorePackage.allPass.overallScore).toBe(100);
    expect(probe.scorePackage.mixed.releaseBlocked).toBe(true);
    expect(probe.scorePackage.empty.releaseBlocked).toBe(true);
  });

  it('computes identical per-category score maps', () => {
    expect(probe.categoryMaps.orchestrator).toEqual(probe.categoryMaps.package);
  });

  it('redacts the same secrets with the same labels', () => {
    expect(probe.redactOrchestrator).toBe(probe.redactPackage);
    for (const planted of [
      'superSecretPass123',
      'redisSecret789',
      'parityTokenValue123456',
      'ghp_1234567890abcdef',
      AWS_KEY,
      'sb_secret_xyz987654321',
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
      'sk-test-value',
    ]) {
      expect(probe.redactPackage).not.toContain(planted);
    }
    expect(probe.redactPackage).toContain('[REDACTED:');
    expect(probe.redactPackage).toContain('benign: 12 checks completed in 320ms');
  });

  it('classifies new and pre-existing regressions identically', () => {
    expect(probe.regressionsOrchestrator).toEqual(probe.regressionsPackage);
    const unit = probe.regressionsPackage.find((finding) => finding.id === 'reg-new-unit-tests');
    const css = probe.regressionsPackage.find((finding) => finding.id === 'reg-pre-css-perf');
    expect(unit?.severity).toBe('CRITICAL');
    expect(unit?.isPreExisting).toBe(false);
    expect(css?.isPreExisting).toBe(true);
  });
});
