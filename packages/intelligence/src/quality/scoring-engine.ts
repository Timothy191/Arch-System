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
  CategoryScore,
  CheckStatus,
  QualityCheckResult,
  QualityScoreBreakdown,
  ScoringCategory,
  Severity,
} from '@repo/contract';

const PERCENT_SCALE = 100;
const ROUNDING_PRECISION = 100;

export const SCORING_CATEGORY_WEIGHTS: Readonly<Record<ScoringCategory, number>> = {
  security: 0.2,
  functional_testing: 0.2,
  architecture: 0.15,
  reliability: 0.15,
  performance: 0.1,
  database_integrity: 0.1,
  accessibility_ux: 0.05,
  documentation_governance: 0.05,
};

export const ALL_SCORING_CATEGORIES: readonly ScoringCategory[] = [
  'security',
  'functional_testing',
  'architecture',
  'reliability',
  'performance',
  'database_integrity',
  'accessibility_ux',
  'documentation_governance',
];

/**
 * Checks whose failure or blockage forces the composite security risk to CRITICAL.
 * Mirrors the production orchestrator catalog.
 */
const CRITICAL_SECURITY_CHECK_IDS: ReadonlySet<string> = new Set([
  'security-policy',
  'supply-chain',
  'auth-matrix',
  'rls-matrix',
  'skill-spector',
]);

interface CategoryBucket {
  verified: number;
  failed: number;
  skipped: number;
  unavailable: number;
}

interface StatusEffect {
  readonly bucket: keyof CategoryBucket;
  readonly executed: boolean;
  readonly mandatoryFailure: boolean;
  readonly mandatoryUnverified: boolean;
}

const STATUS_EFFECTS: Readonly<Record<CheckStatus, StatusEffect>> = {
  PASSED: {
    bucket: 'verified',
    executed: true,
    mandatoryFailure: false,
    mandatoryUnverified: false,
  },
  FAILED: { bucket: 'failed', executed: true, mandatoryFailure: true, mandatoryUnverified: false },
  BLOCKED: {
    bucket: 'failed',
    executed: false,
    mandatoryFailure: true,
    mandatoryUnverified: false,
  },
  UNAVAILABLE: {
    bucket: 'unavailable',
    executed: false,
    mandatoryFailure: false,
    mandatoryUnverified: true,
  },
  SKIPPED: {
    bucket: 'skipped',
    executed: false,
    mandatoryFailure: false,
    mandatoryUnverified: true,
  },
};

interface ScoreCounters {
  mandatoryFailures: number;
  mandatoryUnverified: number;
  executed: number;
}

function roundPct(value: number): number {
  return Math.round(value * ROUNDING_PRECISION) / ROUNDING_PRECISION;
}

function isSecurityCheck(check: QualityCheckResult): boolean {
  return check.scoringCategory === 'security' || check.scoringCategory === 'database_integrity';
}

function isFailedOrBlocked(check: QualityCheckResult): boolean {
  return check.status === 'FAILED' || check.status === 'BLOCKED';
}

function isUnverified(check: QualityCheckResult): boolean {
  return check.status === 'SKIPPED' || check.status === 'UNAVAILABLE';
}

function isCriticalSecurityFailure(check: QualityCheckResult): boolean {
  return isFailedOrBlocked(check) && CRITICAL_SECURITY_CHECK_IDS.has(check.checkId);
}

function computeSecurityRiskLevel(checks: readonly QualityCheckResult[]): Severity {
  const securityChecks = checks.filter(isSecurityCheck);

  if (securityChecks.length === 0) {
    return 'MEDIUM';
  }
  if (securityChecks.some(isCriticalSecurityFailure)) {
    return 'CRITICAL';
  }
  if (securityChecks.some(isFailedOrBlocked)) {
    return 'HIGH';
  }
  if (securityChecks.some(isUnverified)) {
    return 'MEDIUM';
  }
  return 'LOW';
}

function createBuckets(): Map<ScoringCategory, CategoryBucket> {
  const buckets = new Map<ScoringCategory, CategoryBucket>();
  for (const category of ALL_SCORING_CATEGORIES) {
    buckets.set(category, { verified: 0, failed: 0, skipped: 0, unavailable: 0 });
  }
  return buckets;
}

function applyCheck(
  bucket: CategoryBucket,
  check: QualityCheckResult,
  counters: ScoreCounters
): void {
  const effect = STATUS_EFFECTS[check.status];
  bucket[effect.bucket] += 1;
  if (effect.executed) {
    counters.executed += 1;
  }
  if (effect.mandatoryFailure && check.mandatory) {
    counters.mandatoryFailures += 1;
  }
  if (effect.mandatoryUnverified && check.mandatory) {
    counters.mandatoryUnverified += 1;
  }
}

function sumCounts(counts: CategoryBucket): number {
  return counts.verified + counts.failed + counts.skipped + counts.unavailable;
}

function scoreCategory(counts: CategoryBucket): number {
  const total = sumCounts(counts);
  return total === 0 ? 0 : roundPct((counts.verified / total) * PERCENT_SCALE);
}

function buildCategoryScore(category: ScoringCategory, counts: CategoryBucket): CategoryScore {
  return {
    category,
    weight: SCORING_CATEGORY_WEIGHTS[category],
    score: scoreCategory(counts),
    verified: counts.verified,
    failed: counts.failed,
    skipped: counts.skipped,
    unavailable: counts.unavailable,
  };
}

function computeCoveragePct(categoryScores: readonly CategoryScore[]): number {
  const categoriesWithPass = categoryScores.filter(
    (score) => score.verified > 0 && score.failed === 0
  ).length;
  return roundPct((categoriesWithPass / ALL_SCORING_CATEGORIES.length) * PERCENT_SCALE);
}

function computeConfidencePct(checkCount: number, executedCount: number): number {
  return checkCount === 0 ? 0 : roundPct((executedCount / checkCount) * PERCENT_SCALE);
}

function computeReleaseBlocked(
  checkCount: number,
  counters: ScoreCounters,
  securityRiskLevel: Severity
): boolean {
  if (checkCount === 0) {
    return true;
  }
  if (counters.mandatoryFailures > 0) {
    return true;
  }
  if (counters.mandatoryUnverified > 0) {
    return true;
  }
  return securityRiskLevel === 'CRITICAL' || securityRiskLevel === 'HIGH';
}

/**
 * Computes the exact 8-category weighted quality score (20/20/15/15/10/10/5/5 = 100%).
 * PASSED earns points; FAILED and BLOCKED fail mandatory checks; SKIPPED and UNAVAILABLE
 * fail mandatory verification. Confidence counts executed (PASSED + FAILED) checks.
 */
export function calculateQualityScore(
  checks: readonly QualityCheckResult[]
): QualityScoreBreakdown {
  const buckets = createBuckets();
  const counters: ScoreCounters = { mandatoryFailures: 0, mandatoryUnverified: 0, executed: 0 };

  for (const check of checks) {
    const bucket = buckets.get(check.scoringCategory);
    if (bucket) {
      applyCheck(bucket, check, counters);
    }
  }

  const categoryScores = ALL_SCORING_CATEGORIES.map((category) =>
    buildCategoryScore(category, buckets.get(category)!)
  );
  const overallScore = roundPct(
    categoryScores.reduce((sum, score) => sum + score.score * score.weight, 0)
  );
  const securityRiskLevel = computeSecurityRiskLevel(checks);

  return {
    overallScore,
    categoryScores,
    confidencePct: computeConfidencePct(checks.length, counters.executed),
    coveragePct: computeCoveragePct(categoryScores),
    securityRiskLevel,
    mandatoryFailures: counters.mandatoryFailures,
    releaseBlocked: computeReleaseBlocked(checks.length, counters, securityRiskLevel),
  };
}
