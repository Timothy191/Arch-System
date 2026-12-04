#!/usr/bin/env node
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
 * @file tools/scripts/parallel-agent-deploy.mjs
 * @description Multi-worker parallel agent deployment & scalability benchmark CLI.
 * Executes real TypeScript AST + static quality audits across Arch-System modules
 * using Node worker_threads (N = 1, 2, 4, 8), verifying zero path-lock races,
 * load balance CV, coordination overhead, and single-agent vs multi-agent parity.
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');

const TARGET_DIRS = ['apps/portal', 'packages/agents', 'packages/ui', 'packages/database'];
const INCLUDED_EXTENSIONS = new Set(['.ts', '.tsx', '.sql', '.mjs', '.cjs']);
const IGNORED_DIRS = new Set([
  'node_modules',
  '.next',
  'dist',
  '.turbo',
  'coverage',
  '.git',
  'storybook-static',
]);

const DEFAULT_OUTPUT_PATH = '.ci-local/parallel-deployment-metrics.json';
const DEFAULT_BENCHMARK_INTERCOM_PATH = path.join(ROOT_DIR, '.ci-local', 'parallel-intercom.jsonl');
const INTERCOM_PATH = path.join(ROOT_DIR, '.agents', 'a2a', 'whiteboard', 'intercom.jsonl');
const USAGE_TEXT = [
  'Usage: node tools/scripts/parallel-agent-deploy.mjs [options]',
  '',
  'Options:',
  '  --benchmark            Run N = 1, 2, 4, 8 scalability profiles (capped by --agents if set)',
  '  --agents=<n>           Positive integer worker count (also supports "--agents <n>")',
  `  --output=<path>        Metrics JSON output path (also "--output <path>", default: ${DEFAULT_OUTPUT_PATH})`,
  '  --emit-intercom        Append benchmark summary to .agents/a2a/whiteboard/intercom.jsonl (alias: --record-intercom)',
  '  -h, --help             Show this help message and exit',
  '',
  'Defaults:',
  '  Without --benchmark or --agents, audits with min(4, available CPUs) workers.',
  '  With --emit-intercom omitted, git-tracked whiteboard files are left untouched.',
].join('\n');

function auditFileWithAst(filePath, content, tsModule) {
  const violations = [];
  const normalizedPath = filePath.split(path.sep).join('/');
  const isUIFile =
    normalizedPath.includes('/packages/ui/') ||
    normalizedPath.startsWith('packages/ui/') ||
    (normalizedPath.includes('/libs/features/') && normalizedPath.includes('/ui/'));
  const isSQLFile = normalizedPath.endsWith('.sql');
  const isTsLike =
    normalizedPath.endsWith('.ts') ||
    normalizedPath.endsWith('.tsx') ||
    normalizedPath.endsWith('.mjs') ||
    normalizedPath.endsWith('.cjs');

  if (isTsLike && tsModule) {
    const scriptKind = normalizedPath.endsWith('.tsx')
      ? tsModule.ScriptKind.TSX
      : tsModule.ScriptKind.TS;
    const sourceFile = tsModule.createSourceFile(
      normalizedPath,
      content,
      tsModule.ScriptTarget.Latest,
      true,
      scriptKind
    );

    const visit = (node) => {
      if (tsModule.isImportDeclaration(node) && tsModule.isStringLiteral(node.moduleSpecifier)) {
        const mod = node.moduleSpecifier.text;
        if (isUIFile && (mod === '@repo/database' || mod === '@repo/supabase')) {
          violations.push({
            ruleId: 'NO_DIRECT_DB_IMPORT_IN_UI',
            severity: 'CRITICAL',
          });
        }
      }
      if (node.kind === tsModule.SyntaxKind.AnyKeyword) {
        const lineIdx = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line;
        const rawLine = content.split('\n')[lineIdx] ?? '';
        if (!rawLine.includes('eslint-disable') && !rawLine.includes('biome-ignore')) {
          violations.push({
            ruleId: 'NO_IMPLICIT_OR_EXPLICIT_ANY',
            severity: 'WARNING',
          });
        }
      }
      tsModule.forEachChild(node, visit);
    };
    visit(sourceFile);
  }

  const lines = content.split('\n');
  for (const line of lines) {
    if (/\bdark:[a-zA-Z0-9_/-]+/.test(line)) {
      violations.push({ ruleId: 'FORBIDDEN_DARK_MODE_CLASS', severity: 'CRITICAL' });
    }
    if (/\bshadow-(blue|red|emerald|amber|purple|pink|indigo)-[0-9]+\b/.test(line)) {
      violations.push({ ruleId: 'FORBIDDEN_TAILWIND_SHADOW', severity: 'CRITICAL' });
    }
    if (/(SELECT|INSERT|UPDATE|DELETE)\s+.*\+\s*[a-zA-Z0-9_]+/i.test(line)) {
      violations.push({ ruleId: 'NO_DYNAMIC_SQL_CONCAT', severity: 'CRITICAL' });
    }
    if (
      isSQLFile &&
      line.toUpperCase().includes('CREATE POLICY') &&
      !content.includes('(SELECT auth.uid())') &&
      !content.includes('(SELECT public.is_admin())')
    ) {
      violations.push({ ruleId: 'RLS_INITPLAN_OPTIMIZATION_MISSING', severity: 'CRITICAL' });
    }
  }

  const criticalCount = violations.filter((v) => v.severity === 'CRITICAL').length;
  const warningCount = violations.filter((v) => v.severity === 'WARNING').length;
  const score = Math.max(0, 100 - criticalCount * 20 - warningCount * 5);

  return {
    filePath: normalizedPath,
    score,
    criticalCount,
    warningCount,
    digest: createHash('sha256')
      .update(`${normalizedPath}:${score}:${criticalCount}`)
      .digest('hex'),
  };
}

async function runWorkerLoop() {
  const tsImport = await import('typescript');
  const tsModule = tsImport.default ?? tsImport;
  parentPort.postMessage({ type: 'ready' });

  parentPort.on('message', (message) => {
    if (message.type === 'shutdown') {
      process.exit(0);
    }
    if (message.type !== 'batch') {
      return;
    }

    const batchStartNs = process.hrtime.bigint();
    const results = [];
    for (const item of message.files) {
      const content = fs.readFileSync(item.absPath, 'utf8');
      results.push(auditFileWithAst(item.relPath, content, tsModule));
    }
    const busyMs = Number(process.hrtime.bigint() - batchStartNs) / 1_000_000;

    parentPort.postMessage({
      type: 'batch_result',
      batchId: message.batchId,
      workerId: message.workerId,
      busyMs,
      results,
    });
  });
}

function discoverAuditFiles() {
  const files = [];

  const walk = (absDir) => {
    if (!fs.existsSync(absDir)) {
      return;
    }
    const entries = fs.readdirSync(absDir, { withFileTypes: true });
    for (const entry of entries) {
      if (IGNORED_DIRS.has(entry.name)) {
        continue;
      }
      const absPath = path.join(absDir, entry.name);
      if (entry.isDirectory()) {
        walk(absPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name);
        if (!INCLUDED_EXTENSIONS.has(ext) || entry.name.includes('.generated.')) {
          continue;
        }
        const stat = fs.statSync(absPath);
        const relPath = path.relative(ROOT_DIR, absPath).split(path.sep).join('/');
        files.push({
          absPath,
          relPath,
          sizeBytes: stat.size,
        });
      }
    }
  };

  for (const relTarget of TARGET_DIRS) {
    walk(path.join(ROOT_DIR, relTarget));
  }

  // Deterministic LPT ordering: largest files first
  files.sort((a, b) => b.sizeBytes - a.sizeBytes || a.relPath.localeCompare(b.relPath));
  return files;
}

function createFileBatches(files, workerCount) {
  const targetBatches = Math.max(workerCount * 4, Math.min(files.length, 64));
  const batchSize = Math.max(1, Math.ceil(files.length / targetBatches));
  const batches = [];
  for (let i = 0; i < files.length; i += batchSize) {
    batches.push({
      batchId: `batch-${batches.length}`,
      files: files.slice(i, i + batchSize),
    });
  }
  return batches;
}

function computeCv(values) {
  if (values.length <= 1) {
    return 0;
  }
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  if (mean <= 0) {
    return 0;
  }
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
  return Number((Math.sqrt(variance) / mean).toFixed(4));
}

async function spawnReadyWorkers(count) {
  const workers = [];
  await Promise.all(
    Array.from({ length: count }, (_, idx) => {
      return new Promise((resolve, reject) => {
        const worker = new Worker(__filename);
        const slot = {
          workerId: `worker-${idx + 1}`,
          worker,
          busyMs: 0,
        };
        const onMsg = (msg) => {
          if (msg.type === 'ready') {
            worker.off('message', onMsg);
            workers.push(slot);
            resolve();
          }
        };
        worker.on('message', onMsg);
        worker.once('error', reject);
      });
    })
  );
  workers.sort((a, b) => a.workerId.localeCompare(b.workerId));
  return workers;
}

async function runPoolProfile(files, agentCount) {
  const workers = await spawnReadyWorkers(agentCount);
  const batches = createFileBatches(files, agentCount);
  const activeClaims = new Set();
  let raceConditionViolations = 0;

  const runStartNs = process.hrtime.bigint();
  let coordinationNs = 0n;

  const allResults = [];
  let nextBatchIndex = 0;

  try {
    await Promise.all(
      workers.map(
        (slot) =>
          new Promise((resolve, reject) => {
            const dispatchNext = () => {
              const scheduleStartNs = process.hrtime.bigint();
              if (nextBatchIndex >= batches.length) {
                coordinationNs += process.hrtime.bigint() - scheduleStartNs;
                resolve();
                return;
              }
              const batch = batches[nextBatchIndex++];
              for (const f of batch.files) {
                if (activeClaims.has(f.relPath)) {
                  raceConditionViolations += 1;
                }
                activeClaims.add(f.relPath);
              }
              coordinationNs += process.hrtime.bigint() - scheduleStartNs;

              slot.worker.postMessage({
                type: 'batch',
                batchId: batch.batchId,
                workerId: slot.workerId,
                files: batch.files,
              });
            };

            const onMessage = (msg) => {
              if (msg.type !== 'batch_result') {
                return;
              }
              const postStartNs = process.hrtime.bigint();
              slot.busyMs += msg.busyMs;
              const finishedBatch = batches.find((b) => b.batchId === msg.batchId);
              if (finishedBatch) {
                for (const f of finishedBatch.files) {
                  activeClaims.delete(f.relPath);
                }
              }
              for (const r of msg.results) {
                allResults.push(r);
              }
              coordinationNs += process.hrtime.bigint() - postStartNs;
              dispatchNext();
            };

            slot.worker.on('message', onMessage);
            slot.worker.once('error', reject);
            dispatchNext();
          })
      )
    );
  } finally {
    await Promise.all(
      workers.map(async (slot) => {
        slot.worker.postMessage({ type: 'shutdown' });
        await slot.worker.terminate();
      })
    );
  }

  const totalDurationMs = Number(
    (Number(process.hrtime.bigint() - runStartNs) / 1_000_000).toFixed(2)
  );
  const coordinationOverheadMs = Number((Number(coordinationNs) / 1_000_000).toFixed(3));
  const overheadPct =
    totalDurationMs > 0 ? Number(((coordinationOverheadMs / totalDurationMs) * 100).toFixed(2)) : 0;
  const loadBalanceCv = computeCv(workers.map((w) => w.busyMs));

  allResults.sort((a, b) => a.filePath.localeCompare(b.filePath));
  const qualityScore =
    allResults.length > 0
      ? Number((allResults.reduce((sum, r) => sum + r.score, 0) / allResults.length).toFixed(2))
      : 100;

  const aggregateDigest = createHash('sha256')
    .update(allResults.map((r) => r.digest).join('|'))
    .digest('hex');

  return {
    agents: agentCount,
    durationMs: totalDurationMs,
    overheadPct,
    loadBalanceCv,
    qualityScore,
    raceConditionViolations,
    filesAudited: allResults.length,
    aggregateDigest,
  };
}

class CliUsageError extends Error {}

function parsePositiveIntArg(flagName, rawValue) {
  const trimmed = rawValue.trim();
  const parsed = Number(trimmed);
  if (!trimmed || !Number.isInteger(parsed) || parsed < 1) {
    throw new CliUsageError(
      `Invalid ${flagName} value '${rawValue}': expected a positive integer >= 1.`
    );
  }
  return parsed;
}

function readFlagValue(argv, index, flagName) {
  const next = argv[index + 1];
  if (next === undefined || next.startsWith('-')) {
    throw new CliUsageError(`Missing value for ${flagName}.`);
  }
  return next;
}

function parseCliArgs(argv) {
  const args = {
    benchmark: false,
    emitIntercom: false,
    agents: undefined,
    output: DEFAULT_OUTPUT_PATH,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--benchmark') {
      args.benchmark = true;
    } else if (token === '--emit-intercom' || token === '--record-intercom') {
      args.emitIntercom = true;
    } else if (token === '--help' || token === '-h') {
      args.help = true;
    } else if (token === '--agents') {
      const value = readFlagValue(argv, i, '--agents');
      i += 1;
      args.agents = parsePositiveIntArg('--agents', value);
    } else if (token.startsWith('--agents=')) {
      args.agents = parsePositiveIntArg('--agents', token.slice('--agents='.length));
    } else if (token === '--output') {
      const value = readFlagValue(argv, i, '--output').trim();
      i += 1;
      if (!value) {
        throw new CliUsageError('Invalid --output value: path cannot be empty.');
      }
      args.output = value;
    } else if (token.startsWith('--output=')) {
      const out = token.slice('--output='.length).trim();
      if (!out) {
        throw new CliUsageError('Invalid --output value: path cannot be empty.');
      }
      args.output = out;
    } else {
      throw new CliUsageError(`Unknown argument: ${token}`);
    }
  }

  return args;
}

function appendWhiteboardBenchmarkEvent(report, { recordIntercom = false } = {}) {
  const targetPath = recordIntercom ? INTERCOM_PATH : DEFAULT_BENCHMARK_INTERCOM_PATH;
  const dir = path.dirname(targetPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const event = {
    timestamp: new Date().toISOString(),
    sender: 'parallel-agent-deploy',
    recipient: 'ALL',
    messageType: 'BENCHMARK_COMPLETE',
    content: `Parallel benchmark completed (maxAgents=${report.maxAgentsTested}, peakSpeedup=${report.peakSpeedupFactor}x, efficiency=${report.parallelEfficiencyPct}%, overhead=${report.coordinationOverheadPct}%, races=${report.raceConditionViolations}, parity=${report.qualityParityPassed})`,
  };
  fs.appendFileSync(targetPath, `${JSON.stringify(event)}\n`, 'utf8');
}

async function runMain() {
  let args;
  try {
    args = parseCliArgs(process.argv.slice(2));
  } catch (error) {
    if (error instanceof CliUsageError) {
      process.stderr.write(`[parallel-agent-deploy] ${error.message}\n\n${USAGE_TEXT}\n`);
      process.exit(2);
    }
    throw error;
  }

  if (args.help) {
    process.stdout.write(`${USAGE_TEXT}\n`);
    return;
  }

  const files = discoverAuditFiles();
  const cpuCap = Math.max(
    1,
    typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length
  );

  let agentCounts;
  if (args.benchmark) {
    const cap = args.agents ?? 8;
    agentCounts = [1, 2, 4, 8].filter((n) => n <= cap);
    if (agentCounts.length === 0) {
      agentCounts = [1];
    }
  } else if (args.agents !== undefined) {
    agentCounts = args.agents === 1 ? [1] : [1, args.agents];
  } else {
    agentCounts = [Math.min(4, cpuCap)];
  }

  const rawProfiles = [];
  for (const count of agentCounts) {
    const res = await runPoolProfile(files, count);
    rawProfiles.push(res);
  }

  const baseline = rawProfiles.find((p) => p.agents === 1) ?? rawProfiles[0];
  const baseDuration = Math.max(baseline.durationMs, 0.001);

  const profiles = rawProfiles.map((p) => {
    const speedup = Number((baseDuration / Math.max(p.durationMs, 0.001)).toFixed(3));
    const efficiencyPct = Number(((speedup / p.agents) * 100).toFixed(2));
    return {
      agents: p.agents,
      durationMs: p.durationMs,
      speedup,
      efficiencyPct,
      overheadPct: p.overheadPct,
      loadBalanceCv: p.loadBalanceCv,
      qualityScore: p.qualityScore,
    };
  });

  const maxProfile = profiles[profiles.length - 1];
  const peakSpeedupFactor = profiles.reduce((max, p) => Math.max(max, p.speedup), 0);
  const raceConditionViolations = rawProfiles.reduce(
    (sum, p) => sum + p.raceConditionViolations,
    0
  );
  const qualityParityPassed =
    raceConditionViolations === 0 &&
    rawProfiles.every(
      (p) =>
        p.qualityScore === baseline.qualityScore && p.aggregateDigest === baseline.aggregateDigest
    );

  const report = {
    generatedAt: new Date().toISOString(),
    maxAgentsTested: maxProfile.agents,
    peakSpeedupFactor,
    parallelEfficiencyPct: maxProfile.efficiencyPct,
    coordinationOverheadPct: maxProfile.overheadPct,
    raceConditionViolations,
    qualityParityPassed,
    singleAgentScore: baseline.qualityScore,
    multiAgentScore: maxProfile.qualityScore,
    profiles,
  };

  const outAbsPath = path.isAbsolute(args.output) ? args.output : path.join(ROOT_DIR, args.output);
  fs.mkdirSync(path.dirname(outAbsPath), { recursive: true });
  fs.writeFileSync(outAbsPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  if (args.emitIntercom) {
    appendWhiteboardBenchmarkEvent(report, { recordIntercom: true });
  } else if (args.benchmark) {
    appendWhiteboardBenchmarkEvent(report, { recordIntercom: false });
  }

  process.stdout.write(
    `[parallel-agent-deploy] Audited ${files.length} files across [${agentCounts.join(', ')}] workers -> ${path.relative(ROOT_DIR, outAbsPath)}\n`
  );
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

if (isMainThread) {
  runMain().catch((error) => {
    process.stderr.write(
      `[parallel-agent-deploy] Fatal error: ${error instanceof Error ? error.stack : String(error)}\n`
    );
    process.exit(1);
  });
} else {
  runWorkerLoop().catch((error) => {
    process.stderr.write(
      `[parallel-agent-deploy:worker] Fatal error: ${error instanceof Error ? error.stack : String(error)}\n`
    );
    process.exit(1);
  });
}
