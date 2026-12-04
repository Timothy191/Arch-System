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

import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  allocateWorkerPool,
  createHandoffEnvelope,
  decomposeTaskIntoSegments,
  PathLockRegistry,
  runParallelScalabilityBenchmark,
  SynchronizedCoordinator,
  type TaskDecompositionSpec,
  validateCrossAgentConsistency,
  verifyHandoffEnvelope,
} from './parallel-deployment';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('parallel-deployment (zero-mock integration)', () => {
  describe('decomposeTaskIntoSegments', () => {
    it('auto-serializes non-dependent segments with colliding exact or prefix ownedPaths', () => {
      const spec: TaskDecompositionSpec<string> = {
        taskId: 'decompose-overlap',
        segments: [
          {
            id: 'seg-a',
            title: 'Modify UI root',
            ownedPaths: ['./packages/ui/src/'],
            estimatedWeight: 50,
            execute: async () => 'a',
          },
          {
            id: 'seg-b',
            title: 'Modify UI button',
            ownedPaths: ['packages/ui/src/components/Button.tsx'],
            estimatedWeight: 40,
            execute: async () => 'b',
          },
          {
            id: 'seg-c',
            title: 'Modify exact same file',
            ownedPaths: ['packages/ui/src/components/Button.tsx'],
            estimatedWeight: 30,
            execute: async () => 'c',
          },
          {
            id: 'seg-d',
            title: 'Disjoint database migration',
            ownedPaths: ['packages/database/migrations/099_test.sql'],
            estimatedWeight: 80,
            execute: async () => 'd',
          },
        ],
      };

      const plan = decomposeTaskIntoSegments(spec);

      expect(plan.injectedDependencyEdges.length).toBeGreaterThanOrEqual(2);
      const segB = plan.segments.find((s) => s.id === 'seg-b');
      const segC = plan.segments.find((s) => s.id === 'seg-c');
      const segD = plan.segments.find((s) => s.id === 'seg-d');
      const segA = plan.segments.find((s) => s.id === 'seg-a');

      expect(segB?.injectedDependencies).toContain('seg-a');
      expect(segC?.dependsOn).toContain('seg-b');
      expect(segD?.dependsOn).toEqual([]);
      // Critical-path bottom-level weight reflects serialized chain: 50 + 40 + 30 = 120
      expect(segA?.bottomLevelWeight).toBe(120);
      expect(plan.criticalPathWeight).toBe(120);
    });

    it('throws an explicit Error when a dependency cycle is present', () => {
      const cyclicSpec: TaskDecompositionSpec<string> = {
        taskId: 'cyclic',
        segments: [
          {
            id: 's1',
            title: 'S1',
            ownedPaths: ['a.ts'],
            dependsOn: ['s3'],
            execute: async () => '1',
          },
          {
            id: 's2',
            title: 'S2',
            ownedPaths: ['b.ts'],
            dependsOn: ['s1'],
            execute: async () => '2',
          },
          {
            id: 's3',
            title: 'S3',
            ownedPaths: ['c.ts'],
            dependsOn: ['s2'],
            execute: async () => '3',
          },
        ],
      };

      expect(() => decomposeTaskIntoSegments(cyclicSpec)).toThrow(/cycle/i);
    });

    it('throws an explicit Error on self-dependency or unknown dependency', () => {
      expect(() =>
        decomposeTaskIntoSegments({
          segments: [
            {
              id: 'self',
              title: 'Self',
              ownedPaths: ['a.ts'],
              dependsOn: ['self'],
              execute: async () => 'x',
            },
          ],
        })
      ).toThrow(/cycle/i);

      expect(() =>
        decomposeTaskIntoSegments({
          segments: [
            {
              id: 'missing',
              title: 'Missing',
              ownedPaths: ['a.ts'],
              dependsOn: ['nonexistent'],
              execute: async () => 'x',
            },
          ],
        })
      ).toThrow(/unknown dependency/i);
    });
  });

  describe('allocateWorkerPool', () => {
    it('dynamically sizes worker slots from system resources and orders wave 0 with LPT', () => {
      const plan = decomposeTaskIntoSegments({
        taskId: 'pool-lpt',
        segments: [
          {
            id: 'small',
            title: 'Small',
            ownedPaths: ['p1.ts'],
            estimatedWeight: 20,
            execute: async () => 1,
          },
          {
            id: 'large',
            title: 'Large',
            ownedPaths: ['p2.ts'],
            estimatedWeight: 200,
            execute: async () => 2,
          },
          {
            id: 'medium',
            title: 'Medium',
            ownedPaths: ['p3.ts'],
            estimatedWeight: 100,
            execute: async () => 3,
          },
        ],
      });

      const autoPool = allocateWorkerPool(plan, { maxAgents: 8 });
      expect(autoPool.workerCount).toBeGreaterThanOrEqual(1);
      expect(autoPool.workerCount).toBeLessThanOrEqual(3);
      expect(autoPool.cpuCount).toBeGreaterThanOrEqual(1);
      expect(autoPool.freeMemoryMb).toBeGreaterThan(0);

      const overridePool = allocateWorkerPool(plan, { agentCount: 2 });
      expect(overridePool.workerCount).toBe(2);
      expect(overridePool.initialAssignments.map((a) => a.segmentId)).toEqual([
        'large',
        'medium',
        'small',
      ]);
      // Least-loaded assignment places large (200) on worker-1, medium (100) + small (20) on worker-2
      expect(overridePool.initialAssignments[0]?.workerId).toBe('worker-1');
      expect(overridePool.initialAssignments[1]?.workerId).toBe('worker-2');
      expect(overridePool.initialAssignments[2]?.workerId).toBe('worker-2');
    });
  });

  describe('PathLockRegistry & HandoffEnvelope concurrency', () => {
    it('maintains zero race violations under 48 concurrent tasks and verifies immutable handoffs', async () => {
      const coordinator = new SynchronizedCoordinator();
      const segments = Array.from({ length: 48 }, (_, index) => {
        const layer = Math.floor(index / 16); // 3 layers of 16 segments = 48 segments
        const upstreamId = layer > 0 ? `seg-${index - 16}` : undefined;
        // Intentionally give every 8th segment an overlapping path to verify safe serialization
        const ownedPath =
          index % 8 === 7 ? 'packages/shared/hot-config.ts' : `packages/mod-${index}/file.ts`;

        return {
          id: `seg-${index}`,
          title: `Task ${index}`,
          ownedPaths: [ownedPath],
          dependsOn: upstreamId ? [upstreamId] : undefined,
          estimatedWeight: 10 + (index % 5),
          specialistRole: index % 2 === 0 ? 'uiEngineer' : 'securityAndQualityGate',
          execute: async (ctx: {
            readonly segmentId: string;
            readonly upstreamHandoffs: Readonly<Record<string, { readonly output: unknown }>>;
          }) => {
            await delay(4);
            const upstreamVal = upstreamId
              ? (ctx.upstreamHandoffs[upstreamId]?.output as { readonly trace: string })?.trace
              : 'root';
            return {
              trace: `${upstreamVal}->${ctx.segmentId}`,
              fileAudits: [
                {
                  filePath: ownedPath,
                  content: `export const seg_${index}: number = ${index};\n`,
                },
              ],
            };
          },
        };
      });

      const result = await coordinator.executePlan(
        { taskId: 'concurrent-48', segments },
        { agentCount: 8 }
      );

      expect(result.success).toBe(true);
      expect(result.segmentResults).toHaveLength(48);
      expect(result.pathLockMetrics.raceConditionViolations).toBe(0);
      expect(result.pathLockMetrics.lockAcquisitions).toBeGreaterThanOrEqual(48);
      expect(result.pathLockMetrics.activeLockCount).toBe(0);

      // Verify exact topological handoff delivery on leaf layer (32..47)
      const leaf40 = result.segmentResults.find((r) => r.segmentId === 'seg-40');
      expect((leaf40?.output as { readonly trace: string })?.trace).toBe(
        'root->seg-8->seg-24->seg-40'
      );

      // Verify immutability and SHA-256 checksum on every handoff envelope
      expect(result.handoffs.length).toBeGreaterThanOrEqual(48);
      for (const handoff of result.handoffs) {
        expect(Object.isFrozen(handoff)).toBe(true);
        expect(verifyHandoffEnvelope(handoff)).toBe(true);
      }

      const consistency = validateCrossAgentConsistency(result, 100);
      expect(consistency.consistent).toBe(true);
      expect(consistency.concurrentPathOverlaps).toBe(0);
      expect(consistency.invalidChecksums).toBe(0);
      expect(consistency.degradationDetected).toBe(false);
    });

    it('handles high-contention PathLockRegistry acquisition across 45 simultaneous workers without races', async () => {
      const whiteboardDir = mkdtempSync(path.join(os.tmpdir(), 'arch-whiteboard-'));
      try {
        const registry = new PathLockRegistry({ whiteboardDir });
        let activeWriters = 0;
        let maxConcurrentOnSameHotPath = 0;

        await Promise.all(
          Array.from({ length: 45 }, async (_, i) => {
            const agentId = `agent-${i}`;
            const targetPaths =
              i % 3 === 0 ? ['apps/portal/shared-hot.ts'] : [`apps/portal/worker-${i}.ts`];
            await registry.acquireLocks(agentId, targetPaths, { intent: `op-${i}` });
            try {
              if (i % 3 === 0) {
                activeWriters += 1;
                maxConcurrentOnSameHotPath = Math.max(maxConcurrentOnSameHotPath, activeWriters);
              }
              await delay(2);
              if (i % 3 === 0) {
                activeWriters -= 1;
              }
            } finally {
              await registry.releaseLocks(agentId, targetPaths);
            }
          })
        );

        const metrics = registry.getMetrics();
        expect(maxConcurrentOnSameHotPath).toBe(1);
        expect(metrics.raceConditionViolations).toBe(0);
        expect(metrics.lockContentionCount).toBeGreaterThan(0);
        expect(metrics.lockAcquisitions).toBe(45);
        expect(metrics.activeLockCount).toBe(0);

        const claimsRaw = readFileSync(path.join(whiteboardDir, 'claims.json'), 'utf8');
        const claimsParsed = JSON.parse(claimsRaw) as { activeClaims: unknown[] };
        expect(claimsParsed.activeClaims).toEqual([]);
        expect(existsSync(path.join(whiteboardDir, 'intercom.jsonl'))).toBe(true);
      } finally {
        rmSync(whiteboardDir, { recursive: true, force: true });
      }
    });

    it('detects tampered HandoffEnvelope payloads via SHA-256 verification', () => {
      const envelope = createHandoffEnvelope({
        fromSegmentId: 'a',
        toSegmentId: 'b',
        output: { count: 42 },
        verifiedFiles: ['packages/agents/src/sample.ts'],
        qualityScore: 100,
      });

      expect(verifyHandoffEnvelope(envelope)).toBe(true);
      const forged = { ...envelope, output: { count: 999 } };
      expect(verifyHandoffEnvelope(forged)).toBe(false);
    });

    it('evicts expired claims in PathLockRegistry.tryAcquireLocks when claimTtlMs expires', async () => {
      const registry = new PathLockRegistry({ claimTtlMs: 20 });

      expect(registry.tryAcquireLocks('agent-1', ['apps/portal/ttl.ts'])).toBe(true);
      expect(registry.tryAcquireLocks('agent-2', ['apps/portal/ttl.ts'])).toBe(false);

      await delay(35);

      expect(registry.tryAcquireLocks('agent-2', ['apps/portal/ttl.ts'])).toBe(true);
      expect(registry.getMetrics().activeLockCount).toBe(1);
    });

    it('serializes Date instances via toISOString() in HandoffEnvelope checksums', () => {
      const envA = createHandoffEnvelope({
        fromSegmentId: 'a',
        toSegmentId: 'b',
        output: { timestamp: new Date('2026-01-01T00:00:00.000Z') },
        verifiedFiles: ['packages/agents/src/date.ts'],
        qualityScore: 100,
      });
      const envB = createHandoffEnvelope({
        fromSegmentId: 'a',
        toSegmentId: 'b',
        output: { timestamp: new Date('2026-01-02T00:00:00.000Z') },
        verifiedFiles: ['packages/agents/src/date.ts'],
        qualityScore: 100,
      });

      expect(envA.sha256Checksum).not.toBe(envB.sha256Checksum);
      expect(verifyHandoffEnvelope(envA)).toBe(true);
      expect(
        verifyHandoffEnvelope({
          ...envA,
          output: { timestamp: new Date('2026-01-03T00:00:00.000Z') },
        })
      ).toBe(false);
    });
  });

  describe('Fault tolerance, failover & failure isolation', () => {
    it('recovers from transient segment failure on attempt 2 via healthy worker failover without halting siblings', async () => {
      const coordinator = new SynchronizedCoordinator();
      const attemptWorkers: string[] = [];
      let flakyAttempts = 0;

      const result = await coordinator.executePlan(
        {
          taskId: 'failover-test',
          segments: [
            {
              id: 'flaky',
              title: 'Flaky segment',
              ownedPaths: ['packages/agents/flaky.ts'],
              maxRetries: 2,
              estimatedWeight: 100,
              execute: async (ctx) => {
                attemptWorkers.push(ctx.workerId);
                flakyAttempts += 1;
                if (flakyAttempts === 1) {
                  throw new Error('Simulated transient worker fault');
                }
                return 'recovered';
              },
            },
            {
              id: 'sibling-1',
              title: 'Sibling 1',
              ownedPaths: ['packages/agents/sib1.ts'],
              estimatedWeight: 60,
              execute: async () => {
                await delay(15);
                return 'sib1-ok';
              },
            },
            {
              id: 'sibling-2',
              title: 'Sibling 2',
              ownedPaths: ['packages/agents/sib2.ts'],
              estimatedWeight: 60,
              execute: async () => {
                await delay(15);
                return 'sib2-ok';
              },
            },
          ],
        },
        { agentCount: 3, retryBackoffBaseMs: 5 }
      );

      expect(result.success).toBe(true);
      expect(result.retryCount).toBe(1);
      expect(result.failoverCount).toBe(1);
      expect(attemptWorkers).toHaveLength(2);
      expect(attemptWorkers[0]).not.toBe(attemptWorkers[1]);
      expect(result.segmentResults.every((r) => r.status === 'completed')).toBe(true);
    });

    it('isolates non-critical failure and skips only its dependents while sibling branches succeed', async () => {
      const coordinator = new SynchronizedCoordinator();
      const result = await coordinator.executePlan(
        {
          taskId: 'non-critical-isolation',
          segments: [
            {
              id: 'non-crit-root',
              title: 'Optional telemetry enrichment',
              ownedPaths: ['packages/agents/opt.ts'],
              critical: false,
              execute: async () => {
                throw new Error('Non-critical upstream unavailable');
              },
            },
            {
              id: 'non-crit-child',
              title: 'Dependent on optional',
              ownedPaths: ['packages/agents/opt-child.ts'],
              dependsOn: ['non-crit-root'],
              critical: false,
              execute: async () => 'should-not-run',
            },
            {
              id: 'healthy-sibling',
              title: 'Healthy sibling branch',
              ownedPaths: ['packages/agents/healthy.ts'],
              critical: true,
              execute: async () => {
                await delay(12);
                return 'healthy-ok';
              },
            },
          ],
        },
        { agentCount: 2, continueOnNonCriticalFailure: true }
      );

      expect(result.aborted).toBe(false);
      expect(result.success).toBe(false);
      expect(result.segmentResults.find((r) => r.segmentId === 'non-crit-root')?.status).toBe(
        'failed'
      );
      expect(result.segmentResults.find((r) => r.segmentId === 'non-crit-child')?.status).toBe(
        'skipped'
      );
      expect(result.segmentResults.find((r) => r.segmentId === 'healthy-sibling')?.status).toBe(
        'completed'
      );
    });

    it('enforces per-segment timeoutMs and recovers on retry', async () => {
      const coordinator = new SynchronizedCoordinator();
      let calls = 0;

      const result = await coordinator.executePlan(
        {
          taskId: 'timeout-recovery',
          segments: [
            {
              id: 'slow-then-fast',
              title: 'Slow attempt 1, fast attempt 2',
              ownedPaths: ['packages/agents/timeout.ts'],
              timeoutMs: 25,
              maxRetries: 1,
              execute: async () => {
                calls += 1;
                if (calls === 1) {
                  await delay(80);
                }
                return 'ok-after-timeout';
              },
            },
          ],
        },
        { agentCount: 2, retryBackoffBaseMs: 5 }
      );

      expect(result.success).toBe(true);
      expect(result.retryCount).toBe(1);
      expect(result.segmentResults[0]?.attempts).toBe(2);
    });

    it('honors explicit maxRetries: 0 over non-zero defaultMaxRetries while applying defaultMaxRetries when omitted', async () => {
      const coordinator = new SynchronizedCoordinator();
      let noRetryCalls = 0;
      let defaultRetryCalls = 0;

      const result = await coordinator.executePlan(
        {
          taskId: 'max-retries-zero',
          segments: [
            {
              id: 'no-retry',
              title: 'Explicitly disable retries',
              ownedPaths: ['packages/agents/no-retry.ts'],
              maxRetries: 0,
              critical: false,
              execute: async () => {
                noRetryCalls += 1;
                throw new Error('Fatal without retry');
              },
            },
            {
              id: 'default-retry',
              title: 'Use defaultMaxRetries',
              ownedPaths: ['packages/agents/default-retry.ts'],
              critical: false,
              execute: async () => {
                defaultRetryCalls += 1;
                if (defaultRetryCalls === 1) {
                  throw new Error('Transient failure');
                }
                return 'recovered-via-default';
              },
            },
          ],
        },
        {
          agentCount: 2,
          defaultMaxRetries: 2,
          retryBackoffBaseMs: 5,
          continueOnNonCriticalFailure: true,
        }
      );

      expect(noRetryCalls).toBe(1);
      expect(defaultRetryCalls).toBe(2);
      expect(result.segmentResults.find((r) => r.segmentId === 'no-retry')?.attempts).toBe(1);
      expect(result.segmentResults.find((r) => r.segmentId === 'no-retry')?.status).toBe('failed');
      expect(result.segmentResults.find((r) => r.segmentId === 'default-retry')?.attempts).toBe(2);
      expect(result.segmentResults.find((r) => r.segmentId === 'default-retry')?.status).toBe(
        'completed'
      );
    });
  });

  describe('Continuous QA gating & single-agent vs multi-agent parity', () => {
    it('rejects dark-mode classes and UI-to-database boundary violations via QualityGate', async () => {
      const coordinator = new SynchronizedCoordinator();

      const darkModeResult = await coordinator.executePlan(
        {
          taskId: 'qa-dark-mode',
          segments: [
            {
              id: 'bad-ui',
              title: 'Dark mode class violation',
              ownedPaths: ['packages/ui/src/BadCard.tsx'],
              execute: async () => ({
                fileAudits: [
                  {
                    filePath: 'packages/ui/src/BadCard.tsx',
                    content:
                      'export function BadCard() { return <div className="dark:bg-slate-900">Bad</div>; }',
                  },
                ],
              }),
            },
          ],
        },
        { agentCount: 2 }
      );

      expect(darkModeResult.success).toBe(false);
      expect(darkModeResult.segmentResults[0]?.status).toBe('failed');
      expect(darkModeResult.segmentResults[0]?.error).toContain('FORBIDDEN_DARK_MODE_CLASS');

      const boundaryResult = await coordinator.executePlan(
        {
          taskId: 'qa-boundary',
          segments: [
            {
              id: 'bad-import',
              title: 'UI importing database directly',
              ownedPaths: ['packages/ui/src/Leak.tsx'],
              execute: async () => ({
                fileAudits: [
                  {
                    filePath: 'packages/ui/src/Leak.tsx',
                    content: "import { db } from '@repo/database';\nexport const x = db;\n",
                  },
                ],
              }),
            },
          ],
        },
        { agentCount: 2 }
      );

      expect(boundaryResult.success).toBe(false);
      expect(boundaryResult.segmentResults[0]?.error).toContain('NO_DIRECT_DB_IMPORT_IN_UI');
    });

    it('guarantees identical output and quality score parity between N=1 and N=4 runs', async () => {
      const spec: TaskDecompositionSpec<{
        readonly id: string;
        readonly value: number;
        readonly fileAudits: ReadonlyArray<{ readonly filePath: string; readonly content: string }>;
      }> = {
        taskId: 'parity-check',
        segments: Array.from({ length: 8 }, (_, idx) => ({
          id: `parity-${idx}`,
          title: `Parity segment ${idx}`,
          ownedPaths: [`packages/agents/src/parity-${idx}.ts`],
          dependsOn: idx >= 4 ? [`parity-${idx - 4}`] : undefined,
          execute: async (ctx) => {
            await delay(6);
            const upstream =
              idx >= 4
                ? ((
                    ctx.upstreamHandoffs[`parity-${idx - 4}`]?.output as
                      | { readonly value: number }
                      | undefined
                  )?.value ?? 0)
                : 0;
            return {
              id: ctx.segmentId,
              value: upstream + idx + 1,
              fileAudits: [
                {
                  filePath: `packages/agents/src/parity-${idx}.ts`,
                  content: `export const val_${idx}: number = ${upstream + idx + 1};\n`,
                },
              ],
            };
          },
        })),
      };

      const coordinator = new SynchronizedCoordinator();
      const singleRun = await coordinator.executePlan(spec, { agentCount: 1 });
      const multiRun = await coordinator.executePlan(spec, { agentCount: 4 });

      const singleConsistency = validateCrossAgentConsistency(singleRun, 100);
      const multiConsistency = validateCrossAgentConsistency(
        multiRun,
        singleConsistency.multiAgentQualityScore
      );

      expect(singleRun.success).toBe(true);
      expect(multiRun.success).toBe(true);
      expect(multiConsistency.consistent).toBe(true);
      expect(multiConsistency.degradationDetected).toBe(false);
      expect(multiConsistency.qualityDelta).toBeGreaterThanOrEqual(0);
      expect(multiConsistency.concurrentPathOverlaps).toBe(0);

      for (const seg of singleRun.segmentResults) {
        const match = multiRun.segmentResults.find((m) => m.segmentId === seg.segmentId);
        expect(match?.output).toEqual(seg.output);
        expect(match?.qualityScore).toBe(seg.qualityScore);
      }
    });
  });

  describe('runParallelScalabilityBenchmark', () => {
    it('demonstrates monotonic speedup (T4 < T2 < T1) and <15% coordination overhead across [1, 2, 4, 8]', async () => {
      const spec: TaskDecompositionSpec<{
        readonly fileAudits: ReadonlyArray<{ readonly filePath: string; readonly content: string }>;
      }> = {
        taskId: 'scalability-benchmark',
        segments: Array.from({ length: 16 }, (_, idx) => ({
          id: `bench-${idx}`,
          title: `Benchmark work unit ${idx}`,
          ownedPaths: [`packages/agents/src/bench-${idx}.ts`],
          estimatedWeight: 25,
          execute: async () => {
            // Keep work units large enough that wall-clock jitter from a loaded CI
            // box stays a small fraction of the measured coordination overhead.
            await delay(60);
            return {
              fileAudits: [
                {
                  filePath: `packages/agents/src/bench-${idx}.ts`,
                  content: `export const benchUnit${idx}: number = ${idx * 2};\n`,
                },
              ],
            };
          },
        })),
      };

      const report = await runParallelScalabilityBenchmark(spec, {
        agentCounts: [1, 2, 4, 8],
      });

      expect(report.profiles).toHaveLength(4);
      expect(report.allParityPassed).toBe(true);

      const p1 = report.profiles.find((p) => p.agents === 1)!;
      const p2 = report.profiles.find((p) => p.agents === 2)!;
      const p4 = report.profiles.find((p) => p.agents === 4)!;
      const p8 = report.profiles.find((p) => p.agents === 8)!;

      expect(p4.totalDurationMs).toBeLessThan(p2.totalDurationMs);
      expect(p2.totalDurationMs).toBeLessThan(p1.totalDurationMs);
      expect(p8.totalDurationMs).toBeLessThan(p4.totalDurationMs);

      for (const profile of report.profiles) {
        expect(profile.raceConditionViolations).toBe(0);
        expect(profile.coordinationOverheadPct).toBeLessThan(15);
        expect(profile.parityWithSingleAgent).toBe(true);
      }
      expect(report.peakSpeedupFactor).toBeGreaterThan(2);
    });
  });
});
