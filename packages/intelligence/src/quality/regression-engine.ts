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
  QualityCheckResult,
  QualityRunEvidence,
  RegressionFinding,
  Severity,
} from '@repo/contract';

const SCORE_DROP_REGRESSION_THRESHOLD = 5;
const ROUNDING_PRECISION = 100;
const MAX_AFFECTED_FILES = 25;

export interface DetectRegressionsOptions {
  readonly baseline: QualityRunEvidence | null;
  readonly current: QualityRunEvidence;
  readonly changedFiles?: readonly string[];
  readonly affectedPackageLabel?: string;
}

interface RegressionContext {
  readonly affectedPackageLabel: string;
  readonly affectedFiles: readonly string[];
}

function roundToTwo(value: number): number {
  return Math.round(value * ROUNDING_PRECISION) / ROUNDING_PRECISION;
}

function isFailedStatus(status: string): boolean {
  return status === 'FAILED' || status === 'BLOCKED';
}

function classifyNewSeverity(check: QualityCheckResult): Severity {
  const criticalForSecurity =
    check.scoringCategory === 'security' || check.scoringCategory === 'database_integrity';
  return check.mandatory || criticalForSecurity ? 'CRITICAL' : 'HIGH';
}

function buildNewRegression(
  currentCheck: QualityCheckResult,
  previousCheck: QualityCheckResult,
  context: RegressionContext
): RegressionFinding {
  return {
    id: `reg-new-${currentCheck.checkId}`,
    severity: classifyNewSeverity(currentCheck),
    category: currentCheck.category,
    affectedPackage: context.affectedPackageLabel,
    affectedFiles: [...context.affectedFiles],
    previousResult: `PASSED (exit ${previousCheck.exitCode ?? 0})`,
    currentResult: `${currentCheck.status} (exit ${currentCheck.exitCode ?? 1})`,
    difference: `Check '${currentCheck.name}' regressed from PASSED to ${currentCheck.status}.`,
    suggestedRemediation: `Run '${currentCheck.command}' locally and fix reported failures.`,
    evidence: currentCheck.evidenceLinks ?? [],
    isPreExisting: false,
  };
}

function buildPreExistingRegression(
  currentCheck: QualityCheckResult,
  previousCheck: QualityCheckResult,
  context: RegressionContext
): RegressionFinding {
  return {
    id: `reg-pre-${currentCheck.checkId}`,
    severity: 'MEDIUM',
    category: currentCheck.category,
    affectedPackage: context.affectedPackageLabel,
    affectedFiles: [...context.affectedFiles],
    previousResult: `${previousCheck.status} (exit ${previousCheck.exitCode ?? 1})`,
    currentResult: `${currentCheck.status} (exit ${currentCheck.exitCode ?? 1})`,
    difference: `Check '${currentCheck.name}' was already failing in baseline (${previousCheck.status}).`,
    suggestedRemediation: `Track pre-existing failure for '${currentCheck.command}' separately from this change.`,
    evidence: currentCheck.evidenceLinks ?? [],
    isPreExisting: true,
  };
}

function buildMissingBaselineRegression(
  currentCheck: QualityCheckResult,
  context: RegressionContext
): RegressionFinding {
  return {
    id: `reg-new-${currentCheck.checkId}`,
    severity: currentCheck.mandatory ? 'HIGH' : 'MEDIUM',
    category: currentCheck.category,
    affectedPackage: context.affectedPackageLabel,
    affectedFiles: [...context.affectedFiles],
    previousResult: 'NOT_PRESENT',
    currentResult: `${currentCheck.status} (exit ${currentCheck.exitCode ?? 1})`,
    difference: `Newly evaluated check '${currentCheck.name}' returned ${currentCheck.status}.`,
    suggestedRemediation: `Run '${currentCheck.command}' and resolve the failure.`,
    evidence: currentCheck.evidenceLinks ?? [],
    isPreExisting: false,
  };
}

function classifyStatusFinding(
  currentCheck: QualityCheckResult,
  previousCheck: QualityCheckResult | undefined,
  context: RegressionContext
): RegressionFinding | null {
  if (previousCheck?.status === 'PASSED') {
    return buildNewRegression(currentCheck, previousCheck, context);
  }
  if (previousCheck && isFailedStatus(previousCheck.status)) {
    return buildPreExistingRegression(currentCheck, previousCheck, context);
  }
  if (!previousCheck) {
    return buildMissingBaselineRegression(currentCheck, context);
  }
  return null;
}

function buildScoreDropFinding(
  previousScore: number,
  currentScore: number,
  context: RegressionContext
): RegressionFinding | null {
  if (previousScore - currentScore < SCORE_DROP_REGRESSION_THRESHOLD) {
    return null;
  }
  return {
    id: 'reg-score-drop',
    severity: 'HIGH',
    category: 'code_quality',
    affectedPackage: context.affectedPackageLabel,
    affectedFiles: [...context.affectedFiles],
    previousResult: `overallScore=${previousScore}`,
    currentResult: `overallScore=${currentScore}`,
    difference: `Composite quality score dropped by ${roundToTwo(previousScore - currentScore)} points.`,
    suggestedRemediation: 'Inspect skipped, unavailable, or degraded checks in current run.',
    evidence: [],
    isPreExisting: false,
  };
}

/**
 * Compares current run evidence against a baseline run and classifies new versus
 * pre-existing failures. Workspace topology attribution (which package a changed
 * file set belongs to) is supplied by the caller through `affectedPackageLabel`.
 */
export function detectRegressions(options: DetectRegressionsOptions): readonly RegressionFinding[] {
  const { baseline, current, changedFiles = [], affectedPackageLabel = 'monorepo' } = options;

  if (!baseline || !current) {
    return [];
  }

  const context: RegressionContext = {
    affectedPackageLabel,
    affectedFiles: changedFiles.slice(0, MAX_AFFECTED_FILES),
  };
  const baselineByCheckId = new Map((baseline.checks ?? []).map((check) => [check.checkId, check]));
  const findings: RegressionFinding[] = [];

  for (const currentCheck of current.checks ?? []) {
    if (!isFailedStatus(currentCheck.status)) {
      continue;
    }
    const finding = classifyStatusFinding(
      currentCheck,
      baselineByCheckId.get(currentCheck.checkId),
      context
    );
    if (finding) {
      findings.push(finding);
    }
  }

  if (findings.length === 0) {
    const scoreDrop = buildScoreDropFinding(
      baseline.score?.overallScore ?? 0,
      current.score?.overallScore ?? 0,
      context
    );
    if (scoreDrop) {
      findings.push(scoreDrop);
    }
  }

  return findings;
}
