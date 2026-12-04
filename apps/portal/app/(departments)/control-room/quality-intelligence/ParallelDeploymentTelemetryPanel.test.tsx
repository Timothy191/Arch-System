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

import { render, screen, within } from '@testing-library/react';
import {
  type ParallelDeploymentMetricsSummary,
  ParallelDeploymentTelemetryPanel,
} from './ParallelDeploymentTelemetryPanel';

function createSampleMetrics(
  overrides?: Partial<ParallelDeploymentMetricsSummary>
): ParallelDeploymentMetricsSummary {
  return {
    generatedAt: '2026-12-01T15:30:00.000Z',
    maxAgentsTested: 8,
    peakSpeedupFactor: 6.42,
    parallelEfficiencyPct: 80.25,
    coordinationOverheadPct: 11.4,
    raceConditionViolations: 0,
    qualityParityPassed: true,
    singleAgentScore: 94.8,
    multiAgentScore: 95.1,
    profiles: [
      {
        agents: 1,
        durationMs: 12000,
        speedup: 1.0,
        efficiencyPct: 100.0,
        overheadPct: 0.0,
        loadBalanceCv: 0.0,
        qualityScore: 94.8,
      },
      {
        agents: 2,
        durationMs: 6400,
        speedup: 1.88,
        efficiencyPct: 93.8,
        overheadPct: 4.2,
        loadBalanceCv: 0.045,
        qualityScore: 94.9,
      },
      {
        agents: 4,
        durationMs: 3450,
        speedup: 3.48,
        efficiencyPct: 87.0,
        overheadPct: 7.8,
        loadBalanceCv: 0.072,
        qualityScore: 95.0,
      },
      {
        agents: 8,
        durationMs: 1870,
        speedup: 6.42,
        efficiencyPct: 80.25,
        overheadPct: 11.4,
        loadBalanceCv: 0.118,
        qualityScore: 95.1,
      },
    ],
    ...overrides,
  };
}

describe('ParallelDeploymentTelemetryPanel', () => {
  it('renders clean empty state with benchmark instructions when metrics is null', () => {
    render(<ParallelDeploymentTelemetryPanel metrics={null} />);

    expect(
      screen.getByRole('heading', { name: 'Parallel Agent Deployment Telemetry' })
    ).toBeInTheDocument();
    expect(
      screen.getByText('No parallel deployment benchmark telemetry recorded yet.')
    ).toBeInTheDocument();
    expect(screen.getByText('pnpm agent:parallel:benchmark')).toBeInTheDocument();
    expect(screen.getByText('.ci-local/parallel-deployment-metrics.json')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('renders all 4 KPI cards, quality parity badges, and scalability profile rows', () => {
    const metrics = createSampleMetrics();
    render(<ParallelDeploymentTelemetryPanel metrics={metrics} />);

    expect(screen.getByText('Quality Parity Passed')).toBeInTheDocument();
    expect(screen.getByText('0 races')).toBeInTheDocument();

    expect(screen.getByText('Peak Speedup')).toBeInTheDocument();
    expect(screen.getAllByText('6.42x').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Up to 8 concurrent agents')).toBeInTheDocument();

    expect(screen.getByText('Parallel Efficiency')).toBeInTheDocument();
    expect(screen.getAllByText('80.3%').length).toBeGreaterThanOrEqual(2);

    expect(screen.getByText('Coordination Overhead')).toBeInTheDocument();
    expect(screen.getAllByText('11.4%').length).toBeGreaterThanOrEqual(2);

    expect(screen.getByText('Quality Parity')).toBeInTheDocument();
    expect(screen.getByText('94.8 vs 95.1')).toBeInTheDocument();
    expect(screen.getByText(/Single vs multi-agent · 0 races/)).toBeInTheDocument();

    const table = screen.getByRole('table');
    const rows = within(table).getAllByRole('row');
    // 1 header row + 4 agent profile rows (1, 2, 4, 8)
    expect(rows).toHaveLength(5);

    expect(within(rows[1]).getByText('1')).toBeInTheDocument();
    expect(within(rows[1]).getByText('12000 ms')).toBeInTheDocument();
    expect(within(rows[1]).getByText('1.00x')).toBeInTheDocument();
    expect(within(rows[1]).getByText('100.0%')).toBeInTheDocument();
    expect(within(rows[1]).getByText('0.0%')).toBeInTheDocument();
    expect(within(rows[1]).getByText('0.000')).toBeInTheDocument();
    expect(within(rows[1]).getByText('94.8')).toBeInTheDocument();

    expect(within(rows[2]).getByText('2')).toBeInTheDocument();
    expect(within(rows[2]).getByText('6400 ms')).toBeInTheDocument();

    expect(within(rows[3]).getByText('4')).toBeInTheDocument();
    expect(within(rows[3]).getByText('3450 ms')).toBeInTheDocument();

    expect(within(rows[4]).getByText('8')).toBeInTheDocument();
    expect(within(rows[4]).getByText('1870 ms')).toBeInTheDocument();
    expect(within(rows[4]).getByText('0.118')).toBeInTheDocument();
    expect(within(rows[4]).getByText('95.1')).toBeInTheDocument();
  });

  it('renders failed parity and non-zero race badge when quality parity fails', () => {
    const metrics = createSampleMetrics({
      qualityParityPassed: false,
      raceConditionViolations: 2,
      multiAgentScore: 81.2,
    });
    render(<ParallelDeploymentTelemetryPanel metrics={metrics} />);

    expect(screen.getByText('Quality Parity Failed')).toBeInTheDocument();
    expect(screen.getByText('2 races')).toBeInTheDocument();
    expect(screen.getByText('94.8 vs 81.2')).toBeInTheDocument();
  });
});
