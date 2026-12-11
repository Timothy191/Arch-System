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

'use server';
/* cspell:ignore imei velily */

import { getAuthenticatedEmployee } from '@repo/supabase';
import { createReadReplicaClient } from '@repo/supabase/read-replica';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { z } from 'zod';
import { checkRateLimit } from '@/lib/api/rate-limit-middleware';
import { tagDepartment, updateTag } from '@/lib/server-cache';

export type AuditCategory = 'scanner' | 'tools';
export type AuditCondition = 'pass' | 'attention' | 'damaged' | 'fail';

export interface AuditImageAttachment {
  readonly storagePath: string;
  readonly url: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly sizeBytes: number;
}

export interface AuditEquipmentAsset {
  readonly id: string;
  readonly assetCode: string;
  readonly assetType: string;
  readonly serialNumber: string | null;
  readonly manufacturer: string | null;
  readonly model: string | null;
  readonly status: string;
  readonly calibrationExpiry: string | null;
  readonly location: string | null;
  readonly lastSeenAt: string | null;
  readonly grantedCount?: number;
  readonly deniedCount?: number;
}

export interface EquipmentAuditLogEntry {
  readonly id: string;
  readonly recordId?: string;
  readonly category: AuditCategory;
  readonly assetCode: string;
  readonly assetName: string;
  readonly serialNumber?: string;
  readonly imei1?: string;
  readonly imei2?: string;
  readonly dateAudited?: string;
  readonly auditCriteria?: string;
  readonly assignedAuditor?: string;
  readonly dueDate?: string;
  readonly condition: AuditCondition;
  readonly location: string;
  readonly calibrationValid: boolean;
  readonly notes: string;
  readonly images?: readonly AuditImageAttachment[];
  readonly auditedBy: string;
  readonly auditedAt: string;
}

export interface ScannerInventoryEntry {
  readonly id: string;
  readonly equipCode: string;
  readonly group: 'velily-security' | 'diesel-cards';
  readonly rowNo: number;
  readonly ipAddress: string;
  readonly wifiMacAddress: string;
  readonly serialNumber: string;
  readonly location: string;
  readonly status: string;
  readonly additionalNumber: string;
}

export interface AuditEquipmentSnapshot {
  readonly category: AuditCategory;
  readonly syncedAt: string;
  readonly siteOptions: readonly string[];
  readonly scannerInventory: readonly ScannerInventoryEntry[];
  readonly assets: readonly AuditEquipmentAsset[];
  readonly auditHistory: readonly EquipmentAuditLogEntry[];
  readonly summary: {
    readonly totalAssets: number;
    readonly passedAudits: number;
    readonly attentionAudits: number;
    readonly failedAudits: number;
  };
}

const AUDIT_TABLE_BY_CATEGORY: Record<AuditCategory, string> = {
  scanner: 'audit_equipment_scanner',
  tools: 'audit_equipment_tools',
};

const DEFAULT_SITE_OPTIONS = [
  'Main Security Gate',
  'Control Room',
  'Workshop Bay 1',
  'Weighbridge Gate',
] as const;

const AUTHORIZED_AUDIT_ROLES = new Set(['admin', 'manager', 'supervisor', 'access_control']);

const ALPHANUMERIC_SERIAL_REGEX = /^[A-Za-z0-9][A-Za-z0-9-]{2,63}$/;
const ALPHANUMERIC_IMEI_REGEX = /^[A-Za-z0-9]{8,20}$/;
const DATE_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const auditImageAttachmentSchema = z.object({
  storagePath: z.string().trim().min(1),
  url: z.string().trim(),
  fileName: z.string().trim().min(1).max(160),
  mimeType: z.string().trim().min(1).max(64),
  sizeBytes: z.number().int().positive(),
});

const scannerAuditInputSchema = z.object({
  category: z.literal('scanner'),
  serialNumber: z
    .string()
    .trim()
    .regex(
      ALPHANUMERIC_SERIAL_REGEX,
      'S/N number must be 3–64 alphanumeric characters (hyphens allowed).'
    ),
  imei1: z
    .string()
    .trim()
    .regex(ALPHANUMERIC_IMEI_REGEX, 'IMEI1 must be 8–20 alphanumeric characters.'),
  imei2: z
    .string()
    .trim()
    .regex(ALPHANUMERIC_IMEI_REGEX, 'IMEI2 must be 8–20 alphanumeric characters.'),
  dateAudited: z
    .string()
    .trim()
    .regex(DATE_ISO_REGEX, 'Date audited must be a valid YYYY-MM-DD date.'),
  condition: z.enum(['pass', 'attention', 'damaged', 'fail']),
  location: z.string().trim().min(1, 'Location/Site is required.').max(120),
  images: z
    .array(auditImageAttachmentSchema)
    .min(1, 'At least one scanner image is required.')
    .max(10),
  notes: z.string().trim().max(500).default(''),
});

const toolsAuditInputSchema = z.object({
  category: z.literal('tools'),
  recordId: z.string().uuid().optional(),
  assetCode: z
    .string()
    .trim()
    .regex(
      ALPHANUMERIC_SERIAL_REGEX,
      'Tool code must be 3–64 alphanumeric characters (hyphens allowed).'
    ),
  assetName: z.string().trim().min(1, 'Tool name is required.').max(120),
  serialNumber: z.string().trim().max(64).optional().default(''),
  auditCriteria: z.string().trim().min(1, 'Audit criteria is required.').max(160),
  condition: z.enum(['pass', 'attention', 'damaged', 'fail']),
  location: z.string().trim().min(1, 'Location/Site is required.').max(120),
  dateAudited: z
    .string()
    .trim()
    .regex(DATE_ISO_REGEX, 'Date audited must be YYYY-MM-DD.')
    .optional(),
  dueDate: z
    .string()
    .trim()
    .refine((v) => v === '' || DATE_ISO_REGEX.test(v), 'Due date must be YYYY-MM-DD.')
    .optional()
    .default(''),
  assignedAuditor: z.string().trim().max(120).optional().default(''),
  calibrationValid: z.boolean(),
  notes: z.string().trim().max(500).default(''),
  images: z.array(auditImageAttachmentSchema).max(10).optional().default([]),
});

const recordEquipmentAuditSchema = z.discriminatedUnion('category', [
  scannerAuditInputSchema,
  toolsAuditInputSchema,
]);

export type RecordEquipmentAuditInput = z.infer<typeof recordEquipmentAuditSchema>;

interface EquipmentRow {
  id: string;
  equip_code: string;
  equipment_type: string;
  serial_number: string | null;
  manufacturer: string | null;
  model: string | null;
  status: string;
  calibration_expiry: string | null;
}

interface AccessLogDeviceRow {
  device_id: string | null;
  gate_location: string | null;
  operator: string | null;
  is_access_granted: boolean | null;
  scanned_at: string | null;
}

interface SiteRow {
  name: string | null;
  site_code: string | null;
}

interface AuditLogRow {
  id: string;
  record_id: string | null;
  new_data: Record<string, unknown> | null;
  created_at: string | null;
}

function isScannerType(equipmentType: string): boolean {
  const normalized = equipmentType.toLowerCase();
  return (
    normalized.includes('scan') ||
    normalized.includes('c66') ||
    normalized.includes('rfid') ||
    normalized.includes('reader') ||
    normalized.includes('handheld')
  );
}

function parseAuditCondition(raw: unknown): AuditCondition {
  const val = String(raw ?? 'pass');
  if (val === 'fail' || val === 'attention' || val === 'damaged') {
    return val;
  }
  return 'pass';
}

function parseAuditImages(raw: unknown): AuditImageAttachment[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is AuditImageAttachment => {
    if (!item || typeof item !== 'object') return false;
    const candidate = item as Record<string, unknown>;
    return typeof candidate.storagePath === 'string' && typeof candidate.fileName === 'string';
  });
}

function parseOptionalString(val: unknown): string | undefined {
  return typeof val === 'string' && val.trim().length > 0 ? val : undefined;
}

function parseAuditLogRow(
  row: AuditLogRow,
  fallbackCategory: AuditCategory
): EquipmentAuditLogEntry {
  const data = row.new_data ?? {};
  const rawCategory = String(data.category ?? fallbackCategory);
  const category: AuditCategory = rawCategory === 'tools' ? 'tools' : 'scanner';
  const serialNumber = parseOptionalString(data.serialNumber);
  const images = parseAuditImages(data.images);

  return {
    id: row.id,
    recordId: row.record_id ?? undefined,
    category,
    assetCode: String(data.assetCode ?? serialNumber ?? row.record_id ?? 'UNSPECIFIED'),
    assetName: String(
      data.assetName ?? (category === 'scanner' ? 'C66 Handheld Scanner' : 'Equipment Asset')
    ),
    serialNumber,
    imei1: parseOptionalString(data.imei1),
    imei2: parseOptionalString(data.imei2),
    dateAudited: parseOptionalString(data.dateAudited),
    auditCriteria: parseOptionalString(data.auditCriteria),
    assignedAuditor: parseOptionalString(data.assignedAuditor),
    dueDate: parseOptionalString(data.dueDate),
    condition: parseAuditCondition(data.condition),
    location: String(data.location ?? 'Site Gate'),
    calibrationValid: Boolean(data.calibrationValid ?? true),
    notes: String(data.notes ?? ''),
    images: images.length > 0 ? images : undefined,
    auditedBy: String(data.auditedBy ?? 'Portal Operator'),
    auditedAt: String(data.auditedAt ?? row.created_at ?? new Date().toISOString()),
  };
}

function deduplicateAuditHistory(
  entries: readonly EquipmentAuditLogEntry[]
): EquipmentAuditLogEntry[] {
  const seen = new Set<string>();
  const result: EquipmentAuditLogEntry[] = [];
  for (const entry of entries) {
    const key = entry.recordId ?? entry.id;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(entry);
  }
  return result;
}

function buildEquipmentAssets(
  rows: readonly EquipmentRow[],
  category: AuditCategory
): AuditEquipmentAsset[] {
  const filtered =
    category === 'scanner'
      ? rows.filter((row) => isScannerType(row.equipment_type))
      : rows.filter((row) => !isScannerType(row.equipment_type));

  return filtered.map((row) => ({
    id: row.id,
    assetCode: row.equip_code,
    assetType: row.equipment_type,
    serialNumber: row.serial_number,
    manufacturer: row.manufacturer,
    model: row.model,
    status: row.status,
    calibrationExpiry: row.calibration_expiry,
    location: null,
    lastSeenAt: null,
  }));
}

function buildScannerDeviceAssets(rows: readonly AccessLogDeviceRow[]): AuditEquipmentAsset[] {
  const deviceMap = new Map<
    string,
    {
      location: string | null;
      lastSeenAt: string | null;
      grantedCount: number;
      deniedCount: number;
    }
  >();

  for (const row of rows) {
    const deviceId = row.device_id?.trim();
    if (!deviceId) continue;
    const existing = deviceMap.get(deviceId) ?? {
      location: row.gate_location ?? null,
      lastSeenAt: row.scanned_at ?? null,
      grantedCount: 0,
      deniedCount: 0,
    };
    if (row.is_access_granted) existing.grantedCount += 1;
    else existing.deniedCount += 1;
    deviceMap.set(deviceId, existing);
  }

  return Array.from(deviceMap.entries()).map(([deviceId, stats]) => ({
    id: `scanner-${deviceId}`,
    assetCode: deviceId,
    assetType: 'C66 Handheld Scanner',
    serialNumber: deviceId,
    manufacturer: 'Chainway',
    model: 'C66',
    status: stats.deniedCount > stats.grantedCount ? 'Attention' : 'Active',
    calibrationExpiry: null,
    location: stats.location,
    lastSeenAt: stats.lastSeenAt,
    grantedCount: stats.grantedCount,
    deniedCount: stats.deniedCount,
  }));
}

function unwrapSettledRows<T>(
  settled: PromiseSettledResult<{ data: unknown; error: unknown }>
): T[] {
  if (settled.status !== 'fulfilled' || settled.value.error) return [];
  return (settled.value.data ?? []) as T[];
}

function parseScannerRegistryRows(rows: readonly AuditLogRow[]): ScannerInventoryEntry[] {
  const seen = new Set<string>();
  const parsed: ScannerInventoryEntry[] = [];
  for (const row of rows) {
    const d = row.new_data ?? {};
    const equipCode = String(d.equipCode ?? '');
    if (!equipCode || seen.has(equipCode)) continue;
    seen.add(equipCode);
    parsed.push({
      id: row.id,
      equipCode,
      group: d.group === 'diesel-cards' ? 'diesel-cards' : 'velily-security',
      rowNo: Number(d.rowNo ?? 0),
      ipAddress: String(d.ipAddress ?? 'Not specified'),
      wifiMacAddress: String(d.wifiMacAddress ?? 'Not specified'),
      serialNumber: String(d.serialNumber ?? equipCode),
      location: String(d.location ?? 'Not specified'),
      status: String(d.status ?? 'Not specified'),
      additionalNumber: String(d.additionalNumber ?? '—'),
    });
  }
  return parsed.sort((a, b) =>
    a.group === b.group ? a.rowNo - b.rowNo : a.group.localeCompare(b.group)
  );
}

async function queryAuditEquipmentTables(
  db: Awaited<ReturnType<typeof createReadReplicaClient>>,
  category: AuditCategory,
  auditTable: string
) {
  return Promise.allSettled([
    db
      .from('equipment')
      .select(
        'id, equip_code, equipment_type, serial_number, manufacturer, model, status, calibration_expiry'
      )
      .order('equip_code', { ascending: true })
      .limit(100),
    category === 'scanner'
      ? db
          .from('access_logs')
          .select('device_id, gate_location, operator, is_access_granted, scanned_at')
          .order('scanned_at', { ascending: false })
          .limit(100)
      : Promise.resolve({ data: [] as AccessLogDeviceRow[], error: null }),
    db
      .from('audit_logs')
      .select('id, record_id, new_data, created_at')
      .eq('table_name', auditTable)
      .order('created_at', { ascending: false })
      .limit(50),
    db.from('sites').select('name, site_code').order('name', { ascending: true }).limit(50),
    category === 'scanner'
      ? db
          .from('audit_logs')
          .select('id, record_id, new_data, created_at')
          .eq('table_name', 'audit_equipment_scanner_registry')
          .limit(100)
      : Promise.resolve({ data: [] as AuditLogRow[], error: null }),
  ]);
}

export async function getAuditEquipmentSnapshot(
  category: AuditCategory
): Promise<AuditEquipmentSnapshot> {
  const syncedAt = new Date().toISOString();
  const auditTable = AUDIT_TABLE_BY_CATEGORY[category];
  let assets: AuditEquipmentAsset[] = [];
  let scannerInventory: ScannerInventoryEntry[] = [];
  let auditHistory: EquipmentAuditLogEntry[] = [];
  const siteOptionsSet = new Set<string>(DEFAULT_SITE_OPTIONS);

  try {
    const db = await createReadReplicaClient([]);
    const [equipmentSettled, accessLogsSettled, auditLogsSettled, sitesSettled, registrySettled] =
      await queryAuditEquipmentTables(db, category, auditTable);

    for (const site of unwrapSettledRows<SiteRow>(sitesSettled)) {
      const label = site.name?.trim();
      if (label) siteOptionsSet.add(label);
    }

    const equipmentAssets = buildEquipmentAssets(
      unwrapSettledRows<EquipmentRow>(equipmentSettled),
      category
    );
    assets =
      category === 'scanner'
        ? [
            ...buildScannerDeviceAssets(unwrapSettledRows<AccessLogDeviceRow>(accessLogsSettled)),
            ...equipmentAssets,
          ]
        : equipmentAssets;

    scannerInventory =
      category === 'scanner'
        ? parseScannerRegistryRows(unwrapSettledRows<AuditLogRow>(registrySettled))
        : [];

    auditHistory = deduplicateAuditHistory(
      unwrapSettledRows<AuditLogRow>(auditLogsSettled).map((row) => parseAuditLogRow(row, category))
    );
  } catch {
    // Degrade gracefully when database is unreachable during static/offline checks
  }

  return {
    category,
    syncedAt,
    siteOptions: Array.from(siteOptionsSet),
    scannerInventory,
    assets,
    auditHistory,
    summary: {
      totalAssets: scannerInventory.length > 0 ? scannerInventory.length : assets.length,
      passedAudits: auditHistory.filter((entry) => entry.condition === 'pass').length,
      attentionAudits: auditHistory.filter(
        (entry) => entry.condition === 'attention' || entry.condition === 'damaged'
      ).length,
      failedAudits: auditHistory.filter((entry) => entry.condition === 'fail').length,
    },
  };
}

export async function recordEquipmentAudit(
  input: RecordEquipmentAuditInput
): Promise<{ ok: true; record: EquipmentAuditLogEntry } | { ok: false; error: string }> {
  const supabase = await createServerSupabaseClient();
  const principal = await getAuthenticatedEmployee(supabase);
  if (!principal?.user?.id) {
    return { ok: false, error: 'Authentication required to record an equipment audit.' };
  }

  const user = principal.user;
  const employee = principal.employee;

  const role = String(employee?.role ?? '').toLowerCase();
  if (!AUTHORIZED_AUDIT_ROLES.has(role)) {
    return { ok: false, error: 'Insufficient permissions to submit equipment audit records.' };
  }

  const parsed = recordEquipmentAuditSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? 'Invalid audit payload.',
    };
  }

  const rateResult = await checkRateLimit(
    user.id,
    {
      maxRequests: 30,
      windowMs: 60_000,
    },
    '/audit-equipment'
  );
  if (!rateResult.allowed) {
    return {
      ok: false,
      error: 'Rate limit exceeded. Please wait before submitting another audit.',
    };
  }

  const payload = parsed.data;
  const auditedAt = new Date().toISOString();
  const auditedBy = user.email || 'Authenticated Operator';
  const isToolsUpdate = payload.category === 'tools' && Boolean(payload.recordId);
  const recordId =
    payload.category === 'tools' && payload.recordId ? payload.recordId : crypto.randomUUID();
  const action = isToolsUpdate ? 'update' : 'insert';
  const tableName = AUDIT_TABLE_BY_CATEGORY[payload.category];

  const newData =
    payload.category === 'scanner'
      ? {
          ...payload,
          assetCode: payload.serialNumber,
          assetName: 'C66 Handheld Scanner',
          calibrationValid: payload.condition === 'pass',
          auditedBy,
          auditedAt,
        }
      : {
          ...payload,
          assignedAuditor: payload.assignedAuditor.trim() || auditedBy,
          auditedBy,
          auditedAt,
        };

  const { data: inserted, error: insertError } = await supabase
    .from('audit_logs')
    .insert({
      table_name: tableName,
      action,
      record_id: recordId,
      user_id: user.id,
      new_data: newData,
    })
    .select('id, record_id, new_data, created_at')
    .single();

  if (insertError || !inserted) {
    return {
      ok: false,
      error: insertError?.message ?? 'Failed to persist equipment audit record.',
    };
  }

  await updateTag(tagDepartment('audit-equipment', 'scanner-audit'));
  await updateTag(tagDepartment('audit-equipment', 'tools-audit'));

  return {
    ok: true,
    record: parseAuditLogRow(inserted as AuditLogRow, payload.category),
  };
}
