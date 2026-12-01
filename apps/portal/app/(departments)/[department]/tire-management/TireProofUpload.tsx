'use client';

import { GoldenPanel } from '@repo/ui/GoldenPanel';
import { cn } from '@repo/ui/lib/utils';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileText,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { type DragEvent, useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { listTireProofDocuments } from './actions';
import {
  formatFileSize,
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

export function TireProofUpload({
  machineId,
  machineName,
  position,
  jobCardNumber,
  actionDate,
}: TireProofUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [items, setItems] = useState<UploadItem[]>([]);
  const [documents, setDocuments] = useState<TireProofDocument[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const trimmedJobCard = jobCardNumber.trim();
  const canUpload = Boolean(machineId) && trimmedJobCard.length >= 3;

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
        <p className="flex items-start gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-secondary)]/60 px-3 py-2 text-[var(--text-secondary)] text-xs">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent-gold" aria-hidden="true" />
          <span>
            PDF only · {formatFileSize(TIRE_PROOF_MAX_BYTES)} max · stored privately and linked to
            the report via Job Card No.
            {machineName ? ` · ${machineName}` : ''}
            {position ? ` · ${position}` : ''}
          </span>
        </p>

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
            'flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors',
            isDragging
              ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/10'
              : 'border-[var(--border-default)] bg-white/60',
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
                {item.document?.signedUrl && (
                  <a
                    href={item.document.signedUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-[11px] text-accent-gold hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" aria-hidden="true" /> Open proof
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-[var(--text-secondary)] text-xs uppercase tracking-wider">
              Linked proof documents
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">
              {isLoading ? 'Refreshing…' : `${documents.length} on file`}
            </span>
          </div>
          {documents.length === 0 ? (
            <p className="rounded-lg border border-[var(--border-default)] border-dashed px-3 py-4 text-center text-[var(--text-muted)] text-xs">
              No proof documents are linked to this report yet.
            </p>
          ) : (
            <ul className="space-y-2" data-testid="tire-proof-documents">
              {documents.map((document) => (
                <li
                  key={document.id}
                  className="rounded-lg border border-[var(--border-default)] bg-white px-3 py-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <FileText className="h-4 w-4 shrink-0 text-accent-gold" aria-hidden="true" />
                      <span className="truncate font-medium text-[var(--text-heading)] text-xs">
                        {document.fileName}
                      </span>
                    </span>
                    <span className="shrink-0 text-[11px] text-[var(--text-muted)]">
                      {formatFileSize(document.fileSize)}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                    <span>Job {document.jobCardNumber ?? '—'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{document.actionDate ?? '—'}</span>
                    {document.machineName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{document.machineName}</span>
                      </>
                    )}
                    {document.signedUrl && (
                      <a
                        href={document.signedUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-accent-gold hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" aria-hidden="true" /> Preview PDF
                      </a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </GoldenPanel>
  );
}
