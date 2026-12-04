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
import { Pagination } from '@repo/ui/Pagination';
import { CheckCircle2, CircleDot, Download, Search } from 'lucide-react';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { sanitizeCsvCell } from '@/lib/api/csv-utils';
import { logError } from '@/lib/errors/error-logger';

interface SystemLogRow {
  id: string;
  level: 'debug' | 'info' | 'warn' | 'error' | 'fatal';
  source: string;
  category: string;
  message: string;
  stack: string | null;
  context: Record<string, unknown>;
  url: string | null;
  method: string | null;
  trace_id?: string | null;
  request_id?: string | null;
  employee_id: string | null;
  created_at: string;
  resolved: boolean;
  employees?: { full_name: string } | null;
}

interface LogsResponse {
  success: boolean;
  data?: SystemLogRow[];
  pagination?: {
    page: number;
    pageSize: number;
    totalCount: number;
    totalPages: number;
  };
  error?: string;
}

interface PatchLogResolutionOptions {
  ids: string[];
  isResolved: boolean;
  isBulk: boolean;
}

const SEARCH_DEBOUNCE_MS = 300;
const DEFAULT_PAGE_SIZE = 25;
const ISO_DATE_PREFIX_LENGTH = 10;

const LEVELS = ['debug', 'info', 'warn', 'error', 'fatal'] as const;
const SOURCES = ['client', 'server', 'api', 'cron', 'csp', 'integration', 'auth'] as const;
const DEFAULT_CATEGORIES = [
  'api',
  'auth',
  'circuit-breaker',
  'database',
  'general',
  'request',
  'runtime',
  'scada',
  'security',
  'telemetry',
] as const;

const LEVEL_BADGE: Record<SystemLogRow['level'], string> = {
  debug: 'border-zinc-400/20 bg-zinc-400/10 text-zinc-500',
  info: 'border-accent-blue/20 bg-accent-blue/10 text-accent-blue',
  warn: 'border-amber-500/20 bg-amber-500/10 text-amber-600',
  error: 'border-accent-red/20 bg-accent-red/10 text-accent-red',
  fatal: 'border-red-700/30 bg-red-700/15 text-red-700',
};

export function SystemLogsTab() {
  const [logs, setLogs] = useState<SystemLogRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [observedCategories, setObservedCategories] = useState<readonly string[]>([]);
  const [resolvedFilter, setResolvedFilter] = useState('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [isBulkBusy, setIsBulkBusy] = useState(false);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(0);

  const categoryOptions = useMemo(
    () => Array.from(new Set([...DEFAULT_CATEGORIES, ...observedCategories])).sort(),
    [observedCategories]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setCurrentPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  const loadLogs = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    const params = new URLSearchParams({ page: String(currentPage), pageSize: String(pageSize) });
    if (levelFilter !== 'all') params.set('level', levelFilter);
    if (sourceFilter !== 'all') params.set('source', sourceFilter);
    if (categoryFilter !== 'all') params.set('category', categoryFilter);
    if (resolvedFilter !== 'all') params.set('resolved', resolvedFilter);
    if (debouncedSearch !== '') params.set('search', debouncedSearch);

    try {
      const res = await fetch(`/api/logs?${params.toString()}`);
      const body = (await res.json()) as LogsResponse;
      if (!res.ok || !body.success) {
        throw new Error(body.error ?? `HTTP ${res.status}`);
      }
      const loadedRows = body.data ?? [];
      setLogs(loadedRows);
      if (loadedRows.length > 0) {
        setObservedCategories((prev) =>
          Array.from(new Set([...prev, ...loadedRows.map((row) => row.category).filter(Boolean)]))
        );
      }
      setSelectedIds(new Set());
      setTotalCount(body.pagination?.totalCount ?? 0);
      setTotalPages(body.pagination?.totalPages ?? 0);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to load system logs';
      logError(error instanceof Error ? error : new Error(message), {
        context: 'SystemLogsTab.loadLogs',
      });
      setLoadError(message);
      toast.error(message);
      setLogs([]);
      setSelectedIds(new Set());
      setTotalCount(0);
      setTotalPages(0);
    } finally {
      setIsLoading(false);
    }
  }, [
    currentPage,
    pageSize,
    levelFilter,
    sourceFilter,
    categoryFilter,
    resolvedFilter,
    debouncedSearch,
  ]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const patchLogResolution = async ({ ids, isResolved, isBulk }: PatchLogResolutionOptions) => {
    if (ids.length === 0) return;
    if (isBulk) setIsBulkBusy(true);
    try {
      const res = await fetch('/api/logs', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids, resolved: isResolved }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      toast.success(
        isResolved
          ? `Marked ${ids.length} log entry(ies) resolved.`
          : `Reopened ${ids.length} log entry(ies).`
      );
      await loadLogs();
    } catch (error) {
      logError(error instanceof Error ? error : new Error(String(error)), {
        context: 'SystemLogsTab.patchLogResolution',
        logIdsCount: ids.length,
      });
      toast.error('Failed to update system log status.');
    } finally {
      if (isBulk) setIsBulkBusy(false);
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const isAllOnPageSelected = logs.length > 0 && logs.every((row) => selectedIds.has(row.id));

  const toggleSelectAll = () => {
    if (isAllOnPageSelected) {
      setSelectedIds(new Set());
      return;
    }
    setSelectedIds(new Set(logs.map((row) => row.id)));
  };

  const handleExportCsv = () => {
    if (logs.length === 0) return;
    const headerRow = [
      'Timestamp',
      'Level',
      'Source',
      'Category',
      'Message',
      'User',
      'Resolved',
      'Trace ID',
      'Request ID',
    ]
      .map(sanitizeCsvCell)
      .join(',');

    const dataRows = logs.map((row) =>
      [
        new Date(row.created_at).toISOString(),
        row.level,
        row.source,
        row.category,
        row.message,
        row.employees?.full_name ?? '',
        row.resolved ? 'resolved' : 'open',
        row.trace_id ?? '',
        row.request_id ?? '',
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );

    const csvContent = [headerRow, ...dataRows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `system-logs-${new Date().toISOString().slice(0, ISO_DATE_PREFIX_LENGTH)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${logs.length} system log row(s) to CSV.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 z-10 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <Input
            placeholder="Search messages, categories, or Trace ID..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full border-[var(--border-default)] bg-[var(--bg-secondary)] pl-10"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            id="levelFilter"
            value={levelFilter}
            onChange={(e) => {
              setLevelFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="rounded border-[var(--border-default)] bg-[var(--bg-secondary)] px-3 py-2 text-[var(--text-heading)]"
            aria-label="Filter by level"
          >
            <option value="all">All Levels</option>
            {LEVELS.map((level) => (
              <option key={level} value={level}>
                {level}
              </option>
            ))}
          </select>
          <select
            id="sourceFilter"
            value={sourceFilter}
            onChange={(e) => {
              setSourceFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="rounded border-[var(--border-default)] bg-[var(--bg-secondary)] px-3 py-2 text-[var(--text-heading)]"
            aria-label="Filter by source"
          >
            <option value="all">All Sources</option>
            {SOURCES.map((source) => (
              <option key={source} value={source}>
                {source}
              </option>
            ))}
          </select>
          <select
            id="categoryFilter"
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="rounded border-[var(--border-default)] bg-[var(--bg-secondary)] px-3 py-2 text-[var(--text-heading)]"
            aria-label="Filter by category"
          >
            <option value="all">All Categories</option>
            {categoryOptions.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
          <select
            id="resolvedFilter"
            value={resolvedFilter}
            onChange={(e) => {
              setResolvedFilter(e.target.value);
              setCurrentPage(1);
            }}
            className="rounded border-[var(--border-default)] bg-[var(--bg-secondary)] px-3 py-2 text-[var(--text-heading)]"
            aria-label="Filter by resolution"
          >
            <option value="all">All Entries</option>
            <option value="false">Unresolved</option>
            <option value="true">Resolved</option>
          </select>
          <Button
            type="button"
            variant="outline"
            disabled={isLoading || logs.length === 0}
            onClick={handleExportCsv}
          >
            <Download className="mr-2 h-4 w-4" />
            Export CSV
          </Button>
        </div>
      </div>

      {selectedIds.size > 0 && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent-gold/40 bg-[var(--bg-secondary)] px-4 py-2.5 text-xs"
          data-testid="system-logs-bulk-toolbar"
        >
          <span className="font-medium text-[var(--text-heading)]">
            {selectedIds.size} entry(ies) selected
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isBulkBusy}
              onClick={() =>
                void patchLogResolution({
                  ids: Array.from(selectedIds),
                  isResolved: true,
                  isBulk: true,
                })
              }
            >
              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
              Resolve Selected ({selectedIds.size})
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isBulkBusy}
              onClick={() =>
                void patchLogResolution({
                  ids: Array.from(selectedIds),
                  isResolved: false,
                  isBulk: true,
                })
              }
            >
              <CircleDot className="mr-1.5 h-3.5 w-3.5" />
              Reopen Selected ({selectedIds.size})
            </Button>
          </div>
        </div>
      )}

      <GlassCard className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-[var(--border-default)] border-b">
                <th scope="col" className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={isAllOnPageSelected}
                    onChange={toggleSelectAll}
                    aria-label="Select all logs on page"
                    className="h-4 w-4 rounded border-[var(--border-default)]"
                  />
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 font-medium text-[var(--text-muted)] text-xs uppercase tracking-wider"
                >
                  Timestamp
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 font-medium text-[var(--text-muted)] text-xs uppercase tracking-wider"
                >
                  Level
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 font-medium text-[var(--text-muted)] text-xs uppercase tracking-wider"
                >
                  Source
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 font-medium text-[var(--text-muted)] text-xs uppercase tracking-wider"
                >
                  Category
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 font-medium text-[var(--text-muted)] text-xs uppercase tracking-wider"
                >
                  Message
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 font-medium text-[var(--text-muted)] text-xs uppercase tracking-wider"
                >
                  User
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 font-medium text-[var(--text-muted)] text-xs uppercase tracking-wider"
                >
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-default)]">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-[var(--text-muted)]">
                    Loading...
                  </td>
                </tr>
              ) : loadError ? (
                <tr>
                  <td colSpan={8} className="px-6 py-10 text-center">
                    <div
                      role="alert"
                      className="mx-auto flex max-w-md flex-col items-center gap-2 rounded-lg border border-accent-red/30 bg-accent-red/5 px-4 py-3 text-accent-red text-sm"
                    >
                      <p>Unable to load system logs: {loadError}</p>
                      <button
                        type="button"
                        onClick={() => void loadLogs()}
                        className="rounded border border-accent-red/40 px-3 py-1 font-medium text-xs hover:bg-accent-red/10"
                      >
                        Retry
                      </button>
                    </div>
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-[var(--text-muted)]">
                    No system logs found.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <Fragment key={log.id}>
                    <tr
                      className="cursor-pointer transition-colors hover:bg-[var(--bg-tertiary)]"
                      onClick={() => setExpandedId(expandedId === log.id ? null : log.id)}
                    >
                      <td className="px-4 py-4" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selectedIds.has(log.id)}
                          onChange={() => toggleSelectOne(log.id)}
                          aria-label={`Select log ${log.id}`}
                          className="h-4 w-4 rounded border-[var(--border-default)]"
                        />
                      </td>
                      <td className="whitespace-nowrap px-6 py-4 text-[var(--text-muted)] text-sm">
                        {new Date(log.created_at).toLocaleString('en-ZA')}
                      </td>
                      <td className="px-6 py-4">
                        <Badge variant="outline" className={LEVEL_BADGE[log.level]}>
                          {log.level}
                        </Badge>
                      </td>
                      <td className="px-6 py-4 font-mono text-[var(--text-muted)] text-sm">
                        {log.source}
                      </td>
                      <td className="px-6 py-4 text-[var(--text-heading)] text-sm">
                        {log.category}
                      </td>
                      <td className="max-w-md truncate px-6 py-4 text-[var(--text-muted)] text-sm">
                        {log.message}
                      </td>
                      <td className="px-6 py-4 text-[var(--text-muted)] text-sm">
                        {log.employees?.full_name ?? '—'}
                      </td>
                      <td className="px-6 py-4">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            void patchLogResolution({
                              ids: [log.id],
                              isResolved: !log.resolved,
                              isBulk: false,
                            });
                          }}
                        >
                          {log.resolved ? (
                            <>
                              <CircleDot className="mr-1 h-3.5 w-3.5" />
                              Reopen
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                              Resolve
                            </>
                          )}
                        </Button>
                      </td>
                    </tr>
                    {expandedId === log.id && (
                      <tr className="bg-[var(--bg-tertiary)]/50">
                        <td colSpan={8} className="px-6 py-4">
                          <div className="space-y-3">
                            {(log.trace_id || log.request_id) && (
                              <div className="flex flex-wrap gap-4 font-mono text-[var(--text-muted)] text-xs">
                                {log.trace_id && <span>Trace ID: {log.trace_id}</span>}
                                {log.request_id && <span>Request ID: {log.request_id}</span>}
                              </div>
                            )}
                            {log.url && (
                              <div className="font-mono text-[var(--text-muted)] text-xs">
                                {log.method ? `${log.method} ` : ''}
                                {log.url}
                              </div>
                            )}
                            {log.stack && (
                              <pre className="overflow-x-auto rounded bg-[var(--bg-secondary)] p-3 text-[var(--text-muted)] text-xs">
                                {log.stack}
                              </pre>
                            )}
                            {Object.keys(log.context ?? {}).length > 0 && (
                              <pre className="overflow-x-auto rounded bg-[var(--bg-secondary)] p-3 text-[var(--text-muted)] text-xs">
                                {JSON.stringify(log.context, null, 2)}
                              </pre>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
      </GlassCard>

      {!isLoading && totalCount > 0 && (
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          onPageChange={setCurrentPage}
          pageSize={pageSize}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCurrentPage(1);
          }}
          totalCount={totalCount}
        />
      )}
    </div>
  );
}
