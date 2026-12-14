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
import { ArrowUpDown, ChevronLeft, ChevronRight, Download, Edit3, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  buildToolsCsv,
  filterToolsRows,
  paginateRows,
  type SortDirection,
  sortToolsRows,
  TOOLS_STATUS_BADGE_CLASS,
  type ToolsAuditRow,
  type ToolsAuditStatus,
  type ToolsSortField,
} from './tools-audit-types';

interface ToolsAuditTableProps {
  readonly rows: readonly ToolsAuditRow[];
  readonly searchQuery: string;
  readonly onSearchChange: (value: string) => void;
  readonly onSelectRowForAudit: (row: ToolsAuditRow) => void;
}

function getAriaSort(
  field: ToolsSortField,
  activeField: ToolsSortField,
  dir: SortDirection
): 'ascending' | 'descending' | 'none' {
  if (field !== activeField) return 'none';
  return dir === 'asc' ? 'ascending' : 'descending';
}

function ToolsAuditTableToolbar({
  searchQuery,
  statusFilter,
  selectedCount,
  onSearchChange,
  onStatusChange,
  onExportCsv,
}: {
  readonly searchQuery: string;
  readonly statusFilter: 'all' | ToolsAuditStatus;
  readonly selectedCount: number;
  readonly onSearchChange: (val: string) => void;
  readonly onStatusChange: (val: 'all' | ToolsAuditStatus) => void;
  readonly onExportCsv: () => void;
}) {
  return (
    <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
      <div className="flex items-center gap-2">
        <h2 className="font-semibold text-[var(--text-heading)] text-base">
          Tools Audit Workspace
        </h2>
        {selectedCount > 0 && (
          <span className="rounded-full border border-accent-gold/40 bg-accent-gold/10 px-2 py-0.5 font-semibold text-[11px] text-accent-gold">
            {selectedCount} selected
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-[var(--text-secondary)]" />
          <input
            type="search"
            aria-label="Search tools audit records"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter by code, name, auditor..."
            className="rounded-lg border border-black/10 bg-white/90 py-1.5 pr-3 pl-8 text-[var(--text-heading)] text-xs focus:outline-none"
          />
        </div>
        <select
          aria-label="Filter tools by audit status"
          value={statusFilter}
          onChange={(e) => onStatusChange(e.target.value as 'all' | ToolsAuditStatus)}
          className="rounded-lg border border-black/10 bg-white/90 px-2.5 py-1.5 text-[var(--text-heading)] text-xs"
        >
          <option value="all">All Statuses</option>
          <option value="pass">Pass</option>
          <option value="attention">Attention</option>
          <option value="damaged">Damaged</option>
          <option value="fail">Fail</option>
          <option value="pending">Pending</option>
        </select>
        <button
          type="button"
          onClick={onExportCsv}
          className="inline-flex items-center gap-1.5 rounded-lg border border-black/10 bg-white/90 px-3 py-1.5 font-medium text-[var(--text-heading)] text-xs hover:bg-white"
        >
          <Download className="h-3.5 w-3.5" />
          Export CSV
        </button>
      </div>
    </div>
  );
}

function SortableHeaderCell({
  label,
  field,
  activeField,
  sortDir,
  onSort,
}: {
  readonly label: string;
  readonly field: ToolsSortField;
  readonly activeField: ToolsSortField;
  readonly sortDir: SortDirection;
  readonly onSort: (field: ToolsSortField) => void;
}) {
  return (
    <th className="py-2 pr-3 font-semibold" aria-sort={getAriaSort(field, activeField, sortDir)}>
      <button
        type="button"
        onClick={() => onSort(field)}
        className="inline-flex items-center gap-1 text-left hover:text-[var(--text-heading)]"
      >
        <span>{label}</span>
        <ArrowUpDown className="h-3 w-3 opacity-60" />
      </button>
    </th>
  );
}

function ToolsAuditTableRowItem({
  row,
  isSelected,
  onToggleSelect,
  onEdit,
}: {
  readonly row: ToolsAuditRow;
  readonly isSelected: boolean;
  readonly onToggleSelect: (id: string) => void;
  readonly onEdit: (row: ToolsAuditRow) => void;
}) {
  return (
    <tr className="border-black/5 border-b hover:bg-black/[0.02]">
      <td className="py-2.5 pr-3">
        <input
          type="checkbox"
          checked={isSelected}
          onChange={() => onToggleSelect(row.id)}
          aria-label={`Select ${row.assetCode}`}
          className="h-3.5 w-3.5 rounded border-black/20"
        />
      </td>
      <td className="py-2.5 pr-3">
        <div className="font-mono font-semibold text-[var(--text-heading)]">{row.assetCode}</div>
        <div className="text-[11px] text-[var(--text-secondary)]">{row.assetName}</div>
        {row.serialNumber && (
          <div className="font-mono text-[10px] text-[var(--text-secondary)]">
            S/N: {row.serialNumber}
          </div>
        )}
      </td>
      <td className="py-2.5 pr-3">
        <div className="text-[var(--text-heading)]">{row.location}</div>
        <div className="text-[11px] text-[var(--text-secondary)]">{row.auditCriteria}</div>
      </td>
      <td className="py-2.5 pr-3">
        <span
          className={cn(
            'inline-flex rounded-full border px-2 py-0.5 font-semibold text-[10px] uppercase',
            TOOLS_STATUS_BADGE_CLASS[row.status]
          )}
        >
          {row.status}
        </span>
      </td>
      <td className="py-2.5 pr-3 text-[var(--text-heading)]">{row.assignedAuditor}</td>
      <td className="py-2.5 pr-3 font-mono text-[var(--text-secondary)]">
        {row.dueDate || 'Not set'}
      </td>
      <td className="py-2.5 text-right">
        <button
          type="button"
          onClick={() => onEdit(row)}
          aria-label={`${row.recordId ? 'Edit' : 'Audit'} ${row.assetCode}`}
          className="inline-flex items-center gap-1 rounded-lg border border-black/10 bg-white px-2.5 py-1 font-medium text-[var(--text-heading)] text-xs hover:bg-black/5"
        >
          <Edit3 className="h-3 w-3" />
          {row.recordId ? 'Edit' : 'Audit'}
        </button>
      </td>
    </tr>
  );
}

function ToolsAuditPagination({
  page,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
}: {
  readonly page: number;
  readonly pageSize: number;
  readonly totalItems: number;
  readonly onPageChange: (nextPage: number) => void;
  readonly onPageSizeChange: (nextSize: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const startIdx = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIdx = Math.min(page * pageSize, totalItems);

  return (
    <div className="mt-4 flex flex-col items-center justify-between gap-3 border-black/10 border-t pt-3 text-xs sm:flex-row">
      <div className="flex items-center gap-2 text-[var(--text-secondary)]">
        <span>
          Showing {startIdx}–{endIdx} of {totalItems}
        </span>
        <select
          aria-label="Rows per page"
          value={pageSize}
          onChange={(e) => onPageSizeChange(Number(e.target.value))}
          className="rounded border border-black/10 bg-white/90 px-2 py-1 text-[var(--text-heading)] text-xs"
        >
          <option value={5}>5 / page</option>
          <option value={10}>10 / page</option>
          <option value={25}>25 / page</option>
        </select>
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="inline-flex items-center gap-1 rounded-lg border border-black/10 bg-white px-2.5 py-1 font-medium text-[var(--text-heading)] disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Previous
        </button>
        <span className="px-2 font-medium text-[var(--text-secondary)]">
          Page {page} of {totalPages}
        </span>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="inline-flex items-center gap-1 rounded-lg border border-black/10 bg-white px-2.5 py-1 font-medium text-[var(--text-heading)] disabled:opacity-40"
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export function ToolsAuditTable({
  rows,
  searchQuery,
  onSearchChange,
  onSelectRowForAudit,
}: ToolsAuditTableProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | ToolsAuditStatus>('all');
  const [sortField, setSortField] = useState<ToolsSortField>('assetCode');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  const processedRows = useMemo(() => {
    const filtered = filterToolsRows(rows, searchQuery, statusFilter);
    return sortToolsRows(filtered, sortField, sortDir);
  }, [rows, searchQuery, statusFilter, sortField, sortDir]);

  const totalPages = Math.max(1, Math.ceil(processedRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(
    () => paginateRows(processedRows, safePage, pageSize),
    [processedRows, safePage, pageSize]
  );

  const allPageSelected = pagedRows.length > 0 && pagedRows.every((row) => selectedIds.has(row.id));

  const handleSort = (field: ToolsSortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
    setPage(1);
  };

  const handleToggleAllPage = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const row of pagedRows) {
        if (allPageSelected) next.delete(row.id);
        else next.add(row.id);
      }
      return next;
    });
  };

  const handleToggleRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExportCsv = () => {
    const csv = buildToolsCsv(processedRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tools-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <GlassCard>
      <ToolsAuditTableToolbar
        searchQuery={searchQuery}
        statusFilter={statusFilter}
        selectedCount={selectedIds.size}
        onSearchChange={(val) => {
          onSearchChange(val);
          setPage(1);
        }}
        onStatusChange={(val) => {
          setStatusFilter(val);
          setPage(1);
        }}
        onExportCsv={handleExportCsv}
      />

      {pagedRows.length === 0 ? (
        <p className="py-6 text-center text-[var(--text-secondary)] text-sm">
          No tools or equipment matched your filter.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-black/10 border-b text-[var(--text-secondary)]">
                <th className="py-2 pr-3">
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    onChange={handleToggleAllPage}
                    aria-label="Select all rows on page"
                    className="h-3.5 w-3.5 rounded border-black/20"
                  />
                </th>
                <SortableHeaderCell
                  label="Equipment"
                  field="assetCode"
                  activeField={sortField}
                  sortDir={sortDir}
                  onSort={handleSort}
                />
                <th className="py-2 pr-3 font-semibold">Location & Criteria</th>
                <SortableHeaderCell
                  label="Status"
                  field="status"
                  activeField={sortField}
                  sortDir={sortDir}
                  onSort={handleSort}
                />
                <SortableHeaderCell
                  label="Assigned Auditor"
                  field="assignedAuditor"
                  activeField={sortField}
                  sortDir={sortDir}
                  onSort={handleSort}
                />
                <SortableHeaderCell
                  label="Due Date"
                  field="dueDate"
                  activeField={sortField}
                  sortDir={sortDir}
                  onSort={handleSort}
                />
                <th className="py-2 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {pagedRows.map((row) => (
                <ToolsAuditTableRowItem
                  key={row.id}
                  row={row}
                  isSelected={selectedIds.has(row.id)}
                  onToggleSelect={handleToggleRow}
                  onEdit={onSelectRowForAudit}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ToolsAuditPagination
        page={safePage}
        pageSize={pageSize}
        totalItems={processedRows.length}
        onPageChange={setPage}
        onPageSizeChange={(nextSize) => {
          setPageSize(nextSize);
          setPage(1);
        }}
      />
    </GlassCard>
  );
}
