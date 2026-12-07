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

import { createHash } from 'node:crypto';
import type {
  CheckStatus,
  GateCategory,
  QualityCheckResult,
  QualityRunEvidence,
  ReleaseCertification,
  ReleaseRequirementResult,
  ReleaseStatus,
} from '@repo/contract';

const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/i;
const ZERO_SHA256 = '0'.repeat(64);
const DIGEST_PREVIEW_CHARS = 12;

export function canonicalizeJson(inputNode: unknown): string {
  if (inputNode === null || typeof inputNode !== 'object') {
    return JSON.stringify(inputNode);
  }
  if (Array.isArray(inputNode)) {
    return `[${inputNode.map((element) => canonicalizeJson(element)).join(',')}]`;
  }
  const record = inputNode as Record<string, unknown>;
  const sortedKeys = Object.keys(record).sort();
  const entries = sortedKeys
    .filter((key) => record[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${canonicalizeJson(record[key])}`);
  return `{${entries.join(',')}}`;
}

export function computeSha256(content: string | object): string {
  const serialized = typeof content === 'string' ? content : canonicalizeJson(content);
  return createHash('sha256').update(serialized).digest('hex');
}

export function computeEvidenceSha256(
  runEvidence: Omit<QualityRunEvidence, 'evidenceSha256'> & {
    readonly evidenceSha256?: string;
  }
): string {
  const { evidenceSha256: _ignored, ...evidencePayload } = runEvidence;
  return computeSha256(evidencePayload);
}

export interface EvaluateReleaseCertificationOptions {
  readonly commitSha: string;
  readonly runEvidence: QualityRunEvidence;
  readonly expectedEvidenceSha256?: string | null;
  readonly hasAuthorizedApproval?: boolean;
  readonly approvedBy?: string | null;
  readonly approvedAt?: string | null;
  readonly notes?: string | null;
  readonly certifiedAt?: string;
}

interface CategoryRequirementSpec {
  readonly requirementId: string;
  readonly name: string;
  readonly category: GateCategory;
  readonly failOnOptionalFailure?: boolean;
  readonly predicate?: (check: QualityCheckResult) => boolean;
}

function requirementResult(
  spec: CategoryRequirementSpec,
  status: CheckStatus,
  details: string,
  evidenceRef: string
): ReleaseRequirementResult {
  return {
    requirementId: spec.requirementId,
    name: spec.name,
    category: spec.category,
    mandatory: true,
    status,
    details,
    evidenceRef,
  };
}

function isFailingCheck(failOnOptional: boolean, check: QualityCheckResult): boolean {
  return check.status === 'FAILED' && (failOnOptional || check.mandatory);
}

function isIncompleteMandatory(check: QualityCheckResult): boolean {
  return check.mandatory && check.status !== 'PASSED';
}

function isBlockedOrUnavailable(check: QualityCheckResult): boolean {
  return check.status === 'BLOCKED' || check.status === 'UNAVAILABLE';
}

function describeCheckIds(checks: readonly QualityCheckResult[]): string {
  return checks.map((check) => check.checkId).join(', ');
}

function resolveIncompleteStatus(incompleteMandatory: readonly QualityCheckResult[]): {
  readonly status: CheckStatus;
  readonly label: string;
} {
  return incompleteMandatory.some(isBlockedOrUnavailable)
    ? { status: 'BLOCKED', label: 'Blocked/unavailable' }
    : { status: 'SKIPPED', label: 'Skipped' };
}

function evaluateCategoryRequirement(
  spec: CategoryRequirementSpec,
  runEvidence: QualityRunEvidence
): ReleaseRequirementResult {
  const predicate =
    spec.predicate ?? ((check: QualityCheckResult) => check.category === spec.category);
  const matchingChecks = runEvidence.checks.filter(predicate);
  const evidenceRef = runEvidence.runId;

  if (matchingChecks.length === 0) {
    return requirementResult(
      spec,
      'UNAVAILABLE',
      `No verification checks executed for ${spec.category}.`,
      evidenceRef
    );
  }

  const failingChecks = matchingChecks.filter((check) =>
    isFailingCheck(Boolean(spec.failOnOptionalFailure), check)
  );
  if (failingChecks.length > 0) {
    return requirementResult(
      spec,
      'FAILED',
      `Failed checks: ${describeCheckIds(failingChecks)}.`,
      evidenceRef
    );
  }

  const incompleteMandatory = matchingChecks.filter(isIncompleteMandatory);
  if (incompleteMandatory.length > 0) {
    const { status, label } = resolveIncompleteStatus(incompleteMandatory);
    return requirementResult(
      spec,
      status,
      `${label} mandatory checks: ${describeCheckIds(incompleteMandatory)}.`,
      evidenceRef
    );
  }

  const passedCount = matchingChecks.filter((check) => check.status === 'PASSED').length;
  if (passedCount === 0) {
    return requirementResult(
      spec,
      'UNAVAILABLE',
      `Zero verified passing checks recorded for ${spec.category}.`,
      evidenceRef
    );
  }

  return requirementResult(
    spec,
    'PASSED',
    `${passedCount}/${matchingChecks.length} checks verified.`,
    evidenceRef
  );
}

function evaluateSecurityRequirement(runEvidence: QualityRunEvidence): ReleaseRequirementResult {
  const baseResult = evaluateCategoryRequirement(
    {
      requirementId: 'security_findings',
      name: 'No unresolved critical security findings',
      category: 'security',
      failOnOptionalFailure: true,
      predicate: (check) => check.category === 'security' || check.scoringCategory === 'security',
    },
    runEvidence
  );

  if (baseResult.status !== 'PASSED') {
    return baseResult;
  }

  const criticalSecurityRegressions = runEvidence.regressions.filter(
    (regression) =>
      !regression.isPreExisting &&
      regression.category === 'security' &&
      (regression.severity === 'CRITICAL' || regression.severity === 'HIGH')
  );

  if (
    runEvidence.score.securityRiskLevel === 'CRITICAL' ||
    criticalSecurityRegressions.length > 0
  ) {
    return {
      requirementId: 'security_findings',
      name: 'No unresolved critical security findings',
      category: 'security',
      mandatory: true,
      status: 'FAILED',
      details: `Security risk level is ${runEvidence.score.securityRiskLevel} with ${criticalSecurityRegressions.length} unresolved critical/high security regressions.`,
      evidenceRef: runEvidence.runId,
    };
  }

  return baseResult;
}

function evaluateRegressionRequirement(runEvidence: QualityRunEvidence): ReleaseRequirementResult {
  const unacceptableRegressions = runEvidence.regressions.filter(
    (regression) =>
      !regression.isPreExisting &&
      (regression.severity === 'CRITICAL' || regression.severity === 'HIGH')
  );

  if (unacceptableRegressions.length > 0) {
    return {
      requirementId: 'regression_clearance',
      name: 'No unacceptable regressions exist',
      category: 'testing',
      mandatory: true,
      status: 'FAILED',
      details: `Detected ${unacceptableRegressions.length} new CRITICAL/HIGH regressions: ${unacceptableRegressions.map((r) => r.id).join(', ')}.`,
      evidenceRef: runEvidence.runId,
    };
  }

  return {
    requirementId: 'regression_clearance',
    name: 'No unacceptable regressions exist',
    category: 'testing',
    mandatory: true,
    status: 'PASSED',
    details: 'Zero unacceptable new regressions detected against baseline.',
    evidenceRef: runEvidence.runId,
  };
}

function verifyEvidenceManifestDigest(runEvidence: QualityRunEvidence): boolean {
  const normalizedProvided = runEvidence.evidenceSha256.trim().toLowerCase();
  if (!SHA256_HEX_REGEX.test(normalizedProvided) || normalizedProvided === ZERO_SHA256) {
    return false;
  }
  if (computeEvidenceSha256(runEvidence) === normalizedProvided) {
    return true;
  }
  const parsedExecutedAt = new Date(runEvidence.executedAt);
  if (Number.isNaN(parsedExecutedAt.getTime())) {
    return false;
  }
  const normalizedTimestampEvidence: QualityRunEvidence = {
    ...runEvidence,
    executedAt: parsedExecutedAt.toISOString(),
  };
  return computeEvidenceSha256(normalizedTimestampEvidence) === normalizedProvided;
}

const EVIDENCE_REQUIREMENT: CategoryRequirementSpec = {
  requirementId: 'evidence_availability',
  name: 'Required evidence is available',
  category: 'agent_governance',
};

function hasUsableDigest(normalizedDigest: string): boolean {
  return SHA256_HEX_REGEX.test(normalizedDigest) && normalizedDigest !== ZERO_SHA256;
}

function expectedDigestMismatch(
  expectedEvidenceSha256: string | null | undefined,
  normalizedDigest: string
): boolean {
  if (!expectedEvidenceSha256) {
    return false;
  }
  return (
    !SHA256_HEX_REGEX.test(expectedEvidenceSha256) ||
    expectedEvidenceSha256.trim().toLowerCase() !== normalizedDigest
  );
}

function buildEvidenceResult(
  status: CheckStatus,
  details: string,
  runId: string
): ReleaseRequirementResult {
  return requirementResult(EVIDENCE_REQUIREMENT, status, details, runId);
}

function evaluateEvidenceRequirement(
  runEvidence: QualityRunEvidence,
  expectedEvidenceSha256?: string | null
): ReleaseRequirementResult {
  const { runId } = runEvidence;
  const normalizedDigest = runEvidence.evidenceSha256.trim().toLowerCase();
  const verifiedCount = runEvidence.checks.filter((check) => check.status === 'PASSED').length;

  if (
    !hasUsableDigest(normalizedDigest) ||
    runEvidence.checks.length === 0 ||
    verifiedCount === 0
  ) {
    return buildEvidenceResult(
      'UNAVAILABLE',
      'Missing valid SHA-256 evidence digest or verified check execution records.',
      runId
    );
  }
  if (expectedDigestMismatch(expectedEvidenceSha256, normalizedDigest)) {
    return buildEvidenceResult(
      'FAILED',
      'Provided evidence SHA-256 digest does not match the verification run being certified.',
      runId
    );
  }
  if (!verifyEvidenceManifestDigest(runEvidence)) {
    return buildEvidenceResult(
      'FAILED',
      `Evidence digest ${normalizedDigest.slice(0, DIGEST_PREVIEW_CHARS)} does not match computed manifest digest.`,
      runId
    );
  }
  return buildEvidenceResult(
    'PASSED',
    `Evidence digest ${normalizedDigest.slice(0, DIGEST_PREVIEW_CHARS)} verified with ${verifiedCount} passing checks.`,
    runId
  );
}

function evaluateApprovalRequirement(
  options: EvaluateReleaseCertificationOptions
): ReleaseRequirementResult {
  const isApproved = Boolean(
    options.hasAuthorizedApproval &&
      options.approvedBy &&
      options.approvedBy.trim().length > 0 &&
      options.approvedAt
  );

  const status: CheckStatus = isApproved ? 'PASSED' : 'SKIPPED';
  return {
    requirementId: 'authorized_approval',
    name: 'Authorized approval is recorded',
    category: 'agent_governance',
    mandatory: true,
    status,
    details: isApproved
      ? `Approved by ${options.approvedBy} at ${options.approvedAt}.`
      : 'Pending authorized human release approval.',
    evidenceRef: options.runEvidence.runId,
  };
}

type TechnicalRequirementStep =
  | { readonly kind: 'category'; readonly spec: CategoryRequirementSpec }
  | { readonly kind: 'security' }
  | { readonly kind: 'regression' }
  | { readonly kind: 'evidence' };

function isDatabaseCheck(check: QualityCheckResult): boolean {
  return check.category === 'database' || check.scoringCategory === 'database_integrity';
}

const TECHNICAL_REQUIREMENT_STEPS: readonly TechnicalRequirementStep[] = [
  {
    kind: 'category',
    spec: {
      requirementId: 'code_quality_gates',
      name: 'Required code quality gates pass',
      category: 'code_quality',
    },
  },
  {
    kind: 'category',
    spec: { requirementId: 'required_tests', name: 'Required tests pass', category: 'testing' },
  },
  { kind: 'security' },
  {
    kind: 'category',
    spec: {
      requirementId: 'database_migrations',
      name: 'Database migrations are verified',
      category: 'database',
      predicate: isDatabaseCheck,
    },
  },
  {
    kind: 'category',
    spec: {
      requirementId: 'architecture_checks',
      name: 'Architecture checks pass',
      category: 'architecture',
    },
  },
  {
    kind: 'category',
    spec: {
      requirementId: 'integration_health',
      name: 'Required integrations are healthy',
      category: 'reliability',
      failOnOptionalFailure: true,
    },
  },
  { kind: 'regression' },
  {
    kind: 'category',
    spec: {
      requirementId: 'deployment_preflight',
      name: 'Deployment preflight passes',
      category: 'infrastructure',
    },
  },
  { kind: 'evidence' },
];

function evaluateTechnicalStep(
  step: TechnicalRequirementStep,
  runEvidence: QualityRunEvidence,
  expectedEvidenceSha256?: string | null
): ReleaseRequirementResult {
  switch (step.kind) {
    case 'category':
      return evaluateCategoryRequirement(step.spec, runEvidence);
    case 'security':
      return evaluateSecurityRequirement(runEvidence);
    case 'regression':
      return evaluateRegressionRequirement(runEvidence);
    case 'evidence':
      return evaluateEvidenceRequirement(runEvidence, expectedEvidenceSha256);
  }
}

function buildTechnicalRequirements(
  runEvidence: QualityRunEvidence,
  expectedEvidenceSha256?: string | null
): readonly ReleaseRequirementResult[] {
  return TECHNICAL_REQUIREMENT_STEPS.map((step) =>
    evaluateTechnicalStep(step, runEvidence, expectedEvidenceSha256)
  );
}

function resolveReleaseStatus(failedCount: number, approvalStatus: CheckStatus): ReleaseStatus {
  if (failedCount > 0) {
    return 'BLOCKED';
  }
  return approvalStatus === 'PASSED' ? 'APPROVED' : 'READY_FOR_REVIEW';
}

/**
 * Evaluates all 10 mandatory release certification requirements and determines
 * whether a candidate commit is BLOCKED, READY_FOR_REVIEW, or APPROVED.
 */
export function evaluateReleaseCertification(
  options: EvaluateReleaseCertificationOptions
): ReleaseCertification {
  const { commitSha, runEvidence } = options;
  const certifiedAt = options.certifiedAt ?? new Date().toISOString();
  const technicalRequirements = buildTechnicalRequirements(
    runEvidence,
    options.expectedEvidenceSha256
  );
  const approvalRequirement = evaluateApprovalRequirement(options);
  const requirements = [...technicalRequirements, approvalRequirement];

  const failedTechnical = technicalRequirements.filter(
    (requirement) => requirement.status !== 'PASSED'
  );
  const blockers = failedTechnical.map(
    (requirement) =>
      `${requirement.name} [${requirement.status}]: ${requirement.details ?? 'Requirement not satisfied.'}`
  );
  const status = resolveReleaseStatus(failedTechnical.length, approvalRequirement.status);

  return {
    commitSha,
    status,
    requirements,
    overallScore: runEvidence.score.overallScore,
    blockers,
    evidenceRunId: runEvidence.runId,
    certifiedAt,
    approvedBy: options.approvedBy ?? null,
    approvedAt: options.approvedAt ?? null,
    notes: options.notes ?? null,
  };
}
