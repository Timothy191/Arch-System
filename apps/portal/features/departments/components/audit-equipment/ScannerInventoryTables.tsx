'use client';
/* cspell:ignore velily */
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
import type { ScannerInventoryEntry } from './actions';

interface ScannerInventoryTablesProps {
  readonly entries: readonly ScannerInventoryEntry[];
  readonly searchQuery: string;
}

function getStatusBadgeClass(status: string): string {
  const upper = status.toUpperCase();
  if (upper.includes('BROKEN')) {
    return 'border-accent-red/30 bg-accent-red/10 text-accent-red';
  }
  if (upper.includes('AIRTIME') || upper === 'NOT SPECIFIED') {
    return 'border-accent-gold/35 bg-accent-gold/10 text-accent-gold';
  }
  return 'border-accent-green/30 bg-accent-green/10 text-accent-green';
}

function filterScannerEntries(
  entries: readonly ScannerInventoryEntry[],
  searchQuery: string
): ScannerInventoryEntry[] {
  const q = searchQuery.trim().toLowerCase();
  if (!q) return [...entries];
  return entries.filter(
    (entry) =>
      entry.serialNumber.toLowerCase().includes(q) ||
      entry.ipAddress.toLowerCase().includes(q) ||
      entry.wifiMacAddress.toLowerCase().includes(q) ||
      entry.location.toLowerCase().includes(q) ||
      entry.status.toLowerCase().includes(q) ||
      entry.additionalNumber.toLowerCase().includes(q)
  );
}

function ScannerGroupTable({
  title,
  rows,
  showAdditionalNumber,
}: {
  readonly title: string;
  readonly rows: readonly ScannerInventoryEntry[];
  readonly showAdditionalNumber: boolean;
}) {
  return (
    <GlassCard>
      <h2 className="mb-3 font-semibold text-[var(--text-heading)] text-base">{title}</h2>
      {rows.length === 0 ? (
        <p className="py-4 text-center text-[var(--text-secondary)] text-xs">
          No scanners matched your filter.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-black/10 border-b text-[var(--text-secondary)]">
                <th className="py-2 pr-3 font-semibold">No.</th>
                <th className="py-2 pr-3 font-semibold">IP Address</th>
                <th className="py-2 pr-3 font-semibold">Wi-Fi MAC Address</th>
                <th className="py-2 pr-3 font-semibold">Serial Number</th>
                <th className="py-2 pr-3 font-semibold">Location</th>
                <th className="py-2 pr-3 font-semibold">Status</th>
                {showAdditionalNumber && <th className="py-2 font-semibold">Additional Number</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-black/5 border-b">
                  <td className="py-2 pr-3 font-mono text-[var(--text-secondary)]">{row.rowNo}</td>
                  <td className="py-2 pr-3 font-mono text-[var(--text-heading)]">
                    {row.ipAddress}
                  </td>
                  <td className="py-2 pr-3 font-mono text-[var(--text-secondary)]">
                    {row.wifiMacAddress}
                  </td>
                  <td className="py-2 pr-3 font-mono font-semibold text-[var(--text-heading)]">
                    {row.serialNumber}
                  </td>
                  <td className="py-2 pr-3 text-[var(--text-heading)]">{row.location}</td>
                  <td className="py-2 pr-3">
                    <span
                      className={cn(
                        'inline-flex rounded-full border px-2 py-0.5 font-semibold text-[10px] uppercase',
                        getStatusBadgeClass(row.status)
                      )}
                    >
                      {row.status}
                    </span>
                  </td>
                  {showAdditionalNumber && (
                    <td className="py-2 font-mono text-[var(--text-secondary)]">
                      {row.additionalNumber}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </GlassCard>
  );
}

export function ScannerInventoryTables({ entries, searchQuery }: ScannerInventoryTablesProps) {
  const filtered = filterScannerEntries(entries, searchQuery);
  const velilyRows = filtered.filter((e) => e.group === 'velily-security');
  const dieselRows = filtered.filter((e) => e.group === 'diesel-cards');

  return (
    <div className="space-y-6">
      <ScannerGroupTable
        title="1. Access Control Scanners – Velily Security"
        rows={velilyRows}
        showAdditionalNumber={false}
      />
      <ScannerGroupTable
        title="2. Diesel Scanners – Scanning Cards"
        rows={dieselRows}
        showAdditionalNumber
      />
    </div>
  );
}
