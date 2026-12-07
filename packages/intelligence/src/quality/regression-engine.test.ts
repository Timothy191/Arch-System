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

import type {
  CheckStatus,
  GateCategory,
  QualityCheckResult,
  QualityRunEvidence,
  ScoringCategory,
} from '@repo/contract';
import { detectRegressions } from './regression-engine';
import { calculateQualityScore } from './scoring-engine';

const SAMPLE_SHA_BASE = '1111111111111111111111111111111111111111';
const SAMPLE_SHA_CURR = '2222222222222222222222222222222222222222';
const SAMPLE_DIGEST = 'a'.repeat(64);

function makeCheck(overrides: {
  readonly checkId: string;
  readonly category?: GateCategory;
  readonly scoringCategory?: ScoringCategory;
  readonly status?: CheckStatus;
  readonly mandatory?: boolean;
  readonly durationMs?: number;
  readonly command?: string;
}): QualityCheckResult {
  return {
    checkId: overrides.checkId,
    name: overrides.checkId,
    category: overrides.category ?? 'testing',
    scoringCategory: overrides.scoringCategory ?? 'functional_testing',
    owner: 'platform-core',
    command: overrides.command ?? `pnpm ${overrides.checkId}`,
    mandatory: overrides.mandatory ?? true,
    status: overrides.status ?? 'PASSED',
    exitCode: overrides.status === 'FAILED' ? 1 : 0,
    durationMs: overrides.durationMs ?? 500,
    skipReason: null,
    logExcerpt: null,
    evidenceLinks: ['https://ci.local/run/1'],
  };
}

function makeEvidence(options: {
  readonly runId: string;
  readonly commitSha: string;
  readonly checks: readonly QualityCheckResult[];
}): QualityRunEvidence {
  return {
    runId: options.runId,
    repository: 'Timothy191/Arch-System',
    branch: 'feature/quality-intelligence-engine',
    commitSha: options.commitSha,
    parentCommitSha: null,
    pullRequestId: null,
    agentId: null,
    taskId: null,
    executedAt: '2026-11-19T14:00:00Z',
    environment: 'ci',
    mode: 'pr',
    overallStatus: options.checks.some((c) => c.status === 'FAILED') ? 'FAILED' : 'PASSED',
    checks: [...options.checks],
    regressions: [],
    score: calculateQualityScore(options.checks),
    evidenceSha256: SAMPLE_DIGEST,
  };
}

describe('detectRegressions', () => {
  it('returns empty findings when no baseline run is available', () => {
    const current = makeEvidence({
      runId: '00000000-0000-4000-8000-000000000002',
      commitSha: SAMPLE_SHA_CURR,
      checks: [makeCheck({ checkId: 'unit-tests', status: 'FAILED' })],
    });

    expect(detectRegressions({ baseline: null, current })).toEqual([]);
  });

  it('flags PASSED -> FAILED as a new regression with package and file attribution', () => {
    const baseline = makeEvidence({
      runId: '00000000-0000-4000-8000-000000000001',
      commitSha: SAMPLE_SHA_BASE,
      checks: [
        makeCheck({
          checkId: 'db-tests',
          category: 'database',
          scoringCategory: 'database_integrity',
          command: 'pnpm --filter @repo/database test',
          status: 'PASSED',
        }),
        makeCheck({
          checkId: 'knip',
          category: 'code_quality',
          scoringCategory: 'architecture',
          mandatory: false,
          status: 'PASSED',
        }),
      ],
    });
    const current = makeEvidence({
      runId: '00000000-0000-4000-8000-000000000002',
      commitSha: SAMPLE_SHA_CURR,
      checks: [
        makeCheck({
          checkId: 'db-tests',
          category: 'database',
          scoringCategory: 'database_integrity',
          command: 'pnpm --filter @repo/database test',
          status: 'FAILED',
        }),
        makeCheck({
          checkId: 'knip',
          category: 'code_quality',
          scoringCategory: 'architecture',
          mandatory: false,
          status: 'FAILED',
        }),
      ],
    });

    const findings = detectRegressions({
      baseline,
      current,
      changedFiles: ['packages/database/src/client.ts'],
      affectedPackageLabel: '@repo/database',
    });
    const dbRegression = findings.find((f) => f.id === 'reg-new-db-tests');
    const knipRegression = findings.find((f) => f.id === 'reg-new-knip');

    expect(dbRegression?.isPreExisting).toBe(false);
    expect(dbRegression?.severity).toBe('CRITICAL');
    expect(dbRegression?.affectedPackage).toBe('@repo/database');
    expect(dbRegression?.affectedFiles).toEqual(['packages/database/src/client.ts']);
    expect(dbRegression?.previousResult).toContain('PASSED');
    expect(dbRegression?.currentResult).toContain('FAILED');
    expect(knipRegression?.isPreExisting).toBe(false);
    expect(knipRegression?.severity).toBe('HIGH');
  });

  it('preserves FAILED -> FAILED as pre-existing without misclassifying as new', () => {
    const baseline = makeEvidence({
      runId: '00000000-0000-4000-8000-000000000001',
      commitSha: SAMPLE_SHA_BASE,
      checks: [makeCheck({ checkId: 'legacy-lint', status: 'FAILED' })],
    });
    const current = makeEvidence({
      runId: '00000000-0000-4000-8000-000000000002',
      commitSha: SAMPLE_SHA_CURR,
      checks: [makeCheck({ checkId: 'legacy-lint', status: 'FAILED' })],
    });

    const findings = detectRegressions({ baseline, current });

    expect(findings.length).toBe(1);
    expect(findings[0]?.id).toBe('reg-pre-legacy-lint');
    expect(findings[0]?.severity).toBe('MEDIUM');
    expect(findings[0]?.isPreExisting).toBe(true);
    expect(findings[0]?.previousResult).toContain('FAILED');
    expect(findings[0]?.currentResult).toContain('FAILED');
  });

  it('classifies newly evaluated failures as new with mandatory-dependent severity', () => {
    const baseline = makeEvidence({
      runId: '00000000-0000-4000-8000-000000000001',
      commitSha: SAMPLE_SHA_BASE,
      checks: [],
    });
    const current = makeEvidence({
      runId: '00000000-0000-4000-8000-000000000002',
      commitSha: SAMPLE_SHA_CURR,
      checks: [
        makeCheck({ checkId: 'mandatory-new', status: 'FAILED', mandatory: true }),
        makeCheck({ checkId: 'optional-new', status: 'FAILED', mandatory: false }),
      ],
    });

    const findings = detectRegressions({ baseline, current });
    const mandatory = findings.find((f) => f.id === 'reg-new-mandatory-new');
    const optional = findings.find((f) => f.id === 'reg-new-optional-new');

    expect(mandatory?.severity).toBe('HIGH');
    expect(mandatory?.previousResult).toBe('NOT_PRESENT');
    expect(optional?.severity).toBe('MEDIUM');
  });

  it('ignores checks that are skipped or unavailable in the current run', () => {
    const baseline = makeEvidence({
      runId: '00000000-0000-4000-8000-000000000001',
      commitSha: SAMPLE_SHA_BASE,
      checks: [makeCheck({ checkId: 'unit-tests', status: 'PASSED' })],
    });
    const current = makeEvidence({
      runId: '00000000-0000-4000-8000-000000000002',
      commitSha: SAMPLE_SHA_CURR,
      checks: [makeCheck({ checkId: 'unit-tests', status: 'SKIPPED' })],
    });

    const findings = detectRegressions({ baseline, current });

    expect(findings.some((f) => f.id !== 'reg-score-drop')).toBe(false);
  });

  it('reports a composite score drop only when no status findings exist', () => {
    const baseline = makeEvidence({
      runId: '00000000-0000-4000-8000-000000000001',
      commitSha: SAMPLE_SHA_BASE,
      checks: [
        makeCheck({ checkId: 'lint', status: 'PASSED' }),
        makeCheck({ checkId: 'test', status: 'PASSED' }),
      ],
    });
    const current = makeEvidence({
      runId: '00000000-0000-4000-8000-000000000002',
      commitSha: SAMPLE_SHA_CURR,
      checks: [
        makeCheck({ checkId: 'lint', status: 'SKIPPED' }),
        makeCheck({ checkId: 'test', status: 'PASSED' }),
      ],
    });

    const findings = detectRegressions({ baseline, current });
    const scoreDrop = findings.find((f) => f.id === 'reg-score-drop');

    expect(scoreDrop).toBeDefined();
    expect(scoreDrop?.severity).toBe('HIGH');
    expect(scoreDrop?.category).toBe('code_quality');
  });

  it('suppresses the score-drop finding when a status regression already exists', () => {
    const baseline = makeEvidence({
      runId: '00000000-0000-4000-8000-000000000001',
      commitSha: SAMPLE_SHA_BASE,
      checks: [makeCheck({ checkId: 'db', status: 'PASSED' })],
    });
    const current = makeEvidence({
      runId: '00000000-0000-4000-8000-000000000002',
      commitSha: SAMPLE_SHA_CURR,
      checks: [makeCheck({ checkId: 'db', status: 'FAILED' })],
    });

    const findings = detectRegressions({ baseline, current });

    expect(findings.some((f) => f.id === 'reg-score-drop')).toBe(false);
    expect(findings.some((f) => f.id === 'reg-new-db')).toBe(true);
  });
});
