'use client';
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

import { GlassCard } from '@repo/ui/GlassCard';
import { cn } from '@repo/ui/lib/utils';
import { Cpu, Gauge, Layers, ShieldCheck, Timer, Zap } from 'lucide-react';
import { useId } from 'react';

export interface ParallelDeploymentProfile {
  readonly agents: number;
  readonly durationMs: number;
  readonly speedup: number;
  readonly efficiencyPct: number;
  readonly overheadPct: number;
  readonly loadBalanceCv: number;
  readonly qualityScore: number;
}

export interface ParallelDeploymentMetricsSummary {
  readonly generatedAt: string;
  readonly maxAgentsTested: number;
  readonly peakSpeedupFactor: number;
  readonly parallelEfficiencyPct: number;
  readonly coordinationOverheadPct: number;
  readonly raceConditionViolations: number;
  readonly qualityParityPassed: boolean;
  readonly singleAgentScore: number;
  readonly multiAgentScore: number;
  readonly profiles: readonly ParallelDeploymentProfile[];
}

export interface ParallelDeploymentTelemetryPanelProps {
  readonly metrics: ParallelDeploymentMetricsSummary | null;
}

const SECTION_HEADING_CLASS = 'font-semibold text-base text-[var(--text-heading)]';
const SECTION_SUBTEXT_CLASS = 'text-xs text-[var(--text-secondary)]';
const CARD_SURFACE_CLASS =
  'rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/70 p-3';
const BADGE_BASE_CLASS =
  'inline-flex items-center rounded-full border px-2 py-0.5 font-medium text-[11px]';
const TABLE_HEADER_CLASS =
  'px-3 py-2 text-left font-semibold text-[11px] text-[var(--text-secondary)] uppercase tracking-wide';
const TABLE_CELL_CLASS = 'px-3 py-2.5 text-xs text-[var(--text-primary)] align-top';

const PARITY_PASSED_BADGE_CLASS = 'border-emerald-200 bg-emerald-50 text-emerald-700';
const PARITY_FAILED_BADGE_CLASS = 'border-rose-200 bg-rose-50 text-rose-700';

function formatGeneratedAt(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return isoString;
  }
  return parsed.toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  });
}

function formatDurationMs(durationMs: number): string {
  return `${Math.round(durationMs)} ms`;
}

export function ParallelDeploymentTelemetryPanel({
  metrics,
}: ParallelDeploymentTelemetryPanelProps) {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId}>
      <GlassCard className="p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-[var(--accent-blue)]" />
            <div>
              <h2 id={headingId} className={SECTION_HEADING_CLASS}>
                Parallel Agent Deployment Telemetry
              </h2>
              <p className={SECTION_SUBTEXT_CLASS}>
                Multi-agent scalability profiles, coordination overhead, and quality parity
              </p>
            </div>
          </div>

          {metrics && (
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  BADGE_BASE_CLASS,
                  metrics.qualityParityPassed
                    ? PARITY_PASSED_BADGE_CLASS
                    : PARITY_FAILED_BADGE_CLASS
                )}
              >
                {metrics.qualityParityPassed ? 'Quality Parity Passed' : 'Quality Parity Failed'}
              </span>
              <span
                className={cn(
                  BADGE_BASE_CLASS,
                  metrics.raceConditionViolations === 0
                    ? PARITY_PASSED_BADGE_CLASS
                    : PARITY_FAILED_BADGE_CLASS
                )}
              >
                {metrics.raceConditionViolations} races
              </span>
            </div>
          )}
        </div>

        {!metrics ? (
          <div
            role="status"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-3 text-[var(--text-secondary)] text-xs"
          >
            <p className="font-medium text-[var(--text-heading)]">
              No parallel deployment benchmark telemetry recorded yet.
            </p>
            <p className="mt-1">
              Run{' '}
              <code className="rounded bg-[var(--bg-secondary)] px-1.5 py-0.5 text-[var(--text-heading)]">
                pnpm agent:parallel:benchmark
              </code>{' '}
              to evaluate multi-agent scaling across 1, 2, 4, and 8 concurrent agents and populate{' '}
              <code className="rounded bg-[var(--bg-secondary)] px-1.5 py-0.5 text-[var(--text-heading)]">
                .ci-local/parallel-deployment-metrics.json
              </code>
              .
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* 4 KPI Cards */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className={CARD_SURFACE_CLASS}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-secondary)] text-xs">Peak Speedup</span>
                  <Zap className="h-3.5 w-3.5 text-[var(--accent-blue)]" />
                </div>
                <p className="mt-1 font-bold text-2xl text-[var(--text-heading)]">
                  {metrics.peakSpeedupFactor.toFixed(2)}x
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  Up to {metrics.maxAgentsTested} concurrent agents
                </p>
              </div>

              <div className={CARD_SURFACE_CLASS}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-secondary)] text-xs">Parallel Efficiency</span>
                  <Gauge className="h-3.5 w-3.5 text-[var(--accent-blue)]" />
                </div>
                <p className="mt-1 font-bold text-2xl text-[var(--text-heading)]">
                  {metrics.parallelEfficiencyPct.toFixed(1)}%
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  Throughput scaling efficiency
                </p>
              </div>

              <div className={CARD_SURFACE_CLASS}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-secondary)] text-xs">
                    Coordination Overhead
                  </span>
                  <Timer className="h-3.5 w-3.5 text-[var(--accent-blue)]" />
                </div>
                <p className="mt-1 font-bold text-2xl text-[var(--text-heading)]">
                  {metrics.coordinationOverheadPct.toFixed(1)}%
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  Orchestration &amp; handoff latency
                </p>
              </div>

              <div className={CARD_SURFACE_CLASS}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[var(--text-secondary)] text-xs">Quality Parity</span>
                  <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-blue)]" />
                </div>
                <p className="mt-1 font-bold text-[var(--text-heading)] text-lg">
                  {metrics.singleAgentScore.toFixed(1)} vs {metrics.multiAgentScore.toFixed(1)}
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                  Single vs multi-agent · {metrics.raceConditionViolations} races
                </p>
              </div>
            </div>

            {/* Scalability Benchmark Table */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-[var(--accent-blue)]" />
                  <h3 className="font-semibold text-[var(--text-heading)] text-xs">
                    Scalability Benchmark Profiles
                  </h3>
                </div>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Generated {formatGeneratedAt(metrics.generatedAt)} UTC
                </span>
              </div>

              {metrics.profiles.length === 0 ? (
                <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-[var(--text-secondary)] text-xs">
                  No per-agent-count benchmark profiles recorded.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-[var(--border-subtle)]">
                  <table className="w-full border-collapse text-left">
                    <thead className="border-[var(--border-subtle)] border-b bg-[var(--bg-secondary)]">
                      <tr>
                        <th scope="col" className={TABLE_HEADER_CLASS}>
                          Agents
                        </th>
                        <th scope="col" className={TABLE_HEADER_CLASS}>
                          Duration (ms)
                        </th>
                        <th scope="col" className={TABLE_HEADER_CLASS}>
                          Speedup
                        </th>
                        <th scope="col" className={TABLE_HEADER_CLASS}>
                          Efficiency %
                        </th>
                        <th scope="col" className={TABLE_HEADER_CLASS}>
                          Overhead %
                        </th>
                        <th scope="col" className={TABLE_HEADER_CLASS}>
                          Load Balance CV
                        </th>
                        <th scope="col" className={TABLE_HEADER_CLASS}>
                          Quality Score
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] bg-[var(--bg-primary)]">
                      {metrics.profiles.map((profile) => (
                        <tr key={profile.agents}>
                          <td className={TABLE_CELL_CLASS}>
                            <span className="font-semibold text-[var(--text-heading)]">
                              {profile.agents}
                            </span>
                          </td>
                          <td className={TABLE_CELL_CLASS}>
                            <span className="font-mono">
                              {formatDurationMs(profile.durationMs)}
                            </span>
                          </td>
                          <td className={TABLE_CELL_CLASS}>
                            <span className="font-semibold text-[var(--text-heading)]">
                              {profile.speedup.toFixed(2)}x
                            </span>
                          </td>
                          <td className={TABLE_CELL_CLASS}>{profile.efficiencyPct.toFixed(1)}%</td>
                          <td className={TABLE_CELL_CLASS}>{profile.overheadPct.toFixed(1)}%</td>
                          <td className={TABLE_CELL_CLASS}>
                            <span className="font-mono">{profile.loadBalanceCv.toFixed(3)}</span>
                          </td>
                          <td className={TABLE_CELL_CLASS}>
                            <span className="font-semibold text-[var(--text-heading)]">
                              {profile.qualityScore.toFixed(1)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </GlassCard>
    </section>
  );
}
