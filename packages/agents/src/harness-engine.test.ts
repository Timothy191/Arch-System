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

jest.mock('@babel/core', () => ({ parseSync: () => null, traverse: () => undefined }), {
  virtual: true,
});

import {
  AGENT_PERMISSION_TIERS,
  AgentRoutineRegistry,
  auditErasableTypeScript,
  auditServerActionSecurityOrder,
  CANONICAL_SECURITY_SEQUENCE,
  CrossModuleOutboxLedger,
  errResult,
  evaluateAgentPermissionTier,
  evaluateAtomicFeatureCapability,
  evaluateDomainBusinessRules,
  executeMediatedPipeline,
  HARNESS_GEMINI_TIER_MAP,
  IdempotentCallLedger,
  okResult,
  runHarnessDoctor,
  ToolPermissionGate,
  TrajectoryContrastiveStore,
  validateArchitecturePosture,
  validateCanonicalSecuritySequence,
} from './harness-engine';
import { AgentPillarEnvelope } from './prompt-envelope';
import { QualityGate } from './quality-gate';

describe('Unified Agentic Harness Engine (AutoGPT + RuFlo + invisible_dots)', () => {
  describe('Given ToolPermissionGate (invisible_dots 3-tier permission & inbox)', () => {
    it('When a tool matches allow, ask, or deny patterns, Then it routes deterministically and queues ask in durable inbox', () => {
      const gate = new ToolPermissionGate();

      const allowRes = gate.evaluate({
        toolName: 'pnpm test',
        argumentSummary: '--filter @repo/agents',
        requestedByRole: 'securityAndQualityGate',
      });
      expect(allowRes.tier).toBe('allow');
      expect(allowRes.isPermittedImmediately).toBe(true);

      const denyRes = gate.evaluate({
        toolName: 'bash',
        argumentSummary: 'git commit --no-verify -m "skip"',
        requestedByRole: 'uiEngineer',
      });
      expect(denyRes.tier).toBe('deny');
      expect(denyRes.isPermittedImmediately).toBe(false);

      const askRes = gate.evaluate({
        toolName: 'vercel --prod',
        argumentSummary: 'deploy portal',
        requestedByRole: 'deploymentSentinel',
      });
      expect(askRes.tier).toBe('ask');
      expect(askRes.isPermittedImmediately).toBe(false);
      expect(gate.listPendingApprovals()).toHaveLength(1);

      const requestId = askRes.inboxEntry?.requestId ?? '';
      expect(gate.resolveInboxRequest(requestId, 'approved')).toBe(true);

      const recheckRes = gate.evaluate({
        toolName: 'vercel --prod',
        argumentSummary: 'deploy portal',
        requestedByRole: 'deploymentSentinel',
      });
      expect(recheckRes.tier).toBe('allow');
      expect(recheckRes.isPermittedImmediately).toBe(true);
    });
  });

  describe('Given IdempotentCallLedger (invisible_dots crash-safe idempotency)', () => {
    it('When a tool call is claimed and completed, Then replay after restart never executes it twice', () => {
      const ledger = new IdempotentCallLedger();
      const firstClaim = ledger.claimExecution({
        toolName: 'write_file',
        serializedArgs: '{"path":"schema.sql"}',
      });

      expect(firstClaim.canExecute).toBe(true);
      ledger.completeExecution(firstClaim.callSignature, 'MIGRATION_APPLIED');

      const duplicateClaim = ledger.claimExecution({
        toolName: 'write_file',
        serializedArgs: '{"path":"schema.sql"}',
      });
      expect(duplicateClaim.canExecute).toBe(false);
      expect(duplicateClaim.existingRecord?.outputSnapshot).toBe('MIGRATION_APPLIED');
    });
  });

  describe('Given TrajectoryContrastiveStore (RuFlo zero-LLM contrastive learning)', () => {
    it('When positive and negative outcomes are recorded, Then specialists are ranked locally with zero LLM calls', () => {
      const store = new TrajectoryContrastiveStore();

      store.recordOutcome({
        goalSummary: 'Optimize PostgreSQL RLS initplan policy',
        specialistRole: 'databaseArchitect',
        isPositiveOutcome: true,
        lessonLearned: 'Wrap auth.uid() in scalar subquery for InitPlan caching',
      });

      store.recordOutcome({
        goalSummary: 'Optimize PostgreSQL RLS initplan policy',
        specialistRole: 'uiEngineer',
        isPositiveOutcome: false,
        lessonLearned: 'UI specialist cannot modify SQL migrations',
      });

      const ranked = store.rankSpecialistsForGoal('PostgreSQL RLS migration', [
        'uiEngineer',
        'databaseArchitect',
      ]);

      expect(ranked[0]?.specialistRole).toBe('databaseArchitect');
      expect(ranked[0]?.confidenceScore).toBeGreaterThan(ranked[1]?.confidenceScore ?? 0);
    });
  });

  describe('Given AgentRoutineRegistry (AutoGPT Otto Expert Briefs & Gemini model routing)', () => {
    it('When creating an expert brief and routine, Then all tiers resolve strictly to Antigravity Gemini models', () => {
      const registry = new AgentRoutineRegistry();
      const brief = registry.createExpertBrief({
        briefId: 'brief-shift-audit',
        expertRole: 'Database & Storage Architect',
        jobDescription: 'Verify shift closeout RPC and RLS InitPlan parity',
        connectedTools: ['read_file', 'pnpm audit:rls'],
        expectedDeliverable: 'Zero-drift RLS verification report',
        modelTier: 'pro',
      });

      expect(brief.resolvedGeminiModel).toBe(HARNESS_GEMINI_TIER_MAP.pro);

      registry.registerRoutine({
        routineId: 'routine-shift-audit',
        title: 'Shift Closeout RLS Routine',
        scheduleExpression: '0 */6 * * *',
        brief,
        isActive: true,
      });

      expect(registry.listActiveRoutines()).toHaveLength(1);
    });
  });

  describe('Given runHarnessDoctor (invisible_dots diagnostic preflight)', () => {
    it('When a check fails, Then it reports the exact remediation command', () => {
      const unhealthy = runHarnessDoctor({
        configuredModel: 'gpt-4o-mini',
        hasPermissionHooks: true,
        hasSyncedAgentRules: true,
        hasMcpRegistration: false,
        hasStructuredThinkingMandate: false,
      });

      expect(unhealthy.healthy).toBe(false);
      const modelCheck = unhealthy.checks.find(
        (check) => check.checkId === 'antigravity-gemini-model-binding'
      );
      expect(modelCheck?.passed).toBe(false);
      expect(modelCheck?.remediationCommand).toContain('ANTIGRAVITY_MODEL="gemini-3.6-flash"');

      const stmCheck = unhealthy.checks.find(
        (check) => check.checkId === 'stm-0-structured-thinking-mandate'
      );
      expect(stmCheck?.passed).toBe(false);
      expect(stmCheck?.remediationCommand).toContain('audit-agentic-content.cjs --check');
    });
  });

  describe('Given STM-0 Structured Thinking Mandate (QualityGate & AgentPillarEnvelope)', () => {
    it('When validating agent output, Then Format A (<structured-thinking>) and Format C (AGENT_TRACER Phase 1..5) pass while unreasoned outputs fail with THINKING_MISSING', () => {
      const formatA = `
<structured-thinking>
## Phase 1: Situational Comprehension
Understand Control Room SCADA telemetry flow.
## Phase 2: Evidence Gathering
Inspected AlertPanel.tsx and ControlRoomSummaryGridClient.tsx.
## Phase 3: Solution Design
Compared inline separator vs component wrapper.
## Phase 4: Pre-Commit Criticism
Checked Tailwind 20-class limit and light-mode tokens.
## Phase 5: Execution Contract
Verify with pnpm test and pnpm agent:verify.
</structured-thinking>
`;
      const validA = QualityGate.validateStructuredThinking(formatA);
      expect(validA.compliant).toBe(true);
      expect(validA.detectedFormat).toBe('format-a-inline');
      expect(validA.completedPhases).toHaveLength(5);

      const formatC = `
- **Phase 1 (Comprehension)**: Update Control Room KPI cards.
- **Phase 2 (Evidence)**: Inspected ControlRoomSummaryGridClient.tsx.
- **Phase 3 (Design)**: Added gradient separator underneath metric values.
- **Phase 4 (Criticism)**: Verified zero regressions in ControlRoomPanels.test.tsx.
- **Phase 5 (Contract)**: Modified ControlRoomSummaryGridClient.tsx.
`;
      const validC = QualityGate.validateStructuredThinking(formatC);
      expect(validC.compliant).toBe(true);
      expect(validC.detectedFormat).toBe('format-c-tracer');

      const missingThinking = QualityGate.validateStructuredThinking('const x = 1;');
      expect(missingThinking.compliant).toBe(false);
      expect(missingThinking.violationCode).toBe('THINKING_MISSING');

      const incompletePhases = QualityGate.validateStructuredThinking(
        '<structured-thinking>Phase 1: Comprehension only</structured-thinking>'
      );
      expect(incompletePhases.compliant).toBe(false);
      expect(incompletePhases.violationCode).toBe('INCOMPLETE_STM_PHASES');
      expect(incompletePhases.missingPhases.length).toBeGreaterThan(0);
    });

    it('When compiling AgentPillarEnvelope system prompt, Then Section 5B STM-0 protocol is embedded', () => {
      const prompt = AgentPillarEnvelope.compileSystemPrompt({
        identity: {
          name: 'test-specialist',
          mode: 'subagent',
          routingDescription: 'Test STM-0 prompt compilation',
        },
        runtime: {},
        permissions: {
          allowedTools: ['read_file'],
          filesystemAccess: 'read_only',
          bashAllowed: false,
        },
        scope: {
          includePaths: ['packages/agents/**'],
        },
      });

      expect(prompt).toContain('### 5B. STRUCTURED THINKING MANDATE (STM-0 PROTOCOL)');
      expect(prompt).toContain('MTP-1: PHASE 1 (COMPREHENSION)');
      expect(prompt).toContain('MTP-5: PHASE 5 (EXECUTION CONTRACT)');
    });
  });

  describe('Given Golden-Fixture Routine Certification (war851/AI-Governance-Architecture pattern)', () => {
    it('When a routine passes all golden fixtures, Then isRoutineCertified returns true', () => {
      const registry = new AgentRoutineRegistry();
      const report = registry.certifyRoutine({
        routineId: 'routine-shift-audit',
        goldenFixtures: [
          {
            fixtureId: 'rls-initplan-check',
            sampleInput: 'CREATE POLICY shift_select ON shifts USING (user_id = auth.uid());',
            expectedTokensInOutput: ['scalar subquery', '(select auth.uid())'],
          },
        ],
        evaluator: () => 'Wrap auth.uid() in a scalar subquery: (select auth.uid())',
      });

      expect(report.certified).toBe(true);
      expect(report.passRate).toBe(1);
      expect(registry.isRoutineCertified('routine-shift-audit')).toBe(true);
    });
  });

  describe('Given AtomicFeatureContract (AdrianBesleaga/AIFA pattern)', () => {
    it('When an invocation requests undeclared capabilities or lacks cache tags on db:write, Then it rejects with explicit violations', () => {
      const shiftCloseoutContract = {
        featureId: 'control-room.shift-closeout',
        departmentScope: 'control-room',
        allowedRoles: ['supervisor', 'admin'],
        declaredCapabilities: ['db:read', 'db:write', 'redis:cache'] as const,
        cacheTagsToInvalidate: ['dept:control-room:shift_closeout'],
        mcpExposed: false,
      };

      const validVerdict = evaluateAtomicFeatureCapability(shiftCloseoutContract, {
        actorRole: 'supervisor',
        requestedCapabilities: ['db:write'],
      });
      expect(validVerdict.permitted).toBe(true);

      const unauthorizedVerdict = evaluateAtomicFeatureCapability(shiftCloseoutContract, {
        actorRole: 'viewer',
        requestedCapabilities: ['scada:telemetry'],
        isMcpTransport: true,
      });
      expect(unauthorizedVerdict.permitted).toBe(false);
      expect(unauthorizedVerdict.violations).toHaveLength(3);
    });
  });

  describe('Given validateArchitecturePosture (Balchandar/Architect-Studio-X pattern)', () => {
    it('When a proposal violates workspace boundaries or lacks Zod/RLS parity on migrations, Then it blocks execution deterministically', () => {
      const invalidProposal = validateArchitecturePosture({
        proposalId: 'prop-invalid-layer',
        sourceWorkspace: 'packages/ui',
        targetWorkspaces: ['packages/database', 'packages/theme'],
        touchesDatabaseMigration: true,
        hasContractZodSchemaUpdate: false,
        hasRlsInitPlanPolicy: false,
      });

      expect(invalidProposal.approvedForExecution).toBe(false);
      expect(invalidProposal.violations).toHaveLength(3);

      const validProposal = validateArchitecturePosture({
        proposalId: 'prop-valid-feature',
        sourceWorkspace: 'apps/portal',
        targetWorkspaces: ['packages/supabase', 'packages/ui'],
        touchesDatabaseMigration: true,
        hasContractZodSchemaUpdate: true,
        hasRlsInitPlanPolicy: true,
      });

      expect(validProposal.approvedForExecution).toBe(true);
      expect(validProposal.violations).toHaveLength(0);
    });
  });

  describe('Given DDD DomainBusinessRule & CrossModuleOutboxLedger (kgrzybek/modular-monolith-with-ddd pattern)', () => {
    it('When evaluating business rules and dispatching cross-department outbox events, Then broken rules are caught and inbox processing is idempotent', () => {
      const ruleReport = evaluateDomainBusinessRules([
        {
          ruleCode: 'SHIFT_CLOSEOUT_UNRESOLVED_BREAKDOWN',
          message: 'Shift cannot close while critical haul truck breakdown is open',
          isBroken: () => true,
        },
        {
          ruleCode: 'MACHINE_HOURS_MONOTONIC',
          message: 'Closing SMR hours must exceed opening SMR hours',
          isBroken: () => false,
        },
      ]);

      expect(ruleReport.passed).toBe(false);
      expect(ruleReport.brokenRules).toHaveLength(1);
      expect(ruleReport.brokenRules[0]?.ruleCode).toBe('SHIFT_CLOSEOUT_UNRESOLVED_BREAKDOWN');

      const outboxLedger = new CrossModuleOutboxLedger();
      outboxLedger.enqueueOutboxEvent({
        eventId: 'evt-breakdown-101',
        sourceDepartment: 'control-room',
        targetDepartment: 'engineering',
        eventType: 'critical_breakdown_logged',
        payloadJson: '{"machineId":"CAT-777G-04"}',
      });

      const receivedEvents: string[] = [];
      const firstRunCount = outboxLedger.processPendingForDepartment('engineering', (event) => {
        receivedEvents.push(event.eventId);
      });
      expect(firstRunCount).toBe(1);
      expect(receivedEvents).toEqual(['evt-breakdown-101']);

      // Re-enqueue duplicate event ID and verify idempotent inbox deduplication
      outboxLedger.enqueueOutboxEvent({
        eventId: 'evt-breakdown-101',
        sourceDepartment: 'control-room',
        targetDepartment: 'engineering',
        eventType: 'critical_breakdown_logged',
        payloadJson: '{"machineId":"CAT-777G-04"}',
      });
      const replayCount = outboxLedger.processPendingForDepartment('engineering', (event) => {
        receivedEvents.push(event.eventId);
      });
      expect(replayCount).toBe(0);
      expect(receivedEvents).toHaveLength(1);
    });
  });

  describe('Given auditErasableTypeScript (webjsdev/webjs Node 24+ erasable syntax pattern)', () => {
    it('When source contains runtime enum or namespace, Then it flags non-erasable constructs while passing as-const unions', () => {
      const nonErasable = auditErasableTypeScript(
        'export enum ShiftStatus { Open = "OPEN" }\nnamespace Legacy {}'
      );
      expect(nonErasable.isErasableCompliant).toBe(false);
      expect(nonErasable.violations).toHaveLength(2);

      const erasable = auditErasableTypeScript(
        "export const SHIFT_STATUS = { open: 'OPEN' } as const;\nexport type ShiftStatus = (typeof SHIFT_STATUS)[keyof typeof SHIFT_STATUS];"
      );
      expect(erasable.isErasableCompliant).toBe(true);
      expect(erasable.violations).toHaveLength(0);
    });
  });

  describe('Given executeMediatedPipeline (rafaelfgx/Architecture Clean Architecture Result & Mediator pattern)', () => {
    it('When validation or domain rules fail, Then it short-circuits with errResult without throwing', () => {
      const validationFailure = executeMediatedPipeline({
        requestName: 'SubmitBlastPattern',
        requestPayload: { holeCount: 0 },
        validateRequest: (payload) =>
          payload.holeCount <= 0 ? ['holeCount must be positive'] : [],
        handleRequest: (payload) => ({ committedHoles: payload.holeCount }),
      });

      expect(validationFailure.isSuccess).toBe(false);
      if (!validationFailure.isSuccess) {
        expect(validationFailure.failureCode).toBe('VALIDATION_FAILED');
        expect(validationFailure.failureDetails).toContain('holeCount must be positive');
      }

      const successOutcome = executeMediatedPipeline({
        requestName: 'SubmitBlastPattern',
        requestPayload: { holeCount: 24 },
        validateRequest: (payload) =>
          payload.holeCount <= 0 ? ['holeCount must be positive'] : [],
        domainRules: [
          {
            ruleCode: 'BLAST_ZONE_CLEARED',
            message: 'Blast exclusion zone must be cleared',
            isBroken: () => false,
          },
        ],
        handleRequest: (payload) => ({ committedHoles: payload.holeCount }),
      });

      expect(successOutcome).toEqual(okResult({ committedHoles: 24 }));
      expect(
        errResult({ failureCode: 'CUSTOM_ERR', failureMessage: 'Example failure' }).isSuccess
      ).toBe(false);
    });
  });

  describe('Given Canonical 8-Step Security Sequence & 5-Tier Agent Permission Governance', () => {
    it('When validating mutation steps, Then authenticate -> authorize -> validate -> rate-limit -> execute -> audit -> invalidate-cache -> return-typed-result is enforced', () => {
      expect(CANONICAL_SECURITY_SEQUENCE).toHaveLength(8);
      const validCheck = validateCanonicalSecuritySequence(CANONICAL_SECURITY_SEQUENCE);
      expect(validCheck.isCompliant).toBe(true);

      const invertedCheck = validateCanonicalSecuritySequence([
        'validate',
        'authenticate',
        'authorize',
        'rate-limit',
        'execute',
        'audit',
        'invalidate-cache',
        'return-typed-result',
      ]);
      expect(invertedCheck.isCompliant).toBe(false);
      expect(invertedCheck.violationMessage).toContain('Step 1 must be authenticate');

      const shortCheck = validateCanonicalSecuritySequence(['authenticate', 'authorize']);
      expect(shortCheck.isCompliant).toBe(false);
      expect(shortCheck.violationMessage).toContain('Expected 8 security steps');
    });

    it('When evaluating 5-tier agent permissions, Then only tier-exceeding-granted is denied', () => {
      expect(Object.keys(AGENT_PERMISSION_TIERS)).toHaveLength(5);

      // Self-elevation is permitted within granted tier
      const selfWithinTier = evaluateAgentPermissionTier({
        grantedTier: 3,
        requestedTier: 3,
      });
      expect(selfWithinTier.permitted).toBe(true);

      // Tier exceeding granted tier is denied
      const exceededTierAttempt = evaluateAgentPermissionTier({
        grantedTier: 2,
        requestedTier: 3,
      });
      expect(exceededTierAttempt.permitted).toBe(false);
      expect(exceededTierAttempt.denialReason).toContain('exceeds granted Tier 2');

      // Same tier (no exceed) is always permitted regardless of human approval
      const tier4NoApproval = evaluateAgentPermissionTier({
        grantedTier: 4,
        requestedTier: 4,
      });
      expect(tier4NoApproval.permitted).toBe(true);

      const tier5NoApproval = evaluateAgentPermissionTier({
        grantedTier: 5,
        requestedTier: 5,
      });
      expect(tier5NoApproval.permitted).toBe(true);
    });

    it('When evaluating STM-0 Metacognitive Phase-Gate (mcp-structured-thinking + steelmind pattern), Then rubber-stamped or out-of-order phases trigger revision steering while grounded thinking passes', () => {
      const groundedTrace = `<structured-thinking>
## Phase 1: Situational Comprehension
Enforce canonical 8-step security sequence across Server Actions in apps/portal.
## Phase 2: Evidence Gathering
Inspected apps/portal/lib/control-room-shift-report.ts and packages/agents/src/harness-engine.ts.
## Phase 3: Solution Design
Option A: Regex-only check. Option B (Selected): AST/source statement-order analyzer + metacognitive phase gate.
## Phase 4: Pre-Commit Criticism
Blast radius includes existing Jest unit tests in apps/portal/actions/shift-sheet-cache.test.ts.
## Phase 5: Execution Contract
- Files: packages/agents/src/quality-gate.ts, packages/agents/src/harness-engine.ts
- Verification: pnpm --filter @repo/agents test && pnpm agent:verify
</structured-thinking>`;

      const groundedGate = QualityGate.evaluateMetacognitivePhaseGate(groundedTrace);
      expect(groundedGate.compliant).toBe(true);
      expect(groundedGate.isChronologicalOrder).toBe(true);
      expect(groundedGate.hasEvidenceGrounding).toBe(true);
      expect(groundedGate.hasVerificationContract).toBe(true);
      expect(groundedGate.needsRevision).toBe(false);
      expect(groundedGate.thoughtQualityScore).toBeGreaterThanOrEqual(0.9);

      const rubberStampTrace =
        '<structured-thinking>Phase 1 Phase 2 Phase 3 Phase 4 Phase 5</structured-thinking>';
      const rubberStampGate = QualityGate.evaluateMetacognitivePhaseGate(rubberStampTrace);
      expect(rubberStampGate.compliant).toBe(false);
      expect(rubberStampGate.needsRevision).toBe(true);
      expect(rubberStampGate.revisesPhase).toBe('Phase 2 (Evidence)');
      expect(rubberStampGate.steeringDirective).toContain('Evidence');

      const outOfOrderTrace = `<structured-thinking>
## Phase 2: Evidence Gathering in apps/portal/proxy.ts
## Phase 1: Situational Comprehension
## Phase 3: Solution Design Option A vs Option B
## Phase 4: Pre-Commit Criticism of blast radius
## Phase 5: Execution Contract via pnpm test
</structured-thinking>`;
      const outOfOrderGate = QualityGate.evaluateMetacognitivePhaseGate(outOfOrderTrace);
      expect(outOfOrderGate.compliant).toBe(false);
      expect(outOfOrderGate.isChronologicalOrder).toBe(false);
      expect(outOfOrderGate.needsRevision).toBe(true);
    });

    it('When auditing Server Action source code for Canonical Security Sequence order, Then pre-auth input validation and missing auth are flagged', () => {
      const preAuthValidationSource = `'use server';
export async function submitReport(rawInput: unknown) {
  const parsed = reportSchema.safeParse(rawInput);
  const supabase = await createServerSupabaseClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Unauthorized');
  return { success: true, parsed };
}`;
      const preAuthReport = auditServerActionSecurityOrder(preAuthValidationSource);
      expect(preAuthReport.passed).toBe(false);
      expect(preAuthReport.violations).toEqual([
        expect.objectContaining({
          functionName: 'submitReport',
          violationCode: 'VALIDATION_BEFORE_AUTH',
        }),
      ]);

      const missingAuthSource = `'use server';
export async function mutateWithoutAuth(rawInput: unknown) {
  const supabase = await createServerSupabaseClient();
  await supabase.from('sites').delete().eq('id', '1');
  return { success: true };
}`;
      const missingAuthReport = auditServerActionSecurityOrder(missingAuthSource);
      expect(missingAuthReport.passed).toBe(false);
      expect(missingAuthReport.violations).toEqual([
        expect.objectContaining({
          functionName: 'mutateWithoutAuth',
          violationCode: 'MISSING_CALLER_AUTH',
        }),
      ]);

      const compliantSource = `'use server';
export async function submitCompliantReport(rawInput: unknown) {
  const principal = await getAuthenticatedEmployee();
  if (!principal) throw new Error('Unauthorized');
  const parsed = reportSchema.safeParse(rawInput);
  return { success: true, parsed };
}`;
      const compliantReport = auditServerActionSecurityOrder(compliantSource);
      expect(compliantReport.passed).toBe(true);
      expect(compliantReport.violations).toHaveLength(0);
    });
  });
});
