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

import { GoldenPanel } from '@repo/ui/GoldenPanel';
import { cn } from '@repo/ui/lib/utils';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Eye,
  FileText,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { type DragEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { listTireProofDocuments } from './actions';
import {
  formatFileSize,
  TIRE_POSITIONS,
  TIRE_PROOF_MAX_BYTES,
  type TireProofDocument,
  validateTireProofFile,
} from './tire-constants';

interface TireProofUploadProps {
  readonly machineId: string;
  readonly machineName: string;
  readonly position: string;
  readonly jobCardNumber: string;
  readonly actionDate: string;
}

interface UploadItem {
  readonly id: string;
  readonly name: string;
  readonly size: number;
  status: 'uploading' | 'success' | 'error';
  progress: number;
  error?: string;
  document?: TireProofDocument;
}

const UPLOAD_URL = '/api/engineering/tire-management/proofs';
const DROPZONE_BASE_CLASS =
  'gold-dropzone-lining gold-steel-border flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-all';

const FILTER_INPUT_CLASS =
  'gold-steel-border gold-steel-border-slim w-full rounded-lg bg-white py-1.5 pr-3 pl-8 text-[var(--text-heading)] text-xs focus:outline-none';
const FILTER_SELECT_CLASS =
  'gold-steel-border gold-steel-border-slim rounded-lg bg-white px-2.5 py-1.5 text-[var(--text-heading)] text-xs focus:outline-none';

export function TireProofUpload({
  machineId,
  machineName: _machineName,
  position,
  jobCardNumber,
  actionDate,
}: TireProofUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [items, setItems] = useState<UploadItem[]>([]);
  const [documents, setDocuments] = useState<TireProofDocument[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [serialFilter, setSerialFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'verified' | 'uploading' | 'error'>(
    'all'
  );
  const [positionFilter, setPositionFilter] = useState('all');
  const [previewDoc, setPreviewDoc] = useState<TireProofDocument | null>(null);

  const trimmedJobCard = jobCardNumber.trim();
  const canUpload = Boolean(machineId) && trimmedJobCard.length >= 3;
  const hasActiveFilters =
    serialFilter.trim().length > 0 || statusFilter !== 'all' || positionFilter !== 'all';

  const loadDocuments = useCallback(async () => {
    if (!machineId) {
      setDocuments([]);
      return;
    }
    setIsLoading(true);
    try {
      const docs = await listTireProofDocuments({
        machineId,
        jobCardNumber: trimmedJobCard || undefined,
      });
      setDocuments(docs);
    } catch {
      // Listing failures are non-fatal; uploads stay available.
    } finally {
      setIsLoading(false);
    }
  }, [machineId, trimmedJobCard]);

  useEffect(() => {
    const handle = setTimeout(() => {
      void loadDocuments();
    }, 350);
    return () => clearTimeout(handle);
  }, [loadDocuments]);

  useEffect(() => {
    if (!previewDoc) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewDoc(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewDoc]);

  const updateItem = useCallback((id: string, patch: Partial<UploadItem>) => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }, []);

  const uploadOne = useCallback(
    (file: File, itemId: string) =>
      new Promise<void>((resolve) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', UPLOAD_URL);
        xhr.responseType = 'json';

        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            updateItem(itemId, {
              progress: Math.max(1, Math.round((event.loaded / event.total) * 100)),
            });
          }
        };

        const fail = (message: string) => {
          updateItem(itemId, { status: 'error', error: message });
          toast.error(`${file.name}: ${message}`);
          resolve();
        };

        xhr.onload = () => {
          const payload = xhr.response as {
            document?: TireProofDocument;
            error?: { message?: string };
          } | null;
          if (xhr.status >= 200 && xhr.status < 300 && payload?.document) {
            const document = payload.document;
            updateItem(itemId, { status: 'success', progress: 100, document });
            setDocuments((current) => [
              document,
              ...current.filter((entry) => entry.id !== document.id),
            ]);
            toast.success(`${file.name} uploaded`);
            resolve();
            return;
          }
          fail(payload?.error?.message ?? `Upload failed (HTTP ${xhr.status})`);
        };
        xhr.onerror = () => fail('Network error while uploading');
        xhr.onabort = () => fail('Upload cancelled');

        const body = new FormData();
        body.append('file', file);
        body.append('machineId', machineId);
        body.append('position', position);
        body.append('jobCardNumber', trimmedJobCard);
        body.append('actionDate', actionDate);
        xhr.send(body);
      }),
    [actionDate, machineId, position, trimmedJobCard, updateItem]
  );

  const handleFiles = useCallback(
    async (fileList: FileList | File[]) => {
      if (!canUpload) {
        toast.error('Select a machine and enter a Job Card No. to attach proof.');
        return;
      }
      for (const file of Array.from(fileList)) {
        const validationError = validateTireProofFile(file);
        if (validationError) {
          toast.error(`${file.name}: ${validationError}`);
          continue;
        }
        const itemId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        setItems((current) => [
          ...current,
          { id: itemId, name: file.name, size: file.size, status: 'uploading', progress: 0 },
        ]);
        await uploadOne(file, itemId);
      }
      void loadDocuments();
    },
    [canUpload, loadDocuments, uploadOne]
  );

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (canUpload && event.dataTransfer.files.length > 0) {
      void handleFiles(event.dataTransfer.files);
    }
  };

  const filteredDocuments = useMemo(() => {
    if (statusFilter === 'uploading' || statusFilter === 'error') return [];
    const query = serialFilter.trim().toLowerCase();
    return documents.filter((doc) => {
      if (positionFilter !== 'all' && doc.position !== positionFilter) return false;
      if (!query) return true;
      const haystack =
        `${doc.fileName} ${doc.jobCardNumber ?? ''} ${doc.machineName ?? ''} ${doc.id}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [documents, positionFilter, serialFilter, statusFilter]);

  const clearFilters = () => {
    setSerialFilter('');
    setStatusFilter('all');
    setPositionFilter('all');
  };

  return (
    <GoldenPanel
      showLogo
      variant="default"
      headingLevel="h3"
      title="Supporting Documents — PDF Proof"
      subtitle="Attach signed job cards, changeout sheets, or inspection certificates as permanent proof."
      collapsible
      data-testid="tire-proof-upload-panel"
    >
      <div className="space-y-4">
        <div
          data-testid="tire-proof-filter-bar"
          className="gold-steel-border gold-steel-border-slim flex flex-col gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-secondary)]/60 p-3 sm:flex-row sm:items-center"
        >
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Filter by Serial Number"
              placeholder="Filter by Serial Number, Job Card, or file..."
              value={serialFilter}
              onChange={(event) => setSerialFilter(event.target.value)}
              className={FILTER_INPUT_CLASS}
            />
          </div>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(event) =>
              setStatusFilter(event.target.value as 'all' | 'verified' | 'uploading' | 'error')
            }
            className={FILTER_SELECT_CLASS}
          >
            <option value="all">All statuses</option>
            <option value="verified">Verified PDF</option>
            <option value="uploading">Uploading</option>
            <option value="error">Error</option>
          </select>
          <select
            aria-label="Filter by position"
            value={positionFilter}
            onChange={(event) => setPositionFilter(event.target.value)}
            className={FILTER_SELECT_CLASS}
          >
            <option value="all">All positions</option>
            {TIRE_POSITIONS.map((pos) => (
              <option key={pos} value={pos}>
                {pos}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-testid="clear-proof-filters-btn"
            disabled={!hasActiveFilters}
            onClick={clearFilters}
            className="rounded-lg border border-[var(--border-default)] bg-white px-3 py-1.5 font-medium text-[var(--text-secondary)] text-xs transition-colors hover:border-[var(--accent-gold)] disabled:opacity-40"
          >
            Clear Filters
          </button>
        </div>

        <div
          role="button"
          tabIndex={canUpload ? 0 : -1}
          aria-disabled={!canUpload}
          aria-label="Upload PDF proof documents"
          data-testid="tire-proof-dropzone"
          onClick={() => {
            if (canUpload) inputRef.current?.click();
          }}
          onKeyDown={(event) => {
            if (canUpload && (event.key === 'Enter' || event.key === ' ')) {
              event.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(event) => {
            event.preventDefault();
            if (canUpload) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={cn(
            DROPZONE_BASE_CLASS,
            isDragging
              ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/10'
              : 'border-[var(--accent-gold)]/55 bg-white/70',
            !canUpload && 'cursor-not-allowed opacity-60'
          )}
        >
          <Upload className="h-6 w-6 text-accent-gold" aria-hidden="true" />
          <span className="font-semibold text-[var(--text-heading)] text-sm">
            Drag &amp; drop PDF proof here
          </span>
          <span className="text-[var(--text-muted)] text-xs">
            or click to browse · PDF only · {formatFileSize(TIRE_PROOF_MAX_BYTES)} max
          </span>
        </div>
        <input
          ref={inputRef}
          id="tire-proof-input"
          type="file"
          accept="application/pdf,.pdf"
          multiple
          className="sr-only"
          onChange={(event) => {
            if (event.target.files) void handleFiles(event.target.files);
            event.target.value = '';
          }}
        />
        {!canUpload && (
          <p className="text-[11px] text-amber-700" data-testid="tire-proof-hint">
            Select a machine and enter a Job Card No. above to enable proof uploads.
          </p>
        )}

        {items.length > 0 && (
          <ul className="space-y-2">
            {items.map((item) => (
              <li
                key={item.id}
                className="rounded-lg border border-[var(--border-default)] bg-white px-3 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    {item.status === 'success' ? (
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 text-emerald-600"
                        aria-hidden="true"
                      />
                    ) : item.status === 'error' ? (
                      <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                    ) : (
                      <FileText className="h-4 w-4 shrink-0 text-accent-gold" aria-hidden="true" />
                    )}
                    <span className="truncate font-medium text-[var(--text-heading)] text-xs">
                      {item.name}
                    </span>
                    <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                      {formatFileSize(item.size)}
                    </span>
                  </span>
                  <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                    {item.status === 'uploading'
                      ? `${item.progress}%`
                      : item.status === 'success'
                        ? 'Uploaded'
                        : 'Failed'}
                  </span>
                </div>
                {item.status === 'uploading' && (
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--bg-secondary)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent-gold)] transition-[width] duration-200"
                      style={{ width: `${item.progress}%` }}
                      data-testid="tire-proof-progress"
                    />
                  </div>
                )}
                {item.status === 'error' && item.error && (
                  <p className="mt-1 text-[11px] text-red-600">{item.error}</p>
                )}
              </li>
            ))}
          </ul>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--text-secondary)] text-xs uppercase tracking-wider">
              Proof &amp; Processing Logs
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">
              {isLoading
                ? 'Refreshing…'
                : `${filteredDocuments.length} of ${documents.length} shown`}
            </span>
          </div>
          {filteredDocuments.length === 0 ? (
            <p className="rounded-lg border border-[var(--border-default)] border-dashed px-3 py-4 text-center text-[var(--text-muted)] text-xs">
              {documents.length === 0
                ? 'No proof documents are linked to this report yet.'
                : 'No proof logs match the active filter criteria.'}
            </p>
          ) : (
            <ul className="space-y-2" data-testid="tire-proof-documents">
              {filteredDocuments.map((document) => (
                <li
                  key={document.id}
                  className="rounded-lg border border-[var(--border-default)] bg-white px-3 py-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <FileText className="h-4 w-4 shrink-0 text-accent-gold" aria-hidden="true" />
                      <span className="truncate font-medium text-[var(--text-heading)] text-xs">
                        {document.fileName}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-semibold text-[10px] text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Verified PDF
                      </span>
                    </span>
                    <button
                      type="button"
                      data-testid="preview-proof-btn"
                      onClick={() => setPreviewDoc(document)}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/10 px-2.5 py-1 font-semibold text-[11px] text-[var(--text-heading)] transition-colors hover:bg-[var(--accent-gold)]/20"
                    >
                      <Eye className="h-3 w-3" aria-hidden="true" />
                      Preview PDF &amp; Log
                    </button>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                    <span className="font-mono">
                      {document.uploadedAt
                        ? document.uploadedAt.slice(0, 16).replace('T', ' ')
                        : (document.actionDate ?? '—')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Job {document.jobCardNumber ?? '—'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{document.position ?? '—'}</span>
                    {document.machineName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{document.machineName}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{formatFileSize(document.fileSize)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {previewDoc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewDoc.fileName}`}
          data-testid="tire-proof-preview-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
        >
          <div className="gold-steel-border gold-steel-border-slim w-full max-w-3xl overflow-hidden rounded-2xl border border-[var(--border-default)] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-[var(--border-default)] border-b px-4 py-3">
              <div className="min-w-0">
                <h4 className="truncate font-bold text-[var(--text-heading)] text-sm">
                  {previewDoc.fileName}
                </h4>
                <p className="text-[11px] text-[var(--text-muted)]">
                  PDF Proof &amp; Audit Log Details
                </p>
              </div>
              <button
                type="button"
                aria-label="Close preview"
                onClick={() => setPreviewDoc(null)}
                className="rounded-lg border border-[var(--border-default)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-3 p-4">
              <dl className="grid grid-cols-2 gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-secondary)]/50 p-3 text-xs sm:grid-cols-3">
                <div>
                  <dt className="text-[10px] text-[var(--text-muted)] uppercase">Status</dt>
                  <dd className="font-semibold text-emerald-700">Verified PDF Stored</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-[var(--text-muted)] uppercase">Timestamp</dt>
                  <dd className="font-mono text-[var(--text-heading)]">
                    {previewDoc.uploadedAt ?? previewDoc.actionDate ?? '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-[var(--text-muted)] uppercase">Job Card</dt>
                  <dd className="font-mono text-[var(--text-heading)]">
                    {previewDoc.jobCardNumber ?? '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] text-[var(--text-muted)] uppercase">Machine</dt>
                  <dd className="text-[var(--text-heading)]">{previewDoc.machineName ?? '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-[var(--text-muted)] uppercase">Position</dt>
                  <dd className="text-[var(--text-heading)]">{previewDoc.position ?? '—'}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-[var(--text-muted)] uppercase">Size</dt>
                  <dd className="font-mono text-[var(--text-heading)]">
                    {formatFileSize(previewDoc.fileSize)}
                  </dd>
                </div>
              </dl>
              {previewDoc.signedUrl ? (
                <div className="space-y-2">
                  <iframe
                    src={previewDoc.signedUrl}
                    title={previewDoc.fileName}
                    className="h-72 w-full rounded-lg border border-[var(--border-default)] bg-[var(--bg-secondary)]"
                  />
                  <a
                    href={previewDoc.signedUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-accent-gold text-xs hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /> Open PDF in new tab
                  </a>
                </div>
              ) : (
                <p className="rounded-lg border border-[var(--border-default)] border-dashed p-6 text-center text-[var(--text-muted)] text-xs">
                  Signed PDF preview URL is not available for this record.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </GoldenPanel>
  );
}
