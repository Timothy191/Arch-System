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

import { GlassCard } from '@repo/ui/components/GlassCard';
import { AlertCircle, CheckCircle2, Clock, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

export interface ShiftReportSummary {
  id: string;
  reportDate: string;
  shiftType: string;
  operatorName: string;
  status: 'draft' | 'submitted' | 'approved' | 'rejected';
  submitterId?: string | null;
  approverId?: string | null;
  approvalNote?: string | null;
  approvedAt?: string | null;
  createdAt: string;
}

interface SupervisorApprovalPanelProps {
  reports: ShiftReportSummary[];
  currentEmployeeId?: string | null;
  currentRole?: string | null;
}

function isSelfApprovalAttempt(
  currentEmployeeId: string | null | undefined,
  submitterId: string | null | undefined
): boolean {
  return Boolean(currentEmployeeId && submitterId && currentEmployeeId === submitterId);
}

function resolveApprovalErrorMessage(data: { code?: string; error?: string }): string {
  if (data.error) return data.error;
  return data.code === 'SEPARATION_OF_DUTIES_VIOLATION'
    ? 'Submitter cannot approve their own shift closeout.'
    : 'Failed to approve shift report.';
}

async function submitShiftApprovalRequest(
  reportId: string,
  approvalNote: string | undefined
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const response = await fetch('/api/control-room/shift-closeout/approve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reportId, approvalNote }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      success?: boolean;
      code?: string;
      error?: string;
    };
    if (!response.ok || !data.success) {
      return { ok: false, error: resolveApprovalErrorMessage(data) };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error during shift approval.' };
  }
}

function markReportApproved(
  reports: ShiftReportSummary[],
  reportId: string,
  approverId: string | null | undefined,
  note: string | undefined
): ShiftReportSummary[] {
  const approvedAt = new Date().toISOString();
  return reports.map((r) =>
    r.id === reportId
      ? {
          ...r,
          status: 'approved',
          approvedAt,
          approverId,
          approvalNote: note || r.approvalNote,
        }
      : r
  );
}

export function SupervisorApprovalPanel({
  reports: initialReports,
  currentEmployeeId,
  currentRole,
}: SupervisorApprovalPanelProps) {
  const [reports, setReports] = useState<ShiftReportSummary[]>(initialReports);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const isSupervisorOrAdmin = currentRole === 'supervisor' || currentRole === 'admin';

  if (!isSupervisorOrAdmin && reports.length === 0) {
    return null;
  }

  const handleApprove = async (reportId: string, submitterId?: string | null) => {
    if (isSelfApprovalAttempt(currentEmployeeId, submitterId)) {
      toast.error(
        'Separation of duties violation: Submitter cannot approve their own shift closeout.'
      );
      return;
    }

    const trimmedNote = notes[reportId]?.trim() || undefined;
    setApprovingId(reportId);
    const result = await submitShiftApprovalRequest(reportId, trimmedNote);
    setApprovingId(null);

    if (!result.ok) {
      toast.error(result.error);
      return;
    }

    toast.success('Shift closeout report successfully approved and locked.');
    setReports((prev) => markReportApproved(prev, reportId, currentEmployeeId, trimmedNote));
  };

  const pendingReports = reports.filter((r) => r.status === 'submitted');
  const pastReports = reports.filter((r) => r.status !== 'submitted');

  return (
    <div className="space-y-6">
      <GlassCard variant="spotlight" className="max-w-5xl p-6">
        <div className="mb-4 flex items-center justify-between border-[var(--border-subtle,#e5e7eb)] border-b pb-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
              <h2 className="font-semibold text-[var(--text-heading,#111827)] text-xl">
                Supervisor Shift Closeout Governance
              </h2>
            </div>
            <p className="mt-1 text-[var(--text-secondary,#4b5563)] text-sm">
              MHSA statutory compliance & shift sign-off. Separation of duties strictly enforced:
              report submitter cannot self-approve.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700 text-xs">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
            Separation of Duties Active
          </span>
        </div>

        {pendingReports.length === 0 ? (
          <div className="rounded-lg border border-[var(--border-subtle,#e5e7eb)] border-dashed bg-[var(--bg-subtle,#f9fafb)] py-8 text-center text-[var(--text-secondary,#6b7280)] text-sm">
            <Clock className="mx-auto mb-2 h-8 w-8 text-[var(--text-muted,#9ca3af)] opacity-60" />
            No shift closeout reports currently awaiting supervisor approval.
          </div>
        ) : (
          <div className="space-y-4">
            <h3 className="font-semibold text-[var(--text-secondary,#4b5563)] text-xs uppercase tracking-wider">
              Pending Approvals ({pendingReports.length})
            </h3>
            {pendingReports.map((report) => {
              const isSelfSubmitter =
                Boolean(currentEmployeeId) &&
                Boolean(report.submitterId) &&
                currentEmployeeId === report.submitterId;
              const isSubmitting = approvingId === report.id;

              return (
                <div
                  key={report.id}
                  className="flex flex-col justify-between gap-4 rounded-lg border border-[var(--border-subtle,#e5e7eb)] bg-white p-4 shadow-sm md:flex-row md:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[var(--text-heading,#111827)] text-sm">
                        {report.reportDate} — {report.shiftType.toUpperCase()} Shift
                      </span>
                      <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 font-medium text-amber-800 text-xs">
                        <Clock className="h-3 w-3 text-amber-600" />
                        Pending Approval
                      </span>
                    </div>
                    <div className="text-[var(--text-secondary,#4b5563)] text-xs">
                      Submitted by:{' '}
                      <span className="font-medium text-gray-900">{report.operatorName}</span>
                    </div>

                    {isSelfSubmitter && (
                      <div className="mt-2 flex items-center gap-1.5 rounded border border-amber-200 bg-amber-50 px-2.5 py-1 text-amber-700 text-xs">
                        <ShieldAlert className="h-3.5 w-3.5 flex-shrink-0 text-amber-600" />
                        <span>
                          Submitter lock: You submitted this report. An independent supervisor must
                          review and approve.
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
                    {!isSelfSubmitter && isSupervisorOrAdmin && (
                      <input
                        type="text"
                        placeholder="Optional approval note..."
                        value={notes[report.id] || ''}
                        onChange={(e) =>
                          setNotes((prev) => ({ ...prev, [report.id]: e.target.value }))
                        }
                        className="w-full rounded border border-[var(--border-subtle,#d1d5db)] bg-white px-3 py-1.5 text-gray-900 text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500 sm:w-48"
                      />
                    )}

                    <button
                      type="button"
                      disabled={isSelfSubmitter || !isSupervisorOrAdmin || isSubmitting}
                      onClick={() => handleApprove(report.id, report.submitterId)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded px-3.5 py-1.5 font-semibold text-xs transition-colors ${
                        isSelfSubmitter || !isSupervisorOrAdmin
                          ? 'cursor-not-allowed border border-gray-200 bg-gray-100 text-gray-400'
                          : 'bg-emerald-600 text-white shadow-sm hover:bg-emerald-700'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {isSubmitting ? 'Approving...' : 'Approve Closeout'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {pastReports.length > 0 && (
          <div className="mt-6 space-y-3 border-[var(--border-subtle,#e5e7eb)] border-t pt-4">
            <h3 className="font-semibold text-[var(--text-secondary,#4b5563)] text-xs uppercase tracking-wider">
              Recent Completed Sign-Offs
            </h3>
            <div className="space-y-2">
              {pastReports.slice(0, 5).map((report) => (
                <div
                  key={report.id}
                  className="flex items-center justify-between rounded-md border border-[var(--border-subtle,#e5e7eb)] bg-[var(--bg-subtle,#f9fafb)] p-3 text-xs"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-gray-900">
                      {report.reportDate} ({report.shiftType.toUpperCase()})
                    </span>
                    <span className="text-gray-500">— {report.operatorName}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {report.status === 'approved' && (
                      <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800 text-xs">
                        <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                        Approved
                      </span>
                    )}
                    {report.status === 'rejected' && (
                      <span className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-0.5 font-medium text-rose-800 text-xs">
                        <AlertCircle className="h-3 w-3 text-rose-600" />
                        Rejected
                      </span>
                    )}
                    {report.approvedAt && (
                      <span className="text-gray-400">
                        {new Date(report.approvedAt).toLocaleDateString('en-ZA', {
                          timeZone: 'Africa/Johannesburg',
                        })}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </GlassCard>
    </div>
  );
}
