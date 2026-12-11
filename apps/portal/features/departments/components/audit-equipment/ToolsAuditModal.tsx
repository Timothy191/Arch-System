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

import { cn } from '@repo/ui/lib/utils';
import { Camera, Loader2, Trash2, Upload, Wrench, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import {
  type AuditCondition,
  type AuditEquipmentAsset,
  type AuditImageAttachment,
  type EquipmentAuditLogEntry,
  recordEquipmentAudit,
} from './actions';
import {
  AUDIT_CRITERIA_OPTIONS,
  type ToolsAuditFormValues,
  type ToolsAuditRow,
  type ToolsFieldErrors,
  validateToolsAuditForm,
} from './tools-audit-types';

interface ToolsAuditModalProps {
  readonly isOpen: boolean;
  readonly initialRow?: ToolsAuditRow | null;
  readonly assets: readonly AuditEquipmentAsset[];
  readonly siteOptions: readonly string[];
  readonly onClose: () => void;
  readonly onSaved: (record: EquipmentAuditLogEntry, isEdit: boolean) => void;
}

const INPUT_BASE_CLASS =
  'w-full rounded-lg border bg-white/95 px-3 py-2 text-sm text-[var(--text-heading)] focus:outline-none';
const LABEL_CLASS = 'mb-1 block font-medium text-xs text-[var(--text-secondary)]';
const ERROR_TEXT_CLASS = 'mt-1 text-xs text-accent-red';
const UPLOAD_BTN_CLASS =
  'inline-flex items-center gap-1.5 rounded-lg border border-black/15 bg-white px-3 py-1.5 font-medium text-[var(--text-heading)] text-xs hover:bg-black/5 disabled:opacity-50';

async function uploadSingleToolAttachment(file: File): Promise<AuditImageAttachment | null> {
  const body = new FormData();
  body.append('file', file);
  body.append('category', 'tools');
  const res = await fetch('/api/audit-equipment/scanner-images', { method: 'POST', body });
  const payload = (await res.json()) as {
    ok?: boolean;
    error?: string;
    image?: AuditImageAttachment;
  };
  if (!res.ok || !payload.ok || !payload.image) {
    toast.error(payload.error ?? `Failed to upload ${file.name}`);
    return null;
  }
  return payload.image;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function buildInitialValues(row?: ToolsAuditRow | null): ToolsAuditFormValues {
  if (!row) {
    return {
      assetCode: '',
      assetName: '',
      serialNumber: '',
      location: 'Workshop Bay 1',
      auditCriteria: AUDIT_CRITERIA_OPTIONS[0],
      condition: 'pass',
      dateAudited: getTodayIso(),
      dueDate: '',
      assignedAuditor: '',
      calibrationValid: true,
      notes: '',
      images: [],
    };
  }
  return {
    recordId: row.recordId,
    assetCode: row.assetCode,
    assetName: row.assetName,
    serialNumber: row.serialNumber,
    location: row.location === 'Unassigned' ? 'Workshop Bay 1' : row.location,
    auditCriteria: row.auditCriteria || AUDIT_CRITERIA_OPTIONS[0],
    condition: row.status === 'pending' ? 'pass' : row.status,
    dateAudited: row.dateAudited || getTodayIso(),
    dueDate: row.dueDate,
    assignedAuditor: row.assignedAuditor === 'Unassigned' ? '' : row.assignedAuditor,
    calibrationValid: row.calibrationValid,
    notes: row.notes,
    images: [...row.images],
  };
}

function ToolsAuditModalHeader({
  titleId,
  isEdit,
  onClose,
}: {
  readonly titleId: string;
  readonly isEdit: boolean;
  readonly onClose: () => void;
}) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3 border-black/10 border-b pb-3">
      <div className="flex items-center gap-2.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-gold/15 text-accent-gold">
          <Wrench className="h-5 w-5" />
        </div>
        <div>
          <h2 id={titleId} className="font-bold text-[var(--text-heading)] text-lg">
            {isEdit ? 'Edit Tools Audit' : 'New Tools Audit'}
          </h2>
          <p className="text-[var(--text-secondary)] text-xs">
            Record tool identification, audit criteria, inspection result, due date, and evidence.
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close tools audit form"
        className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-black/5 hover:text-[var(--text-heading)]"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

function ToolsAuditIdentityFields({
  values,
  errors,
  assets,
  siteOptions,
  assetListId,
  siteListId,
  onChange,
}: {
  readonly values: ToolsAuditFormValues;
  readonly errors: ToolsFieldErrors;
  readonly assets: readonly AuditEquipmentAsset[];
  readonly siteOptions: readonly string[];
  readonly assetListId: string;
  readonly siteListId: string;
  readonly onChange: <K extends keyof ToolsAuditFormValues>(
    key: K,
    val: ToolsAuditFormValues[K]
  ) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div>
        <label htmlFor="tools-asset-code" className={LABEL_CLASS}>
          Tool / Equipment Code <span className="text-accent-red">*</span>
        </label>
        <input
          id="tools-asset-code"
          type="text"
          list={assetListId}
          value={values.assetCode}
          onChange={(e) => onChange('assetCode', e.target.value)}
          placeholder="e.g. EQ-WRENCH-04"
          aria-invalid={Boolean(errors.assetCode)}
          className={cn(
            INPUT_BASE_CLASS,
            errors.assetCode ? 'border-accent-red' : 'border-black/15'
          )}
        />
        <datalist id={assetListId}>
          {assets.map((a) => (
            <option key={a.id} value={a.assetCode} />
          ))}
        </datalist>
        {errors.assetCode && <p className={ERROR_TEXT_CLASS}>{errors.assetCode}</p>}
      </div>

      <div>
        <label htmlFor="tools-asset-name" className={LABEL_CLASS}>
          Tool Name / Category <span className="text-accent-red">*</span>
        </label>
        <input
          id="tools-asset-name"
          type="text"
          value={values.assetName}
          onChange={(e) => onChange('assetName', e.target.value)}
          placeholder="e.g. Hydraulic Torque Wrench"
          aria-invalid={Boolean(errors.assetName)}
          className={cn(
            INPUT_BASE_CLASS,
            errors.assetName ? 'border-accent-red' : 'border-black/15'
          )}
        />
        {errors.assetName && <p className={ERROR_TEXT_CLASS}>{errors.assetName}</p>}
      </div>

      <div>
        <label htmlFor="tools-serial-number" className={LABEL_CLASS}>
          Serial Number
        </label>
        <input
          id="tools-serial-number"
          type="text"
          value={values.serialNumber}
          onChange={(e) => onChange('serialNumber', e.target.value)}
          placeholder="e.g. TW-9901"
          className={cn(INPUT_BASE_CLASS, 'border-black/15')}
        />
      </div>

      <div>
        <label htmlFor="tools-location" className={LABEL_CLASS}>
          Location/Site <span className="text-accent-red">*</span>
        </label>
        <input
          id="tools-location"
          type="text"
          list={siteListId}
          value={values.location}
          onChange={(e) => onChange('location', e.target.value)}
          placeholder="Type or select site / bay"
          aria-invalid={Boolean(errors.location)}
          className={cn(
            INPUT_BASE_CLASS,
            errors.location ? 'border-accent-red' : 'border-black/15'
          )}
        />
        <datalist id={siteListId}>
          {siteOptions.map((site) => (
            <option key={site} value={site} />
          ))}
        </datalist>
        {errors.location && <p className={ERROR_TEXT_CLASS}>{errors.location}</p>}
      </div>
    </div>
  );
}

function ToolsAuditInspectionFields({
  values,
  errors,
  onChange,
}: {
  readonly values: ToolsAuditFormValues;
  readonly errors: ToolsFieldErrors;
  readonly onChange: <K extends keyof ToolsAuditFormValues>(
    key: K,
    val: ToolsAuditFormValues[K]
  ) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div>
        <label htmlFor="tools-audit-criteria" className={LABEL_CLASS}>
          Audit Criteria <span className="text-accent-red">*</span>
        </label>
        <select
          id="tools-audit-criteria"
          value={values.auditCriteria}
          onChange={(e) => onChange('auditCriteria', e.target.value)}
          aria-invalid={Boolean(errors.auditCriteria)}
          className={cn(
            INPUT_BASE_CLASS,
            errors.auditCriteria ? 'border-accent-red' : 'border-black/15'
          )}
        >
          {AUDIT_CRITERIA_OPTIONS.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
        {errors.auditCriteria && <p className={ERROR_TEXT_CLASS}>{errors.auditCriteria}</p>}
      </div>

      <div>
        <label htmlFor="tools-condition" className={LABEL_CLASS}>
          Inspection Result <span className="text-accent-red">*</span>
        </label>
        <select
          id="tools-condition"
          value={values.condition}
          onChange={(e) => onChange('condition', e.target.value as AuditCondition | '')}
          aria-invalid={Boolean(errors.condition)}
          className={cn(
            INPUT_BASE_CLASS,
            errors.condition ? 'border-accent-red' : 'border-black/15'
          )}
        >
          <option value="">Select result...</option>
          <option value="pass">Pass — Serviceable</option>
          <option value="attention">Attention — Needs Calibration / Check</option>
          <option value="damaged">Damaged — Physical Defect</option>
          <option value="fail">Fail — Out of Service</option>
        </select>
        {errors.condition && <p className={ERROR_TEXT_CLASS}>{errors.condition}</p>}
      </div>

      <div>
        <label htmlFor="tools-date-audited" className={LABEL_CLASS}>
          Date Audited <span className="text-accent-red">*</span>
        </label>
        <input
          id="tools-date-audited"
          type="date"
          value={values.dateAudited}
          onChange={(e) => onChange('dateAudited', e.target.value)}
          aria-invalid={Boolean(errors.dateAudited)}
          className={cn(
            INPUT_BASE_CLASS,
            errors.dateAudited ? 'border-accent-red' : 'border-black/15'
          )}
        />
        {errors.dateAudited && <p className={ERROR_TEXT_CLASS}>{errors.dateAudited}</p>}
      </div>

      <div>
        <label htmlFor="tools-due-date" className={LABEL_CLASS}>
          Next Due Date
        </label>
        <input
          id="tools-due-date"
          type="date"
          value={values.dueDate}
          onChange={(e) => onChange('dueDate', e.target.value)}
          aria-invalid={Boolean(errors.dueDate)}
          className={cn(INPUT_BASE_CLASS, errors.dueDate ? 'border-accent-red' : 'border-black/15')}
        />
        {errors.dueDate && <p className={ERROR_TEXT_CLASS}>{errors.dueDate}</p>}
      </div>

      <div>
        <label htmlFor="tools-assigned-auditor" className={LABEL_CLASS}>
          Assigned Auditor
        </label>
        <input
          id="tools-assigned-auditor"
          type="text"
          value={values.assignedAuditor}
          onChange={(e) => onChange('assignedAuditor', e.target.value)}
          placeholder="Defaults to current operator"
          className={cn(INPUT_BASE_CLASS, 'border-black/15')}
        />
      </div>

      <div className="flex items-end pb-2">
        <label className="flex cursor-pointer items-center gap-2 text-[var(--text-heading)] text-sm">
          <input
            type="checkbox"
            checked={values.calibrationValid}
            onChange={(e) => onChange('calibrationValid', e.target.checked)}
            className="h-4 w-4 rounded border-black/20"
          />
          Calibration & safety tag valid
        </label>
      </div>
    </div>
  );
}

function ToolsAuditAttachmentsField({
  images,
  isUploading,
  onFilesSelected,
  onRemove,
}: {
  readonly images: readonly AuditImageAttachment[];
  readonly isUploading: boolean;
  readonly onFilesSelected: (files: FileList | null) => void;
  readonly onRemove: (storagePath: string) => void;
}) {
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const captureInputRef = useRef<HTMLInputElement>(null);

  return (
    <div>
      <span className={LABEL_CLASS}>Attachments / Inspection Photos (Optional)</span>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={uploadInputRef}
          id="tools-attachments"
          type="file"
          accept="image/*,application/pdf"
          multiple
          onChange={(e) => onFilesSelected(e.target.files)}
          className="sr-only"
        />
        <input
          ref={captureInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={(e) => onFilesSelected(e.target.files)}
          className="sr-only"
        />
        <button
          type="button"
          disabled={isUploading}
          onClick={() => uploadInputRef.current?.click()}
          className={UPLOAD_BTN_CLASS}
        >
          {isUploading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Upload className="h-3.5 w-3.5" />
          )}
          Upload Files
        </button>
        <button
          type="button"
          disabled={isUploading}
          onClick={() => captureInputRef.current?.click()}
          className={UPLOAD_BTN_CLASS}
        >
          <Camera className="h-3.5 w-3.5" />
          Capture Photo
        </button>
      </div>

      {images.length > 0 && (
        <ul className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {images.map((img) => (
            <li
              key={img.storagePath}
              className="flex items-center justify-between gap-2 rounded-lg border border-black/10 bg-white/80 px-2.5 py-1.5 text-xs"
            >
              <span className="truncate text-[var(--text-heading)]">{img.fileName}</span>
              <button
                type="button"
                onClick={() => onRemove(img.storagePath)}
                aria-label={`Remove ${img.fileName}`}
                className="rounded p-1 text-[var(--text-secondary)] hover:bg-black/5 hover:text-accent-red"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ToolsAuditModal({
  isOpen,
  initialRow,
  assets,
  siteOptions,
  onClose,
  onSaved,
}: ToolsAuditModalProps) {
  const titleId = useId();
  const assetListId = useId();
  const siteListId = useId();
  const isEdit = Boolean(initialRow?.recordId);

  const [values, setValues] = useState<ToolsAuditFormValues>(() => buildInitialValues(initialRow));
  const [errors, setErrors] = useState<ToolsFieldErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!isOpen) return;
    setValues(buildInitialValues(initialRow));
    setErrors({});
    setServerError(null);
  }, [isOpen, initialRow]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleChange = <K extends keyof ToolsAuditFormValues>(
    key: K,
    val: ToolsAuditFormValues[K]
  ) => {
    setValues((prev) => ({ ...prev, [key]: val }));
    if (key in errors) {
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    }
  };

  const handleFileSelection = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setIsUploading(true);
    try {
      const uploads = await Promise.all(Array.from(fileList).map(uploadSingleToolAttachment));
      const valid = uploads.filter((item): item is AuditImageAttachment => item !== null);
      if (valid.length > 0) {
        setValues((prev) => ({ ...prev, images: [...prev.images, ...valid] }));
        toast.success(`Uploaded ${valid.length} file${valid.length > 1 ? 's' : ''}`);
      }
    } catch {
      toast.error('Network error while uploading attachment.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validationErrors = validateToolsAuditForm(values);
    setErrors(validationErrors);
    setServerError(null);
    if (Object.keys(validationErrors).length > 0) return;

    startTransition(async () => {
      const result = await recordEquipmentAudit({
        category: 'tools',
        recordId: values.recordId,
        assetCode: values.assetCode.trim(),
        assetName: values.assetName.trim(),
        serialNumber: values.serialNumber.trim(),
        auditCriteria: values.auditCriteria.trim(),
        condition: values.condition as AuditCondition,
        location: values.location.trim(),
        dateAudited: values.dateAudited,
        dueDate: values.dueDate,
        assignedAuditor: values.assignedAuditor.trim(),
        calibrationValid: values.calibrationValid,
        notes: values.notes.trim(),
        images: [...values.images],
      });

      if (!result.ok) {
        setServerError(result.error);
        toast.error(result.error);
        return;
      }

      onSaved(result.record, isEdit);
      toast.success(`Tools audit ${isEdit ? 'updated' : 'saved'} for ${result.record.assetCode}`);
      onClose();
    });
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="liquid-glass-light gold-steel-border max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/30 bg-white/95 p-5 shadow-2xl sm:p-6"
      >
        <ToolsAuditModalHeader titleId={titleId} isEdit={isEdit} onClose={onClose} />

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {serverError && (
            <div
              role="alert"
              className="rounded-lg border border-accent-red/30 bg-accent-red/10 px-3 py-2 text-accent-red text-xs"
            >
              {serverError}
            </div>
          )}

          <ToolsAuditIdentityFields
            values={values}
            errors={errors}
            assets={assets}
            siteOptions={siteOptions}
            assetListId={assetListId}
            siteListId={siteListId}
            onChange={handleChange}
          />

          <ToolsAuditInspectionFields values={values} errors={errors} onChange={handleChange} />

          <ToolsAuditAttachmentsField
            images={values.images}
            isUploading={isUploading}
            onFilesSelected={(files) => void handleFileSelection(files)}
            onRemove={(path) =>
              setValues((prev) => ({
                ...prev,
                images: prev.images.filter((img) => img.storagePath !== path),
              }))
            }
          />

          <div>
            <label htmlFor="tools-notes" className={LABEL_CLASS}>
              Inspection Notes (Optional)
            </label>
            <input
              id="tools-notes"
              type="text"
              value={values.notes}
              onChange={(e) => handleChange('notes', e.target.value)}
              placeholder="Optional findings, calibration tag ID, or defects"
              className={cn(INPUT_BASE_CLASS, 'border-black/15')}
            />
          </div>

          <div className="flex flex-col-reverse justify-end gap-2 border-black/10 border-t pt-4 sm:flex-row">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-black/15 bg-white px-4 py-2 font-medium text-[var(--text-heading)] text-sm hover:bg-black/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending || isUploading}
              className="rounded-lg bg-[var(--accent-blue)] px-4 py-2 font-medium text-sm text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {isPending ? 'Saving...' : isEdit ? 'Update Tools Audit' : 'Save Tools Audit'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : null;
}
