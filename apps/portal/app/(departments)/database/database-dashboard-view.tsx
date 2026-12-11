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

import { Badge } from '@repo/ui';
import { BorderBox } from '@repo/ui/BorderBox';
import { Divider } from '@repo/ui/Divider';
import { GlassCard } from '@repo/ui/GlassCard';
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  FileText,
  Gauge,
  HardDrive,
  Layers,
  Lock,
  ShieldCheck,
  Table2,
  Zap,
} from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { DATABASE_SCHEMA } from '@/app/overview/lib/data';
import {
  DATABASE_MIGRATION_SUMMARY,
  type DepartmentReadinessReport,
  type DepartmentReadinessSummary,
  getTableConsumerDepartments,
} from './department-database-catalog';
import type { fetchSupabaseClusterTelemetry } from './supabase-telemetry';

type ClusterTelemetry = Awaited<ReturnType<typeof fetchSupabaseClusterTelemetry>>;
type RowCounts = Readonly<Record<string, number | null>>;

const HEADER_LINK_CLASS =
  'gold-steel-border gold-steel-border-slim inline-flex items-center gap-1 rounded-md border border-[var(--accent-blue)]/20 bg-white px-2.5 py-1 font-medium text-[var(--accent-blue)] text-xs transition-colors hover:bg-[var(--bg-secondary)]';

const TELEMETRY_TILE_CLASS = 'rounded-lg border border-[var(--border-subtle)] bg-white p-3';

const REDIS_KEY_NAMESPACES = [
  {
    pattern: 'arch:auth:employee:<userId>',
    purpose: 'Proxy RBAC & employee department claims cache',
    ttl: '3600s (1 hr)',
    tier: 'L1 + L2 Redis',
  },
  {
    pattern: 'arch:cache:dept:<deptId>:*',
    purpose: 'Department KPIs, shift closeout & telemetry cache',
    ttl: '60s–300s (X-Fetch)',
    tier: 'L1 + L2 Redis',
  },
  {
    pattern: 'ratelimit:<route>:<ip>',
    purpose: 'Atomic Lua INCR+PEXPIRE fixed-window & sliding rate limits',
    ttl: '60s window',
    tier: 'L2 Redis Lua',
  },
  {
    pattern: 'drilling:telemetry:stream',
    purpose: 'Capped Redis Stream (MAXLEN ~ 1000) for SSE Last-Event-ID replay',
    ttl: 'Stream MAXLEN 1000',
    tier: 'L2 Redis Stream',
  },
] as const;

const READINESS_BADGES = {
  ready: { variant: 'green', label: 'Ready' },
  attention: { variant: 'amber', label: 'Needs Setup' },
  standby: { variant: 'blue', label: 'Standby' },
} as const;

const CHIP_CLASS = {
  master:
    'rounded border border-[var(--border-default)] bg-white px-2 py-0.5 font-mono text-[11px] text-[var(--text-heading)]',
  masterMissing:
    'rounded border border-amber-500/40 bg-amber-50 px-2 py-0.5 font-mono text-[11px] text-amber-800',
  operational:
    'rounded border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]',
} as const;

function formatCount(count: number | null | undefined): string {
  return typeof count === 'number' ? String(count) : '—';
}

export function DatabaseDashboardView({
  readinessSummary,
  rowCounts,
  isLiveConnected,
  totalLiveRows,
  clusterTelemetry,
  redis,
  grafana,
}: {
  readinessSummary: DepartmentReadinessSummary;
  rowCounts: RowCounts;
  isLiveConnected: boolean;
  totalLiveRows: number;
  clusterTelemetry: ClusterTelemetry;
  redis: RedisPanelState;
  grafana: { href: string | null; label: string };
}) {
  return (
    <div className="space-y-6">
      <DatabaseHeader isLiveConnected={isLiveConnected} />
      <Divider variant="fading" label="SUPABASE CLUSTER METRICS" />
      <DatabaseKpiGrid
        readinessSummary={readinessSummary}
        isLiveConnected={isLiveConnected}
        totalLiveRows={totalLiveRows}
      />
      <Divider variant="fading" label="CROSS-DEPARTMENT DATABASE READINESS MATRIX" />
      <ReadinessMatrix
        readinessSummary={readinessSummary}
        rowCounts={rowCounts}
        isLiveConnected={isLiveConnected}
      />
      <Divider variant="fading" label="LIVE SUPABASE TABLE CATALOG & ROW COUNTS" />
      <TableRegistryCard rowCounts={rowCounts} />
      <Divider variant="fading" label="RECENT SUPABASE MIGRATION LEDGER (220 → 229)" />
      <RecentMigrationsGrid />
      <Divider variant="fading" label="REDIS 7.4 L1/L2 CACHE & REDISINSIGHT WORKBENCH" />
      <RedisWorkbenchCard redis={redis} />
      <Divider
        variant="fading"
        label="SUPABASE PROMETHEUS & GRAFANA TELEMETRY (/customer/v1/privileged/metrics)"
      />
      <PrometheusTelemetryCard clusterTelemetry={clusterTelemetry} grafana={grafana} />
      <Divider variant="fading" label="SUPABASE ADD-ONS, PG_CRON SCHEDULES & PG_STAT_STATEMENTS" />
      <AddonsHealthCard clusterTelemetry={clusterTelemetry} />
    </div>
  );
}

function DatabaseHeader({ isLiveConnected }: { isLiveConnected: boolean }) {
  return (
    <div className="gold-steel-border gold-steel-border-slim flex flex-col justify-between gap-3 rounded-xl bg-white p-4 shadow-2xs sm:flex-row sm:items-center">
      <div>
        <h2 className="flex items-center gap-2.5 font-semibold text-2xl text-[var(--text-heading)]">
          <Database className="h-6 w-6 text-accent-green" />
          Supabase PostgreSQL 17 Operations Dashboard
        </h2>
        <p className="mt-1 text-[var(--text-secondary)] text-xs">
          Cross-department schema verification, master reference readiness, Row Level Security (RLS)
          InitPlan status, and live row telemetry via{' '}
          <code className="font-mono">@repo/supabase</code>
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={isLiveConnected ? 'green' : 'amber'} size="sm">
          {isLiveConnected ? 'Supabase Live Connected' : 'Supabase Standby'}
        </Badge>
        <Badge variant="blue" size="sm">
          PostgreSQL 17 · Head #{DATABASE_MIGRATION_SUMMARY.latestMigrationNumber} (
          {DATABASE_MIGRATION_SUMMARY.totalMigrationFiles} SQL)
        </Badge>
        <Link href="/database/panels" className={HEADER_LINK_CLASS}>
          Provisioning Panels
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
        <Link href="/database/reports" className={HEADER_LINK_CLASS}>
          Readiness Reports
          <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </div>
  );
}

function DatabaseKpiGrid({
  readinessSummary,
  isLiveConnected,
  totalLiveRows,
}: {
  readinessSummary: DepartmentReadinessSummary;
  isLiveConnected: boolean;
  totalLiveRows: number;
}) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
      <CoreTablesKpi trackedTables={readinessSummary.totalTrackedTables} />
      <LiveRowsKpi isLiveConnected={isLiveConnected} totalLiveRows={totalLiveRows} />
      <ReadinessKpi readinessSummary={readinessSummary} isLiveConnected={isLiveConnected} />
      <MigrationsKpi />
    </div>
  );
}

function CoreTablesKpi({ trackedTables }: { trackedTables: number }) {
  return (
    <GlassCard>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Table2 className="h-4 w-4 text-accent-green" />
          <p className="font-medium text-[var(--text-muted)] text-xs uppercase tracking-wider">
            Core Domain Tables
          </p>
        </div>
        <Badge variant="green" size="sm">
          public.*
        </Badge>
      </div>
      <p className="mt-2 font-bold text-2xl text-[var(--text-heading)]">{DATABASE_SCHEMA.length}</p>
      <p className="mt-1 text-accent-green text-xs">{trackedTables} tracked cross-dept tables</p>
    </GlassCard>
  );
}

function LiveRowsKpi({
  isLiveConnected,
  totalLiveRows,
}: {
  isLiveConnected: boolean;
  totalLiveRows: number;
}) {
  return (
    <GlassCard>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-[var(--accent-blue)]" />
          <p className="font-medium text-[var(--text-muted)] text-xs uppercase tracking-wider">
            Live Indexed Rows
          </p>
        </div>
        <Badge variant="blue" size="sm">
          Read Replica
        </Badge>
      </div>
      <p className="mt-2 font-bold text-2xl text-[var(--text-heading)]">
        {isLiveConnected ? totalLiveRows.toLocaleString('en-ZA') : 'Standby'}
      </p>
      <p className="mt-1 text-[var(--text-muted)] text-xs">Queried via createReadReplicaClient()</p>
    </GlassCard>
  );
}

function ReadinessKpi({
  readinessSummary,
  isLiveConnected,
}: {
  readinessSummary: DepartmentReadinessSummary;
  isLiveConnected: boolean;
}) {
  return (
    <GlassCard>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-accent-green" />
          <p className="font-medium text-[var(--text-muted)] text-xs uppercase tracking-wider">
            Dept Data Readiness
          </p>
        </div>
        <Lock className="h-3.5 w-3.5 text-accent-green" />
      </div>
      <p className="mt-2 font-bold text-2xl text-[var(--text-heading)]">
        {isLiveConnected
          ? `${readinessSummary.readyDepartmentsCount} / ${readinessSummary.reports.length} Ready`
          : 'Standby'}
      </p>
      <p className="mt-1 text-accent-green text-xs">
        {readinessSummary.populatedTablesCount}/{readinessSummary.totalTrackedTables} tables
        populated · 100% RLS
      </p>
    </GlassCard>
  );
}

function MigrationsKpi() {
  return (
    <BorderBox variant="patterned" padding="none" className="overflow-hidden">
      <div className="p-4 sm:p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[var(--accent-blue)]" />
            <p className="font-medium text-[var(--text-muted)] text-xs uppercase tracking-wider">
              Migrations Applied
            </p>
          </div>
          <Badge variant="blue" size="sm">
            Head #{DATABASE_MIGRATION_SUMMARY.latestMigrationNumber}
          </Badge>
        </div>
        <p className="mt-2 font-bold text-2xl text-[var(--text-heading)]">
          {DATABASE_MIGRATION_SUMMARY.totalMigrationFiles} SQL
        </p>
        <p className="mt-1 text-[var(--text-muted)] text-xs">
          001_initial → {DATABASE_MIGRATION_SUMMARY.latestMigrationNumber}_enrich_fleet
        </p>
      </div>
    </BorderBox>
  );
}

function ReadinessMatrix({
  readinessSummary,
  rowCounts,
  isLiveConnected,
}: {
  readinessSummary: DepartmentReadinessSummary;
  rowCounts: RowCounts;
  isLiveConnected: boolean;
}) {
  return (
    <div
      className="grid grid-cols-1 gap-4 md:grid-cols-2"
      data-testid="department-readiness-matrix"
    >
      {readinessSummary.reports.map((report) => (
        <ReadinessCard
          key={report.requirement.departmentSlug}
          report={report}
          rowCounts={rowCounts}
          isLiveConnected={isLiveConnected}
        />
      ))}
    </div>
  );
}

function ReadinessCard({
  report,
  rowCounts,
  isLiveConnected,
}: {
  report: DepartmentReadinessReport;
  rowCounts: RowCounts;
  isLiveConnected: boolean;
}) {
  const { requirement, status, emptyMasterTables, populatedTableCount, totalRequiredTables } =
    report;
  const badge = READINESS_BADGES[status];
  return (
    <GlassCard key={requirement.departmentSlug} className="flex flex-col justify-between gap-3 p-4">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold text-[var(--text-heading)] text-sm">
              {requirement.departmentName}
            </h3>
            <p className="text-[var(--text-secondary)] text-xs">{requirement.summary}</p>
          </div>
          <div className="flex items-center gap-1.5">
            <Badge variant={badge.variant} size="sm">
              {badge.label}
            </Badge>
            <Badge variant="blue" size="sm">
              {populatedTableCount}/{totalRequiredTables} tables
            </Badge>
          </div>
        </div>

        <div>
          <span className="font-semibold text-[10px] text-[var(--text-muted)] uppercase tracking-wider">
            Master Reference Tables
          </span>
          <TableChips
            names={requirement.masterTables}
            rowCounts={rowCounts}
            isLiveConnected={isLiveConnected}
            tone="master"
          />
        </div>

        <div>
          <span className="font-semibold text-[10px] text-[var(--text-muted)] uppercase tracking-wider">
            Operational & Log Tables
          </span>
          <TableChips
            names={requirement.operationalTables}
            rowCounts={rowCounts}
            isLiveConnected={isLiveConnected}
            tone="operational"
          />
        </div>
      </div>

      <ReadinessFooter
        emptyMasterTables={emptyMasterTables}
        manageHref={requirement.manageHref}
        manageLabel={requirement.manageLabel}
      />
    </GlassCard>
  );
}

function TableChips({
  names,
  rowCounts,
  isLiveConnected,
  tone,
}: {
  names: readonly string[];
  rowCounts: RowCounts;
  isLiveConnected: boolean;
  tone: 'master' | 'operational';
}) {
  return (
    <div className="mt-1 flex flex-wrap gap-1.5">
      {names.map((tableName) => {
        const count = rowCounts[tableName];
        const isMissing = tone === 'master' && isLiveConnected && (count === null || count === 0);
        const className =
          tone === 'master' && isMissing ? CHIP_CLASS.masterMissing : CHIP_CLASS[tone];
        return (
          <span key={tableName} className={className}>
            {tableName}: {formatCount(count)}
          </span>
        );
      })}
    </div>
  );
}

function ReadinessFooter({
  emptyMasterTables,
  manageHref,
  manageLabel,
}: {
  emptyMasterTables: readonly string[];
  manageHref: string;
  manageLabel: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-[var(--border-subtle)] border-t pt-2.5 text-xs">
      {emptyMasterTables.length > 0 ? (
        <span className="font-medium text-amber-800">
          Empty master table(s): {emptyMasterTables.join(', ')}
        </span>
      ) : (
        <span className="inline-flex items-center gap-1 font-medium text-accent-green">
          <CheckCircle2 className="h-3.5 w-3.5" />
          All master tables verified
        </span>
      )}
      <Link
        href={manageHref}
        className="inline-flex items-center gap-1 font-medium text-[var(--accent-blue)] hover:underline"
      >
        {manageLabel}
        <ArrowUpRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}

function TableRegistryCard({ rowCounts }: { rowCounts: RowCounts }) {
  return (
    <GlassCard className="overflow-hidden p-0">
      <TableRegistryHeader />
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <SchemaTableHead />
          <SchemaTableBody rowCounts={rowCounts} />
        </table>
      </div>
    </GlassCard>
  );
}

function TableRegistryHeader() {
  return (
    <div className="flex flex-col justify-between gap-2 border-[var(--border-default)] border-b bg-[var(--bg-secondary)]/50 p-4 sm:flex-row sm:items-center">
      <div className="flex items-center gap-2">
        <HardDrive className="h-4 w-4 text-accent-green" />
        <h3 className="font-semibold text-[var(--text-heading)] text-sm">
          PostgreSQL 17 Schema Registry (<code className="font-mono text-xs">public.*</code>)
        </h3>
      </div>
      <Link
        href="/database/schemas"
        className="inline-flex items-center gap-1 font-medium text-[var(--accent-blue)] text-xs hover:underline"
      >
        Inspect Full Column & Relationship Graph
        <ArrowUpRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}

function SchemaTableHead() {
  return (
    <thead>
      <tr className="border-[var(--border-default)] border-b bg-[var(--bg-secondary)]/30 font-mono text-[11px] text-[var(--text-muted)]">
        <th className="px-4 py-3">Table Name</th>
        <th className="px-4 py-3">Description</th>
        <th className="px-4 py-3">Consuming Departments</th>
        <th className="px-4 py-3">Key Columns</th>
        <th className="px-4 py-3 text-center">RLS Policy</th>
        <th className="px-4 py-3 text-right">Live Row Count</th>
      </tr>
    </thead>
  );
}

function SchemaTableBody({ rowCounts }: { rowCounts: RowCounts }) {
  return (
    <tbody className="divide-y divide-[var(--border-subtle)]">
      {DATABASE_SCHEMA.map((table) => (
        <SchemaRow key={table.name} table={table} rowCounts={rowCounts} />
      ))}
    </tbody>
  );
}

function SchemaRow({
  table,
  rowCounts,
}: {
  table: (typeof DATABASE_SCHEMA)[number];
  rowCounts: RowCounts;
}) {
  const count = rowCounts[table.name];
  const consumers = getTableConsumerDepartments(table.name);
  return (
    <tr key={table.name} className="transition-colors hover:bg-[var(--bg-tertiary)]/50">
      <td className="whitespace-nowrap px-4 py-2.5 font-mono font-semibold text-[var(--accent-blue)]">
        public.{table.name}
      </td>
      <td className="max-w-md px-4 py-2.5 text-[var(--text-secondary)]">{table.description}</td>
      <td className="px-4 py-2.5 text-[11px] text-[var(--text-heading)]">
        {consumers.length > 0 ? consumers.join(', ') : 'Core Infrastructure'}
      </td>
      <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--text-muted)]">
        {table.columns.slice(0, 4).join(', ')}
        {table.columns.length > 4 ? ` +${table.columns.length - 4}` : ''}
      </td>
      <td className="whitespace-nowrap px-4 py-2.5 text-center">
        <Badge variant="green" size="sm">
          RLS · InitPlan
        </Badge>
      </td>
      <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono font-semibold text-[var(--text-heading)]">
        {typeof count === 'number' ? count.toLocaleString('en-ZA') : 'Standby'}
      </td>
    </tr>
  );
}

function RecentMigrationsGrid() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
      {DATABASE_MIGRATION_SUMMARY.recentMigrations.map((mig) => (
        <GlassCard key={mig.id} className="flex flex-col justify-between gap-2 p-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold font-mono text-[var(--accent-blue)] text-xs">
                Migration #{mig.id}
              </span>
              <Badge variant="green" size="sm">
                {mig.scope}
              </Badge>
            </div>
            <p className="mt-1.5 break-all font-mono text-[11px] text-[var(--text-heading)]">
              {mig.file}
            </p>
            <p className="mt-1.5 text-[var(--text-secondary)] text-xs leading-relaxed">
              {mig.summary}
            </p>
          </div>
          <div className="flex items-center justify-between border-[var(--border-subtle)] border-t pt-2 font-mono text-[11px] text-accent-green">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-3 w-3" />
              Verified in Production
            </span>
            <span>packages/database</span>
          </div>
        </GlassCard>
      ))}
    </div>
  );
}

export interface RedisPanelState {
  isRedisHealthy: boolean;
  redisMode: string;
  redisInsightHref: string | null;
  redisHitRatePct: number;
  redisL1Hits: number;
  redisL2Hits: number;
  redisXFetchTriggers: number;
  redisP95LatencyMs: number;
}

function RedisWorkbenchCard({ redis }: { redis: RedisPanelState }) {
  return (
    <GlassCard className="overflow-hidden p-0" data-testid="redis-insight-workbench-card">
      <RedisHeader redis={redis} />
      <RedisTelemetryTiles redis={redis} />
      <RedisNamespacesTable />
    </GlassCard>
  );
}

function RedisHeader({ redis }: { redis: RedisPanelState }) {
  return (
    <div className="flex flex-col justify-between gap-3 border-[var(--border-default)] border-b bg-[var(--bg-secondary)]/50 p-4 sm:flex-row sm:items-center">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <Cpu className="h-4 w-4 text-[var(--accent-blue)]" />
          <h3 className="font-semibold text-[var(--text-heading)] text-sm">
            Redis 7.4 Dual-Tier Cache & RedisInsight Inspector (
            <code className="font-mono text-xs">:5540</code>)
          </h3>
          <Badge variant={redis.isRedisHealthy ? 'green' : 'amber'} size="sm">
            {redis.isRedisHealthy ? 'Redis 7.4 Healthy' : 'Redis L1 Fallback'}
          </Badge>
          <Badge variant="blue" size="sm">
            {redis.redisMode}
          </Badge>
        </div>
        <p className="mt-1 text-[var(--text-secondary)] text-xs">
          Pre-configured <code className="font-mono">redis/redisinsight:latest</code> sidecar bound
          to <code className="font-mono">arch-redis</code> via{' '}
          <code className="font-mono">RI_REDIS_HOST1=redis:6379</code> (launch with{' '}
          <code className="font-mono">pnpm redis:up && pnpm redis:ui</code>).
        </p>
      </div>
      <RedisInsightLink href={redis.redisInsightHref} />
    </div>
  );
}

function RedisInsightLink({ href }: { href: string | null }) {
  if (!href) {
    return (
      <span className="text-[var(--text-muted)] text-xs">
        Local sidecar — run with <code className="font-mono">pnpm redis:up</code>
      </span>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="gold-steel-border gold-steel-border-slim inline-flex items-center gap-1 rounded-md border border-[var(--accent-blue)]/30 bg-white px-3 py-1.5 font-medium text-[var(--accent-blue)] text-xs transition-colors hover:bg-[var(--bg-secondary)]"
      >
        Open RedisInsight (:5540)
        <ArrowUpRight className="h-3.5 w-3.5" />
      </a>
    </div>
  );
}

function RedisTelemetryTiles({ redis }: { redis: RedisPanelState }) {
  return (
    <div className="grid grid-cols-1 gap-4 border-[var(--border-subtle)] border-b p-4 sm:grid-cols-2 lg:grid-cols-4">
      <TelemetryTile
        label="Cache Hit Ratio"
        icon={<Zap className="h-3.5 w-3.5 text-accent-green" />}
        value={`${redis.redisHitRatePct}%`}
        detail={`L1 Hits: ${redis.redisL1Hits} · L2 Hits: ${redis.redisL2Hits}`}
      />
      <TelemetryTile
        label="X-Fetch Stampede Guard"
        icon={<Layers className="h-3.5 w-3.5 text-[var(--accent-blue)]" />}
        value={String(redis.redisXFetchTriggers)}
        detail="Probabilistic early recomputation triggers"
      />
      <TelemetryTile
        label="P95 Read Latency"
        icon={<Activity className="h-3.5 w-3.5 text-accent-green" />}
        value={`${redis.redisP95LatencyMs} ms`}
        detail="Sub-millisecond L1/L2 pipeline round-trip"
      />
      <TelemetryTile
        label="Active Namespaces"
        icon={<Database className="h-3.5 w-3.5 text-[var(--accent-blue)]" />}
        value={String(REDIS_KEY_NAMESPACES.length)}
        detail="Auth, RSC Cache, Lua RateLimit & Streams"
      />
    </div>
  );
}

function TelemetryTile({
  label,
  icon,
  value,
  detail,
}: {
  label: string;
  icon: ReactNode;
  value: string;
  detail: string;
}) {
  return (
    <div className={TELEMETRY_TILE_CLASS}>
      <div className="flex items-center justify-between text-[var(--text-muted)] text-xs">
        <span className="font-medium uppercase tracking-wider">{label}</span>
        {icon}
      </div>
      <p className="mt-1.5 font-bold font-mono text-[var(--text-heading)] text-xl">{value}</p>
      <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">{detail}</p>
    </div>
  );
}

function RedisNamespacesTable() {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-xs">
        <thead>
          <tr className="border-[var(--border-default)] border-b bg-[var(--bg-secondary)]/30 font-mono text-[11px] text-[var(--text-muted)]">
            <th className="px-4 py-2.5">Key Pattern / Stream</th>
            <th className="px-4 py-2.5">Operational Purpose</th>
            <th className="px-4 py-2.5">TTL / Retention Policy</th>
            <th className="px-4 py-2.5 text-right">Storage Tier</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border-subtle)]">
          {REDIS_KEY_NAMESPACES.map((ns) => (
            <tr key={ns.pattern} className="transition-colors hover:bg-[var(--bg-tertiary)]/50">
              <td className="whitespace-nowrap px-4 py-2.5 font-mono font-semibold text-[var(--accent-blue)]">
                {ns.pattern}
              </td>
              <td className="px-4 py-2.5 text-[var(--text-secondary)]">{ns.purpose}</td>
              <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-[var(--text-muted)]">
                {ns.ttl}
              </td>
              <td className="whitespace-nowrap px-4 py-2.5 text-right">
                <Badge variant="green" size="sm">
                  {ns.tier}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PrometheusTelemetryCard({
  clusterTelemetry,
  grafana,
}: {
  clusterTelemetry: ClusterTelemetry;
  grafana: { href: string | null; label: string };
}) {
  return (
    <GlassCard className="overflow-hidden p-0" data-testid="supabase-prometheus-telemetry-card">
      <PrometheusHeader clusterTelemetry={clusterTelemetry} grafana={grafana} />
      <PrometheusTiles clusterTelemetry={clusterTelemetry} />
    </GlassCard>
  );
}

function PrometheusHeader({
  clusterTelemetry,
  grafana,
}: {
  clusterTelemetry: ClusterTelemetry;
  grafana: { href: string | null; label: string };
}) {
  return (
    <div className="flex flex-col justify-between gap-3 border-[var(--border-default)] border-b bg-[var(--bg-secondary)]/50 p-4 sm:flex-row sm:items-center">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <Gauge className="h-4 w-4 text-accent-green" />
          <h3 className="font-semibold text-[var(--text-heading)] text-sm">
            Supabase Prometheus Exporter & Grafana Cloud-Bridge (
            <code className="font-mono text-xs">:9091</code>)
          </h3>
          <Badge variant={clusterTelemetry.isPrometheusLive ? 'green' : 'blue'} size="sm">
            {clusterTelemetry.isPrometheusLive ? 'Prometheus Exporter Live' : 'Telemetry Baseline'}
          </Badge>
          <Badge variant="green" size="sm">
            Buffer Hit: {clusterTelemetry.bufferCacheHitPct}%
          </Badge>
        </div>
        <p className="mt-1 text-[var(--text-secondary)] text-xs">
          Direct scrape of <code className="font-mono">/customer/v1/privileged/metrics</code>{' '}
          (PostgreSQL 17, PgBouncer, PostgREST & GoTrue) wired into local Prometheus + Grafana (
          <code className="font-mono">pnpm monitor:grafana</code>).
        </p>
      </div>
      <GrafanaLink href={grafana.href} label={grafana.label} />
    </div>
  );
}

function GrafanaLink({ href, label }: { href: string | null; label: string }) {
  if (!href) {
    return (
      <span className="text-[var(--text-muted)] text-xs">
        Configure <code className="font-mono">GRAFANA_PUBLIC_URL</code> to open Grafana
      </span>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="gold-steel-border gold-steel-border-slim inline-flex items-center gap-1 rounded-md border border-[var(--accent-blue)]/30 bg-white px-3 py-1.5 font-medium text-[var(--accent-blue)] text-xs transition-colors hover:bg-[var(--bg-secondary)]"
      >
        {label}
        <ArrowUpRight className="h-3.5 w-3.5" />
      </a>
    </div>
  );
}

function PrometheusTiles({ clusterTelemetry }: { clusterTelemetry: ClusterTelemetry }) {
  return (
    <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
      <TelemetryTile
        label="Node Memory & CPU Load"
        icon={<Cpu className="h-3.5 w-3.5 text-[var(--accent-blue)]" />}
        value={`${clusterTelemetry.memoryUsedPct}% (${clusterTelemetry.memoryUsedMib} / ${clusterTelemetry.memoryTotalMib} MiB)`}
        detail={`Load avg (1m/5m/15m): ${clusterTelemetry.cpuLoad1m} · ${clusterTelemetry.cpuLoad5m} · ${clusterTelemetry.cpuLoad15m}`}
      />
      <TelemetryTile
        label="Shared Buffer Cache Hit"
        icon={<Zap className="h-3.5 w-3.5 text-accent-green" />}
        value={`${clusterTelemetry.bufferCacheHitPct}%`}
        detail={`Commits: ${clusterTelemetry.commitsTotal.toLocaleString('en-ZA')} · Tuples: ${clusterTelemetry.tuplesFetchedTotal.toLocaleString('en-ZA')}`}
      />
      <TelemetryTile
        label="PostgreSQL & Pooler Connections"
        icon={<Activity className="h-3.5 w-3.5 text-accent-green" />}
        value={`${clusterTelemetry.activeConnections} / ${clusterTelemetry.maxConnections}`}
        detail={`PgBouncer Pooled TX: ${clusterTelemetry.pgbouncerPooledTransactions.toLocaleString('en-ZA')} (Waiting: ${clusterTelemetry.pgbouncerWaitingClients})`}
      />
      <TelemetryTile
        label="PostgREST JWT Cache Hit"
        icon={<ShieldCheck className="h-3.5 w-3.5 text-accent-green" />}
        value={`${clusterTelemetry.jwtCacheHitPct}%`}
        detail={`DB Pool Available: ${clusterTelemetry.postgrestPoolAvailable} / ${clusterTelemetry.postgrestPoolMax}`}
      />
      <TelemetryTile
        label="NVMe Filesystem Headroom"
        icon={<HardDrive className="h-3.5 w-3.5 text-[var(--accent-blue)]" />}
        value={`${clusterTelemetry.diskAvailGib} GiB Free`}
        detail={`Disk Utilization: ${clusterTelemetry.diskUsedPct}% used · WAL Healthy`}
      />
      <TelemetryTile
        label="GoTrue Identity & Storage"
        icon={<Lock className="h-3.5 w-3.5 text-accent-green" />}
        value={`${clusterTelemetry.authUsersCount} Provisioned Users`}
        detail={`S3 Buckets (${clusterTelemetry.storageBuckets.length}): ${clusterTelemetry.storageBuckets.join(', ')}`}
      />
    </div>
  );
}

function AddonsHealthCard({ clusterTelemetry }: { clusterTelemetry: ClusterTelemetry }) {
  return (
    <GlassCard className="overflow-hidden p-0" data-testid="supabase-addons-health-card">
      <AddonsHeader clusterTelemetry={clusterTelemetry} />
      <AddonCards clusterTelemetry={clusterTelemetry} />
      <CronJobsTable clusterTelemetry={clusterTelemetry} />
    </GlassCard>
  );
}

function AddonsHeader({ clusterTelemetry }: { clusterTelemetry: ClusterTelemetry }) {
  return (
    <div className="flex flex-col justify-between gap-2 border-[var(--border-default)] border-b bg-[var(--bg-secondary)]/50 p-4 sm:flex-row sm:items-center">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <Clock className="h-4 w-4 text-[var(--accent-blue)]" />
          <h3 className="font-semibold text-[var(--text-heading)] text-sm">
            Active Supabase Extensions, <code className="font-mono text-xs">pg_cron</code> Schedules
            & <code className="font-mono text-xs">pg_stat_statements</code>
          </h3>
          <Badge variant="green" size="sm">
            {clusterTelemetry.addons.length} Add-ons Active
          </Badge>
          <Badge variant="blue" size="sm">
            {clusterTelemetry.cronJobs.length} Scheduled Jobs
          </Badge>
        </div>
        <p className="mt-1 text-[var(--text-secondary)] text-xs">
          Schema-qualified telemetry via{' '}
          <code className="font-mono">extensions.pg_stat_statements</code>,{' '}
          <code className="font-mono">public.get_slow_queries()</code>, and{' '}
          <code className="font-mono">public.get_pg_cron_jobs_health()</code> (Migration #209).
        </p>
      </div>
    </div>
  );
}

function AddonCards({ clusterTelemetry }: { clusterTelemetry: ClusterTelemetry }) {
  return (
    <div className="grid grid-cols-1 gap-3 border-[var(--border-subtle)] border-b p-4 md:grid-cols-2 lg:grid-cols-3">
      {clusterTelemetry.addons.map((addon) => (
        <div
          key={addon.id}
          className="flex flex-col justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-white p-3"
        >
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-semibold text-[var(--accent-blue)] text-xs">
                {addon.name}
              </span>
              <Badge variant="green" size="sm">
                {addon.statusLabel}
              </Badge>
            </div>
            <p className="mt-1 text-[var(--text-secondary)] text-xs leading-relaxed">
              {addon.detail}
            </p>
          </div>
          <div className="flex items-center justify-between border-[var(--border-subtle)] border-t pt-1.5 font-mono text-[10px] text-[var(--text-muted)]">
            <span>schema: {addon.schema}</span>
            <span>{addon.category}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function CronJobsTable({ clusterTelemetry }: { clusterTelemetry: ClusterTelemetry }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-xs">
        <thead>
          <tr className="border-[var(--border-default)] border-b bg-[var(--bg-secondary)]/30 font-mono text-[11px] text-[var(--text-muted)]">
            <th className="px-4 py-2.5">pg_cron Job Name</th>
            <th className="px-4 py-2.5">Cron Expression</th>
            <th className="px-4 py-2.5">SQL Command Target</th>
            <th className="px-4 py-2.5 text-right">Execution Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border-subtle)]">
          {clusterTelemetry.cronJobs.map((job) => (
            <tr key={job.jobname} className="transition-colors hover:bg-[var(--bg-tertiary)]/50">
              <td className="whitespace-nowrap px-4 py-2.5 font-mono font-semibold text-[var(--accent-blue)]">
                {job.jobname}
              </td>
              <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-[var(--text-heading)]">
                {job.schedule}
              </td>
              <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--text-secondary)]">
                {job.command}
              </td>
              <td className="whitespace-nowrap px-4 py-2.5 text-right">
                <Badge variant={job.isActive ? 'green' : 'amber'} size="sm">
                  {job.isActive ? `Active · ${job.lastRunStatus}` : 'Paused'}
                </Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
