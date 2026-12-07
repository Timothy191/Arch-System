# Parallel Multi-Agent Deployment Architecture

Arch-System deploys specialized AI engineering agents across modular monorepo boundaries using an event-driven Directed Acyclic Graph (DAG) coordinator (`packages/agents/src/parallel-deployment.ts`), atomic path-level locking, immutable SHA-256 handoff envelopes, continuous quality-gate verification, and Node `worker_threads` benchmarking (`tools/scripts/parallel-agent-deploy.mjs`).

## System Architecture

The deployment control plane separates task decomposition, resource allocation, concurrency locking, and quality verification into deterministic stages so parallel workers never race on shared files or degrade output quality relative to single-agent execution.

```mermaid
flowchart TD
  Spec["Task Specification (Candidate Segments)"] --> Decompose["decomposeTaskIntoSegments"]
  Decompose --> CycleCheck{"Acyclic DAG?"}
  CycleCheck -- "No" --> CycleErr["Throw Cycle Error"]
  CycleCheck -- "Yes" --> PathGuard["Enforce Disjoint Path Ownership"]
  PathGuard --> Pool["allocateWorkerPool (CPU & Memory Budget)"]
  Pool --> ReadyQ["Priority Queue (bottomLevelWeight, LPT)"]
  ReadyQ --> Dispatch["Event-Driven Worker Dispatch (Least-Loaded)"]
  Dispatch --> Lock["PathLockRegistry.acquireLocks"]
  Lock --> Execute["Segment Execute (timeoutMs, AbortSignal)"]
  Execute --> QA["Continuous QA (QualityGate + verify)"]
  QA -- "Pass" --> Handoff["Create Frozen HandoffEnvelope (SHA-256)"]
  QA -- "Fail" --> Retry{"Retries Left?"}
  Retry -- "Yes" --> Failover["Exponential Backoff & Healthy Worker Failover"]
  Failover --> ReadyQ
  Retry -- "No" --> Isolate{"continueOnNonCriticalFailure?"}
  Isolate -- "Non-Critical" --> SkipDeps["Mark Dependents Skipped; Siblings Continue"]
  Isolate -- "Critical" --> Abort["Abort Dispatch & Drain Active Workers"]
  Handoff --> Release["PathLockRegistry.releaseLocks (finally)"]
  Release --> UnlockDeps["Decrement Downstream inDegree Immediately"]
  UnlockDeps --> ReadyQ
  UnlockDeps --> Consistency["validateCrossAgentConsistency"]
```

## Coordination & Handoff Protocol

Every inter-agent transition passes through atomic lock acquisition and cryptographic handoff verification before downstream execution begins.

```mermaid
sequenceDiagram
  participant Coord as SynchronizedCoordinator
  participant Lock as PathLockRegistry
  participant W1 as Worker 1
  participant QA as QualityGate
  participant W2 as Worker 2

  Coord->>Lock: acquireLocks for segment A paths
  Lock-->>Coord: Lock granted atomically
  Coord->>W1: Dispatch segment A with AbortSignal
  W1-->>Coord: Return output and fileAudits
  Coord->>QA: auditContent and custom verify
  QA-->>Coord: Passed with qualityScore
  Coord->>Lock: releaseLocks in finally block
  Coord->>Coord: Seal frozen HandoffEnvelope with SHA-256
  Coord->>Lock: acquireLocks for segment B paths
  Lock-->>Coord: Lock granted atomically
  Coord->>W2: Dispatch segment B with upstream handoff
  W2-->>Coord: Complete downstream segment B
  Coord->>Coord: validateCrossAgentConsistency
```

## Task Decomposition Guidelines

`decomposeTaskIntoSegments(spec)` transforms candidate segments into a verified execution DAG:

1. **Identity & Reference Validation**: Rejects empty IDs, duplicate segment IDs, self-dependencies, and unknown `dependsOn` targets.
2. **Cycle Detection**: Runs Kahn's topological sort prior to path analysis and throws an explicit `Error` naming involved segments if a cycle exists.
3. **Disjoint Path Ownership**: Normalizes every `ownedPaths` entry to canonical POSIX form (`normalizeOwnedPath`). For any pair of segments without an existing ancestor/descendant dependency whose paths share an exact match or directory prefix (`packages/ui/src` vs `packages/ui/src/Button.tsx`), `decomposeTaskIntoSegments` deterministically injects a dependency edge `earlier.id -> later.id`. Concurrent workers therefore never mutate overlapping paths simultaneously.
4. **Critical-Path Bottom-Level Weight**: Computes `bottomLevelWeight(u) = estimatedWeight(u) + max(bottomLevelWeight(v))` across downstream dependents so long critical-path chains start first.

## Dynamic Resource Allocation & Load Balancing

`allocateWorkerPool(plan, options)` sizes worker concurrency dynamically from host telemetry:

- **CPU & Memory Budgets**: Reads Node OS parallelism (`os.availableParallelism`) alongside host free and total memory telemetry. Computes `memoryBudget = floor(freeMemoryMb / memoryPerWorkerMb)` and `cpuBudget = min(cpuCount * cpuMultiplier, memoryBudget)`.
- **Bounded Pool Sizing**: Allocates `workerCount = min(maxAgents, maxReadyInWave, cpuBudget)` unless an explicit deterministic `agentCount` override is provided for benchmarking.
- **LPT + Least-Loaded Scheduling**: Ready segments are ordered by `bottomLevelWeight` descending, then `estimatedWeight` descending (Longest Processing Time first), then `id`. Idle workers are ordered by `totalAssignedMs` ascending so heavy segments route to the least-loaded worker.
- **Event-Driven Dispatch**: Downstream segments enter the ready queue the instant their final upstream `inDegree` drops to zero, eliminating coarse global wave barriers.

## Synchronization, Locks, and Fault Tolerance

- **`PathLockRegistry`**: Performs atomic all-or-nothing path lock acquisition across normalized paths and directory prefixes. Foreign contention increments `lockContentionCount` and suspends cleanly on a release notification queue until freed, guaranteeing `raceConditionViolations === 0`. Locks are always released in `finally`.
- **Optional Whiteboard Sync**: When `whiteboardDir` is explicitly supplied, `PathLockRegistry` serializes updates to `claims.json` and appends NDJSON events to `intercom.jsonl` matching `.agents/a2a/whiteboard` schemas. By default in unit tests, disk whiteboard sync is disabled.
- **Immutable `HandoffEnvelope<T>`**: Deep-freezes `{ fromSegmentId, toSegmentId, output, verifiedFiles, qualityScore, sha256Checksum, createdAt }` and computes a deterministic SHA-256 digest over canonicalized JSON. Downstream verification via `verifyHandoffEnvelope` detects any payload mutation.
- **Timeouts, Retries & Failover**: Per-segment `timeoutMs` attaches an `AbortController` timer cleared in `finally`. On error or timeout, retries up to `maxRetries` apply exponential backoff (`retryBackoffBaseMs * 2 ** (attempt - 1)`) and prefer a healthy worker slot that has not previously failed that segment.
- **Failure Isolation**: With `continueOnNonCriticalFailure: true`, failures on segments where `critical !== true` mark only that segment `failed` and its transitive dependents `skipped`, allowing independent sibling branches to complete.

## Continuous QA Gates & Consistency Validation

Before any segment transitions to `completed`:

1. **Automated Code Audit**: Any output containing `fileAudits: Array<{ filePath, content }>` is audited against Arch-System invariants (`NO_DIRECT_DB_IMPORT_IN_UI`, `FORBIDDEN_DARK_MODE_CLASS`, `FORBIDDEN_TAILWIND_SHADOW`, `NO_IMPLICIT_OR_EXPLICIT_ANY`, `NO_DYNAMIC_SQL_CONCAT`, `RLS_INITPLAN_OPTIMIZATION_MISSING`). Any critical violation rejects the segment.
2. **Custom Verification**: Optional `segment.verify(output)` validates domain invariants and can cap segment `qualityScore`.
3. **Cross-Agent Consistency (`validateCrossAgentConsistency`)**: Verifies zero runtime timeline path overlaps, zero invalid SHA-256 handoff checksums, and compares `multiAgentQualityScore` against `singleAgentBaselineScore` (`qualityDelta >= 0`, `degradationDetected: false`).

## Benchmark Methodology & Telemetry

`runParallelScalabilityBenchmark` and `tools/scripts/parallel-agent-deploy.mjs` measure identical workloads across `N = 1, 2, 4, 8` agents. Each per-profile entry in `.ci-local/parallel-deployment-metrics.json` (`profiles[]`) records `agents`, `durationMs`, and the metrics below alongside top-level summary fields (`peakSpeedupFactor`, `parallelEfficiencyPct`, `coordinationOverheadPct`, `raceConditionViolations`, `qualityParityPassed`):

| Profile Field (`profiles[]`) | Top-Level Summary Field                | Definition                                                 | Target                |
| :--------------------------- | :------------------------------------- | :--------------------------------------------------------- | :-------------------- |
| `speedup`                    | `peakSpeedupFactor`                    | `T_1 / T_N` wall-clock ratio against single-agent baseline | Monotonic increase    |
| `efficiencyPct`              | `parallelEfficiencyPct`                | `(speedup / agents) * 100`                                 | High utilization      |
| `overheadPct`                | `coordinationOverheadPct`              | `(coordinationMs / durationMs) * 100`                      | `< 15%`               |
| `loadBalanceCv`              | —                                      | `stdDev(workerBusyMs) / mean(workerBusyMs)`                | Near `0`              |
| `qualityScore`               | `singleAgentScore` / `multiAgentScore` | Mean AST + QualityGate score across audited files          | `>= singleAgentScore` |
| —                            | `raceConditionViolations`              | Concurrent overlapping path acquisitions                   | `0`                   |
| —                            | `qualityParityPassed`                  | Identical output digests and quality score vs `N = 1`      | `true`                |

## CLI Runbook

Run the full multi-worker AST quality audit benchmark across `apps/portal`, `packages/agents`, `packages/ui`, and `packages/database`:

```bash
# Run N = 1, 2, 4, 8 worker_threads benchmark (leaves git-tracked whiteboard clean)
node tools/scripts/parallel-agent-deploy.mjs --benchmark

# Run benchmark and explicitly append summary to .agents/a2a/whiteboard/intercom.jsonl
node tools/scripts/parallel-agent-deploy.mjs --benchmark --emit-intercom

# Run a single custom agent pool size with custom report output path
node tools/scripts/parallel-agent-deploy.mjs --agents=4 --output=.ci-local/parallel-4.json

# Run unit and integration test suite for @repo/agents
pnpm --filter @repo/agents type-check
pnpm --filter @repo/agents test -- --testPathPatterns="parallel-deployment"
```
