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

/* cspell:words orchestrator */
import { execFileSync } from 'node:child_process';
import path from 'node:path';

/**
 * Parity guard for the duplicated deterministic core in
 * tools/scripts/quality-orchestrator.mjs. The CLI keeps its own copy of the
 * scoring/redaction/digest logic; this test locks the axes that must agree.
 *
 * Known divergences intentionally not asserted (tracked for reconciliation):
 * - security risk treats BLOCKED and gate-category "security" checks differently
 * - releaseBlocked is stricter in the orchestrator (HIGH security risk blocks)
 * - coveragePct uses measured coverage in the orchestrator when available
 */

const REPO_ROOT = path.resolve(__dirname, '../../../..');
const RELEASE_CERTIFIER_TS = path.join(
  REPO_ROOT,
  'packages/intelligence/src/quality/release-certifier.ts'
);
const SCORING_ENGINE_TS = path.join(
  REPO_ROOT,
  'packages/intelligence/src/quality/scoring-engine.ts'
);
const SECRET_REDACTOR_TS = path.join(
  REPO_ROOT,
  'packages/intelligence/src/quality/secret-redactor.ts'
);
const ORCHESTRATOR_MJS = path.join(REPO_ROOT, 'tools/scripts/quality-orchestrator.mjs');

const PROBE_SCRIPT = `
const { pathToFileURL } = await import('node:url');
const [cert, score, redact, orchestrator] = await Promise.all([
  import(pathToFileURL(process.env.PARITY_RELEASE_TS).href),
  import(pathToFileURL(process.env.PARITY_SCORE_TS).href),
  import(pathToFileURL(process.env.PARITY_REDACT_TS).href),
  import(pathToFileURL(process.env.PARITY_ORCH_MJS).href),
]);
const fixture = JSON.parse(process.env.PARITY_FIXTURE);
const scorePkg = score.calculateQualityScore(fixture.checks);
const scoreOrch = orchestrator.calculateQualityScore(fixture.checks);
const toMap = (scores) =>
  Object.fromEntries(scores.map((entry) => [entry.category, entry]));
process.stdout.write(
  JSON.stringify({
    digestPkg: cert.computeEvidenceSha256(fixture.evidence),
    digestOrch: orchestrator.computeEvidenceSha256(fixture.evidence),
    scorePkg: { ...scorePkg, categoryScores: toMap(scorePkg.categoryScores) },
    scoreOrch: { ...scoreOrch, categoryScores: toMap(scoreOrch.categoryScores) },
    redactPkg: redact.redactSecrets(fixture.secretText),
    redactOrch: orchestrator.redactSecrets(fixture.secretText),
  })
);
`;

const CATEGORY_TO_GATE: ReadonlyArray<readonly [string, string]> = [
  ['security', 'security'],
  ['functional_testing', 'testing'],
  ['architecture', 'architecture'],
  ['reliability', 'reliability'],
  ['performance', 'performance'],
  ['database_integrity', 'database'],
  ['accessibility_ux', 'ui_ux'],
  ['documentation_governance', 'agent_governance'],
];

const ALL_PASS_CHECKS = CATEGORY_TO_GATE.map(([scoringCategory, category], index) => ({
  checkId: `parity-check-${index + 1}`,
  name: `Parity check ${index + 1}`,
  category,
  scoringCategory,
  owner: 'parity',
  command: `true # ${scoringCategory}`,
  mandatory: index === 0,
  status: 'PASSED',
  durationMs: 100,
  evidenceLinks: [],
}));

const EVIDENCE_FIXTURE = {
  runId: 'parity-run-1',
  repository: 'Arch-System',
  commitSha: '19cc0f60',
  executedAt: '2026-12-07T00:00:00.000Z',
  checks: ALL_PASS_CHECKS,
  regressions: [],
  nested: { beta: [3, null, { gamma: true }], alpha: 'value', omitted: undefined },
};

const SECRET_TEXT = [
  'DATABASE_URL=postgres://arch_admin:superSecretPass123@db.internal:5432/postgres',
  'Authorization: Bearer parityTokenValue123',
].join('\n');

interface ParityProbeResult {
  readonly digestPkg: string;
  readonly digestOrch: string;
  readonly scorePkg: Record<string, unknown> & { categoryScores: Record<string, unknown> };
  readonly scoreOrch: Record<string, unknown> & { categoryScores: Record<string, unknown> };
  readonly redactPkg: string;
  readonly redactOrch: string;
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
        PARITY_RELEASE_TS: RELEASE_CERTIFIER_TS,
        PARITY_SCORE_TS: SCORING_ENGINE_TS,
        PARITY_REDACT_TS: SECRET_REDACTOR_TS,
        PARITY_ORCH_MJS: ORCHESTRATOR_MJS,
        PARITY_FIXTURE: JSON.stringify({
          evidence: EVIDENCE_FIXTURE,
          checks: ALL_PASS_CHECKS,
          secretText: SECRET_TEXT,
        }),
      },
    }
  );
  return JSON.parse(stdout) as ParityProbeResult;
}

describe('quality engine parity with quality-orchestrator.mjs', () => {
  const probe = runParityProbe();

  it('computes identical canonical SHA-256 evidence digests', () => {
    expect(probe.digestPkg).toMatch(/^[0-9a-f]{64}$/);
    expect(probe.digestPkg).toBe(probe.digestOrch);
  });

  it('computes identical weighted quality scores for an all-pass run', () => {
    const { categoryScores: pkgCategories, ...pkgScore } = probe.scorePkg;
    const { categoryScores: orchCategories, ...orchScore } = probe.scoreOrch;

    expect(pkgScore).toEqual(orchScore);
    expect(pkgCategories).toEqual(orchCategories);
  });

  it('blocks releases identically on an all-pass run', () => {
    expect(probe.scorePkg.releaseBlocked).toBe(false);
    expect(probe.scoreOrch.releaseBlocked).toBe(false);
    expect(probe.scorePkg.securityRiskLevel).toBe(probe.scoreOrch.securityRiskLevel);
  });

  it('removes credentials from log text in both implementations', () => {
    for (const output of [probe.redactPkg, probe.redactOrch]) {
      expect(output).not.toContain('superSecretPass123');
      expect(output).not.toContain('parityTokenValue123');
      expect(output).toContain('[REDACTED');
    }
  });
});
