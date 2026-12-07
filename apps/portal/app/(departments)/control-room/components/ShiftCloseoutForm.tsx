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

import { type MachineTimeAllocationInput, shiftCloseoutPayloadSchema } from '@repo/contract';
import { useOfflineQueue, usePitConnectivity } from '@repo/shared/hooks';
import { createBrowserSupabaseClient } from '@repo/supabase/client';
import { GlassCard } from '@repo/ui/GlassCard';
import { getCurrentShift } from '@repo/utils/client';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { ZodError } from 'zod';

const MAX_PENDING_UNITS_TO_SHOW = 8;
const SHIFT_TARGET_HOURS = 12.0;
const MAX_ALLOCATED_HOURS = 12.5;
const OVERRUN_REASON_PLACEHOLDER = `Reason for overrun (>${SHIFT_TARGET_HOURS}h)...`;

// Shared input className chain (16 utilities, repeated 3× at lines 450/470/490)
const SMR_INPUT_BASE =
  'min-h-[44px] rounded-lg border bg-[var(--bg-secondary)] px-3 py-2 font-mono text-[var(--text-heading)] text-sm shadow-sm transition-all placeholder:text-[var(--text-muted)] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]';
const SMR_INPUT_WIDTH = 'w-24';
const SMR_INPUT_WIDTH_NARROW = 'w-20';
const SMR_INPUT_ERROR = 'border-red-500 focus:ring-red-500';
const SMR_INPUT_DEFAULT = 'border-[var(--border-default)]';

interface CloseoutChecklistItem {
  id: string;
  label: string;
  status: 'pending' | 'completed' | 'failed' | 'n_a';
}

function extractCloseoutValidationErrors(
  err: ZodError,
  machines: MachineTimeAllocationInput[]
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of err.issues) {
    const match = issue.path[1];
    if (typeof match === 'number') {
      const machineId = machines[match]?.machine_id;
      if (machineId) errors[machineId] = issue.message;
    }
  }
  return errors;
}

function enqueueCloseoutPayload(
  enqueueFn: (request: {
    url: string;
    method: string;
    body?: string;
    description: string;
    headers?: Record<string, string>;
  }) => void,
  payload: Record<string, unknown>,
  shiftDate: string,
  shiftType: 'day' | 'night',
  idempotencyKey: string
) {
  enqueueFn({
    url: '/api/control-room/shift-closeout',
    method: 'POST',
    body: JSON.stringify(payload),
    description: `Shift Closeout for ${shiftDate} (${shiftType})`,
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
  });
}

async function postOnlineShiftCloseout(
  payload: Record<string, unknown>,
  idempotencyKey: string
): Promise<'ok' | 'client_error'> {
  const response = await fetch('/api/control-room/shift-closeout', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify(payload),
  });
  if (response.ok) {
    toast.success('Shift closeout submitted and locked.');
    return 'ok';
  }
  const resBody = (await response.json().catch(() => ({}))) as { error?: string };
  const errMsg = resBody.error;
  if (response.status >= 500) {
    throw new Error(errMsg ?? `Server returned ${response.status}`);
  }
  toast.error(errMsg ?? 'Failed to submit shift closeout.');
  return 'client_error';
}

// AGENT-TRACE: Every closeout checklist item must start pending — operators
// confirm each item individually; nothing may be auto-completed on load.
const DEFAULT_CLOSEOUT_CHECKLIST: CloseoutChecklistItem[] = [
  {
    id: 'chk-scada-online',
    label: 'SCADA & pit telemetry feeds verified online prior to handover',
    status: 'pending',
  },
  {
    id: 'chk-smr-reconciled',
    label: `All active fleet SMR readings, breakdowns, and delays reconciled to ${SHIFT_TARGET_HOURS}h`,
    status: 'pending',
  },
  {
    id: 'chk-radio-dispatch',
    label: 'Primary and emergency pit radio dispatch channels tested',
    status: 'pending',
  },
  {
    id: 'chk-handover-brief',
    label: 'Incoming shift operator briefed on open Engineering breakdowns and safety holds',
    status: 'pending',
  },
];

export function ShiftCloseoutForm({
  deptId,
  shiftDate,
  initialShiftType,
  initialFleet,
  operatorName: initialOperatorName,
}: {
  deptId: string;
  shiftDate: string;
  initialShiftType?: 'day' | 'night';
  initialFleet: MachineTimeAllocationInput[];
  operatorName?: string;
}) {
  const { isOnline, isDegraded } = usePitConnectivity();
  const { enqueue, queue, isSyncing } = useOfflineQueue();

  const [shiftType, setShiftType] = useState<'day' | 'night'>(
    () => initialShiftType ?? getCurrentShift()
  );
  const [machines, setMachines] = useState<MachineTimeAllocationInput[]>(initialFleet);
  const [checklistItems, setChecklistItems] = useState<CloseoutChecklistItem[]>(
    DEFAULT_CLOSEOUT_CHECKLIST
  );
  const [summaryNotes, setSummaryNotes] = useState<string>('');
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [operatorName, setOperatorName] = useState<string>(initialOperatorName || '');
  const [serverCompletenessPct, setServerCompletenessPct] = useState<number | null>(null);

  // Sync server-side shift completeness metric when online
  useEffect(() => {
    if (!isOnline || typeof fetch !== 'function') return;
    let isCancelled = false;
    const fetchCompleteness = async () => {
      try {
        const params = new URLSearchParams({
          deptId,
          deptSlug: 'control-room',
          date: shiftDate,
          shift: shiftType,
        });
        const res = await fetch(`/api/control-room/shift-completeness?${params.toString()}`);
        if (!res?.ok || isCancelled) return;
        const body = (await res.json()) as { completenessPercentage?: number };
        if (!isCancelled && typeof body?.completenessPercentage === 'number') {
          setServerCompletenessPct(Math.round(body.completenessPercentage));
        }
      } catch {
        // Ignore network errors — local SMR ledger readiness remains authoritative
      }
    };
    void fetchCompleteness();
    return () => {
      isCancelled = true;
    };
  }, [deptId, shiftDate, shiftType, isOnline]);

  const reconciledMachines = machines.filter((m) => {
    const operatingHours = m.closing_smr - m.opening_smr;
    const totalAllocated = operatingHours + m.breakdown_hours + m.delay_hours;
    const isValidOverrun = totalAllocated <= 12.0 || Boolean(m.overrun_reason?.trim());
    return (
      operatingHours >= 0 && totalAllocated >= 12.0 && totalAllocated <= 12.5 && isValidOverrun
    );
  });
  const unreconciledMachines = machines.filter(
    (m) => !reconciledMachines.some((rec) => rec.machine_id === m.machine_id)
  );
  const readinessPct =
    machines.length > 0 ? Math.round((reconciledMachines.length / machines.length) * 100) : 100;

  // Resolve authenticated user session identity
  useEffect(() => {
    if (initialOperatorName) {
      setOperatorName(initialOperatorName);
      return;
    }

    const loadOperatorIdentity = async () => {
      try {
        const supabase = createBrowserSupabaseClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (user) {
          const { data: employee } = await supabase
            .from('employees')
            .select('full_name')
            .eq('auth_id', user.id)
            .maybeSingle();

          if (employee?.full_name) {
            setOperatorName(employee.full_name);
            return;
          }
          if (user.user_metadata?.full_name) {
            setOperatorName(user.user_metadata.full_name);
            return;
          }
          if (user.email) {
            setOperatorName(user.email);
            return;
          }
        }
      } catch (err) {
        console.error('Failed to resolve authenticated operator identity:', err);
      }
      setOperatorName((prev) => prev || 'Control Room Operator');
    };

    loadOperatorIdentity();
  }, [initialOperatorName]);

  const updateMachine = ({
    machineId,
    field,
    allocationValue,
  }: {
    machineId: string;
    field: keyof MachineTimeAllocationInput;
    allocationValue: MachineTimeAllocationInput[keyof MachineTimeAllocationInput];
  }) => {
    setMachines((prev) =>
      prev.map((m) => (m.machine_id === machineId ? { ...m, [field]: allocationValue } : m))
    );
    // Clear error for this machine when edited
    if (validationErrors[machineId]) {
      setValidationErrors((prev) => {
        const newErrs = { ...prev };
        delete newErrs[machineId];
        return newErrs;
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationErrors({});

    const idempotencyKey = crypto.randomUUID();
    const resolvedOperatorName = operatorName.trim() || 'Control Room Operator';
    const trimmedSummary = summaryNotes.trim();
    const payload = {
      deptId,
      date: shiftDate,
      shift: shiftType,
      operatorName: resolvedOperatorName,
      idempotencyKey,
      allocations: machines,
      checklistItems,
      summaryNotes: trimmedSummary ? trimmedSummary : undefined,
    };

    const parsed = shiftCloseoutPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      setValidationErrors(extractCloseoutValidationErrors(parsed.error, machines));
      toast.error(
        'Shift closeout blocked. Please resolve SMR allocation errors highlighted in red.'
      );
      return;
    }

    setIsSubmitting(true);
    if (isOnline && !isDegraded) {
      try {
        await postOnlineShiftCloseout(payload, idempotencyKey);
      } catch (_networkError) {
        enqueueCloseoutPayload(enqueue, payload, shiftDate, shiftType, idempotencyKey);
        toast.warning('Network issue encountered: Closeout saved to local queue.');
      }
      setIsSubmitting(false);
      return;
    }

    enqueueCloseoutPayload(enqueue, payload, shiftDate, shiftType, idempotencyKey);
    toast.info(
      !isOnline
        ? 'Offline mode: Closeout saved to local queue.'
        : 'High-latency connection: Closeout queued for background sync.'
    );
    setIsSubmitting(false);
  };

  return (
    <GlassCard variant="spotlight" className="max-w-5xl p-6">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h2 className="font-semibold text-[var(--text-heading)] text-xl">
            Shift Production & SMR Ledger
          </h2>
          <p className="mt-1 text-[var(--text-secondary)] text-sm">
            Every machine must be accounted for. Operating SMR + Breakdowns + Delays cannot exceed $
            {MAX_ALLOCATED_HOURS} hours (overrun reason required beyond ${SHIFT_TARGET_HOURS}h).
          </p>
          <p className="mt-1 text-[var(--text-muted)] text-xs">
            Logged Operator:{' '}
            <span className="font-semibold text-[var(--text-heading)]">
              {operatorName || 'Resolving session...'}
            </span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!isOnline ? (
            <span className="flex animate-pulse items-center gap-1.5 rounded-full border border-red-500/30 bg-red-500/10 px-3 py-1 font-medium text-red-600 text-sm">
              <span className="h-2 w-2 rounded-full bg-red-600" />
              Disconnected (Offline)
            </span>
          ) : isDegraded ? (
            <span className="flex animate-pulse items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 font-medium text-amber-600 text-sm">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              ⚠️ High Latency (Degraded)
            </span>
          ) : (
            <span className="flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-0.5 font-medium text-emerald-600 text-xs">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Connected
            </span>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Live Shift Completeness & SMR Readiness Pre-Flight Gate */}
        <div
          data-testid="shift-closeout-readiness-banner"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/50 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-bold text-[var(--text-heading)] text-xs uppercase tracking-wider">
                Pre-Closeout SMR Readiness Gate
              </span>
              <p className="mt-0.5 text-[var(--text-secondary)] text-xs">
                {reconciledMachines.length} of {machines.length} fleet units reconciled to $
                {SHIFT_TARGET_HOURS}h shift target ({readinessPct}%)
                {serverCompletenessPct !== null
                  ? ` · Server Shift Completeness: ${serverCompletenessPct}%`
                  : ''}
              </p>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono font-semibold text-xs ${
                unreconciledMachines.length === 0
                  ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-700'
                  : 'border border-amber-500/30 bg-amber-500/10 text-amber-700'
              }`}
            >
              {unreconciledMachines.length === 0
                ? 'READY TO LOCK'
                : `${unreconciledMachines.length} PENDING`}
            </span>
          </div>
          {unreconciledMachines.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              <span className="font-medium text-[11px] text-[var(--text-muted)]">
                Jump to unit:
              </span>
              {unreconciledMachines.slice(0, MAX_PENDING_UNITS_TO_SHOW).map((unit) => (
                <button
                  key={unit.machine_id}
                  type="button"
                  onClick={() => {
                    const inputEl = document.getElementById(`smr-input-${unit.machine_id}`);
                    inputEl?.focus();
                  }}
                  className="cursor-pointer rounded-md border border-amber-500/35 bg-white/90 px-2 py-0.5 font-medium text-[11px] text-[var(--text-heading)] transition-colors hover:border-[var(--accent-blue)] hover:text-[var(--accent-blue)]"
                >
                  {unit.machine_name}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="mb-4 flex gap-4">
          <select
            value={shiftType}
            onChange={(e) => setShiftType(e.target.value as 'day' | 'night')}
            className="min-h-[44px] rounded-lg border border-[var(--border-default)] bg-[var(--bg-secondary)] px-3 py-2 text-[var(--text-heading)] text-sm shadow-sm transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]"
          >
            <option value="day">Day Shift (06:00 - 18:00)</option>
            <option value="night">Night Shift (18:00 - 06:00)</option>
          </select>
        </div>

        <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)]/40 shadow-sm backdrop-blur-sm">
          <table className="min-w-full divide-y divide-[var(--border-subtle)]">
            <thead className="bg-[var(--bg-secondary)]/70">
              <tr>
                <th className="px-4 py-3.5 text-left font-semibold text-[var(--text-secondary)] text-xs uppercase tracking-wider">
                  Equipment
                </th>
                <th className="px-4 py-3.5 text-left font-semibold text-[var(--text-secondary)] text-xs uppercase tracking-wider">
                  Opening SMR
                </th>
                <th className="px-4 py-3.5 text-left font-semibold text-[var(--text-secondary)] text-xs uppercase tracking-wider">
                  Closing SMR
                </th>
                <th className="px-4 py-3.5 text-left font-semibold text-[var(--text-secondary)] text-xs uppercase tracking-wider">
                  Breakdown (h)
                </th>
                <th className="px-4 py-3.5 text-left font-semibold text-[var(--text-secondary)] text-xs uppercase tracking-wider">
                  Delays (h)
                </th>
                <th className="px-4 py-3.5 text-right font-semibold text-[var(--text-secondary)] text-xs uppercase tracking-wider">
                  Total Allocated
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {machines.map((m) => {
                const isError = !!validationErrors[m.machine_id];
                const operatingHours = m.closing_smr - m.opening_smr;
                const totalAllocated = operatingHours + m.breakdown_hours + m.delay_hours;

                return (
                  <tr
                    key={m.machine_id}
                    className={`transition-colors ${
                      isError ? 'bg-red-500/10' : 'hover:bg-[var(--bg-secondary)]/30'
                    }`}
                  >
                    <td className="whitespace-nowrap px-4 py-3.5 font-medium text-[var(--text-heading)] text-sm">
                      {m.machine_name}
                      {totalAllocated > SHIFT_TARGET_HOURS &&
                        totalAllocated <= MAX_ALLOCATED_HOURS && (
                          <div className="mt-1.5 max-w-xs">
                            <input
                              type="text"
                              placeholder={OVERRUN_REASON_PLACEHOLDER}
                              value={m.overrun_reason || ''}
                              onChange={(e) =>
                                updateMachine({
                                  machineId: m.machine_id,
                                  field: 'overrun_reason',
                                  allocationValue: e.target.value,
                                })
                              }
                              className="w-full rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[var(--text-heading)] text-xs placeholder:text-amber-600/70 focus:outline-none focus:ring-1 focus:ring-amber-500"
                            />
                          </div>
                        )}
                      {isError && (
                        <div className="mt-1 max-w-xs whitespace-normal font-normal text-red-600 text-xs">
                          {validationErrors[m.machine_id]}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 font-mono text-[var(--text-secondary)] text-sm">
                      {m.opening_smr.toFixed(1)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <input
                        id={`smr-input-${m.machine_id}`}
                        type="number"
                        step="0.1"
                        value={m.closing_smr}
                        onChange={(e) =>
                          updateMachine({
                            machineId: m.machine_id,
                            field: 'closing_smr',
                            allocationValue: parseFloat(e.target.value) || m.opening_smr,
                          })
                        }
                        className={`${SMR_INPUT_BASE} ${SMR_INPUT_WIDTH} ${
                          isError ? SMR_INPUT_ERROR : SMR_INPUT_DEFAULT
                        }`}
                      />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={m.breakdown_hours}
                        onChange={(e) =>
                          updateMachine({
                            machineId: m.machine_id,
                            field: 'breakdown_hours',
                            allocationValue: parseFloat(e.target.value) || 0,
                          })
                        }
                        className={`${SMR_INPUT_BASE} ${SMR_INPUT_WIDTH_NARROW} ${
                          isError ? SMR_INPUT_ERROR : SMR_INPUT_DEFAULT
                        }`}
                      />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={m.delay_hours}
                        onChange={(e) =>
                          updateMachine({
                            machineId: m.machine_id,
                            field: 'delay_hours',
                            allocationValue: parseFloat(e.target.value) || 0,
                          })
                        }
                        className={`${SMR_INPUT_BASE} ${SMR_INPUT_WIDTH_NARROW} ${
                          isError ? SMR_INPUT_ERROR : SMR_INPUT_DEFAULT
                        }`}
                      />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right font-medium font-mono text-sm">
                      <span
                        className={
                          totalAllocated > MAX_ALLOCATED_HOURS
                            ? 'font-bold text-red-600'
                            : totalAllocated > SHIFT_TARGET_HOURS
                              ? 'font-bold text-amber-500'
                              : totalAllocated < SHIFT_TARGET_HOURS
                                ? 'text-amber-600'
                                : 'text-emerald-600'
                        }
                      >
                        {totalAllocated.toFixed(1)} / {SHIFT_TARGET_HOURS} h
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)]/40 p-4">
          <h3 className="font-semibold text-[var(--text-heading)] text-xs uppercase tracking-wider">
            Shift Handover Verification &amp; Notes
          </h3>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {checklistItems.map((checklistItem) => (
              <label
                key={checklistItem.id}
                className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-white/70 p-2.5 text-[var(--text-heading)] text-xs"
              >
                <input
                  type="checkbox"
                  checked={checklistItem.status === 'completed'}
                  onChange={(e) =>
                    setChecklistItems((prev) =>
                      prev.map((chk) =>
                        chk.id === checklistItem.id
                          ? { ...chk, status: e.target.checked ? 'completed' : 'pending' }
                          : chk
                      )
                    )
                  }
                  className="mt-0.5 h-4 w-4 rounded border-[var(--border-default)] text-[var(--accent-blue)]"
                />
                <span>{checklistItem.label}</span>
              </label>
            ))}
          </div>
          <div>
            <textarea
              rows={2}
              value={summaryNotes}
              onChange={(e) => setSummaryNotes(e.target.value)}
              placeholder="Optional shift handover summary notes (open breakdowns, blasting holds, pit conditions)..."
              className="w-full rounded-lg border border-[var(--border-default)] bg-white/80 px-3 py-2 text-[var(--text-heading)] text-xs placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)]"
            />
          </div>
        </div>

        <div className="flex items-center justify-between border-[var(--border-subtle)] border-t pt-4">
          <p className="font-medium text-[var(--text-muted)] text-xs">
            {queue.length > 0
              ? `${queue.length} shift record(s) buffered offline.`
              : 'Real-time sync active.'}
          </p>
          <button
            type="submit"
            disabled={isSubmitting || isSyncing}
            className="min-h-[44px] rounded-lg bg-[var(--arch-brand-blue)] px-6 py-2.5 font-medium text-white shadow-sm transition-all hover:bg-[var(--arch-brand-blue-hover)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-blue)] focus:ring-offset-1 disabled:opacity-50"
          >
            {isOnline && !isDegraded ? 'Lock Shift & Compile Ledger' : 'Lock Shift (Local Queue)'}
          </button>
        </div>
      </form>
    </GlassCard>
  );
}
