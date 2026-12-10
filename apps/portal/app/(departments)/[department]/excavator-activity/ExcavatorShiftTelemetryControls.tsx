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

import { CheckCircle2, Clock, MessageSquare, Save, Timer, UserCheck } from 'lucide-react';
import { useMemo } from 'react';
import { ExcavatorCollapsibleSection } from './ExcavatorCollapsibleSection';
import { ExcavatorDropdown } from './ExcavatorDropdown';
import { FIELD_LABEL_CLASS, GOLD_FIELD_CLASS } from './excavator-activity-styles';
import {
  filterExcavatorOperators,
  normalizeDelayHours,
  START_SMR_SOURCE_LABELS,
  type StartSmrSource,
} from './excavator-shift-helpers';
import {
  appendShiftCommentTag,
  computeLiveSmrTelemetry,
  SHIFT_COMMENT_QUICK_TAGS,
} from './excavator-shift-hydration';

export interface ExcavatorOperatorOption {
  readonly id: string;
  readonly full_name: string;
  readonly employee_code: string;
  readonly role?: string | null;
  readonly job_title?: string | null;
}

export interface ExcavatorShiftTelemetryDraft {
  readonly startSmrInput: string;
  readonly stopSmrInput: string;
  readonly startSmrSource: StartSmrSource;
  readonly operatorId: string;
  readonly comment: string;
  readonly isDirty: boolean;
  readonly isSaving: boolean;
  readonly lastSavedAt?: string | null;
  readonly status?: 'draft' | 'finalized';
}

interface ExcavatorShiftTelemetryControlsProps {
  readonly excavatorName: string;
  readonly operators: readonly ExcavatorOperatorOption[];
  readonly suggestedOperatorIds?: readonly string[];
  readonly previousShiftHandoverNote?: string | null;
  readonly finalizeValidationError?: string | null;
  readonly draft: ExcavatorShiftTelemetryDraft;
  /** Delay hours logged against this excavator's shift (machine_operations_with_delays). */
  readonly delayHours?: number;
  /** Disables every input and hides the save actions when the user lacks site write access. */
  readonly readOnly?: boolean;
  readonly onUpdateDraft: (
    patch: Partial<
      Pick<
        ExcavatorShiftTelemetryDraft,
        'startSmrInput' | 'stopSmrInput' | 'operatorId' | 'comment'
      >
    >
  ) => void;
  readonly onSave?: () => void;
  readonly onSaveDraft?: () => void;
  readonly onFinalize?: () => void;
}

const DRAFT_BUTTON_CLASS =
  'inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-accent-gold/60 bg-white px-3 py-1.5 font-semibold text-[var(--text-heading)] text-xs shadow-2xs transition hover:border-accent-gold hover:bg-accent-gold/10 disabled:cursor-not-allowed disabled:opacity-45';
const FINALIZE_BUTTON_CLASS =
  'inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[var(--accent-blue)] px-3.5 py-1.5 font-semibold text-white text-xs shadow-2xs transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45';
const HOURS_BADGE_CLASS =
  'inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono font-semibold text-[10px] text-emerald-700';
const SOURCE_BADGE_CLASS =
  'rounded-full border border-accent-gold/50 bg-white px-2 py-0.5 font-semibold text-[10px] text-amber-800';
const CAP_HINT_CLASS =
  'flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium text-[10px] text-[var(--text-secondary)]';
const CHIP_CLASS =
  'cursor-pointer rounded-full border border-accent-gold/50 bg-white px-2 py-0.5 font-semibold text-[10px] text-[var(--text-heading)] transition hover:border-accent-gold hover:bg-accent-gold/15';

export function computeShiftHoursSummary(
  startSmrInput: string,
  stopSmrInput: string,
  delayHours = 0
): {
  readonly isValid: boolean;
  readonly hoursLabel: string | null;
  readonly error: string | null;
} {
  const telemetry = computeLiveSmrTelemetry(startSmrInput, stopSmrInput, delayHours);
  return {
    isValid: telemetry.isValid,
    hoursLabel:
      telemetry.isValid && telemetry.engineDeltaHours !== null
        ? `${telemetry.engineDeltaHours.toFixed(1)} hrs`
        : null,
    error: telemetry.error,
  };
}

export function ExcavatorShiftTelemetryControls({
  excavatorName,
  operators,
  suggestedOperatorIds = [],
  previousShiftHandoverNote = null,
  finalizeValidationError = null,
  draft,
  delayHours = 0,
  readOnly = false,
  onUpdateDraft,
  onSave,
  onSaveDraft,
  onFinalize,
}: ExcavatorShiftTelemetryControlsProps) {
  const telemetry = computeLiveSmrTelemetry(draft.startSmrInput, draft.stopSmrInput, delayHours);
  const hoursLabel =
    telemetry.isValid && telemetry.engineDeltaHours !== null
      ? `${telemetry.engineDeltaHours.toFixed(1)} hrs`
      : null;
  const sourceLabel = START_SMR_SOURCE_LABELS[draft.startSmrSource];
  const normalizedDelay = normalizeDelayHours(delayHours);

  const excavatorOperators = useMemo(
    () => filterExcavatorOperators(operators, draft.operatorId),
    [operators, draft.operatorId]
  );

  const pinnedOperatorOptions = useMemo(() => {
    const byId = new Map(excavatorOperators.map((op) => [op.id, op]));
    return suggestedOperatorIds
      .map((id) => byId.get(id))
      .filter((op): op is ExcavatorOperatorOption => Boolean(op))
      .map((op) => ({
        value: op.id,
        label: `${op.full_name} (${op.employee_code})`,
      }));
  }, [excavatorOperators, suggestedOperatorIds]);

  const operatorOptions = useMemo(
    () => [
      { value: '', label: 'Select excavator operator...' },
      ...excavatorOperators.map((op) => ({
        value: op.id,
        label: `${op.full_name} (${op.employee_code})`,
      })),
    ],
    [excavatorOperators]
  );

  const selectedOperator = excavatorOperators.find((op) => op.id === draft.operatorId);
  const step2Summary = [
    selectedOperator?.full_name ?? 'No operator',
    hoursLabel ?? `Start: ${sourceLabel}`,
  ].join(' · ');
  const step3Summary = draft.comment.trim()
    ? draft.comment.trim()
    : draft.isDirty
      ? 'Unsaved draft edits'
      : draft.status === 'finalized'
        ? 'Shift log finalized'
        : 'Shift telemetry ready';
  const errorId = `smr-error-${excavatorName}`;

  const step2Badge = hoursLabel ? (
    <span data-testid={`shift-hours-badge-${excavatorName}`} className={HOURS_BADGE_CLASS}>
      <Clock className="h-3 w-3" aria-hidden="true" />
      {hoursLabel}
    </span>
  ) : (
    <span className={SOURCE_BADGE_CLASS}>Start: {sourceLabel}</span>
  );

  const step3Badge =
    draft.lastSavedAt && !draft.isDirty ? (
      <span className="inline-flex items-center gap-1 font-semibold text-[10px] text-emerald-700">
        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
        {draft.status === 'finalized' ? 'Finalized' : 'Draft Saved'}
      </span>
    ) : null;

  const handleDraftAction = onSaveDraft ?? onSave;
  const handleFinalizeAction = onFinalize ?? onSave;

  return (
    <div className="space-y-2.5">
      {/* Step 2: Operator & Shift SMR Readings */}
      <ExcavatorCollapsibleSection
        id={`section-operator-smr-${excavatorName}`}
        title="2. Operator & Shift SMR"
        summary={step2Summary}
        badge={step2Badge}
        staggerIndex={1}
        testId={`collapsible-operator-smr-${excavatorName}`}
      >
        <div className="space-y-2.5">
          <div className="space-y-1">
            <label className={FIELD_LABEL_CLASS} htmlFor={`operator-${excavatorName}`}>
              <UserCheck className="h-3 w-3 text-accent-gold" aria-hidden="true" />
              Operator
            </label>
            <ExcavatorDropdown
              id={`operator-${excavatorName}`}
              ariaLabel={`Select Operator for ${excavatorName}`}
              value={draft.operatorId}
              options={operatorOptions}
              pinnedOptions={pinnedOperatorOptions}
              pinnedHeading="Suggested / Recent (t-2)"
              optionsHeading="All Operators"
              placeholder="Select excavator operator..."
              disabled={readOnly}
              onChange={(val) => onUpdateDraft({ operatorId: val })}
              testId={`operator-dropdown-${excavatorName}`}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className={FIELD_LABEL_CLASS} htmlFor={`start-smr-${excavatorName}`}>
                Start SMR
              </label>
              <input
                id={`start-smr-${excavatorName}`}
                type="number"
                step="0.1"
                min="0"
                value={draft.startSmrInput}
                disabled={readOnly}
                onChange={(e) => onUpdateDraft({ startSmrInput: e.target.value })}
                placeholder="e.g. 14500.0"
                aria-label={`Start SMR for ${excavatorName}`}
                className={`${GOLD_FIELD_CLASS} font-mono`}
              />
            </div>

            <div className="space-y-1">
              <label className={FIELD_LABEL_CLASS} htmlFor={`stop-smr-${excavatorName}`}>
                Stop SMR
              </label>
              <input
                id={`stop-smr-${excavatorName}`}
                type="number"
                step="0.1"
                min={telemetry.startVal !== null ? telemetry.startVal : 0}
                max={telemetry.maxStopSmr ?? undefined}
                value={draft.stopSmrInput}
                disabled={readOnly}
                onChange={(e) => onUpdateDraft({ stopSmrInput: e.target.value })}
                placeholder="Enter Stop SMR"
                aria-label={`Stop SMR for ${excavatorName}`}
                aria-invalid={telemetry.error ? true : undefined}
                aria-describedby={telemetry.error ? errorId : undefined}
                className={`${GOLD_FIELD_CLASS} font-mono`}
              />
            </div>
          </div>

          <div data-testid={`smr-cap-hint-${excavatorName}`} className={CAP_HINT_CLASS}>
            <span className="inline-flex items-center gap-1">
              <Timer className="h-3 w-3 text-accent-gold" aria-hidden="true" />
              {telemetry.maxStopSmr !== null
                ? `Max Stop SMR ${telemetry.maxStopSmr} (12 h − ${normalizedDelay} h delay)`
                : `Shift cap: 12 h − ${normalizedDelay} h delay`}
            </span>
            {telemetry.engineDeltaHours !== null && telemetry.isValid && (
              <span
                data-testid={`smr-live-delta-${excavatorName}`}
                className="font-mono font-semibold text-emerald-700"
              >
                Engine Delta: {telemetry.engineDeltaHours.toFixed(1)} hrs · Unaccounted:{' '}
                {(telemetry.unaccountedHours ?? 0).toFixed(1)} hrs
              </span>
            )}
          </div>

          {telemetry.error && (
            <p id={errorId} role="alert" className="font-semibold text-[11px] text-amber-800">
              {telemetry.error}
            </p>
          )}
        </div>
      </ExcavatorCollapsibleSection>

      {/* Step 3: Shift Comment & Draft / Finalize Actions */}
      <ExcavatorCollapsibleSection
        id={`section-shift-comment-${excavatorName}`}
        title="3. Shift Comment"
        summary={step3Summary}
        badge={step3Badge}
        icon={<MessageSquare className="h-3 w-3 text-accent-gold" aria-hidden="true" />}
        staggerIndex={2}
        testId={`collapsible-shift-comment-${excavatorName}`}
      >
        <div className="space-y-2.5">
          {previousShiftHandoverNote && (
            <div
              data-testid={`prev-shift-note-${excavatorName}`}
              className="rounded-lg border border-accent-gold/40 bg-amber-50/70 px-2.5 py-1.5 text-[11px] text-amber-950"
            >
              <span className="font-bold">Prev Shift Note:</span> &ldquo;{previousShiftHandoverNote}
              &rdquo;
            </div>
          )}

          <div className="flex flex-wrap gap-1">
            {SHIFT_COMMENT_QUICK_TAGS.map((tag) => (
              <button
                key={tag}
                type="button"
                disabled={readOnly}
                onClick={() =>
                  onUpdateDraft({ comment: appendShiftCommentTag(draft.comment, tag) })
                }
                className={`${CHIP_CLASS} disabled:cursor-not-allowed disabled:opacity-45`}
              >
                + {tag}
              </button>
            ))}
          </div>

          <textarea
            id={`comment-${excavatorName}`}
            rows={2}
            maxLength={500}
            value={draft.comment}
            readOnly={readOnly}
            onChange={(e) => onUpdateDraft({ comment: e.target.value })}
            placeholder="Bench notes, floor condition, or handover comment..."
            aria-label={`Shift comment for ${excavatorName}`}
            className={`${GOLD_FIELD_CLASS} resize-none`}
          />

          {finalizeValidationError && (
            <p role="alert" className="font-semibold text-[11px] text-red-700">
              {finalizeValidationError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="font-medium text-[10px] text-[var(--text-secondary)]">
              {readOnly ? 'Read-only — no write access to this site' : 'Ctrl/Cmd+Enter to save'}
            </span>
            <div className="flex items-center gap-1.5">
              {readOnly && (
                <span
                  data-testid={`telemetry-readonly-badge-${excavatorName}`}
                  className={SOURCE_BADGE_CLASS}
                >
                  Read-only
                </span>
              )}
              {!readOnly && handleDraftAction && (
                <button
                  type="button"
                  disabled={draft.isSaving}
                  onClick={handleDraftAction}
                  aria-label={`Save draft for ${excavatorName}`}
                  className={DRAFT_BUTTON_CLASS}
                >
                  <Save className="h-3 w-3" aria-hidden="true" />
                  <span>Save Draft</span>
                </button>
              )}
              {!readOnly && handleFinalizeAction && (
                <button
                  type="button"
                  disabled={draft.isSaving || !telemetry.isValid}
                  onClick={handleFinalizeAction}
                  aria-label={`Finalize shift log for ${excavatorName}`}
                  className={FINALIZE_BUTTON_CLASS}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{draft.isSaving ? 'Saving...' : 'Finalize Shift Log'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </ExcavatorCollapsibleSection>
    </div>
  );
}
