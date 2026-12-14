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

import type {
  AuditCondition,
  AuditEquipmentAsset,
  AuditImageAttachment,
  EquipmentAuditLogEntry,
} from './actions';

export type ToolsAuditStatus = AuditCondition | 'pending';
export type ToolsSortField = 'assetCode' | 'status' | 'assignedAuditor' | 'dueDate';
export type SortDirection = 'asc' | 'desc';

export interface ToolsAuditRow {
  readonly id: string;
  readonly recordId?: string;
  readonly assetCode: string;
  readonly assetName: string;
  readonly serialNumber: string;
  readonly location: string;
  readonly auditCriteria: string;
  readonly status: ToolsAuditStatus;
  readonly calibrationValid: boolean;
  readonly assignedAuditor: string;
  readonly dueDate: string;
  readonly dateAudited: string;
  readonly notes: string;
  readonly images: readonly AuditImageAttachment[];
}

export interface ToolsAuditFormValues {
  readonly recordId?: string;
  readonly assetCode: string;
  readonly assetName: string;
  readonly serialNumber: string;
  readonly location: string;
  readonly auditCriteria: string;
  readonly condition: AuditCondition | '';
  readonly dateAudited: string;
  readonly dueDate: string;
  readonly assignedAuditor: string;
  readonly calibrationValid: boolean;
  readonly notes: string;
  readonly images: readonly AuditImageAttachment[];
}

export interface ToolsFieldErrors {
  assetCode?: string;
  assetName?: string;
  location?: string;
  auditCriteria?: string;
  condition?: string;
  dateAudited?: string;
  dueDate?: string;
}

export const AUDIT_CRITERIA_OPTIONS = [
  'Calibration & Safety Tag',
  'Hydraulic & Pressure Integrity',
  'Electrical Insulation & Guarding',
  'Structural & Torque Verification',
  'Pre-Shift Visual & Lockout',
] as const;

export const TOOLS_STATUS_BADGE_CLASS: Record<ToolsAuditStatus, string> = {
  pass: 'border-accent-green/30 bg-accent-green/10 text-accent-green',
  attention: 'border-accent-gold/35 bg-accent-gold/10 text-accent-gold',
  damaged: 'border-accent-gold/40 bg-accent-gold/15 text-accent-gold',
  fail: 'border-accent-red/30 bg-accent-red/10 text-accent-red',
  pending: 'border-black/15 bg-black/5 text-[var(--text-secondary)]',
};

const ALPHANUMERIC_CODE_REGEX = /^[A-Za-z0-9][A-Za-z0-9-]{2,63}$/;
const DATE_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function mapHistoryToRow(entry: EquipmentAuditLogEntry): ToolsAuditRow {
  return {
    id: entry.recordId ?? entry.id,
    recordId: entry.recordId ?? entry.id,
    assetCode: entry.assetCode,
    assetName: entry.assetName,
    serialNumber: entry.serialNumber ?? '',
    location: entry.location,
    auditCriteria: entry.auditCriteria ?? AUDIT_CRITERIA_OPTIONS[0],
    status: entry.condition,
    calibrationValid: entry.calibrationValid,
    assignedAuditor: entry.assignedAuditor ?? entry.auditedBy,
    dueDate: entry.dueDate ?? '',
    dateAudited: entry.dateAudited ?? entry.auditedAt.slice(0, 10),
    notes: entry.notes,
    images: entry.images ?? [],
  };
}

function mapAssetToRow(asset: AuditEquipmentAsset): ToolsAuditRow {
  return {
    id: asset.id,
    assetCode: asset.assetCode,
    assetName: asset.assetType,
    serialNumber: asset.serialNumber ?? '',
    location: asset.location ?? 'Unassigned',
    auditCriteria: AUDIT_CRITERIA_OPTIONS[0],
    status: 'pending',
    calibrationValid: true,
    assignedAuditor: 'Unassigned',
    dueDate: asset.calibrationExpiry ?? '',
    dateAudited: '',
    notes: '',
    images: [],
  };
}

export function mergeToolsAuditRows(
  assets: readonly AuditEquipmentAsset[],
  auditHistory: readonly EquipmentAuditLogEntry[]
): ToolsAuditRow[] {
  const latestByCode = new Map<string, EquipmentAuditLogEntry>();
  for (const entry of auditHistory) {
    if (!latestByCode.has(entry.assetCode)) {
      latestByCode.set(entry.assetCode, entry);
    }
  }

  const rows: ToolsAuditRow[] = [];
  const seenCodes = new Set<string>();

  for (const asset of assets) {
    seenCodes.add(asset.assetCode);
    const audited = latestByCode.get(asset.assetCode);
    rows.push(audited ? mapHistoryToRow(audited) : mapAssetToRow(asset));
  }

  for (const entry of auditHistory) {
    if (!seenCodes.has(entry.assetCode)) {
      seenCodes.add(entry.assetCode);
      rows.push(mapHistoryToRow(entry));
    }
  }

  return rows;
}

function matchesToolsSearch(row: ToolsAuditRow, query: string): boolean {
  const fields = [
    row.assetCode,
    row.assetName,
    row.serialNumber,
    row.location,
    row.assignedAuditor,
    row.auditCriteria,
  ];
  return fields.some((field) => field.toLowerCase().includes(query));
}

export function filterToolsRows(
  rows: readonly ToolsAuditRow[],
  searchQuery: string,
  statusFilter: 'all' | ToolsAuditStatus
): ToolsAuditRow[] {
  const q = searchQuery.trim().toLowerCase();
  return rows.filter((row) => {
    if (statusFilter !== 'all' && row.status !== statusFilter) return false;
    return q ? matchesToolsSearch(row, q) : true;
  });
}

export function sortToolsRows(
  rows: readonly ToolsAuditRow[],
  sortField: ToolsSortField,
  sortDir: SortDirection
): ToolsAuditRow[] {
  const factor = sortDir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const valA = (a[sortField] || '').toLowerCase();
    const valB = (b[sortField] || '').toLowerCase();
    return valA.localeCompare(valB) * factor;
  });
}

export function paginateRows<T>(rows: readonly T[], page: number, pageSize: number): T[] {
  const start = (page - 1) * pageSize;
  return rows.slice(start, start + pageSize);
}

function validateAssetCode(code: string): string | undefined {
  const trimmed = code.trim();
  if (!trimmed) return 'Tool code is required.';
  if (!ALPHANUMERIC_CODE_REGEX.test(trimmed)) {
    return 'Tool code must be 3–64 alphanumeric characters (hyphens allowed).';
  }
  return undefined;
}

function validateDates(
  dateAudited: string,
  dueDate: string
): Pick<ToolsFieldErrors, 'dateAudited' | 'dueDate'> {
  const dateErrors: Pick<ToolsFieldErrors, 'dateAudited' | 'dueDate'> = {};
  if (!dateAudited || !DATE_ISO_REGEX.test(dateAudited)) {
    dateErrors.dateAudited = 'Date audited is required (YYYY-MM-DD).';
  }
  if (dueDate && !DATE_ISO_REGEX.test(dueDate)) {
    dateErrors.dueDate = 'Due date must be YYYY-MM-DD.';
  }
  return dateErrors;
}

export function validateToolsAuditForm(values: ToolsAuditFormValues): ToolsFieldErrors {
  const errors: ToolsFieldErrors = {
    ...validateDates(values.dateAudited, values.dueDate),
  };
  const codeError = validateAssetCode(values.assetCode);
  if (codeError) errors.assetCode = codeError;
  if (!values.assetName.trim()) errors.assetName = 'Tool name is required.';
  if (!values.location.trim()) errors.location = 'Location/Site is required.';
  if (!values.auditCriteria.trim()) errors.auditCriteria = 'Audit criteria is required.';
  if (!values.condition) errors.condition = 'Inspection result is required.';
  return errors;
}

export function buildToolsCsv(rows: readonly ToolsAuditRow[]): string {
  const headers = [
    'Tool Code',
    'Tool Name',
    'Serial Number',
    'Location',
    'Audit Criteria',
    'Status',
    'Calibration Valid',
    'Assigned Auditor',
    'Due Date',
    'Date Audited',
    'Notes',
  ];
  const lines = rows.map((row) =>
    [
      row.assetCode,
      row.assetName,
      row.serialNumber,
      row.location,
      row.auditCriteria,
      row.status,
      row.calibrationValid ? 'Yes' : 'No',
      row.assignedAuditor,
      row.dueDate,
      row.dateAudited,
      row.notes.replace(/"/g, '""'),
    ]
      .map((cell) => `"${cell}"`)
      .join(',')
  );
  return [headers.join(','), ...lines].join('\n');
}
