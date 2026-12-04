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

import {
  applyCompactionStatePatch,
  assessContextCompaction,
  estimateContentBlockTokens,
  estimateMessageTokens,
  evaluateDoubleCompactionGuard,
  extractRareNeedlesFromLog,
  FLAT_IMAGE_TOKEN_COST,
  MAX_COMPACTION_STATE_CHARS,
  TokenBudgetAgent,
} from './token-budget';

describe('TokenBudgetAgent System', () => {
  let agent: TokenBudgetAgent;

  beforeEach(() => {
    agent = new TokenBudgetAgent();
  });

  describe('Task Difficulty Assessment', () => {
    it('assesses a simple short prompt as trivial or low difficulty', () => {
      const assessment = agent.assessDifficulty({
        prompt: 'Check git status and report current branch.',
        stepsCount: 1,
        toolsRequiredCount: 1,
        filesTargetedCount: 1,
        domain: 'general',
      });

      expect(['trivial', 'low']).toContain(assessment.level);
      expect(assessment.score).toBeLessThanOrEqual(40);
      expect(assessment.factors.promptComplexity).toBeLessThanOrEqual(15);
    });

    it('assesses a multi-step component refactor as moderate difficulty', () => {
      const assessment = agent.assessDifficulty({
        prompt:
          'Refactor Button component to support secondary icon slot with Biome lint compliance.',
        stepsCount: 4,
        toolsRequiredCount: 2,
        filesTargetedCount: 3,
        domain: 'code',
      });

      expect(['low', 'moderate']).toContain(assessment.level);
      expect(assessment.score).toBeGreaterThan(20);
    });

    it('assesses a high-risk security audit or migration as high or extreme difficulty', () => {
      const assessment = agent.assessDifficulty({
        prompt:
          'Execute full architectural remediation and security audit across RBAC middleware, database migrations, and consensus swarm.',
        stepsCount: 8,
        toolsRequiredCount: 5,
        filesTargetedCount: 10,
        isMultiAgent: true,
        requiresReflection: true,
        domain: 'security',
      });

      expect(['high', 'extreme']).toContain(assessment.level);
      expect(assessment.score).toBeGreaterThanOrEqual(65);
    });
  });

  describe('Budget Plan Creation and Allocation', () => {
    it('creates a formal token allocation plan partitioned across participating roles', () => {
      const plan = agent.createBudgetPlan(
        {
          prompt: 'Execute forensic UI remediation for admin RBAC and department dashboards.',
          stepsCount: 5,
          domain: 'architecture',
        },
        ['coordinator', 'ui-engineer', 'security-auditor']
      );

      expect(plan.taskId).toBeDefined();
      expect(plan.totalBudget).toBeGreaterThan(0);
      expect(plan.remainingTokens).toEqual(plan.totalBudget);

      // Verify all participating roles have allocations
      expect(plan.roleAllocations.coordinator).toBeDefined();
      expect(plan.roleAllocations['ui-engineer']).toBeDefined();
      expect(plan.roleAllocations['security-auditor']).toBeDefined();

      const allocatedSum =
        (plan.roleAllocations.coordinator?.allocatedTokens ?? 0) +
        (plan.roleAllocations['ui-engineer']?.allocatedTokens ?? 0) +
        (plan.roleAllocations['security-auditor']?.allocatedTokens ?? 0);

      expect(allocatedSum + plan.reserveMargin + plan.toolCallBudget).toBeLessThanOrEqual(
        plan.totalBudget
      );
    });
  });

  describe('Usage Tracking, Warning Thresholds, and Circuit Breaking', () => {
    it('tracks token consumption and triggers warning when threshold reached', () => {
      const plan = agent.createBudgetPlan(
        {
          prompt: 'Trivial one-liner task',
          domain: 'general',
        },
        ['primary-agent']
      );

      const allocated = plan.roleAllocations['primary-agent']?.allocatedTokens ?? 1000;

      // Consume 85% of allocated tokens
      const result = agent.recordUsage(plan.taskId, 'primary-agent', {
        promptTokens: Math.floor(allocated * 0.5),
        completionTokens: Math.floor(allocated * 0.35),
      });

      expect(result.warningTriggered).toBe(true);
      expect(result.roleBudget.status).toBe('warning');
      expect(result.remainingTokens).toBeLessThan(plan.totalBudget);
    });

    it('warns on budget overrun but never blocks or circuit-breaks', () => {
      const plan = agent.createBudgetPlan(
        {
          prompt: 'Trivial task',
          domain: 'general',
        },
        ['primary-agent']
      );

      const allocated = plan.roleAllocations['primary-agent']?.allocatedTokens ?? 1000;
      const initialReserve = plan.reserveMargin;

      // Overrun by 100 tokens — tracked and warned on, never blocked.
      const result = agent.recordUsage(plan.taskId, 'primary-agent', {
        promptTokens: allocated,
        completionTokens: 100,
      });

      expect(result.roleBudget.status).toBe('warning');
      expect(result.warningTriggered).toBe(true);
      expect(result.remainingTokens).toBeLessThan(plan.totalBudget);
      // Reserve margin is never absorbed as a hard cap.
      expect(plan.reserveMargin).toBe(initialReserve);
    });

    it('warns on overrun when enforceHardCap is false, never breaches', () => {
      const agentNoCap = new TokenBudgetAgent({
        enforceHardCap: false,
        warningThresholdPercent: 80,
      });
      const plan = agentNoCap.createBudgetPlan(
        {
          prompt: 'Trivial task',
          domain: 'general',
        },
        ['primary-agent']
      );

      const allocated = plan.roleAllocations['primary-agent']?.allocatedTokens ?? 1000;

      // Overrun by 100 tokens with hard cap disabled — warning only, never blocked.
      const result = agentNoCap.recordUsage(plan.taskId, 'primary-agent', {
        promptTokens: allocated,
        completionTokens: 100,
      });

      expect(result.roleBudget.status).toBe('warning');
      expect(result.warningTriggered).toBe(true);
      expect(result.remainingTokens).toBeLessThan(plan.totalBudget);
    });

    it('supports dynamic token reallocation between roles', () => {
      const plan = agent.createBudgetPlan(
        {
          prompt: 'Collaborative task',
          domain: 'code',
        },
        ['coordinator', 'specialist']
      );

      const initialCoordinator = plan.roleAllocations.coordinator?.allocatedTokens ?? 0;
      const initialSpecialist = plan.roleAllocations.specialist?.allocatedTokens ?? 0;
      const initialTotal = initialCoordinator + initialSpecialist;

      // The transfer is capped at the source role's unconsumed balance, so the
      // assertion must be derived from the actual budget rather than a hardcoded
      // amount — otherwise any role-weight change silently breaks the test.
      const requestedAmount = 500;
      const expectedTransfer = Math.min(requestedAmount, Math.max(0, initialCoordinator));

      const success = agent.reallocateTokens(
        plan.taskId,
        'coordinator',
        'specialist',
        requestedAmount
      );

      expect(success).toBe(true);
      expect(plan.roleAllocations.coordinator?.allocatedTokens).toBe(
        initialCoordinator - expectedTransfer
      );
      expect(plan.roleAllocations.specialist?.allocatedTokens).toBe(
        initialSpecialist + expectedTransfer
      );
      // Invariant: total allocation across roles is preserved by reallocation.
      expect(
        (plan.roleAllocations.coordinator?.allocatedTokens ?? 0) +
          (plan.roleAllocations.specialist?.allocatedTokens ?? 0)
      ).toBe(initialTotal);
    });
  });

  describe('Multimodal Token Estimation & Context Compaction', () => {
    it('charges flat token cost for base64 image blocks instead of raw string bloat', () => {
      const largeBase64Payload = 'A'.repeat(400_000); // 400KB base64 string
      const imageBlock = {
        type: 'image' as const,
        source: {
          type: 'base64' as const,
          media_type: 'image/webp',
          payloadBase64: largeBase64Payload,
        },
      };

      const estimatedImageTokens = estimateContentBlockTokens(imageBlock);
      expect(estimatedImageTokens).toBe(FLAT_IMAGE_TOKEN_COST);
      // Raw string would have been 100,000 tokens (400,000 / 4)
      expect(estimatedImageTokens).toBeLessThan(100_000);
    });

    it('estimates text and tool results tokens proportionally', () => {
      const textBlock = {
        type: 'text' as const,
        text: '12345678', // 8 chars = 2 tokens
      };
      expect(estimateContentBlockTokens(textBlock)).toBe(2);

      const message = {
        role: 'user' as const,
        content: [
          textBlock,
          {
            type: 'image' as const,
            source: {
              type: 'base64' as const,
              media_type: 'image/png',
              payloadBase64: 'abc',
            },
          },
        ],
      };
      expect(estimateMessageTokens(message)).toBe(2 + FLAT_IMAGE_TOKEN_COST);
    });

    it('triggers soft compaction when usage exceeds 80% and critical hard drop at 92%', () => {
      const safeMessages = [
        { role: 'user' as const, content: 'Hello' },
        { role: 'assistant' as const, content: 'Hi there' },
      ];
      const safeAssessment = assessContextCompaction(safeMessages, 1000);
      expect(safeAssessment.shouldCompact).toBe(false);
      expect(safeAssessment.isCritical).toBe(false);
      expect(safeAssessment.action).toBe('none');

      // 21 turns * 40 tokens = 840 tokens (84% of 1000 limit) — above the 80% soft
      // threshold but below the 92% critical threshold, so this must compact without
      // triggering a critical hard drop. This assertion is what pins the thresholds
      // to the spec values (0.80 / 0.92) rather than the old 0.85 / 0.95.
      const softMessages = Array.from({ length: 21 }, (_, idx) => ({
        role: (idx % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
        content: 'x'.repeat(160), // 40 tokens per turn * 21 = 840 tokens
      }));
      const softAssessment = assessContextCompaction(softMessages, 1000);
      expect(softAssessment.shouldCompact).toBe(true);
      expect(softAssessment.isCritical).toBe(false);
      expect(softAssessment.action).toBe('soft_compaction');

      // Create messages exceeding 920 tokens (92% of 1000 limit)
      const heavyMessages = Array.from({ length: 25 }, (_, idx) => ({
        role: (idx % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
        content: 'x'.repeat(160), // 40 tokens per turn * 25 = 1000 tokens
      }));

      const compactAssessment = assessContextCompaction(heavyMessages, 1000);
      expect(compactAssessment.shouldCompact).toBe(true);
      expect(compactAssessment.isCritical).toBe(true);
      expect(compactAssessment.action).toBe('critical_hard_drop');
      expect(compactAssessment.turnsToCompactCount).toBe(5); // 25 turns - 20 preserved
    });

    it('triggers proactive handoff preparation when usage reaches 70% before 85% soft compact', () => {
      const handoffMessages = Array.from({ length: 18 }, (_, idx) => ({
        role: (idx % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
        content: 'x'.repeat(160), // 40 tokens per turn * 18 = 720 tokens (72% of 1000)
      }));

      const assessment = assessContextCompaction(handoffMessages, 1000);
      expect(assessment.shouldPrepareHandoff).toBe(true);
      expect(assessment.shouldCompact).toBe(false);
      expect(assessment.action).toBe('prepare_handoff');
    });

    it('guards against double compaction (/compact/compact) to preserve prefix cache', () => {
      const doubleSlashDecision = evaluateDoubleCompactionGuard({
        currentTokens: 90_000,
        maxContextTokens: 256_000,
        turnsSinceLastCompaction: 10,
        isDoubleSlashCommand: true,
        cachedPrefixTokens: 180_000,
      });
      expect(doubleSlashDecision.decision).toBe('consolidate_state_spine');
      expect(doubleSlashDecision.shouldRunDeepMemorySweep).toBe(true);
      expect(doubleSlashDecision.avoidedCacheRebuildTokens).toBe(180_000);

      const postCompactDecision = evaluateDoubleCompactionGuard({
        currentTokens: 28_000,
        maxContextTokens: 256_000,
        turnsSinceLastCompaction: 1,
        isDoubleSlashCommand: false,
      });
      expect(postCompactDecision.decision).toBe('consolidate_state_spine');
      expect(postCompactDecision.shouldRunDeepMemorySweep).toBe(true);

      const normalCompactDecision = evaluateDoubleCompactionGuard({
        currentTokens: 195_000,
        maxContextTokens: 256_000,
        turnsSinceLastCompaction: 12,
        isDoubleSlashCommand: false,
      });
      expect(normalCompactDecision.decision).toBe('execute_full_compact');
      expect(normalCompactDecision.avoidedCacheRebuildTokens).toBe(0);
    });

    it('applies O(1) bounded SKILL.state JSON patches and enforces 4000-char ceiling', () => {
      const initial = applyCompactionStatePatch(
        {},
        {
          branch: 'feat/compact-strategy-improvements',
          gateStatus: '28/28 PASS',
          obsoleteFlag: 'temp-val',
        }
      );
      expect(initial.applied).toBe(true);
      expect(initial.nextState.branch).toBe('feat/compact-strategy-improvements');

      const deleted = applyCompactionStatePatch(initial.nextState, {
        obsoleteFlag: null,
        activeSpec: 'docs/specs/compaction-strategy-improvements.spec.md',
      });
      expect(deleted.applied).toBe(true);
      expect(deleted.nextState.obsoleteFlag).toBeUndefined();
      expect(deleted.nextState.activeSpec).toBe(
        'docs/specs/compaction-strategy-improvements.spec.md'
      );

      const oversized = applyCompactionStatePatch(deleted.nextState, {
        hugePayload: 'z'.repeat(MAX_COMPACTION_STATE_CHARS + 100),
      });
      expect(oversized.applied).toBe(false);
      expect(oversized.serializedChars).toBeGreaterThan(MAX_COMPACTION_STATE_CHARS);
      expect(oversized.nextState.hugePayload).toBeUndefined();
    });

    it('extracts rare identifier needles (df <= 2) and error lines from middle log regions', () => {
      const fillerLines = Array.from(
        { length: 20 },
        () => 'info: standard heartbeat tick status=ok worker=main'
      );
      fillerLines[8] = 'info: RareMigrationId_163_shift_closeout_rpc executed on replica';
      fillerLines[14] = 'ERROR: Fatal constraint failure on constraint_idx_telemetry_pk';

      const preservedLines = extractRareNeedlesFromLog(fillerLines.join('\n'), {
        maxNeedles: 10,
      });

      expect(preservedLines.some((line) => line.includes('RareMigrationId_163'))).toBe(true);
      expect(preservedLines.some((line) => line.includes('ERROR: Fatal constraint'))).toBe(true);
      expect(
        preservedLines.some((line) => line.includes('standard heartbeat tick status=ok'))
      ).toBe(false);
    });
  });
});
