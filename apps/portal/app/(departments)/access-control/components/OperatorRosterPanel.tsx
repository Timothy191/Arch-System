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
import { GlassCard } from '@repo/ui/GlassCard';
import { CheckCircle2, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import {
  type AccessControlOperatorRosterSummary,
  syncAvailableOperatorsToAccessControlRoster,
} from '../actions/operator-roster';

interface OperatorRosterPanelProps {
  deptId: string;
  initialSummary: AccessControlOperatorRosterSummary;
}

const TH_CLASS = 'px-3 py-2 text-left font-mono text-[10px] text-[var(--text-muted)] uppercase';

export function OperatorRosterPanel({ deptId, initialSummary }: OperatorRosterPanelProps) {
  const [summary, setSummary] = useState<AccessControlOperatorRosterSummary>(initialSummary);
  const [isPending, startTransition] = useTransition();

  const handleSync = () => {
    startTransition(async () => {
      try {
        const updated = await syncAvailableOperatorsToAccessControlRoster(deptId);
        setSummary(updated);
        toast.success(
          `Access Control roster verified: ${updated.syncedCount}/${updated.expectedAvailableCount} available Operators synced.`
        );
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Failed to sync operator roster');
      }
    });
  };

  return (
    <GlassCard className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-semibold text-[var(--text-heading)] text-sm">
            <Users className="h-4 w-4 text-[var(--accent-blue)]" aria-hidden="true" />
            Control Room Available Operator Roster
          </h3>
          <p className="mt-0.5 text-[var(--text-muted)] text-xs">
            Cross-referenced from active Control Room sessions and Availability &amp; Utilization
            status.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant="outline"
            className="border-emerald-500/30 bg-emerald-500/10 font-mono text-emerald-700 text-xs"
          >
            <ShieldCheck className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
            {summary.syncedCount} / {summary.expectedAvailableCount} Available Operators
          </Badge>

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isPending}
            onClick={handleSync}
            className="gap-1.5 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isPending ? 'animate-spin' : ''}`} />
            Sync Available Operators
          </Button>
        </div>
      </div>

      {summary.roster.length === 0 ? (
        <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-4 text-center text-[var(--text-muted)] text-xs">
          No active Control Room Operators marked available right now.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)]">
          <table className="w-full text-left text-xs">
            <thead className="border-[var(--border-subtle)] border-b bg-[var(--bg-secondary)]">
              <tr>
                <th className={TH_CLASS}>Employee ID</th>
                <th className={TH_CLASS}>Operator</th>
                <th className={TH_CLASS}>Role</th>
                <th className={TH_CLASS}>Availability</th>
                <th className={TH_CLASS}>Roster Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {summary.roster.map((op) => (
                <tr key={op.empCode} className="hover:bg-[var(--bg-secondary)]/60">
                  <td className="px-3 py-2 font-mono text-[var(--text-heading)]">{op.empCode}</td>
                  <td className="px-3 py-2 font-medium text-[var(--text-heading)]">
                    {op.fullName}
                  </td>
                  <td className="px-3 py-2 text-[var(--text-secondary)]">{op.role}</td>
                  <td className="px-3 py-2">
                    <Badge
                      variant="outline"
                      className="border-emerald-500/25 bg-emerald-500/10 font-mono text-[10px] text-emerald-700"
                    >
                      {op.availabilityStatus}
                    </Badge>
                  </td>
                  <td className="px-3 py-2">
                    {op.inAccessControlRoster ? (
                      <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Synced
                      </span>
                    ) : (
                      <span className="font-medium text-[var(--accent-amber)]">Pending Sync</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </GlassCard>
  );
}
