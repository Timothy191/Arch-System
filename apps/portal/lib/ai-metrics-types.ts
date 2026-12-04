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
 * Canonical telemetry summary type shared between `/api/ai/metrics` and `AIMetricsDashboard`.
 */
export interface BuildTelemetrySummary {
  lastUpdated: string;
  exchangeRateZAR: number;
  claudeCodeRatesUSDPerMTok: {
    inputUncached: number;
    cacheWrite: number;
    cacheRead: number;
    output: number;
  };
  totalTokens: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  uncachedInputTokens: number;
  totalSessions: number;
  totalTurns: number;
  avgUsage: {
    avgInputTokensPerTurn: number;
    avgOutputTokensPerTurn: number;
    avgTotalTokensPerTurn: number;
    cacheHitRatePct: number;
    cacheMissRatePct: number;
    avgLatencyMs: number;
    p95LatencyMs: number;
    tokensPerSecond: number;
  };
  claudeCodeCost: {
    totalCostUSD: number;
    totalCostZAR: number;
    uncachedBaselineUSD: number;
    uncachedBaselineZAR: number;
    cacheSavingsUSD: number;
    cacheSavingsZAR: number;
    costPerBugResolvedZAR: number;
    costPerCommitZAR: number;
    breakdownZAR: {
      uncachedInputZAR: number;
      cacheWriteZAR: number;
      cacheReadZAR: number;
      outputZAR: number;
    };
  };
  engineeringVelocity: {
    totalCommits: number;
    fixCommits: number;
    featCommits: number;
    refactorCommits: number;
    filesTouched: number;
    linesInserted: number;
    linesDeleted: number;
    sqlMigrations: number;
    retrospectivesCount: number;
    tracerMilestones: number;
    bugsResolved: number;
    activeRulesTokens: number;
    activeSkillsTokens: number;
  };
  agentFleetBreakdown: Array<{
    agent: string;
    role: string;
    sharePct: number;
    tokens: number;
    inputTokens: number;
    outputTokens: number;
    cachedTokens: number;
    avgLatencyMs: number;
    costZAR: number;
    bugsResolved: number;
  }>;
  phaseBreakdown: Array<{
    phase: string;
    tokens: number;
    costZAR: number;
    commits: number;
    bugsResolved: number;
  }>;
  redisCacheStats: {
    hits: number;
    misses: number;
    l1Hits: number;
    l2Hits: number;
    xFetchTriggers: number;
    redisErrors: number;
    hitRatePct: number;
    missRatePct: number;
    avgLatencyMs: number;
    p95LatencyMs: number;
  };
  systemHealth: {
    status: 'healthy' | 'degraded' | 'unhealthy';
    healthScore: number;
    uptimePct: number;
    subsystems: Array<{
      name: string;
      status: 'healthy' | 'degraded' | 'unhealthy';
      latencyMs: number;
      detail: string;
    }>;
  };
}
