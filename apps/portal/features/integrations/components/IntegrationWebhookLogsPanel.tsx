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

import { Badge } from '@repo/ui/components/ui/badge';
import { Button } from '@repo/ui/components/ui/button';
import { Input } from '@repo/ui/components/ui/input';
import { GlassCard } from '@repo/ui/GlassCard';
import { AnimatePresence, m } from 'framer-motion';
import {
  Activity,
  CheckCircle,
  ChevronDown,
  Code2,
  Cpu,
  Download,
  ExternalLink,
  History,
  KeyRound,
  Plug,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Workflow,
  XCircle,
} from 'lucide-react';
import {
  IntegrationRuleSummaryBadges,
  IntegrationRulesFields,
  type IntegrationRulesFormState,
} from './IntegrationRulesPanel';

export type IntegrationKind = 'mcp' | 'native' | 'action' | 'lsp';
type InstallationStatus = 'pending' | 'active' | 'error' | 'disabled';
export type AuthType = 'none' | 'api_key' | 'bearer' | 'custom_header' | 'oauth2';
export type RiskClass = 'read' | 'write';
export type CatalogFilter = 'all' | IntegrationKind;

export interface CatalogEntry {
  id: string;
  name: string;
  description: string | null;
  author: string | null;
  kind: IntegrationKind;
  server_url: string | null;
  auth_type: AuthType;
  verified: boolean;
  docs_url: string | null;
  capabilities?: {
    domains?: string[];
    transport?: string;
    federated_service?: string;
    [key: string]: unknown;
  } | null;
}

export interface Installation {
  id: string;
  catalog_id: string;
  scope: 'global' | 'department';
  department_id: string | null;
  status: InstallationStatus;
  config: { risk_class?: RiskClass; [key: string]: unknown };
  tool_allowlist: string[];
  tool_cache: { tools?: Array<{ name: string; description?: string }> } | null;
  tools_synced_at: string | null;
  last_error: string | null;
  created_at: string;
}

export interface AuditLog {
  id: string;
  tool_name: string;
  args_digest: string | null;
  duration_ms: number | null;
  status: 'success' | 'error' | 'denied';
  error_message: string | null;
  created_at: string;
}

export interface Department {
  id: string;
  name: string;
  display_name?: string;
}

export interface InstallationHealthSummary {
  status: 'healthy' | 'unhealthy' | 'stale';
  latencyMs: number;
  checkedAt: string;
  error?: string;
}

export const EMPTY_FORM = {
  catalog_id: '',
  new_entry: false,
  name: '',
  server_url: '',
  auth_type: 'bearer' as AuthType,
  api_key_header: '',
  scope: 'global' as 'global' | 'department',
  department_id: '',
  secret: '',
  risk_class: 'read' as RiskClass,
  tool_allowlist: '',
};

function statusBadge(status: InstallationStatus) {
  const map: Record<InstallationStatus, { label: string; className: string }> = {
    active: {
      label: 'Active',
      className: 'bg-emerald-500/15 text-emerald-700 border border-emerald-500/30',
    },
    error: {
      label: 'Error',
      className: 'bg-red-500/15 text-red-700 border border-red-500/30',
    },
    disabled: {
      label: 'Disabled',
      className: 'bg-zinc-500/15 text-zinc-700 border border-zinc-500/30',
    },
    pending: {
      label: 'Pending',
      className: 'bg-amber-500/15 text-amber-700 border border-amber-500/30',
    },
  };
  const entry = map[status];
  return <Badge className={entry.className}>{entry.label}</Badge>;
}

function kindBadge(kind: IntegrationKind) {
  const map: Record<IntegrationKind, { label: string; className: string }> = {
    mcp: {
      label: 'MCP Server',
      className: 'bg-blue-500/12 text-blue-700 border border-blue-500/25',
    },
    lsp: {
      label: 'LSP Server',
      className: 'bg-amber-500/15 text-amber-800 border border-amber-500/30',
    },
    action: {
      label: 'Action Bridge',
      className: 'bg-purple-500/12 text-purple-700 border border-purple-500/25',
    },
    native: {
      label: 'Native Plugin',
      className: 'bg-emerald-500/12 text-emerald-700 border border-emerald-500/25',
    },
  };
  const entry = map[kind] ?? map.mcp;
  return <Badge className={`font-medium text-[11px] ${entry.className}`}>{entry.label}</Badge>;
}

function authBadge(auth: AuthType) {
  const labels: Record<AuthType, string> = {
    none: 'No Auth Required',
    bearer: 'Bearer Token',
    api_key: 'API Key',
    custom_header: 'Custom Header',
    oauth2: 'OAuth 2.0',
  };
  return (
    <Badge
      variant="outline"
      className="gap-1 border border-[var(--border-subtle)] text-[11px] text-[var(--text-secondary)] shadow-sm"
    >
      <KeyRound className="h-3 w-3" />
      {labels[auth] ?? auth}
    </Badge>
  );
}

const PERCENT_MULTIPLIER = 100;

function computeSlaMetrics(auditLogs: readonly AuditLog[]) {
  if (auditLogs.length === 0) {
    return { successRatePct: 100, avgLatencyMs: 0 };
  }
  const successCount = auditLogs.filter((log) => log.status === 'success').length;
  const successRatePct = Math.round((successCount / auditLogs.length) * PERCENT_MULTIPLIER);
  const durations = auditLogs
    .map((log) => log.duration_ms)
    .filter((ms): ms is number => typeof ms === 'number' && ms >= 0);
  const avgLatencyMs =
    durations.length > 0
      ? Math.round(durations.reduce((acc, cur) => acc + cur, 0) / durations.length)
      : 0;
  return { successRatePct, avgLatencyMs };
}

interface IntegrationWebhookLogsPanelProps {
  loading: boolean;
  catalog: CatalogEntry[];
  installations: Installation[];
  departments: Department[];
  busyId: string | null;
  expandedId: string | null;
  auditLogs: AuditLog[];
  circuitBreakerFailures: number;
  healthByInstallation: Readonly<Record<string, InstallationHealthSummary>>;
  testTool: string;
  setTestTool: (nextTool: string) => void;
  testArgs: string;
  setTestArgs: (nextArgs: string) => void;
  testResult: string | null;
  editServerUrl: string;
  setEditServerUrl: (nextUrl: string) => void;
  rotateSecretValue: string;
  setRotateSecretValue: (nextSecret: string) => void;
  rotateSecretKind: 'bearer' | 'api_key' | 'custom_header';
  setRotateSecretKind: (nextKind: 'bearer' | 'api_key' | 'custom_header') => void;
  editAllowlist: string;
  setEditAllowlist: (nextAllowlist: string) => void;
  onSaveConnectionAndSecret: (installation: Installation) => void;
  expandedRulesForm: IntegrationRulesFormState;
  setExpandedRulesForm: (next: IntegrationRulesFormState) => void;
  onSaveRules: (installation: Installation) => void;
  onExpand: (installation: Installation) => void;
  onRefreshTools: (installation: Installation) => void;
  onPingHealth: (installation: Installation) => void;
  onResetCircuitBreaker: (installation: Installation) => void;
  onExportManifest: (installation: Installation) => void;
  onToggleStatus: (installation: Installation) => void;
  onRemove: (installation: Installation) => void;
  onRunTest: (installation: Installation) => void;
}

export function IntegrationWebhookLogsPanel({
  loading,
  catalog,
  installations,
  departments,
  busyId,
  expandedId,
  auditLogs,
  circuitBreakerFailures,
  healthByInstallation,
  testTool,
  setTestTool,
  testArgs,
  setTestArgs,
  testResult,
  editServerUrl,
  setEditServerUrl,
  rotateSecretValue,
  setRotateSecretValue,
  rotateSecretKind,
  setRotateSecretKind,
  editAllowlist,
  setEditAllowlist,
  onSaveConnectionAndSecret,
  expandedRulesForm,
  setExpandedRulesForm,
  onSaveRules,
  onExpand,
  onRefreshTools,
  onPingHealth,
  onResetCircuitBreaker,
  onExportManifest,
  onToggleStatus,
  onRemove,
  onRunTest,
}: IntegrationWebhookLogsPanelProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between px-1">
        <h3 className="font-bold text-[var(--text-secondary)] text-xs uppercase tracking-wider">
          Installed Connectors ({installations.length})
        </h3>
      </div>

      {loading ? (
        <GlassCard className="p-6 text-[var(--text-muted)] text-sm">
          Loading integrations…
        </GlassCard>
      ) : installations.length === 0 ? (
        <GlassCard className="flex flex-wrap items-center justify-between gap-3 p-5 text-[var(--text-secondary)] text-sm">
          <span>
            No integrations installed yet. Select any connector from the{' '}
            <strong className="text-[var(--text-heading)]">Available Connector Catalog</strong>{' '}
            below to activate it for AI and department workflows.
          </span>
        </GlassCard>
      ) : (
        <div className="space-y-3">
          {installations.map((installation) => {
            const catalogEntry = catalog.find((entry) => entry.id === installation.catalog_id);
            const tools = installation.tool_cache?.tools ?? [];
            const isExpanded = expandedId === installation.id;
            const healthInfo = healthByInstallation[installation.id];
            const sla = isExpanded ? computeSlaMetrics(auditLogs) : null;

            return (
              <GlassCard key={installation.id} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[var(--text-heading)]">
                        {catalogEntry?.name ?? installation.catalog_id}
                      </span>
                      {catalogEntry && kindBadge(catalogEntry.kind)}
                      {statusBadge(installation.status)}
                      {healthInfo && (
                        <Badge
                          className={
                            healthInfo.status === 'healthy'
                              ? 'border border-emerald-500/30 bg-emerald-500/15 text-[11px] text-emerald-700'
                              : 'border border-amber-500/30 bg-amber-500/15 text-[11px] text-amber-800'
                          }
                        >
                          {healthInfo.status === 'healthy' ? 'Healthy' : 'Degraded'} ·{' '}
                          {healthInfo.latencyMs}ms
                        </Badge>
                      )}
                      <Badge variant="outline" className="text-xs">
                        {installation.scope === 'global'
                          ? 'Global'
                          : departments.find((d) => d.id === installation.department_id)
                              ?.display_name || 'Department'}
                      </Badge>
                      <Badge variant="outline" className="text-xs">
                        {installation.config.risk_class === 'write' ? 'write-class' : 'read-class'}
                      </Badge>
                      <IntegrationRuleSummaryBadges config={installation.config} />
                    </div>
                    <p className="mt-1 truncate text-[var(--text-muted)] text-xs">
                      {catalogEntry?.server_url ?? 'In-process native module'} · {tools.length}{' '}
                      tool(s) synced
                      {installation.tools_synced_at
                        ? ` · ${new Date(installation.tools_synced_at).toLocaleString('en-ZA')}`
                        : ''}
                    </p>
                    {installation.last_error && (
                      <p className="mt-1 truncate text-red-700 text-xs">
                        {installation.last_error}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => onExpand(installation)}
                      title="Tools, SLA telemetry & policy rules"
                      aria-label="Toggle tools and audit log"
                    >
                      <ChevronDown
                        className={`h-4 w-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                      />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busyId === installation.id}
                      onClick={() => onPingHealth(installation)}
                      title="Ping connector health & latency"
                      aria-label="Ping connector health"
                    >
                      <Activity className="h-4 w-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busyId === installation.id}
                      onClick={() => onRefreshTools(installation)}
                      title="Refresh tool discovery"
                      aria-label="Refresh tool discovery"
                    >
                      <RefreshCw className="h-4 w-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => onExportManifest(installation)}
                      title="Export connector JSON manifest"
                      aria-label="Export connector JSON manifest"
                    >
                      <Download className="h-4 w-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busyId === installation.id}
                      onClick={() => onToggleStatus(installation)}
                      title={installation.status === 'disabled' ? 'Enable' : 'Disable'}
                      aria-label={installation.status === 'disabled' ? 'Enable' : 'Disable'}
                    >
                      {installation.status === 'disabled' ? (
                        <CheckCircle className="h-4 w-4" />
                      ) : (
                        <XCircle className="h-4 w-4" />
                      )}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busyId === installation.id}
                      onClick={() => onRemove(installation)}
                      title="Uninstall"
                      aria-label="Uninstall integration"
                    >
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                  </div>
                </div>

                <AnimatePresence>
                  {isExpanded && (
                    <m.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      className="overflow-hidden"
                    >
                      {/* Live SLA Telemetry & Circuit-Breaker Controls Bar */}
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/55 px-3 py-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <Badge variant="outline" className="font-mono text-[11px]">
                            SLA Success: {sla?.successRatePct ?? 100}%
                          </Badge>
                          <Badge variant="outline" className="font-mono text-[11px]">
                            Avg Latency: {sla?.avgLatencyMs ?? 0}ms
                          </Badge>
                          <Badge
                            className={
                              circuitBreakerFailures > 0
                                ? 'border border-amber-500/30 bg-amber-500/15 font-mono text-[11px] text-amber-800'
                                : 'border border-emerald-500/30 bg-emerald-500/15 font-mono text-[11px] text-emerald-700'
                            }
                          >
                            Circuit Breaker:{' '}
                            {circuitBreakerFailures > 0
                              ? `${circuitBreakerFailures} Consecutive Failure(s)`
                              : 'CLOSED (0 errors)'}
                          </Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busyId === installation.id}
                            onClick={() => onResetCircuitBreaker(installation)}
                          >
                            <RotateCcw className="mr-1 h-3 w-3" />
                            Reset Circuit Breaker
                          </Button>
                        </div>
                      </div>

                      <div className="mt-3 grid grid-cols-1 gap-4 border-[var(--border-default)] border-t pt-3 lg:grid-cols-2">
                        <div>
                          <p className="mb-2 font-medium text-[var(--text-muted)] text-xs uppercase">
                            Discovered tools
                          </p>
                          {tools.length === 0 ? (
                            <p className="text-[var(--text-muted)] text-xs">
                              None — run “Refresh tool discovery”.
                            </p>
                          ) : (
                            <ul className="space-y-1">
                              {tools.map((tool) => (
                                <li key={tool.name} className="text-xs">
                                  <button
                                    type="button"
                                    className="font-mono text-[var(--text-heading)] hover:underline"
                                    onClick={() => setTestTool(tool.name)}
                                  >
                                    {tool.name}
                                  </button>
                                  {tool.description && (
                                    <span className="text-[var(--text-muted)]">
                                      {' '}
                                      — {tool.description}
                                    </span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          )}

                          <p className="mt-4 mb-2 font-medium text-[var(--text-muted)] text-xs uppercase">
                            Test a tool
                          </p>
                          <div className="space-y-2">
                            <Input
                              placeholder="Raw MCP / LSP tool name"
                              value={testTool}
                              onChange={(e) => setTestTool(e.target.value)}
                              className="text-xs"
                            />
                            <textarea
                              aria-label="Tool test JSON arguments"
                              className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-secondary)] px-3 py-2 font-mono text-[var(--text-heading)] text-xs"
                              rows={3}
                              value={testArgs}
                              onChange={(e) => setTestArgs(e.target.value)}
                            />
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => onRunTest(installation)}
                              disabled={!testTool}
                            >
                              Invoke
                            </Button>
                            {testResult && (
                              <pre className="max-h-48 overflow-auto rounded-md bg-[var(--bg-secondary)] p-2 text-[var(--text-heading)] text-xs">
                                {testResult}
                              </pre>
                            )}
                          </div>
                        </div>

                        <div>
                          <p className="mb-2 flex items-center gap-1 font-medium text-[var(--text-muted)] text-xs uppercase">
                            <History className="h-3 w-3" /> Audit log (latest 20)
                          </p>
                          {auditLogs.length === 0 ? (
                            <p className="text-[var(--text-muted)] text-xs">No calls recorded.</p>
                          ) : (
                            <ul className="max-h-72 space-y-1 overflow-auto">
                              {auditLogs.map((log) => (
                                <li key={log.id} className="flex items-center gap-2 text-xs">
                                  <span
                                    className={
                                      log.status === 'success'
                                        ? 'text-emerald-700'
                                        : log.status === 'denied'
                                          ? 'text-amber-700'
                                          : 'text-red-700'
                                    }
                                  >
                                    ●
                                  </span>
                                  <span className="font-mono">{log.tool_name}</span>
                                  <span className="text-[var(--text-muted)]">
                                    {log.duration_ms ?? '—'}ms ·{' '}
                                    {new Date(log.created_at).toLocaleTimeString('en-ZA')}
                                  </span>
                                  {log.error_message && (
                                    <span className="truncate text-red-700">
                                      {log.error_message}
                                    </span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>

                      <div className="mt-4 space-y-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-secondary)]/45 p-4">
                        <p className="flex items-center gap-1.5 font-semibold text-[var(--text-heading)] text-xs uppercase tracking-wider">
                          <KeyRound className="h-3.5 w-3.5 text-[var(--accent-blue)]" />
                          Endpoint, Allowlist &amp; Credential Rotation
                        </p>
                        <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                          <Input
                            aria-label="Connector Server URL"
                            placeholder="https://mcp.example.com/mcp"
                            value={editServerUrl}
                            onChange={(e) => setEditServerUrl(e.target.value)}
                            className="h-8 text-xs"
                          />
                          <Input
                            type="password"
                            aria-label="New Credential Secret"
                            placeholder="Rotate API key / Bearer token (leave blank to keep)"
                            value={rotateSecretValue}
                            onChange={(e) => setRotateSecretValue(e.target.value)}
                            className="h-8 text-xs"
                          />
                          <select
                            aria-label="Credential Secret Kind"
                            value={rotateSecretKind}
                            onChange={(e) =>
                              setRotateSecretKind(
                                e.target.value as 'bearer' | 'api_key' | 'custom_header'
                              )
                            }
                            className="h-8 rounded-md border border-[var(--border-default)] bg-[var(--bg-secondary)] px-2.5 text-[var(--text-heading)] text-xs"
                          >
                            <option value="bearer">Bearer Token</option>
                            <option value="api_key">API Key Header</option>
                            <option value="custom_header">Custom Header</option>
                          </select>
                          {(rotateSecretKind === 'api_key' ||
                            rotateSecretKind === 'custom_header') && (
                            <Input
                              aria-label="Rotation Custom Header Name"
                              placeholder="Header Name (e.g. X-Api-Key)"
                              defaultValue={
                                typeof installation.config?.api_key_header === 'string'
                                  ? installation.config.api_key_header
                                  : ''
                              }
                              onChange={(e) => {
                                installation.config = {
                                  ...(installation.config ?? {}),
                                  api_key_header: e.target.value,
                                };
                              }}
                              className="h-8 w-44 text-xs"
                            />
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Input
                            aria-label="Installation Tool Allowlist"
                            placeholder="Tool allowlist (comma-separated)"
                            value={editAllowlist}
                            onChange={(e) => setEditAllowlist(e.target.value)}
                            className="h-8 flex-1 text-xs"
                          />
                          <Button
                            type="button"
                            size="sm"
                            disabled={busyId === installation.id}
                            onClick={() => onSaveConnectionAndSecret(installation)}
                          >
                            Save Endpoint &amp; Rotate Secret
                          </Button>
                        </div>
                      </div>

                      <div className="mt-4">
                        <IntegrationRulesFields
                          idPrefix={`installed-${installation.id}`}
                          rulesForm={expandedRulesForm}
                          onChange={setExpandedRulesForm}
                          onSave={() => onSaveRules(installation)}
                          saving={busyId === installation.id}
                          defaultEndpointHost={catalogEntry?.server_url ?? ''}
                        />
                      </div>
                    </m.div>
                  )}
                </AnimatePresence>
              </GlassCard>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface IntegrationCatalogMarketplaceProps {
  kindCounts: { all: number; mcp: number; lsp: number; action: number; native: number };
  catalogFilter: CatalogFilter;
  setCatalogFilter: (nextFilter: CatalogFilter) => void;
  searchQuery: string;
  setSearchQuery: (nextQuery: string) => void;
  filteredCatalog: CatalogEntry[];
  installedCatalogIds: Set<string>;
  installingCatalogId: string | null;
  onStartInstallFromCatalog: (entry: CatalogEntry) => void;
  onQuickInstall: (entry: CatalogEntry) => void;
}

export function IntegrationCatalogMarketplace({
  kindCounts,
  catalogFilter,
  setCatalogFilter,
  searchQuery,
  setSearchQuery,
  filteredCatalog,
  installedCatalogIds,
  installingCatalogId,
  onStartInstallFromCatalog,
  onQuickInstall,
}: IntegrationCatalogMarketplaceProps) {
  return (
    <div className="space-y-4 pt-2">
      <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `All Connectors (${kindCounts.all})`, icon: Sparkles },
              { id: 'mcp', label: `MCP Servers (${kindCounts.mcp})`, icon: Plug },
              { id: 'lsp', label: `LSP Servers (${kindCounts.lsp})`, icon: Code2 },
              { id: 'action', label: `Action Bridges (${kindCounts.action})`, icon: Workflow },
              { id: 'native', label: `Native Plugins (${kindCounts.native})`, icon: Cpu },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = catalogFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setCatalogFilter(tab.id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 font-medium text-xs transition-all ${
                  active
                    ? 'border-[var(--accent-blue)] bg-[var(--accent-blue)] text-white shadow-2xs'
                    : 'border-[var(--border-subtle)] bg-white/60 text-[var(--text-secondary)] hover:bg-white/85'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <Input
            aria-label="Filter integrations catalog"
            placeholder="Filter by name, domain, or author…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="h-8 border border-[var(--border-subtle)] bg-white/60 pl-8 text-xs shadow-sm transition-all hover:shadow-md focus:shadow-lg"
          />
        </div>
      </div>

      {filteredCatalog.length === 0 ? (
        <GlassCard className="p-6 text-center text-[var(--text-muted)] text-xs">
          No integrations match the current filter or search query.
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredCatalog.map((entry) => {
            const isInstalled = installedCatalogIds.has(entry.id);
            const domains = entry.capabilities?.domains ?? [];
            const isQuickInstalling = installingCatalogId === entry.id;

            return (
              <GlassCard
                key={entry.id}
                className="flex flex-col justify-between gap-4 border border-[var(--border-subtle)] p-5 transition-all hover:border-[var(--border-default)]"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h4 className="truncate font-semibold text-[var(--text-heading)] text-sm">
                          {entry.name}
                        </h4>
                        {entry.verified && (
                          <span
                            title="Verified Official / First-Party Connector"
                            className="inline-flex items-center text-[var(--accent-blue)]"
                          >
                            <ShieldCheck className="h-4 w-4" />
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        by {entry.author ?? 'Arch Systems'} ·{' '}
                        <span className="font-mono">{entry.id}</span>
                      </p>
                    </div>
                    {kindBadge(entry.kind)}
                  </div>

                  <p className="line-clamp-3 text-[var(--text-secondary)] text-xs leading-relaxed">
                    {entry.description}
                  </p>

                  {domains.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {domains.map((domain) => (
                        <span
                          key={domain}
                          className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]"
                        >
                          {domain}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2.5 border-[var(--border-subtle)] border-t pt-3">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                    {authBadge(entry.auth_type)}
                    {entry.docs_url && (
                      <a
                        href={entry.docs_url}
                        target={entry.docs_url.startsWith('http') ? '_blank' : undefined}
                        rel={entry.docs_url.startsWith('http') ? 'noopener noreferrer' : undefined}
                        className="inline-flex items-center gap-1 font-medium text-[var(--accent-blue)] hover:underline"
                      >
                        Docs <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="max-w-[180px] truncate font-mono text-[10px] text-[var(--text-muted)]">
                      {entry.server_url ?? 'native://arch-plugin'}
                    </span>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {isInstalled ? (
                        <>
                          <Badge className="border border-emerald-500/30 bg-emerald-500/15 text-[11px] text-emerald-700">
                            Installed
                          </Badge>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2.5 text-xs"
                            onClick={() => onStartInstallFromCatalog(entry)}
                          >
                            Add Scope
                          </Button>
                        </>
                      ) : entry.auth_type === 'none' ? (
                        <Button
                          size="sm"
                          className="h-7 px-3 text-xs"
                          disabled={isQuickInstalling}
                          onClick={() => onQuickInstall(entry)}
                        >
                          {isQuickInstalling ? 'Installing…' : 'Quick Install'}
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-3 text-xs"
                          onClick={() => onStartInstallFromCatalog(entry)}
                        >
                          Configure & Install
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </GlassCard>
            );
          })}
        </div>
      )}
    </div>
  );
}
