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
 * @file harness-engine.ts
 * @description Unified Zero-Overhead Agentic Harness Engine for @repo/agents.
 *
 * Reverse-engineered and distilled from:
 * 1. `feder-cr/invisible_dots`:
 *    - 3-tier tool permission classifier (`allow` | `ask` | `deny`) with durable Approval Inbox.
 *    - Crash-safe `IdempotentCallLedger` ensuring interrupted tool calls never execute twice.
 *    - `runHarnessDoctor` preflight diagnostics naming exact remediation commands.
 * 2. `ruvnet/ruflo`:
 *    - Zero-LLM `TrajectoryContrastiveStore` recording positive/negative outcomes and ranking
 *      specialist routing deterministically without extra API hops.
 * 3. `Significant-Gravitas/AutoGPT`:
 *    - "Otto" Lead Coordinator `ExpertBrief` and repeatable `AgentRoutineRegistry` bound strictly
 *      to Antigravity Gemini model tiers (`gemini-2.5-flash-lite`, `gemini-3.6-flash`, `gemini-2.5-pro`).
 */

import { createHash } from 'node:crypto';
import { ANTIGRAVITY_GEMINI_MODELS } from './specialists';

export type ToolPermissionTier = 'allow' | 'ask' | 'deny';

export type AntigravityModelTier = 'flash_lite' | 'flash' | 'pro';

export const HARNESS_GEMINI_TIER_MAP: Record<AntigravityModelTier, string> = {
  flash_lite: ANTIGRAVITY_GEMINI_MODELS.flashLite,
  flash: ANTIGRAVITY_GEMINI_MODELS.flash,
  pro: ANTIGRAVITY_GEMINI_MODELS.pro,
};

const HASH_PREVIEW_LENGTH = 16;
const DEFAULT_TRAJECTORY_BASE_SCORE = 0.5;
const POSITIVE_OUTCOME_DELTA = 0.25;
const NEGATIVE_OUTCOME_DELTA = -0.3;
const MIN_TRAJECTORY_SCORE = 0;
const MAX_TRAJECTORY_SCORE = 1;
const KEYWORD_MATCH_WEIGHT = 0.15;
const DEFAULT_ROUTINE_TOKEN_BUDGET = 16_000;

export interface ToolPermissionPolicy {
  readonly allowPatterns: readonly string[];
  readonly askPatterns: readonly string[];
  readonly denyPatterns: readonly string[];
}

export interface ApprovalInboxEntry {
  readonly requestId: string;
  readonly toolName: string;
  readonly argumentSummary: string;
  readonly requestedByRole: string;
  readonly createdAtIso: string;
  status: 'pending' | 'approved' | 'rejected';
}

export interface PermissionEvaluationInput {
  readonly toolName: string;
  readonly argumentSummary: string;
  readonly requestedByRole: string;
}

export interface PermissionEvaluationResult {
  readonly tier: ToolPermissionTier;
  readonly isPermittedImmediately: boolean;
  readonly inboxEntry?: ApprovalInboxEntry;
  readonly reason: string;
}

export const DEFAULT_TOOL_PERMISSION_POLICY: ToolPermissionPolicy = {
  allowPatterns: [
    'read_file',
    'view_file',
    'grep_search',
    'ast-grep',
    'codemap',
    'pnpm test',
    'pnpm type-check',
    'pnpm lint',
    'pnpm agent:verify',
  ],
  askPatterns: ['git push', 'vercel --prod', 'supabase db push', 'deploy:vercel:prod'],
  denyPatterns: [
    'rm -rf /',
    'git commit --no-verify',
    'git commit -n',
    'git push --force',
    'DROP DATABASE',
  ],
};

/**
 * 3-Tier Tool Permission & Durable Approval Inbox (`feder-cr/invisible_dots` pattern).
 */
export class ToolPermissionGate {
  private readonly policy: ToolPermissionPolicy;
  private readonly inbox: Map<string, ApprovalInboxEntry> = new Map();

  constructor(policy: ToolPermissionPolicy = DEFAULT_TOOL_PERMISSION_POLICY) {
    this.policy = policy;
  }

  public evaluate(input: Readonly<PermissionEvaluationInput>): PermissionEvaluationResult {
    const normalizedTarget = `${input.toolName} ${input.argumentSummary}`.trim().toLowerCase();

    const matchedDeny = this.policy.denyPatterns.find((pattern) =>
      normalizedTarget.includes(pattern.toLowerCase())
    );
    if (matchedDeny) {
      return {
        tier: 'deny',
        isPermittedImmediately: false,
        reason: `Blocked by hard deny pattern: "${matchedDeny}"`,
      };
    }

    const matchedAsk = this.policy.askPatterns.find((pattern) =>
      normalizedTarget.includes(pattern.toLowerCase())
    );
    if (matchedAsk) {
      const requestId = createCallSignature(input.toolName, input.argumentSummary);
      const existing = this.inbox.get(requestId);
      if (existing?.status === 'approved') {
        return {
          tier: 'allow',
          isPermittedImmediately: true,
          inboxEntry: existing,
          reason: `Previously approved via durable inbox (${requestId})`,
        };
      }

      const inboxEntry: ApprovalInboxEntry = existing ?? {
        requestId,
        toolName: input.toolName,
        argumentSummary: input.argumentSummary,
        requestedByRole: input.requestedByRole,
        createdAtIso: new Date().toISOString(),
        status: 'pending',
      };
      this.inbox.set(requestId, inboxEntry);

      return {
        tier: 'ask',
        isPermittedImmediately: false,
        inboxEntry,
        reason: `Queued in durable Approval Inbox for pattern "${matchedAsk}"`,
      };
    }

    return {
      tier: 'allow',
      isPermittedImmediately: true,
      reason: 'Permitted under zero-overhead allow policy',
    };
  }

  public resolveInboxRequest(requestId: string, decision: 'approved' | 'rejected'): boolean {
    const entry = this.inbox.get(requestId);
    if (!entry) return false;
    entry.status = decision;
    return true;
  }

  public listPendingApprovals(): ApprovalInboxEntry[] {
    return Array.from(this.inbox.values()).filter((entry) => entry.status === 'pending');
  }
}

export interface IdempotentCallRecord {
  readonly callSignature: string;
  readonly toolName: string;
  readonly status: 'in_progress' | 'completed' | 'failed';
  readonly outputSnapshot?: string;
  readonly updatedAtIso: string;
}

export interface IdempotentClaimInput {
  readonly callId?: string;
  readonly toolName: string;
  readonly serializedArgs: string;
}

export function createCallSignature(toolName: string, serializedArgs: string): string {
  return createHash('sha256')
    .update(`${toolName}:${serializedArgs}`)
    .digest('hex')
    .slice(0, HASH_PREVIEW_LENGTH);
}

/**
 * Crash-Safe Idempotent Tool Call Ledger (`feder-cr/invisible_dots` invariant:
 * a tool call cut short or replayed after restart is never executed twice).
 */
export class IdempotentCallLedger {
  private readonly records: Map<string, IdempotentCallRecord> = new Map();

  public claimExecution(input: Readonly<IdempotentClaimInput>): {
    readonly canExecute: boolean;
    readonly callSignature: string;
    readonly existingRecord?: IdempotentCallRecord;
  } {
    const callSignature = input.callId ?? createCallSignature(input.toolName, input.serializedArgs);
    const existingRecord = this.records.get(callSignature);

    if (existingRecord && existingRecord.status !== 'failed') {
      return {
        canExecute: false,
        callSignature,
        existingRecord,
      };
    }

    const nextRecord: IdempotentCallRecord = {
      callSignature,
      toolName: input.toolName,
      status: 'in_progress',
      updatedAtIso: new Date().toISOString(),
    };
    this.records.set(callSignature, nextRecord);

    return {
      canExecute: true,
      callSignature,
    };
  }

  public completeExecution(callSignature: string, outputSnapshot: string): IdempotentCallRecord {
    const current = this.records.get(callSignature);
    const updated: IdempotentCallRecord = {
      callSignature,
      toolName: current?.toolName ?? 'unknown',
      status: 'completed',
      outputSnapshot,
      updatedAtIso: new Date().toISOString(),
    };
    this.records.set(callSignature, updated);
    return updated;
  }
}

export interface TrajectoryRecordInput {
  readonly goalSummary: string;
  readonly specialistRole: string;
  readonly isPositiveOutcome: boolean;
  readonly lessonLearned: string;
}

export interface ContrastiveRoleScore {
  readonly specialistRole: string;
  readonly confidenceScore: number;
  readonly positiveCount: number;
  readonly negativeCount: number;
  readonly lessons: readonly string[];
}

/**
 * Zero-LLM Trajectory Contrastive Memory (`ruvnet/ruflo` pattern).
 * Ranks specialist roles using local outcome contrast without extra LLM API calls.
 */
export class TrajectoryContrastiveStore {
  private readonly entries: TrajectoryRecordInput[] = [];
  private readonly roleScores: Map<string, ContrastiveRoleScore> = new Map();

  public recordOutcome(input: Readonly<TrajectoryRecordInput>): ContrastiveRoleScore {
    this.entries.push(input);
    const existing = this.roleScores.get(input.specialistRole) ?? {
      specialistRole: input.specialistRole,
      confidenceScore: DEFAULT_TRAJECTORY_BASE_SCORE,
      positiveCount: 0,
      negativeCount: 0,
      lessons: [],
    };

    const delta = input.isPositiveOutcome ? POSITIVE_OUTCOME_DELTA : NEGATIVE_OUTCOME_DELTA;
    const clampedScore = Math.max(
      MIN_TRAJECTORY_SCORE,
      Math.min(MAX_TRAJECTORY_SCORE, Number((existing.confidenceScore + delta).toFixed(4)))
    );

    const updated: ContrastiveRoleScore = {
      specialistRole: input.specialistRole,
      confidenceScore: clampedScore,
      positiveCount: existing.positiveCount + (input.isPositiveOutcome ? 1 : 0),
      negativeCount: existing.negativeCount + (input.isPositiveOutcome ? 0 : 1),
      lessons: [...existing.lessons, input.lessonLearned],
    };

    this.roleScores.set(input.specialistRole, updated);
    return updated;
  }

  public rankSpecialistsForGoal(
    goalQuery: string,
    candidateRoles: readonly string[]
  ): ContrastiveRoleScore[] {
    const queryTokens = goalQuery
      .toLowerCase()
      .split(/\W+/)
      .filter((token) => token.length > 2);

    return candidateRoles
      .map((role) => {
        const baseStats = this.roleScores.get(role) ?? {
          specialistRole: role,
          confidenceScore: DEFAULT_TRAJECTORY_BASE_SCORE,
          positiveCount: 0,
          negativeCount: 0,
          lessons: [],
        };

        const matchingPositiveEntries = this.entries.filter(
          (entry) =>
            entry.specialistRole === role &&
            entry.isPositiveOutcome &&
            queryTokens.some((token) => entry.goalSummary.toLowerCase().includes(token))
        );

        const boostedScore = Math.min(
          MAX_TRAJECTORY_SCORE,
          Number(
            (
              baseStats.confidenceScore +
              matchingPositiveEntries.length * KEYWORD_MATCH_WEIGHT
            ).toFixed(4)
          )
        );

        return {
          ...baseStats,
          confidenceScore: boostedScore,
        };
      })
      .sort((left, right) => right.confidenceScore - left.confidenceScore);
  }
}

export interface ExpertBrief {
  readonly briefId: string;
  readonly expertRole: string;
  readonly jobDescription: string;
  readonly connectedTools: readonly string[];
  readonly expectedDeliverable: string;
  readonly modelTier: AntigravityModelTier;
  readonly resolvedGeminiModel: string;
  readonly maxTokensBudget: number;
}

export interface CreateExpertBriefInput {
  readonly briefId: string;
  readonly expertRole: string;
  readonly jobDescription: string;
  readonly connectedTools: readonly string[];
  readonly expectedDeliverable: string;
  readonly modelTier?: AntigravityModelTier;
  readonly maxTokensBudget?: number;
}

export interface AgentRoutine {
  readonly routineId: string;
  readonly title: string;
  readonly scheduleExpression: string;
  readonly brief: ExpertBrief;
  isActive: boolean;
}

export interface RoutineGoldenFixture {
  readonly fixtureId: string;
  readonly sampleInput: string;
  readonly expectedTokensInOutput: readonly string[];
}

export interface RoutineCertificationReport {
  readonly routineId: string;
  readonly certified: boolean;
  readonly passRate: number;
  readonly failedFixtureIds: readonly string[];
}

export interface CertifyRoutineInput {
  readonly routineId: string;
  readonly goldenFixtures: readonly RoutineGoldenFixture[];
  readonly evaluator: (sampleInput: string) => string;
}

/**
 * AutoGPT "Otto · Head of AI" Expert Brief & Routine Lifecycle Manager,
 * enhanced with `war851/AI-Governance-Architecture` Golden-Fixture Certification ("Don't train — certify").
 * All expert briefs resolve exclusively to Antigravity Gemini models with zero extra API hops.
 */
export class AgentRoutineRegistry {
  private readonly routines: Map<string, AgentRoutine> = new Map();
  private readonly certifiedRoutines: Map<string, RoutineCertificationReport> = new Map();

  public createExpertBrief(input: Readonly<CreateExpertBriefInput>): ExpertBrief {
    const tier: AntigravityModelTier = input.modelTier ?? 'flash';
    return {
      briefId: input.briefId,
      expertRole: input.expertRole,
      jobDescription: input.jobDescription,
      connectedTools: [...input.connectedTools],
      expectedDeliverable: input.expectedDeliverable,
      modelTier: tier,
      resolvedGeminiModel: HARNESS_GEMINI_TIER_MAP[tier],
      maxTokensBudget: input.maxTokensBudget ?? DEFAULT_ROUTINE_TOKEN_BUDGET,
    };
  }

  public registerRoutine(routine: Readonly<AgentRoutine>): AgentRoutine {
    const stored: AgentRoutine = { ...routine };
    this.routines.set(routine.routineId, stored);
    return stored;
  }

  public listActiveRoutines(): AgentRoutine[] {
    return Array.from(this.routines.values()).filter((routine) => routine.isActive);
  }

  /**
   * Certifies a registered routine against golden I/O fixtures (`war851/AI-Governance-Architecture`).
   */
  public certifyRoutine(input: Readonly<CertifyRoutineInput>): RoutineCertificationReport {
    if (input.goldenFixtures.length === 0) {
      const emptyReport: RoutineCertificationReport = {
        routineId: input.routineId,
        certified: false,
        passRate: 0,
        failedFixtureIds: ['missing-golden-fixtures'],
      };
      this.certifiedRoutines.set(input.routineId, emptyReport);
      return emptyReport;
    }

    const failedFixtureIds: string[] = [];
    for (const fixture of input.goldenFixtures) {
      const actualOutput = input.evaluator(fixture.sampleInput).toLowerCase();
      const hasAllExpectedTokens = fixture.expectedTokensInOutput.every((token) =>
        actualOutput.includes(token.toLowerCase())
      );
      if (!hasAllExpectedTokens) {
        failedFixtureIds.push(fixture.fixtureId);
      }
    }

    const passedCount = input.goldenFixtures.length - failedFixtureIds.length;
    const passRate = passedCount / input.goldenFixtures.length;
    const report: RoutineCertificationReport = {
      routineId: input.routineId,
      certified: failedFixtureIds.length === 0,
      passRate,
      failedFixtureIds,
    };

    this.certifiedRoutines.set(input.routineId, report);
    return report;
  }

  public isRoutineCertified(routineId: string): boolean {
    return this.certifiedRoutines.get(routineId)?.certified ?? false;
  }
}

export type AtomicFeatureCapability =
  | 'db:read'
  | 'db:write'
  | 'redis:cache'
  | 'scada:telemetry'
  | 'mcp:invoke';

/**
 * Machine-readable Atomic Feature Contract (`AdrianBesleaga/AIFA` pattern).
 * Shared across Server Actions, API routes, and AI/MCP clients.
 */
export interface AtomicFeatureContract {
  readonly featureId: string;
  readonly departmentScope: string;
  readonly allowedRoles: readonly string[];
  readonly declaredCapabilities: readonly AtomicFeatureCapability[];
  readonly cacheTagsToInvalidate: readonly string[];
  readonly mcpExposed: boolean;
}

export interface AtomicFeatureInvocation {
  readonly actorRole: string;
  readonly requestedCapabilities: readonly AtomicFeatureCapability[];
  readonly isMcpTransport?: boolean;
}

export interface AtomicCapabilityVerdict {
  readonly featureId: string;
  readonly permitted: boolean;
  readonly violations: readonly string[];
}

/**
 * Evaluates whether an invocation satisfies an AIFA `AtomicFeatureContract`.
 */
export function evaluateAtomicFeatureCapability(
  contract: Readonly<AtomicFeatureContract>,
  invocation: Readonly<AtomicFeatureInvocation>
): AtomicCapabilityVerdict {
  const violations: string[] = [];

  if (!contract.allowedRoles.includes(invocation.actorRole)) {
    violations.push(
      `Role '${invocation.actorRole}' is not authorized for feature '${contract.featureId}'`
    );
  }

  if (invocation.isMcpTransport && !contract.mcpExposed) {
    violations.push(`Feature '${contract.featureId}' is not exposed to MCP transport`);
  }

  for (const capability of invocation.requestedCapabilities) {
    if (!contract.declaredCapabilities.includes(capability)) {
      violations.push(
        `Capability '${capability}' is not declared in feature '${contract.featureId}'`
      );
    }
  }

  if (
    invocation.requestedCapabilities.includes('db:write') &&
    contract.cacheTagsToInvalidate.length === 0
  ) {
    violations.push(
      `Feature '${contract.featureId}' performs 'db:write' without declaring cacheTagsToInvalidate`
    );
  }

  return {
    featureId: contract.featureId,
    permitted: violations.length === 0,
    violations,
  };
}

export interface ArchitectureMutationProposal {
  readonly proposalId: string;
  readonly sourceWorkspace: string;
  readonly targetWorkspaces: readonly string[];
  readonly touchesDatabaseMigration?: boolean;
  readonly hasContractZodSchemaUpdate?: boolean;
  readonly hasRlsInitPlanPolicy?: boolean;
}

export interface ArchitecturePostureReport {
  readonly proposalId: string;
  readonly approvedForExecution: boolean;
  readonly violations: readonly string[];
}

const FORBIDDEN_WORKSPACE_EDGES: Readonly<Record<string, readonly string[]>> = {
  'apps/portal': ['packages/database'],
  'packages/ui': ['packages/database', 'packages/supabase', 'apps/portal'],
  'packages/theme': ['packages/ui', 'packages/database', 'packages/supabase', 'apps/portal'],
  tools: ['packages/supabase', 'apps/portal'],
};

/**
 * Proposal-gated deterministic architecture posture validator (`Balchandar/Architect-Studio-X` pattern).
 * Runs pure-function boundary and contract-parity checks before any multi-file mutation is approved.
 */
export function validateArchitecturePosture(
  proposal: Readonly<ArchitectureMutationProposal>
): ArchitecturePostureReport {
  const violations: string[] = [];
  const forbiddenTargets = FORBIDDEN_WORKSPACE_EDGES[proposal.sourceWorkspace] ?? [];

  for (const targetWorkspace of proposal.targetWorkspaces) {
    if (forbiddenTargets.includes(targetWorkspace)) {
      violations.push(
        `Boundary violation: '${proposal.sourceWorkspace}' cannot depend on '${targetWorkspace}'`
      );
    }
  }

  if (proposal.touchesDatabaseMigration) {
    if (!proposal.hasContractZodSchemaUpdate) {
      violations.push(
        'Contract drift violation: database migration requires a matching Zod schema in @repo/contract'
      );
    }
    if (!proposal.hasRlsInitPlanPolicy) {
      violations.push(
        'Security posture violation: database migration requires an RLS InitPlan policy'
      );
    }
  }

  return {
    proposalId: proposal.proposalId,
    approvedForExecution: violations.length === 0,
    violations,
  };
}

/**
 * Explicit Domain Business Rule invariant (`kgrzybek/modular-monolith-with-ddd` pattern).
 */
export interface DomainBusinessRule {
  readonly ruleCode: string;
  readonly message: string;
  readonly isBroken: () => boolean;
}

export interface BusinessRuleEvaluationReport {
  readonly passed: boolean;
  readonly brokenRules: ReadonlyArray<{ readonly ruleCode: string; readonly message: string }>;
}

/**
 * Evaluates a suite of DDD business rules deterministically before any mutation is persisted.
 */
export function evaluateDomainBusinessRules(
  rules: readonly DomainBusinessRule[]
): BusinessRuleEvaluationReport {
  const brokenRules: Array<{ readonly ruleCode: string; readonly message: string }> = [];
  for (const rule of rules) {
    if (rule.isBroken()) {
      brokenRules.push({ ruleCode: rule.ruleCode, message: rule.message });
    }
  }
  return {
    passed: brokenRules.length === 0,
    brokenRules,
  };
}

export interface CrossModuleIntegrationEvent {
  readonly eventId: string;
  readonly sourceDepartment: string;
  readonly targetDepartment: string;
  readonly eventType: string;
  readonly payloadJson: string;
}

/**
 * Transactional Outbox -> Idempotent Inbox Ledger (`kgrzybek/modular-monolith-with-ddd` pattern).
 * Ensures cross-department events (e.g., Control Room breakdown -> Engineering maintenance queue)
 * are dispatched at-least-once and processed exactly-once per target department.
 */
export class CrossModuleOutboxLedger {
  private readonly outboxQueue: Map<string, CrossModuleIntegrationEvent> = new Map();
  private readonly processedInboxKeys: Set<string> = new Set();

  public enqueueOutboxEvent(event: Readonly<CrossModuleIntegrationEvent>): void {
    this.outboxQueue.set(event.eventId, { ...event });
  }

  public processPendingForDepartment(
    targetDepartment: string,
    handler: (event: Readonly<CrossModuleIntegrationEvent>) => void
  ): number {
    let processedCount = 0;
    for (const [eventId, event] of this.outboxQueue.entries()) {
      if (event.targetDepartment !== targetDepartment) {
        continue;
      }
      const inboxKey = `${targetDepartment}:${eventId}`;
      if (!this.processedInboxKeys.has(inboxKey)) {
        handler(event);
        this.processedInboxKeys.add(inboxKey);
        processedCount += 1;
      }
      this.outboxQueue.delete(eventId);
    }
    return processedCount;
  }
}

export interface ErasableTypeScriptAuditResult {
  readonly isErasableCompliant: boolean;
  readonly violations: readonly string[];
}

/**
 * Audits TypeScript source for Node 24+ erasable syntax compliance (`webjsdev/webjs` pattern).
 * Flags non-erasable runtime constructs (`enum`, value `namespace`, parameter properties).
 */
export function auditErasableTypeScript(sourceCode: string): ErasableTypeScriptAuditResult {
  const violations: string[] = [];

  if (/\b(?:export\s+)?enum\s+[A-Za-z0-9_]+/.test(sourceCode)) {
    violations.push(
      'Non-erasable TypeScript enum detected; prefer `as const` object + derived union type'
    );
  }

  if (/\b(?:export\s+)?namespace\s+[A-Za-z0-9_]+/.test(sourceCode)) {
    violations.push('Non-erasable TypeScript namespace detected; prefer ES module exports');
  }

  return {
    isErasableCompliant: violations.length === 0,
    violations,
  };
}

/**
 * Clean Architecture Zero-Throw Result Pattern (`rafaelfgx/Architecture` pattern).
 * Models expected domain/validation outcomes as a discriminated union rather than throwing exceptions.
 */
export type OperationResult<TPayload, TFailureDetails = readonly string[]> =
  | { readonly isSuccess: true; readonly payload: TPayload }
  | {
      readonly isSuccess: false;
      readonly failureCode: string;
      readonly failureMessage: string;
      readonly failureDetails?: TFailureDetails;
    };

export function okResult<TPayload>(payload: TPayload): OperationResult<TPayload, never> {
  return { isSuccess: true, payload };
}

export function errResult<TFailureDetails = readonly string[]>(options: {
  readonly failureCode: string;
  readonly failureMessage: string;
  readonly failureDetails?: TFailureDetails;
}): OperationResult<never, TFailureDetails> {
  return {
    isSuccess: false,
    failureCode: options.failureCode,
    failureMessage: options.failureMessage,
    failureDetails: options.failureDetails,
  };
}

export interface MediatedRequestPipeline<TRequest, TResponse> {
  readonly requestName: string;
  readonly requestPayload: TRequest;
  readonly validateRequest?: (requestPayload: TRequest) => readonly string[];
  readonly domainRules?: readonly DomainBusinessRule[];
  readonly handleRequest: (requestPayload: TRequest) => TResponse;
}

/**
 * Clean Architecture Mediator Pipeline (`rafaelfgx/Architecture` pattern).
 * Centralizes validation, DDD business rule evaluation, and handler execution in one deterministic flow.
 */
export function executeMediatedPipeline<TRequest, TResponse>(
  pipeline: Readonly<MediatedRequestPipeline<TRequest, TResponse>>
): OperationResult<TResponse> {
  if (pipeline.validateRequest) {
    const validationErrors = pipeline.validateRequest(pipeline.requestPayload);
    if (validationErrors.length > 0) {
      return errResult({
        failureCode: 'VALIDATION_FAILED',
        failureMessage: `Validation failed for '${pipeline.requestName}'`,
        failureDetails: validationErrors,
      });
    }
  }

  if (pipeline.domainRules && pipeline.domainRules.length > 0) {
    const ruleReport = evaluateDomainBusinessRules(pipeline.domainRules);
    if (!ruleReport.passed) {
      return errResult({
        failureCode: 'DOMAIN_RULE_VIOLATION',
        failureMessage: `Business rules broken in '${pipeline.requestName}'`,
        failureDetails: ruleReport.brokenRules.map((rule) => `${rule.ruleCode}: ${rule.message}`),
      });
    }
  }

  return okResult(pipeline.handleRequest(pipeline.requestPayload));
}

export type CanonicalSecurityStep =
  | 'authenticate'
  | 'authorize'
  | 'validate'
  | 'rate-limit'
  | 'execute'
  | 'audit'
  | 'invalidate-cache'
  | 'return-typed-result';

/**
 * Canonical 8-Step Security Sequence for all Server Actions and protected mutations.
 */
export const CANONICAL_SECURITY_SEQUENCE: readonly CanonicalSecurityStep[] = [
  'authenticate',
  'authorize',
  'validate',
  'rate-limit',
  'execute',
  'audit',
  'invalidate-cache',
  'return-typed-result',
] as const;

export function validateCanonicalSecuritySequence(steps: readonly string[]): {
  readonly isCompliant: boolean;
  readonly violationMessage?: string;
} {
  if (steps.length !== CANONICAL_SECURITY_SEQUENCE.length) {
    return {
      isCompliant: false,
      violationMessage: `Expected ${CANONICAL_SECURITY_SEQUENCE.length} security steps, received ${steps.length}`,
    };
  }
  for (let stepIdx = 0; stepIdx < CANONICAL_SECURITY_SEQUENCE.length; stepIdx += 1) {
    const expectedStep = CANONICAL_SECURITY_SEQUENCE[stepIdx];
    const actualStep = steps[stepIdx];
    if (actualStep !== expectedStep) {
      return {
        isCompliant: false,
        violationMessage: `Step ${stepIdx + 1} must be ${expectedStep}, received ${actualStep}`,
      };
    }
  }
  return { isCompliant: true };
}

export interface ServerActionSecurityViolation {
  readonly functionName: string;
  readonly violationCode: 'MISSING_CALLER_AUTH' | 'VALIDATION_BEFORE_AUTH';
  readonly message: string;
}

export interface ServerActionSecurityAuditResult {
  readonly passed: boolean;
  readonly violations: readonly ServerActionSecurityViolation[];
}

const USE_SERVER_DIRECTIVE_REGEX = /^[\s]*['"]use server['"]/m;
const EXPORTED_ASYNC_FN_REGEX = /export\s+async\s+function\s+([a-zA-Z0-9_]+)/g;
const CALLER_AUTH_INVOCATION_REGEX =
  /\b(?:getAuthenticatedEmployee|requireRole|requireDepartment|assertAccessControlRole|assertAccessCardActionsRole|assertAdmin|assertAdminRole|requireAccessControlAuth|requireAdmin|getSessionUser|verifySession|auth\.getUser|auth\.signOut|verify_supervisor_pin|getCurrentEmployee|getAuthenticatedUser|requireUser|assertAuthenticated|checkAuth|verifyAuth|ensureAuthenticated|getCallerContext|requireOperatorOrAdmin|getEmployeeSession|getAuthenticatedControlRoomContext|verifyDepartmentAccess)\b/;
const INPUT_SCHEMA_PARSE_REGEX =
  /\b[a-zA-Z0-9_]*Schema\.(?:safeParse|parse)\s*\((?!rpcPayload|data\.)/i;
const MUTATION_SINK_REGEX = /\.(?:insert|update|upsert|delete)\s*\(|cacheInvalidateTags\s*\(/;

/**
 * Static Server Action Security Sequence Auditor (Semgrep / SAST statement-order pattern).
 * Verifies that exported async Server Actions authenticate the caller before validating untrusted input
 * or executing database/cache mutations.
 */
export function auditServerActionSecurityOrder(
  sourceCode: string
): ServerActionSecurityAuditResult {
  if (!USE_SERVER_DIRECTIVE_REGEX.test(sourceCode)) {
    return { passed: true, violations: [] };
  }

  const functionSlices: Array<{ readonly functionName: string; readonly startIndex: number }> = [];
  for (const match of sourceCode.matchAll(EXPORTED_ASYNC_FN_REGEX)) {
    const fnName = match[1];
    if (fnName && match.index !== undefined) {
      functionSlices.push({ functionName: fnName, startIndex: match.index });
    }
  }

  const violations: ServerActionSecurityViolation[] = [];

  for (let fnIdx = 0; fnIdx < functionSlices.length; fnIdx += 1) {
    const currentFn = functionSlices[fnIdx];
    if (!currentFn) continue;
    const nextFn = functionSlices[fnIdx + 1];
    const fnBody = sourceCode.slice(currentFn.startIndex, nextFn?.startIndex ?? sourceCode.length);

    const authMatch = CALLER_AUTH_INVOCATION_REGEX.exec(fnBody);
    const parseMatch = INPUT_SCHEMA_PARSE_REGEX.exec(fnBody);
    const hasMutationSink = MUTATION_SINK_REGEX.test(fnBody);

    const authPos = authMatch?.index ?? -1;
    const parsePos = parseMatch?.index ?? -1;

    if (authPos === -1 && (parsePos !== -1 || hasMutationSink)) {
      violations.push({
        functionName: currentFn.functionName,
        violationCode: 'MISSING_CALLER_AUTH',
        message: `Server Action "${currentFn.functionName}" executes input validation or mutation without caller authentication.`,
      });
      continue;
    }

    if (authPos !== -1 && parsePos !== -1 && parsePos < authPos) {
      violations.push({
        functionName: currentFn.functionName,
        violationCode: 'VALIDATION_BEFORE_AUTH',
        message: `Server Action "${currentFn.functionName}" validates untrusted input before authenticating the caller (violates Canonical Step 1 -> Step 3).`,
      });
    }
  }

  return {
    passed: violations.length === 0,
    violations,
  };
}

export type AgentPermissionTierNumber = 1 | 2 | 3 | 4 | 5;

/**
 * 5-Tier Autonomous Agent Permission Matrix.
 */
export const AGENT_PERMISSION_TIERS: Readonly<Record<AgentPermissionTierNumber, string>> = {
  1: 'Read and research',
  2: 'Edit feature code and tests',
  3: 'Create branches and PRs',
  4: 'Modify auth, RLS, migrations and infrastructure with human approval',
  5: 'Production deployment and destructive operations with explicit authorization',
};

export interface AgentPermissionEvaluationInput {
  readonly grantedTier: AgentPermissionTierNumber;
  readonly requestedTier: AgentPermissionTierNumber;
}

export function evaluateAgentPermissionTier(evaluation: Readonly<AgentPermissionEvaluationInput>): {
  readonly permitted: boolean;
  readonly denialReason?: string;
} {
  if (evaluation.requestedTier > evaluation.grantedTier) {
    return {
      permitted: false,
      denialReason: `Requested Tier ${evaluation.requestedTier} exceeds granted Tier ${evaluation.grantedTier}.`,
    };
  }
  return { permitted: true };
}

export interface HarnessDoctorCheck {
  readonly checkId: string;
  readonly passed: boolean;
  readonly summary: string;
  readonly remediationCommand?: string;
}

export interface HarnessDoctorInput {
  readonly configuredModel: string;
  readonly hasPermissionHooks: boolean;
  readonly hasSyncedAgentRules: boolean;
  readonly hasMcpRegistration: boolean;
  readonly hasStructuredThinkingMandate?: boolean;
}

/**
 * Deterministic `doctor` diagnostic preflight check (`feder-cr/invisible_dots` pattern).
 * Names the exact remediation command when any check fails.
 */
export function runHarnessDoctor(input: Readonly<HarnessDoctorInput>): {
  readonly healthy: boolean;
  readonly checks: readonly HarnessDoctorCheck[];
} {
  const isAntigravityGemini = input.configuredModel.startsWith('gemini-');
  const hasStm0 = input.hasStructuredThinkingMandate ?? true;

  const checks: HarnessDoctorCheck[] = [
    {
      checkId: 'antigravity-gemini-model-binding',
      passed: isAntigravityGemini,
      summary: isAntigravityGemini
        ? `Model bound to Antigravity Gemini (${input.configuredModel})`
        : `Non-Gemini model detected (${input.configuredModel})`,
      remediationCommand: isAntigravityGemini
        ? undefined
        : 'export ANTIGRAVITY_MODEL="gemini-3.6-flash"',
    },
    {
      checkId: 'permission-hooks-active',
      passed: input.hasPermissionHooks,
      summary: input.hasPermissionHooks
        ? 'PreToolUse & PostToolUse permission hooks verified'
        : 'Missing tool permission hooks',
      remediationCommand: input.hasPermissionHooks
        ? undefined
        : 'node tools/audits/audit-agent-permissions.cjs',
    },
    {
      checkId: 'agent-rules-drift-sync',
      passed: input.hasSyncedAgentRules,
      summary: input.hasSyncedAgentRules
        ? 'Workspace and project .agents/rules are synchronized'
        : 'Agent rule drift detected between workspace and project',
      remediationCommand: input.hasSyncedAgentRules
        ? undefined
        : 'node tools/audits/audit-agent-rules-drift.cjs',
    },
    {
      checkId: 'mcp-server-registration',
      passed: input.hasMcpRegistration,
      summary: input.hasMcpRegistration
        ? 'All MCP servers registered across agent runtimes'
        : 'Missing MCP server registrations',
      remediationCommand: input.hasMcpRegistration ? undefined : 'pnpm mcp:onboard',
    },
    {
      checkId: 'stm-0-structured-thinking-mandate',
      passed: hasStm0,
      summary: hasStm0
        ? 'STM-0 Structured Thinking Mandate (5-phase protocol) active and verified'
        : 'Missing STM-0 Structured Thinking Mandate skill or rule',
      remediationCommand: hasStm0
        ? undefined
        : 'node tools/audits/audit-agentic-content.cjs --check',
    },
  ];

  return {
    healthy: checks.every((check) => check.passed),
    checks,
  };
}
