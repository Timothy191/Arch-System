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
import { AlertTriangle, Truck, Wrench, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { HourlyShift } from '../hourly-loads/loads-utils';
import { relocateEquipmentToPlantAndReport } from './actions';
import { FIELD_LABEL_CLASS, GOLD_FIELD_CLASS } from './excavator-activity-styles';

export interface PlantRelocationMachineTarget {
  id: string;
  name: string;
}

interface PlantRelocationReportModalProps {
  isOpen: boolean;
  departmentId: string;
  loadDate: string;
  shiftType: HourlyShift;
  siteLabel: string;
  machines: PlantRelocationMachineTarget[];
  onClose: () => void;
  onSuccess: (relocatedMachineIds: string[]) => void;
}

interface RelocationDraftState {
  equipmentCondition: 'non_functional_pit' | 'degraded' | 'critical_failure';
  issueType: 'mechanical' | 'electrical' | 'hydraulic' | 'structural' | 'other';
  severity: 'low' | 'medium' | 'high' | 'critical';
  failureDetails: string;
  diagnosticNotes: string;
  requiredRepairActions: string;
  transportLogistics: string;
  safetyHandlingConfirmed: boolean;
}

const DEFAULT_DRAFT: RelocationDraftState = {
  equipmentCondition: 'non_functional_pit',
  issueType: 'mechanical',
  severity: 'high',
  failureDetails: '',
  diagnosticNotes: '',
  requiredRepairActions: '',
  transportLogistics: '',
  safetyHandlingConfirmed: false,
};

function getDraftStorageKey(departmentId: string): string {
  return `arch:excavator-activity:relocation-draft:v1:${departmentId}`;
}

export function PlantRelocationReportModal({
  isOpen,
  departmentId,
  loadDate,
  shiftType,
  siteLabel,
  machines,
  onClose,
  onSuccess,
}: PlantRelocationReportModalProps) {
  const [draft, setDraft] = useState<RelocationDraftState>(DEFAULT_DRAFT);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !departmentId) return;
    try {
      const raw = window.localStorage.getItem(getDraftStorageKey(departmentId));
      if (raw) {
        setDraft({ ...DEFAULT_DRAFT, ...(JSON.parse(raw) as Partial<RelocationDraftState>) });
      }
    } catch {
      // Ignore storage errors
    }
  }, [departmentId]);

  useEffect(() => {
    if (typeof window === 'undefined' || !departmentId) return;
    try {
      window.localStorage.setItem(getDraftStorageKey(departmentId), JSON.stringify(draft));
    } catch {
      // Ignore storage errors
    }
  }, [departmentId, draft]);

  if (!isOpen || machines.length === 0) return null;

  const updateField = <K extends keyof RelocationDraftState>(
    key: K,
    value: RelocationDraftState[K]
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsSubmitting(true);
    try {
      const result = await relocateEquipmentToPlantAndReport({
        departmentId,
        machineIds: machines.map((m) => m.id),
        loadDate,
        shiftType,
        equipmentCondition: draft.equipmentCondition,
        issueType: draft.issueType,
        severity: draft.severity,
        failureDetails: draft.failureDetails,
        diagnosticNotes: draft.diagnosticNotes || undefined,
        requiredRepairActions: draft.requiredRepairActions,
        transportLogistics: draft.transportLogistics,
        safetyHandlingConfirmed: draft.safetyHandlingConfirmed as true,
      });
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.removeItem(getDraftStorageKey(departmentId));
        } catch {
          // Ignore
        }
      }
      setDraft(DEFAULT_DRAFT);
      toast.success(
        `Relocated ${result.relocatedMachineIds.length} unit(s) to Plant Department & filed maintenance report`
      );
      onSuccess(result.relocatedMachineIds);
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to submit relocation report');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="plant-relocation-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm"
    >
      <GlassCard className="max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2
              id="plant-relocation-modal-title"
              className="flex items-center gap-2 font-semibold text-[var(--text-primary)] text-lg"
            >
              <Wrench className="h-5 w-5 text-[var(--accent-gold)]" />
              Relocate to Plant &amp; Submit Maintenance Report
            </h2>
            <p className="mt-1 text-[var(--text-muted)] text-xs">
              Site: {siteLabel} · Units: {machines.map((m) => m.name).join(', ')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close plant relocation modal"
            className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-secondary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <p className="text-[var(--text-primary)]">
            Equipment listed under {siteLabel} is non-functional in a pit environment. Submitting
            this form transfers ownership to the Plant Department, opens an active breakdown, and
            logs a formal maintenance report.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="relocation-condition" className={FIELD_LABEL_CLASS}>
                Equipment Condition
              </label>
              <select
                id="relocation-condition"
                value={draft.equipmentCondition}
                onChange={(e) =>
                  updateField(
                    'equipmentCondition',
                    e.target.value as RelocationDraftState['equipmentCondition']
                  )
                }
                className={GOLD_FIELD_CLASS}
              >
                <option value="non_functional_pit">Non-Functional in Pit</option>
                <option value="degraded">Degraded</option>
                <option value="critical_failure">Critical Failure</option>
              </select>
            </div>
            <div>
              <label htmlFor="relocation-issue-type" className={FIELD_LABEL_CLASS}>
                Issue Type
              </label>
              <select
                id="relocation-issue-type"
                value={draft.issueType}
                onChange={(e) =>
                  updateField('issueType', e.target.value as RelocationDraftState['issueType'])
                }
                className={GOLD_FIELD_CLASS}
              >
                <option value="mechanical">Mechanical</option>
                <option value="electrical">Electrical</option>
                <option value="hydraulic">Hydraulic</option>
                <option value="structural">Structural</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label htmlFor="relocation-severity" className={FIELD_LABEL_CLASS}>
                Severity
              </label>
              <select
                id="relocation-severity"
                value={draft.severity}
                onChange={(e) =>
                  updateField('severity', e.target.value as RelocationDraftState['severity'])
                }
                className={GOLD_FIELD_CLASS}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="relocation-logistics" className={FIELD_LABEL_CLASS}>
              Transport &amp; Relocation Logistics
            </label>
            <input
              id="relocation-logistics"
              type="text"
              required
              placeholder="e.g., Flatbed float #2 scheduled 14:00 to Plant Workshop Bay 1"
              value={draft.transportLogistics}
              onChange={(e) => updateField('transportLogistics', e.target.value)}
              className={GOLD_FIELD_CLASS}
            />
          </div>

          <div>
            <label htmlFor="relocation-failure" className={FIELD_LABEL_CLASS}>
              Operational Failure Details
            </label>
            <textarea
              id="relocation-failure"
              required
              rows={2}
              placeholder="Describe operational failure preventing pit operation..."
              value={draft.failureDetails}
              onChange={(e) => updateField('failureDetails', e.target.value)}
              className={GOLD_FIELD_CLASS}
            />
          </div>

          <div>
            <label htmlFor="relocation-diagnostics" className={FIELD_LABEL_CLASS}>
              Diagnostic Observations (Optional)
            </label>
            <textarea
              id="relocation-diagnostics"
              rows={2}
              placeholder="Fault codes, hydraulic pressure readings, inspection notes..."
              value={draft.diagnosticNotes}
              onChange={(e) => updateField('diagnosticNotes', e.target.value)}
              className={GOLD_FIELD_CLASS}
            />
          </div>

          <div>
            <label htmlFor="relocation-repairs" className={FIELD_LABEL_CLASS}>
              Required Repair Actions
            </label>
            <textarea
              id="relocation-repairs"
              required
              rows={2}
              placeholder="Specify required workshop repairs and parts..."
              value={draft.requiredRepairActions}
              onChange={(e) => updateField('requiredRepairActions', e.target.value)}
              className={GOLD_FIELD_CLASS}
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 text-[var(--text-primary)] text-xs">
            <input
              type="checkbox"
              checked={draft.safetyHandlingConfirmed}
              onChange={(e) => updateField('safetyHandlingConfirmed', e.target.checked)}
              className="h-4 w-4 rounded border-[var(--border-default)]"
            />
            <span>
              Confirm safe handling, isolation, and transport coordination for relocation to Plant
              Department.
            </span>
          </label>

          {errorMessage && (
            <p role="alert" className="font-medium text-red-600 text-xs">
              {errorMessage}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--border-default)] px-4 py-2 font-medium text-[var(--text-secondary)] text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center gap-1.5 rounded-lg bg-[var(--accent-gold)] px-4 py-2 font-semibold text-white text-xs disabled:opacity-60"
            >
              <Truck className="h-3.5 w-3.5" />
              {isSubmitting ? 'Relocating...' : 'Relocate & Submit Report'}
            </button>
          </div>
        </form>
      </GlassCard>
    </div>
  );
}
