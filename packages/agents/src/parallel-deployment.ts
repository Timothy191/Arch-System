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
 * @file parallel-deployment.ts
 * @description Fault-tolerant parallel multi-agent task decomposition, dynamic worker allocation,
 * atomic path-lock synchronization, immutable SHA-256 handoff envelopes, continuous QA gating,
 * and scalability benchmarking for Arch-System.
 */

import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createConcurrencyLimiter, type LimitFunction } from './concurrency';
import type { QualityAuditResult, QualityCheckViolation } from './quality-gate';
import { SPECIALIST_PERSONAS, type SpecialistPersona } from './specialists';

export interface FileAuditInput {
  readonly filePath: string;
  readonly content: string;
}

export interface OutputWithFileAudits {
  readonly fileAudits: readonly FileAuditInput[];
}

export type SegmentVerificationResult =
  | boolean
  | {
      readonly passed: boolean;
      readonly score?: number;
      readonly reason?: string;
    };

export interface SegmentExecutionContext {
  readonly segmentId: string;
  readonly title: string;
  readonly workerId: string;
  readonly attempt: number;
  readonly ownedPaths: readonly string[];
  readonly upstreamHandoffs: Readonly<Record<string, HandoffEnvelope<unknown>>>;
  readonly specialistPersona: SpecialistPersona | null;
  readonly signal: AbortSignal;
}

export interface CandidateSegment<TOutput = unknown> {
  readonly id: string;
  readonly title: string;
  readonly ownedPaths: readonly string[];
  readonly dependsOn?: readonly string[];
  readonly estimatedWeight?: number;
  readonly specialistRole?: keyof typeof SPECIALIST_PERSONAS | (string & {});
  readonly critical?: boolean;
  readonly timeoutMs?: number;
  readonly maxRetries?: number;
  readonly execute: (context: SegmentExecutionContext) => Promise<TOutput>;
  readonly verify?: (
    output: TOutput
  ) => Promise<SegmentVerificationResult> | SegmentVerificationResult;
}

export interface TaskDecompositionSpec<TOutput = unknown> {
  readonly taskId?: string;
  readonly segments: readonly CandidateSegment<TOutput>[];
}

export interface InjectedDependencyEdge {
  readonly from: string;
  readonly to: string;
  readonly overlappingPaths: readonly string[];
}

export interface DecomposedSegment<TOutput = unknown> {
  readonly id: string;
  readonly title: string;
  readonly ownedPaths: readonly string[];
  readonly normalizedOwnedPaths: readonly string[];
  readonly dependsOn: readonly string[];
  readonly explicitDependsOn: readonly string[];
  readonly injectedDependencies: readonly string[];
  readonly dependents: readonly string[];
  readonly estimatedWeight: number;
  readonly bottomLevelWeight: number;
  readonly waveIndex: number;
  readonly specialistRole?: string;
  readonly specialistPersona: SpecialistPersona | null;
  readonly critical: boolean;
  readonly timeoutMs?: number;
  readonly maxRetries?: number;
  readonly execute: (context: SegmentExecutionContext) => Promise<TOutput>;
  readonly verify?: (
    output: TOutput
  ) => Promise<SegmentVerificationResult> | SegmentVerificationResult;
}

export interface DecomposedTaskPlan<TOutput = unknown> {
  readonly taskId: string;
  readonly segments: readonly DecomposedSegment<TOutput>[];
  readonly waves: readonly (readonly string[])[];
  readonly maxReadyInWave: number;
  readonly injectedDependencyEdges: readonly InjectedDependencyEdge[];
  readonly criticalPathWeight: number;
}

export interface WorkerPoolAllocationOptions {
  readonly maxAgents?: number;
  readonly agentCount?: number;
  readonly memoryPerWorkerMb?: number;
  readonly cpuMultiplier?: number;
}

export interface WorkerSlot {
  readonly workerId: string;
  readonly workerIndex: number;
  totalAssignedMs: number;
  totalBusyMs: number;
  completedCount: number;
  failureCount: number;
  readonly assignedSegmentIds: string[];
}

export interface InitialSegmentAssignment {
  readonly segmentId: string;
  readonly workerId: string;
  readonly bottomLevelWeight: number;
  readonly estimatedWeight: number;
}

export interface WorkerPoolAllocation {
  readonly workerCount: number;
  readonly cpuCount: number;
  readonly freeMemoryMb: number;
  readonly totalMemoryMb: number;
  readonly memoryBudget: number;
  readonly cpuBudget: number;
  readonly maxReadyInWave: number;
  readonly workers: readonly WorkerSlot[];
  readonly concurrencyLimiter: LimitFunction;
  readonly initialAssignments: readonly InitialSegmentAssignment[];
}

export interface PathLockMetrics {
  readonly lockAcquisitions: number;
  readonly lockContentionCount: number;
  readonly raceConditionViolations: number;
  readonly activeLockCount: number;
}

export interface PathLockRegistryOptions {
  readonly whiteboardDir?: string;
  readonly claimTtlMs?: number;
}

export interface HandoffEnvelope<T = unknown> {
  readonly fromSegmentId: string;
  readonly toSegmentId: string;
  readonly output: T;
  readonly verifiedFiles: readonly string[];
  readonly qualityScore: number;
  readonly sha256Checksum: string;
  readonly createdAt: string;
}

export interface SegmentExecutionOutcome<TOutput = unknown> {
  readonly segmentId: string;
  readonly title: string;
  readonly status: 'completed' | 'failed' | 'skipped';
  readonly workerId: string;
  readonly attempts: number;
  readonly durationMs: number;
  readonly qualityScore: number;
  readonly output?: TOutput;
  readonly error?: string;
  readonly qualityAudits: readonly QualityAuditResult[];
  readonly ownedPaths: readonly string[];
}

export interface ExecutionTimelineEntry {
  readonly segmentId: string;
  readonly workerId: string;
  readonly ownedPaths: readonly string[];
  readonly startMs: number;
  readonly endMs: number;
}

export interface SynchronizedExecutionOptions extends WorkerPoolAllocationOptions {
  readonly defaultTimeoutMs?: number;
  readonly defaultMaxRetries?: number;
  readonly retryBackoffBaseMs?: number;
  readonly continueOnNonCriticalFailure?: boolean;
  readonly whiteboardDir?: string;
  readonly lockTimeoutMs?: number;
}

export interface SynchronizedExecutionResult<TOutput = unknown> {
  readonly taskId: string;
  readonly success: boolean;
  readonly aborted: boolean;
  readonly workerCount: number;
  readonly totalDurationMs: number;
  readonly coordinationOverheadMs: number;
  readonly coordinationOverheadPct: number;
  readonly failoverCount: number;
  readonly retryCount: number;
  readonly loadBalanceCv: number;
  readonly plan: DecomposedTaskPlan<TOutput>;
  readonly allocation: WorkerPoolAllocation;
  readonly segmentResults: readonly SegmentExecutionOutcome<TOutput>[];
  readonly handoffs: readonly HandoffEnvelope<TOutput>[];
  readonly timeline: readonly ExecutionTimelineEntry[];
  readonly pathLockMetrics: PathLockMetrics;
}

export interface CrossAgentConsistencyReport {
  readonly consistent: boolean;
  readonly concurrentPathOverlaps: number;
  readonly invalidChecksums: number;
  readonly totalHandoffsVerified: number;
  readonly multiAgentQualityScore: number;
  readonly singleAgentBaselineScore: number;
  readonly qualityDelta: number;
  readonly degradationDetected: boolean;
  readonly issues: readonly string[];
}

export interface ScalabilityBenchmarkProfile {
  readonly agents: number;
  readonly totalDurationMs: number;
  readonly speedupFactor: number;
  readonly parallelEfficiencyPct: number;
  readonly loadBalanceCv: number;
  readonly coordinationOverheadMs: number;
  readonly coordinationOverheadPct: number;
  readonly qualityScore: number;
  readonly parityWithSingleAgent: boolean;
  readonly raceConditionViolations: number;
  readonly consistency: CrossAgentConsistencyReport;
}

export interface ScalabilityBenchmarkOptions {
  readonly agentCounts?: readonly number[];
  readonly singleAgentBaselineScore?: number;
  readonly coordinationOptions?: Omit<SynchronizedExecutionOptions, 'agentCount'>;
}

export interface ScalabilityBenchmarkReport {
  readonly taskId: string;
  readonly singleAgentDurationMs: number;
  readonly singleAgentQualityScore: number;
  readonly peakSpeedupFactor: number;
  readonly allParityPassed: boolean;
  readonly profiles: readonly ScalabilityBenchmarkProfile[];
}

const DEFAULT_SEGMENT_WEIGHT = 100;
const DEFAULT_MEMORY_PER_WORKER_MB = 128;
const DEFAULT_RETRY_BACKOFF_BASE_MS = 20;
const DEFAULT_CLAIM_TTL_MS = 1_800_000;
const DEFAULT_LOCK_TIMEOUT_MS = 10_000;
const DEFAULT_BENCHMARK_AGENT_COUNTS: readonly number[] = [1, 2, 4, 8];

/**
 * Normalizes a file or directory path into canonical POSIX relative form.
 */
export function normalizeOwnedPath(rawPath: string): string {
  const trimmed = rawPath.trim().replaceAll('\\', '/');
  if (!trimmed) {
    throw new Error('Owned path cannot be empty.');
  }
  const normalized = path.posix.normalize(trimmed);
  if (normalized === '/' || normalized === '.') {
    return normalized;
  }
  return normalized.replace(/^\.\//, '').replace(/\/+$/, '');
}

/**
 * Checks whether two normalized paths are identical or share a directory prefix relationship.
 */
export function pathsOverlap(pathA: string, pathB: string): boolean {
  if (pathA === pathB) {
    return true;
  }
  if (pathA === '.' || pathB === '.' || pathA === '/' || pathB === '/') {
    return true;
  }
  return pathA.startsWith(`${pathB}/`) || pathB.startsWith(`${pathA}/`);
}

function findOverlappingPaths(
  pathsA: readonly string[],
  pathsB: readonly string[]
): readonly string[] {
  const overlaps = new Set<string>();
  for (const a of pathsA) {
    for (const b of pathsB) {
      if (pathsOverlap(a, b)) {
        overlaps.add(a.length <= b.length ? a : b);
      }
    }
  }
  return [...overlaps].sort();
}

function resolveSpecialistPersona(role?: string): SpecialistPersona | null {
  if (!role) {
    return null;
  }
  const direct = SPECIALIST_PERSONAS[role];
  if (direct) {
    return direct;
  }
  for (const persona of Object.values(SPECIALIST_PERSONAS)) {
    if (persona.role.toLowerCase() === role.toLowerCase()) {
      return persona;
    }
  }
  return null;
}

function validateAcyclicAndSort(
  ids: readonly string[],
  dependencies: ReadonlyMap<string, ReadonlySet<string>>,
  inputOrderIndex: ReadonlyMap<string, number>
): readonly string[] {
  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();

  for (const id of ids) {
    inDegree.set(id, 0);
    dependents.set(id, []);
  }

  for (const id of ids) {
    const deps = dependencies.get(id);
    if (!deps) {
      continue;
    }
    inDegree.set(id, deps.size);
    for (const depId of deps) {
      dependents.get(depId)?.push(id);
    }
  }

  const ready: string[] = [];
  for (const id of ids) {
    if ((inDegree.get(id) ?? 0) === 0) {
      ready.push(id);
    }
  }
  ready.sort((a, b) => (inputOrderIndex.get(a) ?? 0) - (inputOrderIndex.get(b) ?? 0));

  const sorted: string[] = [];
  while (ready.length > 0) {
    const current = ready.shift();
    if (!current) {
      break;
    }
    sorted.push(current);

    for (const next of dependents.get(current) ?? []) {
      const updated = (inDegree.get(next) ?? 0) - 1;
      inDegree.set(next, updated);
      if (updated === 0) {
        ready.push(next);
        ready.sort((a, b) => (inputOrderIndex.get(a) ?? 0) - (inputOrderIndex.get(b) ?? 0));
      }
    }
  }

  if (sorted.length !== ids.length) {
    const cycleNodes = ids.filter((id) => !sorted.includes(id));
    throw new Error(`Dependency cycle detected among task segments: ${cycleNodes.join(', ')}.`);
  }

  return sorted;
}

function computeAncestors(
  topoOrder: readonly string[],
  dependencies: ReadonlyMap<string, ReadonlySet<string>>
): Map<string, Set<string>> {
  const ancestors = new Map<string, Set<string>>();
  for (const id of topoOrder) {
    const set = new Set<string>();
    for (const dep of dependencies.get(id) ?? []) {
      set.add(dep);
      const depAncestors = ancestors.get(dep);
      if (depAncestors) {
        for (const anc of depAncestors) {
          set.add(anc);
        }
      }
    }
    ancestors.set(id, set);
  }
  return ancestors;
}

/**
 * Decomposes a task specification into a verified DAG of segments with enforced disjoint path
 * ownership and critical-path bottom-level weights.
 */
export function decomposeTaskIntoSegments<TOutput = unknown>(
  spec: TaskDecompositionSpec<TOutput>
): DecomposedTaskPlan<TOutput> {
  const taskId = spec.taskId ?? `task-${Date.now()}`;
  const segmentMap = new Map<string, CandidateSegment<TOutput>>();
  const inputOrderIndex = new Map<string, number>();
  const normalizedPathsMap = new Map<string, readonly string[]>();
  const dependencyMap = new Map<string, Set<string>>();
  const explicitDependencyMap = new Map<string, readonly string[]>();

  spec.segments.forEach((segment, idx) => {
    if (!segment.id?.trim()) {
      throw new Error(`Segment at index ${idx} must have a non-empty id.`);
    }
    if (segmentMap.has(segment.id)) {
      throw new Error(`Duplicate segment id detected: '${segment.id}'.`);
    }
    segmentMap.set(segment.id, segment);
    inputOrderIndex.set(segment.id, idx);

    const uniqueNormalized = [...new Set(segment.ownedPaths.map(normalizeOwnedPath))].sort();
    normalizedPathsMap.set(segment.id, uniqueNormalized);
  });

  const allIds = spec.segments.map((s) => s.id);
  for (const segment of spec.segments) {
    const deps = new Set<string>();
    for (const depId of segment.dependsOn ?? []) {
      if (depId === segment.id) {
        throw new Error(`Dependency cycle detected: segment '${segment.id}' depends on itself.`);
      }
      if (!segmentMap.has(depId)) {
        throw new Error(`Segment '${segment.id}' references unknown dependency '${depId}'.`);
      }
      deps.add(depId);
    }
    dependencyMap.set(segment.id, deps);
    explicitDependencyMap.set(segment.id, [...deps].sort());
  }

  // Validate explicit DAG structure before auto-serialization
  const initialTopo = validateAcyclicAndSort(allIds, dependencyMap, inputOrderIndex);
  let ancestors = computeAncestors(initialTopo, dependencyMap);

  const injectedDependencyEdges: InjectedDependencyEdge[] = [];
  const injectedPerTarget = new Map<string, Set<string>>();
  for (const id of allIds) {
    injectedPerTarget.set(id, new Set<string>());
  }

  // Enforce disjoint path ownership across non-dependent pairs
  for (let i = 0; i < initialTopo.length; i++) {
    const earlierId = initialTopo[i];
    if (!earlierId) {
      continue;
    }
    const earlierPaths = normalizedPathsMap.get(earlierId) ?? [];
    if (earlierPaths.length === 0) {
      continue;
    }

    for (let j = i + 1; j < initialTopo.length; j++) {
      const laterId = initialTopo[j];
      if (!laterId) {
        continue;
      }
      const laterPaths = normalizedPathsMap.get(laterId) ?? [];
      if (laterPaths.length === 0) {
        continue;
      }

      const earlierAnc = ancestors.get(earlierId);
      const laterAnc = ancestors.get(laterId);
      const alreadyOrdered = Boolean(laterAnc?.has(earlierId)) || Boolean(earlierAnc?.has(laterId));
      if (alreadyOrdered) {
        continue;
      }

      const overlaps = findOverlappingPaths(earlierPaths, laterPaths);
      if (overlaps.length > 0) {
        dependencyMap.get(laterId)?.add(earlierId);
        injectedPerTarget.get(laterId)?.add(earlierId);
        injectedDependencyEdges.push({
          from: earlierId,
          to: laterId,
          overlappingPaths: overlaps,
        });
        // Refresh transitive closure immediately to preserve acyclic invariant
        const refreshedTopo = validateAcyclicAndSort(allIds, dependencyMap, inputOrderIndex);
        ancestors = computeAncestors(refreshedTopo, dependencyMap);
      }
    }
  }

  const finalTopo = validateAcyclicAndSort(allIds, dependencyMap, inputOrderIndex);
  const dependentsMap = new Map<string, string[]>();
  for (const id of finalTopo) {
    dependentsMap.set(id, []);
  }
  for (const id of finalTopo) {
    for (const depId of dependencyMap.get(id) ?? []) {
      dependentsMap.get(depId)?.push(id);
    }
  }

  // Compute wave index (top-down longest path level)
  const waveIndexMap = new Map<string, number>();
  for (const id of finalTopo) {
    let maxParentWave = -1;
    for (const depId of dependencyMap.get(id) ?? []) {
      const parentWave = waveIndexMap.get(depId) ?? 0;
      if (parentWave > maxParentWave) {
        maxParentWave = parentWave;
      }
    }
    waveIndexMap.set(id, maxParentWave + 1);
  }

  // Compute bottom-level critical path weight (bottom-up)
  const bottomLevelMap = new Map<string, number>();
  for (let i = finalTopo.length - 1; i >= 0; i--) {
    const id = finalTopo[i];
    if (!id) {
      continue;
    }
    const candidate = segmentMap.get(id);
    const weight =
      candidate?.estimatedWeight !== undefined &&
      Number.isFinite(candidate.estimatedWeight) &&
      candidate.estimatedWeight > 0
        ? candidate.estimatedWeight
        : DEFAULT_SEGMENT_WEIGHT;

    let maxChildBottom = 0;
    for (const childId of dependentsMap.get(id) ?? []) {
      const childWeight = bottomLevelMap.get(childId) ?? 0;
      if (childWeight > maxChildBottom) {
        maxChildBottom = childWeight;
      }
    }
    bottomLevelMap.set(id, weight + maxChildBottom);
  }

  const waveGroups = new Map<number, string[]>();
  for (const id of finalTopo) {
    const waveIdx = waveIndexMap.get(id) ?? 0;
    const list = waveGroups.get(waveIdx) ?? [];
    list.push(id);
    waveGroups.set(waveIdx, list);
  }

  const maxWave = waveGroups.size > 0 ? Math.max(...waveGroups.keys()) : -1;
  const waves: string[][] = [];
  for (let w = 0; w <= maxWave; w++) {
    waves.push(waveGroups.get(w) ?? []);
  }

  const maxReadyInWave = waves.reduce((max, wave) => Math.max(max, wave.length), 0);

  const decomposedSegments: DecomposedSegment<TOutput>[] = finalTopo.map((id) => {
    const raw = segmentMap.get(id)!;
    const weight =
      raw.estimatedWeight !== undefined &&
      Number.isFinite(raw.estimatedWeight) &&
      raw.estimatedWeight > 0
        ? raw.estimatedWeight
        : DEFAULT_SEGMENT_WEIGHT;

    return {
      id: raw.id,
      title: raw.title,
      ownedPaths: [...raw.ownedPaths],
      normalizedOwnedPaths: normalizedPathsMap.get(id) ?? [],
      dependsOn: [...(dependencyMap.get(id) ?? [])].sort(),
      explicitDependsOn: explicitDependencyMap.get(id) ?? [],
      injectedDependencies: [...(injectedPerTarget.get(id) ?? [])].sort(),
      dependents: [...(dependentsMap.get(id) ?? [])].sort(),
      estimatedWeight: weight,
      bottomLevelWeight: bottomLevelMap.get(id) ?? weight,
      waveIndex: waveIndexMap.get(id) ?? 0,
      specialistRole: raw.specialistRole,
      specialistPersona: resolveSpecialistPersona(raw.specialistRole),
      critical: raw.critical === true,
      timeoutMs: raw.timeoutMs,
      maxRetries:
        raw.maxRetries !== undefined ? Math.max(0, Math.floor(raw.maxRetries)) : undefined,
      execute: raw.execute,
      verify: raw.verify,
    };
  });

  const criticalPathWeight = decomposedSegments.reduce(
    (max, seg) => Math.max(max, seg.bottomLevelWeight),
    0
  );

  return {
    taskId,
    segments: decomposedSegments,
    waves,
    maxReadyInWave,
    injectedDependencyEdges,
    criticalPathWeight,
  };
}

/**
 * Dynamically allocates a worker pool sized to CPU parallelism, free memory, and DAG wave width,
 * and computes initial LPT + Least-Loaded Worker assignments.
 */
export function allocateWorkerPool<TOutput>(
  plan: DecomposedTaskPlan<TOutput>,
  options: WorkerPoolAllocationOptions = {}
): WorkerPoolAllocation {
  const rawCpu =
    typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
  const cpuCount = Math.max(1, rawCpu || 1);
  const freeMemoryMb = Math.max(1, Math.floor(os.freemem() / (1024 * 1024)));
  const totalMemoryMb = Math.max(1, Math.floor(os.totalmem() / (1024 * 1024)));
  const memoryPerWorkerMb = Math.max(16, options.memoryPerWorkerMb ?? DEFAULT_MEMORY_PER_WORKER_MB);
  const cpuMultiplier = Math.max(1, options.cpuMultiplier ?? 1);

  const memoryBudget = Math.max(1, Math.floor(freeMemoryMb / memoryPerWorkerMb));
  const cpuBudget = Math.max(1, Math.min(cpuCount * cpuMultiplier, memoryBudget));
  const maxReadyInWave = Math.max(1, plan.maxReadyInWave);
  const maxAgents = Math.max(1, Math.floor(options.maxAgents ?? cpuBudget));

  const workerCount =
    options.agentCount !== undefined
      ? Math.max(1, Math.floor(options.agentCount))
      : Math.max(1, Math.min(maxAgents, maxReadyInWave, cpuBudget));

  const workers: WorkerSlot[] = Array.from({ length: workerCount }, (_, index) => ({
    workerId: `worker-${index + 1}`,
    workerIndex: index,
    totalAssignedMs: 0,
    totalBusyMs: 0,
    completedCount: 0,
    failureCount: 0,
    assignedSegmentIds: [],
  }));

  // Compute initial LPT + Least-Loaded preview on wave 0 ready segments
  const waveZeroIds = new Set(plan.waves[0] ?? []);
  const readySegments = plan.segments
    .filter((s) => waveZeroIds.has(s.id))
    .sort((a, b) => {
      if (b.bottomLevelWeight !== a.bottomLevelWeight) {
        return b.bottomLevelWeight - a.bottomLevelWeight;
      }
      if (b.estimatedWeight !== a.estimatedWeight) {
        return b.estimatedWeight - a.estimatedWeight;
      }
      return a.id.localeCompare(b.id);
    });

  const simulatedLoads = workers.map((w) => ({
    workerId: w.workerId,
    workerIndex: w.workerIndex,
    load: 0,
  }));

  const initialAssignments: InitialSegmentAssignment[] = readySegments.map((segment) => {
    simulatedLoads.sort((a, b) => {
      if (a.load !== b.load) {
        return a.load - b.load;
      }
      return a.workerIndex - b.workerIndex;
    });
    const chosen = simulatedLoads[0]!;
    chosen.load += segment.estimatedWeight;
    return {
      segmentId: segment.id,
      workerId: chosen.workerId,
      bottomLevelWeight: segment.bottomLevelWeight,
      estimatedWeight: segment.estimatedWeight,
    };
  });

  return {
    workerCount,
    cpuCount,
    freeMemoryMb,
    totalMemoryMb,
    memoryBudget,
    cpuBudget,
    maxReadyInWave,
    workers,
    concurrencyLimiter: createConcurrencyLimiter(workerCount),
    initialAssignments,
  };
}

interface ActiveLockRecord {
  readonly agentId: string;
  readonly path: string;
  readonly acquiredAt: string;
  readonly expiresAt: string;
  readonly expiresAtMs: number;
  readonly intent: string;
}

/**
 * Atomic path-level lock registry with deadlock-free all-or-nothing acquisition,
 * contention tracking, zero race violations, and optional whiteboard persistence.
 */
export class PathLockRegistry {
  private readonly activeLocks = new Map<string, ActiveLockRecord>();
  private readonly waiters: Array<() => void> = [];
  private readonly whiteboardDir?: string;
  private readonly claimTtlMs: number;
  private whiteboardQueue: Promise<void> = Promise.resolve();

  public lockAcquisitions = 0;
  public lockContentionCount = 0;
  public raceConditionViolations = 0;

  constructor(options: PathLockRegistryOptions = {}) {
    this.whiteboardDir = options.whiteboardDir;
    this.claimTtlMs = options.claimTtlMs ?? DEFAULT_CLAIM_TTL_MS;
  }

  private evictExpiredLocks(nowMs: number): void {
    for (const [heldPath, lock] of this.activeLocks.entries()) {
      if (lock.expiresAtMs <= nowMs) {
        this.activeLocks.delete(heldPath);
      }
    }
  }

  /**
   * Attempts an immediate atomic all-or-nothing lock acquisition for all requested paths.
   */
  public tryAcquireLocks(
    agentId: string,
    paths: readonly string[],
    intent = 'Parallel segment execution'
  ): boolean {
    const nowMs = Date.now();
    this.evictExpiredLocks(nowMs);

    const normalized = [...new Set(paths.map(normalizeOwnedPath))].sort();
    if (normalized.length === 0) {
      return true;
    }

    for (const candidatePath of normalized) {
      for (const [heldPath, lock] of this.activeLocks.entries()) {
        if (lock.agentId !== agentId && pathsOverlap(candidatePath, heldPath)) {
          return false;
        }
      }
    }

    const expiresAtMs = nowMs + this.claimTtlMs;
    const expiresAt = new Date(expiresAtMs).toISOString();
    const acquiredAt = new Date(nowMs).toISOString();

    for (const targetPath of normalized) {
      // Defensive race assertion: verify no foreign overlapping lock exists at commit instant
      for (const [heldPath, lock] of this.activeLocks.entries()) {
        if (lock.agentId !== agentId && pathsOverlap(targetPath, heldPath)) {
          this.raceConditionViolations += 1;
          return false;
        }
      }
      this.activeLocks.set(targetPath, {
        agentId,
        path: targetPath,
        acquiredAt,
        expiresAt,
        expiresAtMs,
        intent,
      });
      this.lockAcquisitions += 1;
    }

    if (this.whiteboardDir) {
      this.enqueueWhiteboardSync('CLAIM', agentId, normalized);
    }

    return true;
  }

  /**
   * Acquires locks atomically, waiting cleanly if another agent holds an overlapping path.
   */
  public async acquireLocks(
    agentId: string,
    paths: readonly string[],
    options: { readonly intent?: string; readonly timeoutMs?: number } = {}
  ): Promise<void> {
    const intent = options.intent ?? 'Parallel segment execution';
    if (this.tryAcquireLocks(agentId, paths, intent)) {
      return;
    }

    this.lockContentionCount += 1;
    const timeoutMs = options.timeoutMs ?? DEFAULT_LOCK_TIMEOUT_MS;
    const deadline = Date.now() + timeoutMs;

    while (!this.tryAcquireLocks(agentId, paths, intent)) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        throw new Error(
          `Timed out waiting to acquire path locks for agent '${agentId}': ${paths.join(', ')}`
        );
      }
      await new Promise<void>((resolve) => {
        let settled = false;
        const wake = () => {
          if (settled) {
            return;
          }
          settled = true;
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(
          () => {
            const idx = this.waiters.indexOf(wake);
            if (idx !== -1) {
              this.waiters.splice(idx, 1);
            }
            wake();
          },
          Math.min(remaining, 25)
        );
        this.waiters.push(wake);
      });
    }
  }

  /**
   * Releases locks held by `agentId` for the specified paths and wakes waiting acquirers.
   */
  public async releaseLocks(agentId: string, paths: readonly string[]): Promise<void> {
    const normalized = [...new Set(paths.map(normalizeOwnedPath))];
    const released: string[] = [];

    for (const targetPath of normalized) {
      const existing = this.activeLocks.get(targetPath);
      if (existing && existing.agentId === agentId) {
        this.activeLocks.delete(targetPath);
        released.push(targetPath);
      }
    }

    if (this.whiteboardDir && released.length > 0) {
      this.enqueueWhiteboardSync('RELEASE', agentId, released);
      await this.whiteboardQueue;
    }

    if (released.length > 0 && this.waiters.length > 0) {
      const listeners = this.waiters.splice(0, this.waiters.length);
      for (const wake of listeners) {
        wake();
      }
    }
  }

  public getMetrics(): PathLockMetrics {
    return {
      lockAcquisitions: this.lockAcquisitions,
      lockContentionCount: this.lockContentionCount,
      raceConditionViolations: this.raceConditionViolations,
      activeLockCount: this.activeLocks.size,
    };
  }

  private enqueueWhiteboardSync(
    action: 'CLAIM' | 'RELEASE',
    agentId: string,
    paths: readonly string[]
  ): void {
    const dir = this.whiteboardDir;
    if (!dir) {
      return;
    }
    this.whiteboardQueue = this.whiteboardQueue
      .then(() => {
        if (!existsSync(dir)) {
          mkdirSync(dir, { recursive: true });
        }
        const claimsPath = path.join(dir, 'claims.json');
        const intercomPath = path.join(dir, 'intercom.jsonl');

        const activeClaims = [...this.activeLocks.values()].map((lock) => ({
          agentId: lock.agentId,
          filePath: lock.path,
          acquiredAt: lock.acquiredAt,
          expiresAt: lock.expiresAt,
          intent: lock.intent,
        }));

        const claimsPayload = existsSync(claimsPath)
          ? (JSON.parse(readFileSync(claimsPath, 'utf8')) as { $schema?: string })
          : { $schema: 'http://json-schema.org/draft-07/schema#' };

        writeFileSync(
          claimsPath,
          `${JSON.stringify(
            {
              $schema: claimsPayload.$schema ?? 'http://json-schema.org/draft-07/schema#',
              activeClaims,
            },
            null,
            2
          )}\n`,
          'utf8'
        );

        const event = {
          timestamp: new Date().toISOString(),
          sender: agentId,
          recipient: 'ALL',
          messageType: action,
          content: `${action} paths: ${paths.join(', ')}`,
        };
        appendFileSync(intercomPath, `${JSON.stringify(event)}\n`, 'utf8');
      })
      .catch(() => {
        // Whiteboard persistence errors must not corrupt in-memory lock integrity
      });
  }
}

function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? 'null' : JSON.stringify(value.toISOString());
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  const entries = keys
    .filter((key) => record[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${canonicalStringify(record[key])}`);
  return `{${entries.join(',')}}`;
}

function deepFreeze<T>(value: T): T {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) {
    return value;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      deepFreeze(item);
    }
  } else {
    const record = value as Record<string, unknown>;
    for (const key of Object.keys(record)) {
      deepFreeze(record[key]);
    }
  }
  return Object.freeze(value);
}

/**
 * Computes a deterministic SHA-256 checksum for a handoff envelope payload.
 */
export function computeHandoffChecksum<T>(params: {
  readonly fromSegmentId: string;
  readonly toSegmentId: string;
  readonly output: T;
  readonly verifiedFiles: readonly string[];
  readonly qualityScore: number;
}): string {
  const payload = canonicalStringify({
    fromSegmentId: params.fromSegmentId,
    toSegmentId: params.toSegmentId,
    output: params.output,
    verifiedFiles: [...params.verifiedFiles].sort(),
    qualityScore: params.qualityScore,
  });
  return createHash('sha256').update(payload).digest('hex');
}

/**
 * Creates a frozen, checksum-verified handoff envelope between upstream and downstream segments.
 */
export function createHandoffEnvelope<T>(params: {
  readonly fromSegmentId: string;
  readonly toSegmentId: string;
  readonly output: T;
  readonly verifiedFiles: readonly string[];
  readonly qualityScore: number;
}): HandoffEnvelope<T> {
  const normalizedFiles = [...params.verifiedFiles.map(normalizeOwnedPath)].sort();
  const sha256Checksum = computeHandoffChecksum({
    fromSegmentId: params.fromSegmentId,
    toSegmentId: params.toSegmentId,
    output: params.output,
    verifiedFiles: normalizedFiles,
    qualityScore: params.qualityScore,
  });

  const envelope: HandoffEnvelope<T> = {
    fromSegmentId: params.fromSegmentId,
    toSegmentId: params.toSegmentId,
    output: params.output,
    verifiedFiles: normalizedFiles,
    qualityScore: params.qualityScore,
    sha256Checksum,
    createdAt: new Date().toISOString(),
  };

  return deepFreeze(envelope);
}

/**
 * Verifies the cryptographic SHA-256 integrity of a handoff envelope.
 */
export function verifyHandoffEnvelope<T>(envelope: HandoffEnvelope<T>): boolean {
  const expected = computeHandoffChecksum({
    fromSegmentId: envelope.fromSegmentId,
    toSegmentId: envelope.toSegmentId,
    output: envelope.output,
    verifiedFiles: envelope.verifiedFiles,
    qualityScore: envelope.qualityScore,
  });
  return envelope.sha256Checksum === expected;
}

function isOutputWithFileAudits(value: unknown): value is OutputWithFileAudits {
  if (value === null || typeof value !== 'object') {
    return false;
  }
  const candidate = value as { fileAudits?: unknown };
  if (!Array.isArray(candidate.fileAudits)) {
    return false;
  }
  return candidate.fileAudits.every(
    (entry) =>
      entry !== null &&
      typeof entry === 'object' &&
      typeof (entry as { filePath?: unknown }).filePath === 'string' &&
      typeof (entry as { content?: unknown }).content === 'string'
  );
}

let cachedQualityGateAudit: ((content: string, filePath?: string) => QualityAuditResult) | null =
  null;

function fallbackQualityAudit(content: string, filePath?: string): QualityAuditResult {
  const violations: QualityCheckViolation[] = [];
  const isUIFile =
    filePath?.includes('/packages/ui/') ||
    filePath?.startsWith('packages/ui/') ||
    (filePath?.includes('/libs/features/') && filePath?.includes('/ui/'));
  const isSQLFile = filePath?.endsWith('.sql');
  const lines = content.split('\n');

  lines.forEach((line, idx) => {
    const lineNumber = idx + 1;
    if (
      isUIFile &&
      /^\s*(?:import|export)\s+[\s\S]*?from\s+['"]@repo\/(database|supabase)(?:\/[^'"]*)?['"]/.test(
        line
      )
    ) {
      violations.push({
        filePath,
        lineNumber,
        ruleId: 'NO_DIRECT_DB_IMPORT_IN_UI',
        severity: 'CRITICAL',
        description:
          'Pure UI component imports database or supabase package directly. Must use feature data-access libraries.',
        remediationSnippet: 'Refactor import to use @repo/<feature>/data-access',
      });
    }

    if (/\bdark:[a-zA-Z0-9_/-]+/.test(line)) {
      violations.push({
        filePath,
        lineNumber,
        ruleId: 'FORBIDDEN_DARK_MODE_CLASS',
        severity: 'CRITICAL',
        description:
          "Use of responsive 'dark:' class is prohibited. Application theme is strictly light-mode.",
        remediationSnippet: "Remove 'dark:' prefix and rely on light OKLCH theme tokens.",
      });
    }

    const shadowMatch = line.match(/\bshadow-(blue|red|emerald|amber|purple|pink|indigo)-[0-9]+\b/);
    if (shadowMatch) {
      violations.push({
        filePath,
        lineNumber,
        ruleId: 'FORBIDDEN_TAILWIND_SHADOW',
        severity: 'CRITICAL',
        description: `Raw colored shadow class '${shadowMatch[0]}' is forbidden.`,
        remediationSnippet: "Replace with 'shadow-card' or approved shadow token from @repo/theme.",
      });
    }

    if (
      /:\s*any\b/.test(line) &&
      !line.includes('eslint-disable') &&
      !line.includes('// @ts-ignore')
    ) {
      violations.push({
        filePath,
        lineNumber,
        ruleId: 'NO_IMPLICIT_OR_EXPLICIT_ANY',
        severity: 'WARNING',
        description: "Explicit 'any' type annotation detected.",
        remediationSnippet: "Use strict type interface or 'unknown' with type guard.",
      });
    }

    if (/(SELECT|INSERT|UPDATE|DELETE)\s+.*\+\s*[a-zA-Z0-9_]+/i.test(line)) {
      violations.push({
        filePath,
        lineNumber,
        ruleId: 'NO_DYNAMIC_SQL_CONCAT',
        severity: 'CRITICAL',
        description: 'Dynamic SQL string concatenation detected. Vulnerable to SQL injection.',
        remediationSnippet: 'Use parameterized queries or Kysely query builder.',
      });
    }

    if (
      isSQLFile &&
      line.toUpperCase().includes('CREATE POLICY') &&
      !content.includes('(SELECT auth.uid())') &&
      !content.includes('(SELECT public.is_admin())')
    ) {
      violations.push({
        filePath,
        lineNumber,
        ruleId: 'RLS_INITPLAN_OPTIMIZATION_MISSING',
        severity: 'CRITICAL',
        description: "RLS CREATE POLICY missing InitPlan subquery pattern '(SELECT auth.uid())'.",
        remediationSnippet: 'Wrap auth call: USING ((SELECT auth.uid()) = user_id)',
      });
    }
  });

  const criticalViolations = violations.filter((v) => v.severity === 'CRITICAL');
  const warnings = violations.filter((v) => v.severity === 'WARNING');
  const score = Math.max(0, 100 - criticalViolations.length * 20 - warnings.length * 5);

  return {
    passed: criticalViolations.length === 0,
    score,
    totalChecks: 6,
    criticalViolations,
    warnings,
    auditTimestamp: new Date().toISOString(),
  };
}

function auditContentWithQualityGate(content: string, filePath?: string): QualityAuditResult {
  if (!cachedQualityGateAudit) {
    try {
      // Lazy load QualityGate so CJS test runners without ESM @babel/core transform still execute cleanly
      const mod = require('./quality-gate') as {
        QualityGate?: { auditContent: (c: string, p?: string) => QualityAuditResult };
      };
      if (mod.QualityGate && typeof mod.QualityGate.auditContent === 'function') {
        const auditFn = mod.QualityGate.auditContent.bind(mod.QualityGate);
        cachedQualityGateAudit = auditFn;
      } else {
        cachedQualityGateAudit = fallbackQualityAudit;
      }
    } catch {
      cachedQualityGateAudit = fallbackQualityAudit;
    }
  }
  return cachedQualityGateAudit(content, filePath);
}

function computeLoadBalanceCv(workers: readonly WorkerSlot[]): number {
  if (workers.length <= 1) {
    return 0;
  }
  const values = workers.map((w) => w.totalBusyMs);
  const mean = values.reduce((acc, v) => acc + v, 0) / values.length;
  if (mean <= 0) {
    return 0;
  }
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;
  return Number((Math.sqrt(variance) / mean).toFixed(4));
}

async function runWithTimeout<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  timeoutMs?: number
): Promise<T> {
  const controller = new AbortController();
  if (timeoutMs === undefined || timeoutMs <= 0) {
    return fn(controller.signal);
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fn(controller.signal),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error(`Segment execution timed out after ${timeoutMs}ms.`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Coordinates parallel execution across a dynamic worker pool with event-driven DAG dispatch,
 * atomic path locking, failover retries, failure isolation, and continuous QA checks.
 */
export class SynchronizedCoordinator {
  public async executePlan<TOutput = unknown>(
    spec: TaskDecompositionSpec<TOutput>,
    options: SynchronizedExecutionOptions = {}
  ): Promise<SynchronizedExecutionResult<TOutput>> {
    const runStartNs = process.hrtime.bigint();
    let coordinationOverheadNs = 0n;

    const decompositionStartNs = process.hrtime.bigint();
    const plan = decomposeTaskIntoSegments(spec);
    const allocation = allocateWorkerPool(plan, options);
    const lockRegistry = new PathLockRegistry({
      whiteboardDir: options.whiteboardDir,
    });
    coordinationOverheadNs += process.hrtime.bigint() - decompositionStartNs;

    if (plan.segments.length === 0) {
      return {
        taskId: plan.taskId,
        success: true,
        aborted: false,
        workerCount: allocation.workerCount,
        totalDurationMs: 0,
        coordinationOverheadMs: Number(coordinationOverheadNs) / 1_000_000,
        coordinationOverheadPct: 0,
        failoverCount: 0,
        retryCount: 0,
        loadBalanceCv: 0,
        plan,
        allocation,
        segmentResults: [],
        handoffs: [],
        timeline: [],
        pathLockMetrics: lockRegistry.getMetrics(),
      };
    }

    const segmentById = new Map<string, DecomposedSegment<TOutput>>();
    const remainingDeps = new Map<string, number>();
    const failedWorkersBySegment = new Map<string, Set<string>>();
    const attemptBySegment = new Map<string, number>();
    const upstreamHandoffsByTarget = new Map<string, Record<string, HandoffEnvelope<TOutput>>>();

    for (const seg of plan.segments) {
      segmentById.set(seg.id, seg);
      remainingDeps.set(seg.id, seg.dependsOn.length);
      failedWorkersBySegment.set(seg.id, new Set<string>());
      upstreamHandoffsByTarget.set(seg.id, {});
    }

    const readyQueue: DecomposedSegment<TOutput>[] = plan.segments.filter(
      (s) => s.dependsOn.length === 0
    );
    const sortReadyQueue = () => {
      readyQueue.sort((a, b) => {
        if (b.bottomLevelWeight !== a.bottomLevelWeight) {
          return b.bottomLevelWeight - a.bottomLevelWeight;
        }
        if (b.estimatedWeight !== a.estimatedWeight) {
          return b.estimatedWeight - a.estimatedWeight;
        }
        return a.id.localeCompare(b.id);
      });
    };
    sortReadyQueue();

    const idleWorkers = [...allocation.workers];
    const inFlight = new Set<Promise<void>>();
    const resultsById = new Map<string, SegmentExecutionOutcome<TOutput>>();
    const allHandoffs: HandoffEnvelope<TOutput>[] = [];
    const timeline: ExecutionTimelineEntry[] = [];

    let aborted = false;
    let failoverCount = 0;
    let retryCount = 0;

    const markSkippedDescendants = (failedId: string) => {
      const queue = [...(segmentById.get(failedId)?.dependents ?? [])];
      while (queue.length > 0) {
        const nextId = queue.shift();
        if (!nextId || resultsById.has(nextId)) {
          continue;
        }
        const seg = segmentById.get(nextId);
        if (!seg) {
          continue;
        }
        resultsById.set(nextId, {
          segmentId: nextId,
          title: seg.title,
          status: 'skipped',
          workerId: 'none',
          attempts: 0,
          durationMs: 0,
          qualityScore: 0,
          error: `Skipped because upstream dependency '${failedId}' failed.`,
          qualityAudits: [],
          ownedPaths: seg.normalizedOwnedPaths,
        });
        for (const dep of seg.dependents) {
          queue.push(dep);
        }
      }
    };

    const pickWorkerForSegment = (segmentId: string): WorkerSlot | null => {
      if (idleWorkers.length === 0) {
        return null;
      }
      idleWorkers.sort((a, b) => {
        if (a.totalAssignedMs !== b.totalAssignedMs) {
          return a.totalAssignedMs - b.totalAssignedMs;
        }
        if (a.completedCount !== b.completedCount) {
          return a.completedCount - b.completedCount;
        }
        return a.workerIndex - b.workerIndex;
      });

      const failedWorkers = failedWorkersBySegment.get(segmentId);
      if (failedWorkers && failedWorkers.size > 0) {
        const healthyIndex = idleWorkers.findIndex((w) => !failedWorkers.has(w.workerId));
        if (healthyIndex !== -1) {
          return idleWorkers.splice(healthyIndex, 1)[0] ?? null;
        }
        if (allocation.workerCount > 1 && inFlight.size > 0) {
          // Wait briefly for a healthy worker to finish before falling back to a previously failed slot
          return null;
        }
      }

      return idleWorkers.shift() ?? null;
    };

    const dispatchReady = () => {
      if (aborted) {
        return;
      }
      sortReadyQueue();
      let idx = 0;
      while (idx < readyQueue.length && idleWorkers.length > 0 && !aborted) {
        const segment = readyQueue[idx];
        if (!segment) {
          break;
        }
        const worker = pickWorkerForSegment(segment.id);
        if (!worker) {
          idx += 1;
          continue;
        }
        readyQueue.splice(idx, 1);
        const nextAttempt = (attemptBySegment.get(segment.id) ?? 0) + 1;
        attemptBySegment.set(segment.id, nextAttempt);

        const taskPromise = runSegmentOnWorker(segment, worker, nextAttempt).finally(() => {
          inFlight.delete(taskPromise);
          idleWorkers.push(worker);
        });
        inFlight.add(taskPromise);
      }
    };

    const runSegmentOnWorker = async (
      segment: DecomposedSegment<TOutput>,
      worker: WorkerSlot,
      attempt = 1
    ): Promise<void> => {
      const coordPreStartNs = process.hrtime.bigint();
      worker.totalAssignedMs += segment.estimatedWeight;
      worker.assignedSegmentIds.push(segment.id);
      const maxRetries = segment.maxRetries ?? Math.max(0, options.defaultMaxRetries ?? 0);
      const effectiveTimeoutMs = segment.timeoutMs ?? options.defaultTimeoutMs;
      const upstream = upstreamHandoffsByTarget.get(segment.id) ?? {};

      await lockRegistry.acquireLocks(worker.workerId, segment.normalizedOwnedPaths, {
        intent: `${segment.id}:${segment.title}`,
        timeoutMs: options.lockTimeoutMs,
      });
      coordinationOverheadNs += process.hrtime.bigint() - coordPreStartNs;

      const execStartMs = Number(process.hrtime.bigint() - runStartNs) / 1_000_000;
      const execStartNs = process.hrtime.bigint();
      let outcomeOutput: TOutput | undefined;
      let outcomeError: string | undefined;
      const qualityAudits: QualityAuditResult[] = [];
      let qualityScore = 100;

      try {
        outcomeOutput = await runWithTimeout(
          (signal) =>
            segment.execute({
              segmentId: segment.id,
              title: segment.title,
              workerId: worker.workerId,
              attempt,
              ownedPaths: segment.normalizedOwnedPaths,
              upstreamHandoffs: upstream,
              specialistPersona: segment.specialistPersona,
              signal,
            }),
          effectiveTimeoutMs
        );

        const qaStartNs = process.hrtime.bigint();
        if (isOutputWithFileAudits(outcomeOutput)) {
          for (const fileAudit of outcomeOutput.fileAudits) {
            const auditResult = auditContentWithQualityGate(fileAudit.content, fileAudit.filePath);
            qualityAudits.push(auditResult);
            if (!auditResult.passed) {
              throw new Error(
                `QualityGate rejected '${fileAudit.filePath}': ${auditResult.criticalViolations
                  .map((v) => `[${v.ruleId}] ${v.description}`)
                  .join('; ')}`
              );
            }
          }
          if (qualityAudits.length > 0) {
            qualityScore = Number(
              (qualityAudits.reduce((sum, a) => sum + a.score, 0) / qualityAudits.length).toFixed(2)
            );
          }
        }

        if (segment.verify) {
          const verification = await segment.verify(outcomeOutput);
          if (typeof verification === 'boolean') {
            if (!verification) {
              throw new Error(`Segment '${segment.id}' failed custom verification check.`);
            }
          } else {
            if (!verification.passed) {
              throw new Error(
                verification.reason ?? `Segment '${segment.id}' failed custom verification check.`
              );
            }
            if (verification.score !== undefined) {
              qualityScore = Math.min(qualityScore, verification.score);
            }
          }
        }
        coordinationOverheadNs += process.hrtime.bigint() - qaStartNs;
      } catch (err) {
        outcomeError = err instanceof Error ? err.message : String(err);
      } finally {
        const execEndMs = Number(process.hrtime.bigint() - runStartNs) / 1_000_000;
        const busyMs = Number(process.hrtime.bigint() - execStartNs) / 1_000_000;
        worker.totalBusyMs += busyMs;

        const coordPostStartNs = process.hrtime.bigint();
        await lockRegistry.releaseLocks(worker.workerId, segment.normalizedOwnedPaths);
        if (outcomeError === undefined) {
          timeline.push({
            segmentId: segment.id,
            workerId: worker.workerId,
            ownedPaths: segment.normalizedOwnedPaths,
            startMs: execStartMs,
            endMs: execEndMs,
          });
        }
        coordinationOverheadNs += process.hrtime.bigint() - coordPostStartNs;
      }

      if (outcomeError === undefined && outcomeOutput !== undefined) {
        const handoffStartNs = process.hrtime.bigint();
        worker.completedCount += 1;
        resultsById.set(segment.id, {
          segmentId: segment.id,
          title: segment.title,
          status: 'completed',
          workerId: worker.workerId,
          attempts: attempt,
          durationMs: Number(process.hrtime.bigint() - execStartNs) / 1_000_000,
          qualityScore,
          output: outcomeOutput,
          qualityAudits,
          ownedPaths: segment.normalizedOwnedPaths,
        });

        const targets = segment.dependents.length > 0 ? segment.dependents : ['__sink__'];
        for (const targetId of targets) {
          const envelope = createHandoffEnvelope({
            fromSegmentId: segment.id,
            toSegmentId: targetId,
            output: outcomeOutput,
            verifiedFiles: segment.normalizedOwnedPaths,
            qualityScore,
          });
          allHandoffs.push(envelope);
          if (targetId !== '__sink__') {
            const map = upstreamHandoffsByTarget.get(targetId);
            if (map) {
              map[segment.id] = envelope;
            }
          }
        }

        for (const depId of segment.dependents) {
          const nextCount = (remainingDeps.get(depId) ?? 0) - 1;
          remainingDeps.set(depId, nextCount);
          if (nextCount === 0) {
            const depSeg = segmentById.get(depId);
            if (depSeg) {
              readyQueue.push(depSeg);
            }
          }
        }
        coordinationOverheadNs += process.hrtime.bigint() - handoffStartNs;
        return;
      }

      // Failure path: check retries and failover
      worker.failureCount += 1;
      failedWorkersBySegment.get(segment.id)?.add(worker.workerId);

      if (attempt <= maxRetries && !aborted) {
        retryCount += 1;
        failoverCount += 1;
        const backoffMs =
          (options.retryBackoffBaseMs ?? DEFAULT_RETRY_BACKOFF_BASE_MS) * 2 ** (attempt - 1);
        await sleep(backoffMs);

        // Re-enqueue at highest priority so healthy idle worker picks it up via failover
        readyQueue.unshift(segment);
        return;
      }

      resultsById.set(segment.id, {
        segmentId: segment.id,
        title: segment.title,
        status: 'failed',
        workerId: worker.workerId,
        attempts: attempt,
        durationMs: Number(process.hrtime.bigint() - execStartNs) / 1_000_000,
        qualityScore: 0,
        error: outcomeError ?? 'Unknown segment execution failure.',
        qualityAudits,
        ownedPaths: segment.normalizedOwnedPaths,
      });

      const isolateFailure = options.continueOnNonCriticalFailure === true && !segment.critical;
      if (isolateFailure) {
        markSkippedDescendants(segment.id);
      } else {
        aborted = true;
      }
    };

    while ((readyQueue.length > 0 || inFlight.size > 0) && !(aborted && inFlight.size === 0)) {
      dispatchReady();
      if (inFlight.size === 0) {
        if (readyQueue.length > 0 && !aborted) {
          // Edge case: all idle workers previously failed the only ready segment; clear failed set to allow final attempt
          const nextSeg = readyQueue[0];
          if (nextSeg) {
            failedWorkersBySegment.get(nextSeg.id)?.clear();
            dispatchReady();
          }
        }
        if (inFlight.size === 0) {
          break;
        }
      }
      await Promise.race(inFlight);
    }

    const totalDurationMs = Number(process.hrtime.bigint() - runStartNs) / 1_000_000;
    const coordinationOverheadMs = Number(coordinationOverheadNs) / 1_000_000;
    const coordinationOverheadPct =
      totalDurationMs > 0
        ? Number(((coordinationOverheadMs / totalDurationMs) * 100).toFixed(2))
        : 0;

    const segmentResults = plan.segments.map((seg) => {
      return (
        resultsById.get(seg.id) ?? {
          segmentId: seg.id,
          title: seg.title,
          status: 'skipped' as const,
          workerId: 'none',
          attempts: 0,
          durationMs: 0,
          qualityScore: 0,
          error: aborted ? 'Aborted due to critical failure.' : 'Segment not scheduled.',
          qualityAudits: [],
          ownedPaths: seg.normalizedOwnedPaths,
        }
      );
    });

    const allCompleted = segmentResults.every((r) => r.status === 'completed');

    return {
      taskId: plan.taskId,
      success: allCompleted && !aborted,
      aborted,
      workerCount: allocation.workerCount,
      totalDurationMs: Number(totalDurationMs.toFixed(3)),
      coordinationOverheadMs: Number(coordinationOverheadMs.toFixed(3)),
      coordinationOverheadPct,
      failoverCount,
      retryCount,
      loadBalanceCv: computeLoadBalanceCv(allocation.workers),
      plan,
      allocation,
      segmentResults,
      handoffs: allHandoffs,
      timeline,
      pathLockMetrics: lockRegistry.getMetrics(),
    };
  }
}

/**
 * Validates cross-agent execution consistency, zero concurrent path overlaps,
 * SHA-256 handoff integrity, and quality score parity against a single-agent baseline.
 */
export function validateCrossAgentConsistency<TOutput = unknown>(
  executionResult: SynchronizedExecutionResult<TOutput>,
  singleAgentBaselineScore = 100
): CrossAgentConsistencyReport {
  const issues: string[] = [];
  let concurrentPathOverlaps = executionResult.pathLockMetrics.raceConditionViolations;

  if (executionResult.pathLockMetrics.raceConditionViolations > 0) {
    issues.push(
      `Detected ${executionResult.pathLockMetrics.raceConditionViolations} lock race violations.`
    );
  }

  // Empirical timeline overlap verification across executed segments
  const timeline = executionResult.timeline;
  for (let i = 0; i < timeline.length; i++) {
    const a = timeline[i];
    if (!a) {
      continue;
    }
    for (let j = i + 1; j < timeline.length; j++) {
      const b = timeline[j];
      if (!b) {
        continue;
      }
      const timeOverlaps = a.startMs < b.endMs && b.startMs < a.endMs;
      if (!timeOverlaps) {
        continue;
      }
      const overlaps = findOverlappingPaths(a.ownedPaths, b.ownedPaths);
      if (overlaps.length > 0) {
        concurrentPathOverlaps += 1;
        issues.push(
          `Concurrent path overlap between '${a.segmentId}' and '${b.segmentId}' on: ${overlaps.join(', ')}`
        );
      }
    }
  }

  let invalidChecksums = 0;
  for (const envelope of executionResult.handoffs) {
    if (!verifyHandoffEnvelope(envelope)) {
      invalidChecksums += 1;
      issues.push(
        `Invalid SHA-256 checksum on handoff '${envelope.fromSegmentId}' -> '${envelope.toSegmentId}'.`
      );
    }
  }

  const completedSegments = executionResult.segmentResults.filter((s) => s.status === 'completed');
  const multiAgentQualityScore =
    completedSegments.length > 0
      ? Number(
          (
            completedSegments.reduce((sum, s) => sum + s.qualityScore, 0) / completedSegments.length
          ).toFixed(2)
        )
      : 0;

  if (!executionResult.success) {
    issues.push('Execution did not complete all segments successfully.');
  }

  const qualityDelta = Number((multiAgentQualityScore - singleAgentBaselineScore).toFixed(2));
  const degradationDetected =
    qualityDelta < 0 ||
    concurrentPathOverlaps > 0 ||
    invalidChecksums > 0 ||
    !executionResult.success;

  if (qualityDelta < 0) {
    issues.push(
      `Quality degradation detected: multi-agent (${multiAgentQualityScore}) < baseline (${singleAgentBaselineScore}).`
    );
  }

  return {
    consistent: issues.length === 0,
    concurrentPathOverlaps,
    invalidChecksums,
    totalHandoffsVerified: executionResult.handoffs.length,
    multiAgentQualityScore,
    singleAgentBaselineScore,
    qualityDelta,
    degradationDetected,
    issues,
  };
}

/**
 * Runs an identical task workload across multiple agent counts (default [1, 2, 4, 8])
 * to measure speedup, parallel efficiency, load balance CV, coordination overhead, and quality parity.
 */
export async function runParallelScalabilityBenchmark<TOutput = unknown>(
  spec: TaskDecompositionSpec<TOutput>,
  options: ScalabilityBenchmarkOptions = {}
): Promise<ScalabilityBenchmarkReport> {
  const agentCounts = [...(options.agentCounts ?? DEFAULT_BENCHMARK_AGENT_COUNTS)];
  if (agentCounts.length === 0) {
    throw new Error('Benchmark requires at least one agent count.');
  }

  const coordinator = new SynchronizedCoordinator();
  const rawRuns: Array<{
    readonly agents: number;
    readonly result: SynchronizedExecutionResult<TOutput>;
  }> = [];

  for (const count of agentCounts) {
    const result = await coordinator.executePlan(spec, {
      ...options.coordinationOptions,
      agentCount: count,
    });
    rawRuns.push({ agents: count, result });
  }

  const baselineRun = rawRuns.find((r) => r.agents === 1) ?? rawRuns[0]!;
  const singleAgentDurationMs = Math.max(baselineRun.result.totalDurationMs, 0.001);
  const baselineConsistency = validateCrossAgentConsistency(
    baselineRun.result,
    options.singleAgentBaselineScore ?? 100
  );
  const singleAgentQualityScore =
    options.singleAgentBaselineScore ?? baselineConsistency.multiAgentQualityScore;

  const profiles: ScalabilityBenchmarkProfile[] = rawRuns.map(({ agents, result }) => {
    const durationMs = Math.max(result.totalDurationMs, 0.001);
    const speedupFactor = Number((singleAgentDurationMs / durationMs).toFixed(3));
    const parallelEfficiencyPct = Number(((speedupFactor / agents) * 100).toFixed(2));
    const consistency = validateCrossAgentConsistency(result, singleAgentQualityScore);
    const parityWithSingleAgent =
      consistency.consistent &&
      !consistency.degradationDetected &&
      consistency.multiAgentQualityScore >= singleAgentQualityScore;

    return {
      agents,
      totalDurationMs: result.totalDurationMs,
      speedupFactor,
      parallelEfficiencyPct,
      loadBalanceCv: result.loadBalanceCv,
      coordinationOverheadMs: result.coordinationOverheadMs,
      coordinationOverheadPct: result.coordinationOverheadPct,
      qualityScore: consistency.multiAgentQualityScore,
      parityWithSingleAgent,
      raceConditionViolations: result.pathLockMetrics.raceConditionViolations,
      consistency,
    };
  });

  const peakSpeedupFactor = profiles.reduce((max, p) => Math.max(max, p.speedupFactor), 0);

  return {
    taskId: spec.taskId ?? baselineRun.result.taskId,
    singleAgentDurationMs: baselineRun.result.totalDurationMs,
    singleAgentQualityScore,
    peakSpeedupFactor,
    allParityPassed: profiles.every((p) => p.parityWithSingleAgent),
    profiles,
  };
}
