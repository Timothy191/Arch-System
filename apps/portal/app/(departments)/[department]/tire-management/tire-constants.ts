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

/* cspell:ignore Aeolus Boto Dynamax Maxam Pirelli Sailun Trelleborg Tyre Waterbowser Windstone */
import { z } from 'zod';

export const TIRE_POSITIONS = [
  'Front Left',
  'Front Right',
  'Rear Inner Left',
  'Rear Outer Left',
  'Rear Inner Right',
  'Rear Outer Right',
] as const;

export const ALL_TIRE_POSITIONS = [
  ...TIRE_POSITIONS,
  'Middle Left',
  'Middle Right',
  'Middle Inner',
] as const;

export const LOADER_TIRE_POSITIONS = [
  'Front Left',
  'Front Right',
  'Rear Outer Left',
  'Rear Outer Right',
] as const;

export const COMPACTOR_TIRE_POSITIONS = ['Rear Outer Left', 'Rear Outer Right'] as const;

export const TIRE_ACTIVITY_MODES = ['replace', 'remove', 'install', 'inspect'] as const;
export const TIRE_CONDITION_STATUSES = ['good', 'warning', 'critical'] as const;
export const TIRE_REMOVED_OUTCOMES = ['inventory', 'scrapped'] as const;
export const TIRE_REPAIR_STATUS_OPTIONS = ['scrap', 'repaired', 'in_stock'] as const;
export type TireRepairStatusOption = (typeof TIRE_REPAIR_STATUS_OPTIONS)[number];
export const TIRE_ACTIVITY_REASON_PRESETS = [
  'Sidewall Cut',
  'Tread Worn',
  'Punctured / Blowout',
  'Scheduled Rotation',
  'New Mount / Book-In',
  'Routine Inspection',
] as const;

export const TIRE_MAKES = [
  'Michelin',
  'Bridgestone',
  'Goodyear',
  'Continental',
  'Pirelli',
  'Yokohama',
  'Trelleborg',
  'BKT',
  'Maxam',
  'Triangle',
  'Double Coin',
  'Sailun',
  'Boto',
  'Magna',
  'Aeolus',
  'Firestone',
  'Dynamax',
  'Windstone',
  'Other',
] as const;

const WHEELED_TYPE_TOKENS = [
  'dump truck',
  'dumper',
  'dump_truck',
  'adt',
  'rdt',
  'grader',
  'loader',
  'water',
  'fuel',
  'bowser',
  'light vehicle',
  'compactor',
  'roller',
] as const;

const TRACKED_TYPE_TOKENS = [
  'dozer',
  'excavator',
  'drill',
  'crusher',
  'screen',
  'conveyor',
  'pump',
  'generator',
  'rig',
] as const;

export type VehicleLayoutKey =
  | 'ADT'
  | 'RDT'
  | 'Grader'
  | 'FuelBowser'
  | 'Waterbowser'
  | 'Loader'
  | 'Compactor';

export function getPositionsForLayout(layout: VehicleLayoutKey): readonly string[] {
  if (layout === 'Loader') return LOADER_TIRE_POSITIONS;
  if (layout === 'Compactor') return COMPACTOR_TIRE_POSITIONS;
  return TIRE_POSITIONS;
}

export function isWheeledMachine(machine: {
  readonly machine_type: string;
  readonly name: string;
}): boolean {
  const haystack = `${machine.machine_type} ${machine.name}`.toLowerCase();
  if (TRACKED_TYPE_TOKENS.some((token) => haystack.includes(token))) {
    return false;
  }
  return WHEELED_TYPE_TOKENS.some((token) => haystack.includes(token));
}

export function resolveVehicleLayout(
  machine?: {
    readonly machine_type?: string | null;
    readonly name?: string | null;
  } | null
): VehicleLayoutKey {
  const haystack = `${machine?.machine_type ?? ''} ${machine?.name ?? ''}`.toLowerCase();
  if (haystack.includes('compactor') || haystack.includes('roller') || haystack.includes('ckn-')) {
    return 'Compactor';
  }
  if (
    haystack.includes('loader') ||
    haystack.includes('fel') ||
    haystack.includes('front-end') ||
    haystack.includes('wheel loader')
  ) {
    return 'Loader';
  }
  if (haystack.includes('grader')) return 'Grader';
  if (haystack.includes('water') || haystack.includes('wb-')) return 'Waterbowser';
  if (haystack.includes('fuel') || haystack.includes('bowser')) return 'FuelBowser';
  if (haystack.includes('articulated') || haystack.includes('adt')) return 'ADT';
  return 'RDT';
}

export const CRITICAL_TREAD_DEPTH_MM = 15;
export const WARNING_TREAD_DEPTH_MM = 22;
export const TIRE_ACTIVITY_RATE_LIMIT = 20;
export const TIRE_ACTIVITY_WINDOW_MS = 60_000;

export const ALLOWED_TIRE_ACTIVITY_ROLES: ReadonlySet<string> = new Set([
  'admin',
  'engineering',
  'supervisor',
  'manager',
]);

export const TIRE_PROOF_MODULE = 'tire-management';
export const TIRE_PROOF_BUCKET = 'documents';
// Vercel caps serverless request bodies at 4.5 MB; keep PDF proof uploads under it.
export const TIRE_PROOF_MAX_BYTES = 4 * 1024 * 1024;
export const TIRE_PROOF_ALLOWED_MIME = 'application/pdf';
export const TIRE_PROOF_SIGNED_URL_TTL_SECONDS = 3600;

export type TireActivityMode = (typeof TIRE_ACTIVITY_MODES)[number];
export type TireRemovedOutcome = (typeof TIRE_REMOVED_OUTCOMES)[number];
export type TireActivityType = 'removal' | 'replacement' | 'installation' | 'inspection';

export interface TireMachineOption {
  readonly id: string;
  readonly name: string;
  readonly machine_type: string;
  readonly serial_number: string | null;
  readonly starting_smr?: number | null;
  readonly latest_smu?: number | null;
  readonly manufacturer?: string | null;
  readonly image_url?: string | null;
  readonly site_name?: string | null;
  readonly site_code?: string | null;
}

export interface TireLatestInspection {
  readonly id: string;
  readonly tire_id: string;
  readonly inspection_date: string;
  readonly tread_depth_mm: number;
  readonly pressure_psi: number;
  readonly condition_status: string;
  readonly current_smu?: number | null;
  readonly notes: string | null;
}

export interface TireRecord {
  readonly id: string;
  readonly serial_number: string;
  readonly brand: string;
  readonly size: string;
  readonly position: string | null;
  readonly status: 'installed' | 'inventory' | 'scrapped' | string;
  readonly machine_id?: string | null;
  readonly machineName: string;
  readonly installed_at: string | null;
  readonly installed_hours: number | null;
  readonly removed_at?: string | null;
  readonly removed_hours?: number | null;
  readonly scrapped_reason?: string | null;
  readonly latestInspection?: TireLatestInspection;
}

export interface TireInspectionActivity {
  readonly id: string;
  readonly tire_id: string;
  readonly serial_number: string;
  readonly brand: string;
  readonly size: string;
  readonly machineName: string;
  readonly position: string;
  readonly inspection_date: string;
  readonly tread_depth_mm: number;
  readonly pressure_psi: number;
  readonly condition_status: string;
  readonly current_smu: number | null;
  readonly notes: string | null;
  readonly activityType: TireActivityType;
}

const DATE_YYYY_MM_DD_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function validateRemovalRequirements(
  val: {
    mode: TireActivityMode;
    machineId: string;
    removedTireId?: string;
    tireSerial?: string;
    tireBrand?: string;
    replacementSerial?: string;
    replacementBrand?: string;
  },
  ctx: z.RefinementCtx
): void {
  if (!val.machineId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['machineId'],
      message: 'Machine selection is required for tire removal or replacement',
    });
  }
  // A replacement can be logged against a wheel with no mounted record yet,
  // so only a pure removal requires an existing installed tire.
  if (val.mode === 'remove') {
    if (!val.removedTireId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['removedTireId'],
        message: 'Select the installed tire being removed',
      });
    }
    const resolvedSerial = val.tireSerial?.trim() || val.replacementSerial?.trim();
    if (!resolvedSerial) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['tireSerial'],
        message: 'Serial Number is required',
      });
    }
    const resolvedBrand = val.tireBrand?.trim() || val.replacementBrand?.trim();
    if (!resolvedBrand) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['tireBrand'],
        message: 'Brand is required',
      });
    }
  }
}

function validateInstallationRequirements(
  val: {
    machineId: string;
    existingSpareTireId?: string;
    tireSerial?: string;
    tireBrand?: string;
    replacementSerial?: string;
    replacementBrand?: string;
    replacementSize?: string;
  },
  ctx: z.RefinementCtx
): void {
  if (!val.machineId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['machineId'],
      message: 'Machine selection is required for tire installation',
    });
  }
  const resolvedSerial = val.replacementSerial?.trim() || val.tireSerial?.trim();
  if (!resolvedSerial) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['replacementSerial'],
      message: 'Serial Number is required',
    });
  }
  const resolvedBrand = val.replacementBrand?.trim() || val.tireBrand?.trim();
  if (!resolvedBrand) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['replacementBrand'],
      message: 'Brand is required',
    });
  }
  if (val.existingSpareTireId) {
    return;
  }
  if (!val.replacementSize?.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['replacementSize'],
      message: 'Replacement size is required when registering a new tire',
    });
  }
}

function firstNonEmpty(...values: ReadonlyArray<string | undefined>): string | undefined {
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed) return trimmed;
  }
  return undefined;
}

interface InspectionRequirementInput {
  tireId?: string;
  removedTireId?: string;
  existingSpareTireId?: string;
  tireSerial?: string;
  tireBrand?: string;
  replacementSerial?: string;
  replacementBrand?: string;
  treadDepthMm?: number;
  pressurePsi?: number;
}

function validateInspectionRequirements(
  val: InspectionRequirementInput,
  ctx: z.RefinementCtx
): void {
  const targetId = firstNonEmpty(val.tireId, val.removedTireId, val.existingSpareTireId);
  if (!targetId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['removedTireId'],
      message: 'Select a tire to log an inspection',
    });
  }
  const resolvedSerial = firstNonEmpty(val.tireSerial, val.replacementSerial);
  if (!resolvedSerial) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['tireSerial'],
      message: 'Serial Number is required',
    });
  }
  const resolvedBrand = firstNonEmpty(val.tireBrand, val.replacementBrand);
  if (!resolvedBrand) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['tireBrand'],
      message: 'Brand is required',
    });
  }
  if (val.treadDepthMm === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['treadDepthMm'],
      message: 'Tread depth (mm) is required for an inspection',
    });
  }
  if (val.pressurePsi === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['pressurePsi'],
      message: 'Pressure (PSI) is required for an inspection',
    });
  }
}

export interface TyreSwapSideDetails {
  readonly serial?: string;
  readonly size?: string;
  readonly make?: string;
  readonly tra?: string;
  readonly treadDepth?: number;
  readonly remainInSite?: boolean;
  readonly scrap?: boolean;
  readonly repair?: boolean;
  readonly isNew?: boolean;
  readonly repaired?: boolean;
}

export interface TyreSwapDetails {
  readonly jobCardNumber?: string;
  readonly off?: TyreSwapSideDetails;
  readonly on?: TyreSwapSideDetails;
}

const optionalPositiveNumber = (max: number, label: string) =>
  z.preprocess(
    (rawVal) => (rawVal === '' || rawVal === null || rawVal === undefined ? undefined : rawVal),
    z.coerce
      .number()
      .min(0, `${label} must be >= 0`)
      .max(max, `${label} cannot exceed ${max}`)
      .optional()
  );

const tyreSwapSideSchema = z.object({
  serial: z.string().trim().max(120).optional(),
  size: z.string().trim().max(120).optional(),
  make: z.string().trim().max(120).optional(),
  tra: z.string().trim().max(120).optional(),
  treadDepth: optionalPositiveNumber(150, 'Tread depth'),
  remainInSite: z.boolean().optional().default(false),
  scrap: z.boolean().optional().default(false),
  repair: z.boolean().optional().default(false),
  isNew: z.boolean().optional().default(false),
  repaired: z.boolean().optional().default(false),
});

const tyreSwapSchema = z
  .object({
    jobCardNumber: z.string().trim().max(60).optional(),
    off: tyreSwapSideSchema.optional(),
    on: tyreSwapSideSchema.optional(),
  })
  .superRefine((val, ctx) => {
    if (val.off?.scrap && val.off.remainInSite) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['tyreSwap', 'off', 'scrap'],
        message: 'A tyre cannot both remain in site and be scrapped',
      });
    }
    if (val.on?.isNew && val.on.repaired) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['tyreSwap', 'on', 'repaired'],
        message: 'A mounted tyre is either new or repaired, not both',
      });
    }
  });

export const tireActivitySchema = z
  .object({
    mode: z.enum(TIRE_ACTIVITY_MODES),
    machineId: z.string().trim().optional().default(''),
    position: z.string().trim().min(1, 'Wheel position is required'),
    actionDate: z
      .string()
      .regex(DATE_YYYY_MM_DD_REGEX, 'Action date must follow YYYY-MM-DD format'),
    machineHours: z.preprocess(
      (rawVal) => (rawVal === '' || rawVal === null || rawVal === undefined ? Number.NaN : rawVal),
      z.coerce
        .number({ message: 'Machine hours (SMU) is required' })
        .int('Machine hours must be a whole number')
        .min(0, 'Machine hours must be >= 0')
    ),
    tireId: z.string().trim().optional(),
    removedTireId: z.string().trim().optional(),
    removedOutcome: z.enum(TIRE_REMOVED_OUTCOMES).default('inventory'),
    removedReason: z
      .string({ message: 'Reason is required (min 3 characters)' })
      .trim()
      .min(3, 'Reason is required (min 3 characters)')
      .max(500),
    tireSerial: z.string().trim().max(120).optional(),
    tireBrand: z.string().trim().max(120).optional(),
    replacementSerial: z.string().trim().max(120).optional(),
    replacementBrand: z.string().trim().max(120).optional(),
    replacementSize: z.string().trim().max(120).optional(),
    existingSpareTireId: z.string().trim().optional(),
    treadDepthMm: optionalPositiveNumber(150, 'Tread depth'),
    pressurePsi: optionalPositiveNumber(250, 'Pressure'),
    conditionStatus: z.enum(TIRE_CONDITION_STATUSES).default('good'),
    notes: z.string().trim().max(1000).optional(),
    tyreSwap: tyreSwapSchema.optional(),
  })
  .superRefine((val, ctx) => {
    if (val.mode === 'remove' || val.mode === 'replace') {
      validateRemovalRequirements(val, ctx);
    }
    if (val.mode === 'replace' || val.mode === 'install') {
      validateInstallationRequirements(val, ctx);
    }
    if (val.mode === 'inspect') {
      validateInspectionRequirements(val, ctx);
    }
  });

export type LogTireActivityInput = z.input<typeof tireActivitySchema>;
export type ParsedTireActivityInput = z.output<typeof tireActivitySchema>;

export interface LogTireActivityResult {
  readonly success: true;
  readonly mode: TireActivityMode;
  readonly removedTireId: string | null;
  readonly installedTireId: string | null;
  readonly inspectedTireId: string | null;
  readonly machineName: string;
}

function sanitizeNoteSegmentValue(raw: string): string {
  return raw
    .replace(/\s*\|\s*/g, ' / ')
    .replace(/:\s+/g, ' - ')
    .trim();
}

function resolveNoteValue(value?: string): string {
  return sanitizeNoteSegmentValue(value?.trim() || 'Recorded');
}

interface BuildTireActivityNoteOptions {
  readonly prefix: '[REMOVAL]' | '[REPLACEMENT]' | '[INSTALLATION]' | '[INSPECTION]';
  readonly machineName: string;
  readonly position: string;
  readonly machineHours: number;
  readonly serialNumber?: string;
  readonly brand?: string;
  readonly outcome?: TireRemovedOutcome;
  readonly reason?: string;
  readonly treadDepthMm?: number;
  readonly pressurePsi?: number;
  readonly notes?: string;
  readonly swap?: TyreSwapDetails;
}

export function buildTireActivityNote(options: BuildTireActivityNoteOptions): string {
  const segments = [
    `${options.prefix} Machine: ${sanitizeNoteSegmentValue(options.machineName)}`,
    `Position: ${sanitizeNoteSegmentValue(options.position)}`,
    `Serial: ${resolveNoteValue(options.serialNumber)}`,
    `Brand: ${resolveNoteValue(options.brand)}`,
    `Hours: ${options.machineHours}h`,
  ];

  if (options.outcome) {
    segments.push(`Outcome: ${options.outcome}`);
  }
  if (options.reason?.trim()) {
    segments.push(`Reason: ${sanitizeNoteSegmentValue(options.reason)}`);
  }
  if (options.treadDepthMm !== undefined) {
    segments.push(`Tread: ${options.treadDepthMm}mm`);
  }
  if (options.pressurePsi !== undefined) {
    segments.push(`PSI: ${options.pressurePsi}`);
  }
  if (options.notes?.trim()) {
    segments.push(`Notes: ${sanitizeNoteSegmentValue(options.notes)}`);
  }
  if (options.swap) {
    segments.push(...buildTyreSwapSegments(options.swap));
  }

  return segments.join(' | ');
}

function buildTyreSwapSegments(swap: TyreSwapDetails): string[] {
  return [
    ...(swap.jobCardNumber?.trim() ? [`Job: ${sanitizeNoteSegmentValue(swap.jobCardNumber)}`] : []),
    ...buildOffSwapSegments(swap.off),
    ...buildOnSwapSegments(swap.on),
  ];
}

function buildOffSwapSegments(off?: TyreSwapSideDetails): string[] {
  if (!off) return [];
  const segments: string[] = [];
  if (off.serial?.trim()) segments.push(`SerialOff: ${sanitizeNoteSegmentValue(off.serial)}`);
  if (off.size?.trim()) segments.push(`SizeOff: ${sanitizeNoteSegmentValue(off.size)}`);
  if (off.make?.trim()) segments.push(`MakeOff: ${sanitizeNoteSegmentValue(off.make)}`);
  if (off.tra?.trim()) segments.push(`TRAOff: ${sanitizeNoteSegmentValue(off.tra)}`);
  if (off.treadDepth !== undefined) segments.push(`TreadOff: ${off.treadDepth}mm`);
  const disposition = describeOffDisposition(off);
  if (disposition) segments.push(`TyreOff: ${disposition}`);
  return segments;
}

function describeOffDisposition(off: TyreSwapSideDetails): string {
  return [
    off.remainInSite ? 'Remain in Site' : null,
    off.scrap ? 'Scrap' : null,
    off.repair ? 'Repair' : null,
  ]
    .filter(Boolean)
    .join(', ');
}

function buildOnSwapSegments(on?: TyreSwapSideDetails): string[] {
  if (!on) return [];
  const segments: string[] = [];
  if (on.serial?.trim()) segments.push(`SerialOn: ${sanitizeNoteSegmentValue(on.serial)}`);
  if (on.size?.trim()) segments.push(`SizeOn: ${sanitizeNoteSegmentValue(on.size)}`);
  if (on.make?.trim()) segments.push(`MakeOn: ${sanitizeNoteSegmentValue(on.make)}`);
  if (on.tra?.trim()) segments.push(`TRAOn: ${sanitizeNoteSegmentValue(on.tra)}`);
  if (on.treadDepth !== undefined) segments.push(`TreadOn: ${on.treadDepth}mm`);
  const condition = describeOnCondition(on);
  if (condition) segments.push(`TyreOn: ${condition}`);
  return segments;
}

function describeOnCondition(on: TyreSwapSideDetails): string {
  return [on.isNew ? 'New' : null, on.repaired ? 'Repaired' : null].filter(Boolean).join(', ');
}

/**
 * Parses the immutable ledger note string written by {@link buildTireActivityNote}
 * into ordered key/value pairs. Unknown or malformed segments are ignored.
 */
export function parseTireActivityNote(notes: string | null | undefined): Map<string, string> {
  const parsed = new Map<string, string>();
  const normalized = (notes ?? '').trim();
  if (!normalized) return parsed;
  const [prefixSegment, ...rest] = normalized.split(' | ');
  const prefixMatch = prefixSegment?.match(/^\[[A-Z]+\] Machine: (.*)$/);
  if (prefixMatch?.[1]) {
    parsed.set('Machine', prefixMatch[1]);
  }
  for (const segment of rest) {
    const separatorIndex = segment.indexOf(': ');
    if (separatorIndex <= 0) continue;
    const key = segment.slice(0, separatorIndex).trim();
    const value = segment.slice(separatorIndex + 2).trim();
    if (key && value) parsed.set(key, value);
  }
  return parsed;
}

/**
 * Extracts a valid machine identifier from structured activity notes
 * (e.g. `[REPAIR] Machine: DT-79 | ...`) when `tires.machine_id` is null.
 */
export function resolveMachineNameFromNote(notes: string | null | undefined): string | null {
  const value = parseTireActivityNote(notes).get('Machine')?.trim();
  if (!value || value === 'Unassigned' || value === '—') return null;
  return value;
}

/**
 * Extracts a wheel position from structured activity notes when present.
 */
export function resolvePositionFromNote(notes: string | null | undefined): string | null {
  const value = parseTireActivityNote(notes).get('Position')?.trim();
  if (!value || value === '—') return null;
  return value;
}

export function classifyTireActivityType(notes: string | null | undefined): TireActivityType {
  const normalized = (notes ?? '').trim().toUpperCase();
  if (normalized.startsWith('[REMOVAL]') || normalized.startsWith('[REPAIR]')) return 'removal';
  if (normalized.startsWith('[REPLACEMENT]')) return 'replacement';
  if (normalized.startsWith('[INSTALLATION]')) return 'installation';
  return 'inspection';
}

export const tireRepairUpdateSchema = z
  .object({
    tireId: z.string().trim().min(1, 'Tire ID is required'),
    machineId: z.string().trim().max(120).optional().default(''),
    serialNumber: z.string().trim().min(1, 'Serial Number is required').max(120),
    dateOut: z.string().regex(DATE_YYYY_MM_DD_REGEX, 'Date out must follow YYYY-MM-DD format'),
    dateIn: z
      .union([
        z.literal(''),
        z.string().regex(DATE_YYYY_MM_DD_REGEX, 'Date in must follow YYYY-MM-DD format'),
      ])
      .optional()
      .default(''),
    reason: z.string().trim().min(2, 'Reason is required').max(300),
    comment: z.string().trim().max(500).optional().default(''),
    status: z.enum(TIRE_REPAIR_STATUS_OPTIONS),
    serviceProvider: z.string().trim().max(160).optional().default(''),
  })
  .superRefine((val, ctx) => {
    if (val.dateIn && val.dateOut && val.dateIn < val.dateOut) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dateIn'],
        message: 'Date in cannot be earlier than Date out',
      });
    }
  });

export type UpdateTireRepairStatusInput = z.input<typeof tireRepairUpdateSchema>;
export type ParsedTireRepairInput = z.output<typeof tireRepairUpdateSchema>;

export interface UpdateTireRepairStatusResult {
  readonly success: true;
  readonly tireId: string;
  readonly status: TireRepairStatusOption;
}

export interface TireProofFileMetadata {
  readonly name: string;
  readonly size: number;
  readonly type: string;
}

export interface TireProofDocument {
  readonly id: string;
  readonly title: string;
  readonly fileName: string;
  readonly fileSize: number;
  readonly jobCardNumber: string | null;
  readonly machineId: string | null;
  readonly machineName: string | null;
  readonly position: string | null;
  readonly actionDate: string | null;
  readonly uploadedAt: string;
  readonly signedUrl: string | null;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function validateTireProofFile(file: TireProofFileMetadata): string | null {
  if (!(file.type === TIRE_PROOF_ALLOWED_MIME || /\.pdf$/i.test(file.name))) {
    return 'Only PDF documents are accepted.';
  }
  if (file.size <= 0) return 'This file is empty.';
  if (file.size > TIRE_PROOF_MAX_BYTES) {
    return `PDF exceeds the ${formatFileSize(TIRE_PROOF_MAX_BYTES)} limit.`;
  }
  return null;
}

export function hasTireManagementAccess(
  employee: {
    readonly role: string;
    readonly department_id?: string | null;
    readonly accessible_departments?: readonly string[] | null;
    readonly writable_departments?: readonly string[] | null;
  },
  engineeringDeptId?: string | null
): boolean {
  if (employee.role === 'viewer') return false;
  if (ALLOWED_TIRE_ACTIVITY_ROLES.has(employee.role)) return true;
  const accessible = employee.accessible_departments ?? [];
  const writable = employee.writable_departments ?? [];
  if (Array.isArray(accessible) && accessible.includes('engineering')) {
    return true;
  }
  if (!engineeringDeptId) return false;
  return (
    employee.department_id === engineeringDeptId ||
    (Array.isArray(accessible) && accessible.includes(engineeringDeptId)) ||
    (Array.isArray(writable) && writable.includes(engineeringDeptId))
  );
}
