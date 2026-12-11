'use client';
/* cspell:ignore imei */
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
import { Camera, Loader2, QrCode, Trash2, Upload, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import {
  type AuditCondition,
  type AuditImageAttachment,
  type EquipmentAuditLogEntry,
  recordEquipmentAudit,
} from './actions';

interface ScannerAuditModalProps {
  readonly isOpen: boolean;
  readonly siteOptions: readonly string[];
  readonly onClose: () => void;
  readonly onSaved: (record: EquipmentAuditLogEntry) => void;
}

interface FieldErrors {
  serialNumber?: string;
  imei1?: string;
  imei2?: string;
  dateAudited?: string;
  condition?: string;
  location?: string;
  images?: string;
}

const ALPHANUMERIC_SERIAL_REGEX = /^[A-Za-z0-9][A-Za-z0-9-]{2,63}$/;
const ALPHANUMERIC_IMEI_REGEX = /^[A-Za-z0-9]{8,20}$/;
const DATE_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const INPUT_BASE_CLASS =
  'w-full rounded-lg border bg-white/95 px-3 py-2 text-sm text-[var(--text-heading)] focus:outline-none';
const LABEL_CLASS = 'mb-1 block font-medium text-xs text-[var(--text-secondary)]';
const ERROR_TEXT_CLASS = 'mt-1 text-xs text-accent-red';

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function ScannerAuditModal({
  isOpen,
  siteOptions,
  onClose,
  onSaved,
}: ScannerAuditModalProps) {
  const titleId = useId();
  const datalistId = useId();
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const captureInputRef = useRef<HTMLInputElement>(null);

  const [serialNumber, setSerialNumber] = useState('');
  const [imei1, setImei1] = useState('');
  const [imei2, setImei2] = useState('');
  const [dateAudited, setDateAudited] = useState(getTodayIso);
  const [condition, setCondition] = useState<AuditCondition | ''>('pass');
  const [location, setLocation] = useState('');
  const [images, setImages] = useState<AuditImageAttachment[]>([]);
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [isUploading, setIsUploading] = useState(false);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const validateFields = (): FieldErrors => {
    const nextErrors: FieldErrors = {};
    const trimmedSn = serialNumber.trim();
    const trimmedImei1 = imei1.trim();
    const trimmedImei2 = imei2.trim();
    const trimmedLocation = location.trim();

    if (!trimmedSn) {
      nextErrors.serialNumber = 'S/N number is required.';
    } else if (!ALPHANUMERIC_SERIAL_REGEX.test(trimmedSn)) {
      nextErrors.serialNumber =
        'S/N number must be 3–64 alphanumeric characters (hyphens allowed).';
    }

    if (!trimmedImei1) {
      nextErrors.imei1 = 'IMEI1 is required.';
    } else if (!ALPHANUMERIC_IMEI_REGEX.test(trimmedImei1)) {
      nextErrors.imei1 = 'IMEI1 must be 8–20 alphanumeric characters.';
    }

    if (!trimmedImei2) {
      nextErrors.imei2 = 'IMEI2 is required.';
    } else if (!ALPHANUMERIC_IMEI_REGEX.test(trimmedImei2)) {
      nextErrors.imei2 = 'IMEI2 must be 8–20 alphanumeric characters.';
    }

    if (!dateAudited || !DATE_ISO_REGEX.test(dateAudited)) {
      nextErrors.dateAudited = 'Date audited is required (YYYY-MM-DD).';
    }

    if (!condition) {
      nextErrors.condition = 'Condition is required.';
    }

    if (!trimmedLocation) {
      nextErrors.location = 'Location/Site is required.';
    }

    if (images.length === 0) {
      nextErrors.images = 'At least one scanner image is required.';
    }

    return nextErrors;
  };

  const uploadSingleFile = async (file: File): Promise<AuditImageAttachment | null> => {
    const body = new FormData();
    body.append('file', file);
    const response = await fetch('/api/audit-equipment/scanner-images', {
      method: 'POST',
      body,
    });
    const payload = (await response.json()) as {
      ok?: boolean;
      error?: string;
      image?: AuditImageAttachment;
    };
    if (!response.ok || !payload.ok || !payload.image) {
      toast.error(payload.error ?? `Failed to upload ${file.name}`);
      return null;
    }
    return payload.image;
  };

  const handleFileSelection = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setIsUploading(true);
    setErrors((prev) => ({ ...prev, images: undefined }));

    try {
      const results = await Promise.all(Array.from(fileList).map(uploadSingleFile));
      const uploaded = results.filter((item): item is AuditImageAttachment => item !== null);
      if (uploaded.length > 0) {
        setImages((prev) => [...prev, ...uploaded]);
        toast.success(`Uploaded ${uploaded.length} scanner image${uploaded.length > 1 ? 's' : ''}`);
      }
    } catch {
      toast.error('Network error while uploading scanner image.');
    } finally {
      setIsUploading(false);
      if (uploadInputRef.current) uploadInputRef.current.value = '';
      if (captureInputRef.current) captureInputRef.current.value = '';
    }
  };

  const handleRemoveImage = (storagePath: string) => {
    setImages((prev) => prev.filter((img) => img.storagePath !== storagePath));
  };

  const handleCancel = () => {
    setErrors({});
    onClose();
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const validationErrors = validateFields();
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      return;
    }

    startTransition(async () => {
      const result = await recordEquipmentAudit({
        category: 'scanner',
        serialNumber: serialNumber.trim(),
        imei1: imei1.trim(),
        imei2: imei2.trim(),
        dateAudited,
        condition: condition as AuditCondition,
        location: location.trim(),
        images,
        notes: notes.trim(),
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      onSaved(result.record);
      setSerialNumber('');
      setImei1('');
      setImei2('');
      setDateAudited(getTodayIso());
      setCondition('pass');
      setLocation('');
      setImages([]);
      setNotes('');
      setErrors({});
      toast.success(
        `Scanner audit saved for ${result.record.serialNumber ?? result.record.assetCode}`
      );
      onClose();
    });
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="liquid-glass-light gold-steel-border max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/30 bg-white/95 p-5 shadow-2xl sm:p-6"
      >
        <div className="mb-4 flex items-start justify-between gap-3 border-black/10 border-b pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-gold/15 text-accent-gold">
              <QrCode className="h-5 w-5" />
            </div>
            <div>
              <h2 id={titleId} className="font-bold text-[var(--text-heading)] text-lg">
                New Scanner Audit
              </h2>
              <p className="text-[var(--text-secondary)] text-xs">
                Record handheld scanner serial, dual IMEI, condition, site, and visual proof.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            aria-label="Close scanner audit form"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-black/5 hover:text-[var(--text-heading)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="scanner-sn" className={LABEL_CLASS}>
                S/N number <span className="text-accent-red">*</span>
              </label>
              <input
                id="scanner-sn"
                type="text"
                value={serialNumber}
                onChange={(e) => {
                  setSerialNumber(e.target.value);
                  if (errors.serialNumber) setErrors((p) => ({ ...p, serialNumber: undefined }));
                }}
                placeholder="e.g. C66-SN-202601"
                aria-invalid={Boolean(errors.serialNumber)}
                aria-describedby={errors.serialNumber ? 'scanner-sn-error' : undefined}
                className={cn(
                  INPUT_BASE_CLASS,
                  errors.serialNumber ? 'border-accent-red' : 'border-black/15'
                )}
              />
              {errors.serialNumber && (
                <p id="scanner-sn-error" className={ERROR_TEXT_CLASS}>
                  {errors.serialNumber}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="scanner-date-audited" className={LABEL_CLASS}>
                Date audited <span className="text-accent-red">*</span>
              </label>
              <input
                id="scanner-date-audited"
                type="date"
                value={dateAudited}
                onChange={(e) => {
                  setDateAudited(e.target.value);
                  if (errors.dateAudited) setErrors((p) => ({ ...p, dateAudited: undefined }));
                }}
                aria-invalid={Boolean(errors.dateAudited)}
                aria-describedby={errors.dateAudited ? 'scanner-date-error' : undefined}
                className={cn(
                  INPUT_BASE_CLASS,
                  errors.dateAudited ? 'border-accent-red' : 'border-black/15'
                )}
              />
              {errors.dateAudited && (
                <p id="scanner-date-error" className={ERROR_TEXT_CLASS}>
                  {errors.dateAudited}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="scanner-imei1" className={LABEL_CLASS}>
                IMEI1 <span className="text-accent-red">*</span>
              </label>
              <input
                id="scanner-imei1"
                type="text"
                value={imei1}
                onChange={(e) => {
                  setImei1(e.target.value);
                  if (errors.imei1) setErrors((p) => ({ ...p, imei1: undefined }));
                }}
                placeholder="e.g. 864201051234567"
                aria-invalid={Boolean(errors.imei1)}
                aria-describedby={errors.imei1 ? 'scanner-imei1-error' : undefined}
                className={cn(
                  INPUT_BASE_CLASS,
                  errors.imei1 ? 'border-accent-red' : 'border-black/15'
                )}
              />
              {errors.imei1 && (
                <p id="scanner-imei1-error" className={ERROR_TEXT_CLASS}>
                  {errors.imei1}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="scanner-imei2" className={LABEL_CLASS}>
                IMEI2 <span className="text-accent-red">*</span>
              </label>
              <input
                id="scanner-imei2"
                type="text"
                value={imei2}
                onChange={(e) => {
                  setImei2(e.target.value);
                  if (errors.imei2) setErrors((p) => ({ ...p, imei2: undefined }));
                }}
                placeholder="e.g. 864201051234568"
                aria-invalid={Boolean(errors.imei2)}
                aria-describedby={errors.imei2 ? 'scanner-imei2-error' : undefined}
                className={cn(
                  INPUT_BASE_CLASS,
                  errors.imei2 ? 'border-accent-red' : 'border-black/15'
                )}
              />
              {errors.imei2 && (
                <p id="scanner-imei2-error" className={ERROR_TEXT_CLASS}>
                  {errors.imei2}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="scanner-condition" className={LABEL_CLASS}>
                Condition <span className="text-accent-red">*</span>
              </label>
              <select
                id="scanner-condition"
                value={condition}
                onChange={(e) => {
                  setCondition(e.target.value as AuditCondition | '');
                  if (errors.condition) setErrors((p) => ({ ...p, condition: undefined }));
                }}
                aria-invalid={Boolean(errors.condition)}
                aria-describedby={errors.condition ? 'scanner-condition-error' : undefined}
                className={cn(
                  INPUT_BASE_CLASS,
                  errors.condition ? 'border-accent-red' : 'border-black/15'
                )}
              >
                <option value="">Select condition...</option>
                <option value="pass">Pass — Serviceable</option>
                <option value="attention">Attention — Needs Maintenance / Calibration</option>
                <option value="damaged">Damaged — Physical / Screen Defect</option>
                <option value="fail">Fail — Out of Service</option>
              </select>
              {errors.condition && (
                <p id="scanner-condition-error" className={ERROR_TEXT_CLASS}>
                  {errors.condition}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="scanner-location" className={LABEL_CLASS}>
                Location/Site <span className="text-accent-red">*</span>
              </label>
              <input
                id="scanner-location"
                type="text"
                list={datalistId}
                value={location}
                onChange={(e) => {
                  setLocation(e.target.value);
                  if (errors.location) setErrors((p) => ({ ...p, location: undefined }));
                }}
                placeholder="Type or select site / gate"
                aria-invalid={Boolean(errors.location)}
                aria-describedby={errors.location ? 'scanner-location-error' : undefined}
                className={cn(
                  INPUT_BASE_CLASS,
                  errors.location ? 'border-accent-red' : 'border-black/15'
                )}
              />
              <datalist id={datalistId}>
                {siteOptions.map((site) => (
                  <option key={site} value={site} />
                ))}
              </datalist>
              {errors.location && (
                <p id="scanner-location-error" className={ERROR_TEXT_CLASS}>
                  {errors.location}
                </p>
              )}
            </div>
          </div>

          <div>
            <span className={LABEL_CLASS}>
              Images <span className="text-accent-red">*</span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={uploadInputRef}
                id="scanner-images"
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => void handleFileSelection(e.target.files)}
                className="sr-only"
              />
              <input
                ref={captureInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => void handleFileSelection(e.target.files)}
                className="sr-only"
              />
              <button
                type="button"
                disabled={isUploading}
                onClick={() => uploadInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-black/15 bg-white px-3 py-1.5 font-medium text-[var(--text-heading)] text-xs hover:bg-black/5 disabled:opacity-50"
              >
                {isUploading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                Upload Images
              </button>
              <button
                type="button"
                disabled={isUploading}
                onClick={() => captureInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-black/15 bg-white px-3 py-1.5 font-medium text-[var(--text-heading)] text-xs hover:bg-black/5 disabled:opacity-50"
              >
                <Camera className="h-3.5 w-3.5" />
                Capture Photo
              </button>
            </div>
            {errors.images && <p className={ERROR_TEXT_CLASS}>{errors.images}</p>}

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
                      onClick={() => handleRemoveImage(img.storagePath)}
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

          <div>
            <label htmlFor="scanner-notes" className={LABEL_CLASS}>
              Inspection Notes (Optional)
            </label>
            <input
              id="scanner-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional physical inspection or firmware notes"
              className={cn(INPUT_BASE_CLASS, 'border-black/15')}
            />
          </div>

          <div className="flex flex-col-reverse justify-end gap-2 border-black/10 border-t pt-4 sm:flex-row">
            <button
              type="button"
              onClick={handleCancel}
              className="rounded-lg border border-black/15 bg-white px-4 py-2 font-medium text-[var(--text-heading)] text-sm hover:bg-black/5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending || isUploading}
              className="rounded-lg bg-[var(--accent-blue)] px-4 py-2 font-medium text-sm text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {isPending ? 'Saving...' : 'Save Scanner Audit'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : null;
}
