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

import {
  machineOperatorScanRequestSchema,
  machineOperatorScanResponseSchema,
  z,
} from '@repo/contract';

import { createLogger } from '@repo/logger/server';
import { getAuthenticatedEmployee } from '@repo/supabase';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { getCurrentShift, getOperationalToday } from '@repo/utils';
import { NextResponse } from 'next/server';
import { withRateLimit } from '@/lib/api/rate-limit-middleware';
import { CACHE_TAGS } from '@/lib/cache-tags';
import { isAdtOrDumpTruck, isDozer, isDrill, isExcavator } from '@/lib/control-room/machine-utils';
import { logError } from '@/lib/errors/error-logger';
import { revalidateTagInRouteHandler } from '@/lib/server-cache';

const ALLOWED_SCAN_ROLES = new Set(['admin', 'operator', 'control_room_operator', 'supervisor']);
const logger = createLogger('api:control-room:machine-operator-scan');

const serviceRow = <T extends z.ZodType>(schema: T) => z.array(schema);

const badgeRowsSchema = serviceRow(
  z.object({
    is_active: z.boolean().nullable(),
    entity_type: z.string(),
    personnel_id: z.string().uuid({ version: undefined }).nullable(),
    expires_at: z.string().nullable(),
  })
);

const personnelRowsSchema = serviceRow(
  z.object({
    emp_code: z.string(),
    first_name: z.string(),
    surname: z.string(),
    job_title: z.string().nullable(),
    status: z.string().nullable(),
    medical_expiry: z.string().nullable(),
    induction_expiry: z.string().nullable(),
  })
);

import type { MachineCapabilities } from '@repo/contract';

type ScanMachine = {
  id: string;
  name: string;
  machine_type: string;
  site_id: string | null;
  bin_factor: number | null;
  active: boolean;
  machine_type_id?: string | null;
  machine_types?:
    | {
        requires_hourly_loads?: boolean | null;
        tracks_tonnage?: boolean | null;
        tracks_cycle_time?: boolean | null;
        tracks_fuel?: boolean | null;
        tracks_bench_clearance?: boolean | null;
        tracks_drill_depth?: boolean | null;
      }
    | Array<{
        requires_hourly_loads?: boolean | null;
        tracks_tonnage?: boolean | null;
        tracks_cycle_time?: boolean | null;
        tracks_fuel?: boolean | null;
        tracks_bench_clearance?: boolean | null;
        tracks_drill_depth?: boolean | null;
      }>
    | null;
};

export function getMachineCapabilities(machine: ScanMachine): MachineCapabilities {
  const mt = Array.isArray(machine.machine_types)
    ? machine.machine_types[0]
    : machine.machine_types;
  if (mt) {
    return {
      requiresHourlyLoads: Boolean(mt.requires_hourly_loads),
      tracksTonnage: Boolean(mt.tracks_tonnage),
      tracksCycleTime: Boolean(mt.tracks_cycle_time),
      tracksFuel: Boolean(mt.tracks_fuel ?? true),
      tracksBenchClearance: Boolean(mt.tracks_bench_clearance),
      tracksDrillDepth: Boolean(mt.tracks_drill_depth),
    };
  }
  const type = machine.machine_type.toLowerCase();
  const isDumpTruck = type.includes('dump') || type.includes('adt') || type.includes('truck');
  const isDozer = type.includes('dozer');
  const isExcavator = type.includes('excavator');
  const isDrill = type.includes('drill');

  return {
    requiresHourlyLoads: isDumpTruck,
    tracksTonnage: isDumpTruck || isExcavator,
    tracksCycleTime: isDumpTruck || isExcavator,
    tracksFuel: true,
    tracksBenchClearance: isDozer,
    tracksDrillDepth: isDrill,
  };
}

export function buildMachineDto(machine: ScanMachine) {
  const capabilities = getMachineCapabilities(machine);
  return {
    id: machine.id,
    name: machine.name,
    machineType: machine.machine_type,
    siteId: machine.site_id,
    requiresHourlyLoads: capabilities.requiresHourlyLoads,
    machineCapabilities: capabilities,
    capabilities,
  };
}

function jsonError(error: string, status: number, code: string) {
  return NextResponse.json({ error, code }, { status });
}

function dateIsCurrent(value: string | null, now: Date): boolean {
  if (!value) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value >= getOperationalToday('Africa/Johannesburg');
  }
  const expiry = new Date(value);
  return !Number.isNaN(expiry.getTime()) && expiry.getTime() >= now.getTime();
}

function operationalTime(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Johannesburg',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const getPart = (type: string) => parts.find((part) => part.type === type)?.value ?? '00';
  return `${getPart('hour')}:${getPart('minute')}:${getPart('second')}.${String(date.getMilliseconds()).padStart(3, '0')}`;
}

async function readServiceRows<T extends z.ZodType>(
  table: 'badges' | 'personnel',
  select: string,
  column: 'qr_code' | 'rfid_code' | 'id' | 'emp_code',
  value: string,
  schema: T
): Promise<z.infer<T>[]> {
  const baseUrl = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey =
    process.env.SUPABASE_SECRET_KEY ??
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SERVICE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!baseUrl || !serviceKey) {
    throw new Error('Supabase service credentials are not configured');
  }

  const params = new URLSearchParams({ select, [column]: `eq.${value}`, limit: '2' });
  const response = await fetch(`${baseUrl}/rest/v1/${table}?${params}`, {
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
    },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) {
    throw new Error(`Privileged ${table} lookup failed with HTTP ${response.status}`);
  }

  const parsed = serviceRow(schema).safeParse(await response.json());
  if (!parsed.success) {
    throw new Error(`Privileged ${table} lookup returned an invalid response`);
  }
  return parsed.data;
}

async function findMachine(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  code: string | undefined,
  machineId?: string
) {
  const relationalColumns =
    'id, name, machine_type, site_id, bin_factor, active, machine_type_id, machine_types(requires_hourly_loads, tracks_tonnage, tracks_cycle_time, tracks_fuel, tracks_bench_clearance, tracks_drill_depth)';
  const baseColumns = 'id, name, machine_type, site_id, bin_factor, active';
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  async function queryBy(
    column: 'id' | 'serial_number' | 'name',
    value: string
  ): Promise<ScanMachine | null> {
    const { data, error } = await supabase
      .from('machines')
      .select(relationalColumns)
      .eq(column, value)
      .maybeSingle();
    if (!error) {
      return data as ScanMachine | null;
    }
    const fallback = await supabase
      .from('machines')
      .select(baseColumns)
      .eq(column, value)
      .maybeSingle();
    if (fallback.error) {
      throw new Error(`Machine lookup failed: ${fallback.error.message}`);
    }
    return fallback.data as ScanMachine | null;
  }

  if (machineId) {
    return queryBy('id', machineId);
  }
  if (!code) return null;
  if (uuidPattern.test(code)) {
    const byId = await queryBy('id', code);
    if (byId) return byId;
  }

  const bySerial = await queryBy('serial_number', code);
  if (bySerial) return bySerial;
  return queryBy('name', code);
}

export function matchesMachineType(jobTitle: string | null, machineType: string): boolean {
  if (!jobTitle) return false;

  if (isAdtOrDumpTruck(machineType)) {
    return isAdtOrDumpTruck(jobTitle);
  }

  if (isExcavator(machineType)) {
    return isExcavator(jobTitle);
  }

  if (isDozer(machineType)) {
    return isDozer(jobTitle);
  }

  if (isDrill(machineType)) {
    return isDrill(jobTitle);
  }

  const normalize = (value: string) =>
    value
      .toLocaleLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const normTitle = normalize(jobTitle);
  const normType = normalize(machineType);
  return normTitle.includes(normType) || normType.includes(normTitle);
}

function applyJobTitleFilter(params: URLSearchParams, machineType: string): void {
  if (isAdtOrDumpTruck(machineType)) {
    params.set(
      'or',
      '(job_title.ilike.*adt*,job_title.ilike.*dump*,job_title.ilike.*truck*,job_title.ilike.*articulated*)'
    );
    return;
  }
  const matchers: Array<[(_t: string) => boolean, string]> = [
    [isExcavator, 'ilike.*excavator*'],
    [isDozer, 'ilike.*dozer*'],
    [isDrill, 'ilike.*drill*'],
  ];
  const matched = matchers.find(([pred]) => pred(machineType));
  params.set('job_title', matched ? matched[1] : `ilike.*${machineType}*`);
}

function resolveServiceCredentials(): { baseUrl: string; serviceKey: string } {
  const baseUrl = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey =
    process.env.SUPABASE_SECRET_KEY ??
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SERVICE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!baseUrl || !serviceKey) {
    throw new Error('Supabase service credentials are not configured');
  }
  return { baseUrl, serviceKey };
}

async function readQualifiedPersonnel(machineType: string) {
  const { baseUrl, serviceKey } = resolveServiceCredentials();
  const params = new URLSearchParams({
    select: 'emp_code,first_name,surname,job_title,status,medical_expiry,induction_expiry',
    status: 'ilike.Active',
    limit: '1000',
  });
  applyJobTitleFilter(params, machineType);

  const response = await fetch(`${baseUrl}/rest/v1/personnel?${params}`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) {
    throw new Error(`Privileged personnel lookup failed with HTTP ${response.status}`);
  }
  const parsed = personnelRowsSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new Error('Privileged personnel lookup returned an invalid response');
  }
  return parsed.data.filter((person) => matchesMachineType(person.job_title, machineType));
}

function canAccessDepartment(
  employee: {
    role: string;
    department_id: string | null;
    accessible_departments: string[] | null;
  },
  departmentId: string
): boolean {
  return (
    employee.role === 'admin' ||
    employee.department_id === departmentId ||
    employee.accessible_departments?.includes(departmentId) === true
  );
}

type SupabaseServerClient = Awaited<ReturnType<typeof createServerSupabaseClient>>;
type PersonnelRow = z.infer<typeof personnelRowsSchema.element>;
type OperatorRow = { id: string; full_name: string; employee_code: string };

async function authorizeScanGet(
  supabase: SupabaseServerClient,
  departmentId: string,
  machineId: string
): Promise<NextResponse | null> {
  const principal = await getAuthenticatedEmployee(supabase);
  if (!principal) return jsonError('Authentication required', 401, 'UNAUTHENTICATED');
  if (!principal.employee) return jsonError('Employee record not found', 403, 'NO_EMPLOYEE');
  if (
    !canAccessDepartment(principal.employee, departmentId) ||
    !['admin', 'operator', 'supervisor'].includes(principal.employee.role)
  ) {
    return jsonError('Not authorized for Control Room assignments', 403, 'FORBIDDEN');
  }
  const uuidSchema = z.string().uuid({ version: undefined });
  if (!uuidSchema.safeParse(departmentId).success || !uuidSchema.safeParse(machineId).success) {
    return jsonError('Select a valid machine', 400, 'INVALID_MACHINE');
  }
  return null;
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const departmentId = url.searchParams.get('departmentId') ?? '';
    const machineId = url.searchParams.get('machineId') ?? '';
    const supabase = await createServerSupabaseClient();
    const authError = await authorizeScanGet(supabase, departmentId, machineId);
    if (authError) return authError;

    const machine = await findMachine(supabase, undefined, machineId);
    if (!machine?.active) {
      return jsonError('Active machine was not found', 404, 'MACHINE_NOT_FOUND');
    }
    const now = new Date();
    const personnel = (await readQualifiedPersonnel(machine.machine_type)).filter(
      (person) =>
        person.status?.toLowerCase() === 'active' &&
        dateIsCurrent(person.medical_expiry, now) &&
        dateIsCurrent(person.induction_expiry, now)
    );
    const employeeCodes = [...new Set(personnel.map((person) => person.emp_code))];
    const { data: operators, error } = employeeCodes.length
      ? await supabase
          .from('operators')
          .select('id, full_name, employee_code')
          .in('employee_code', employeeCodes)
          .eq('active', true)
          .is('deleted_at', null)
          .order('full_name')
      : { data: [], error: null };
    if (error) throw new Error(`Operator directory lookup failed: ${error.message}`);

    const response = machineOperatorScanResponseSchema.parse({
      stage: 'operators',
      machine: buildMachineDto(machine),
      operators: (operators ?? []).flatMap((operator) => {
        const person = personnel.find((candidate) => candidate.emp_code === operator.employee_code);
        return person?.job_title
          ? [{ id: operator.id, name: operator.full_name, jobTitle: person.job_title }]
          : [];
      }),
    });
    return NextResponse.json(response);
  } catch (error) {
    logError(error, { context: 'control_room_machine_operator_options' });
    return jsonError('Eligible operators could not be loaded', 500, 'OPTIONS_FAILED');
  }
}

async function authorizeScanPost(supabase: SupabaseServerClient) {
  const principal = await getAuthenticatedEmployee(supabase);
  if (!principal) return jsonError('Authentication required', 401, 'UNAUTHENTICATED');
  if (!principal.employee) return jsonError('Employee record not found', 403, 'NO_EMPLOYEE');
  if (!ALLOWED_SCAN_ROLES.has(principal.employee.role)) {
    return jsonError('Role not authorized for machine operator scans', 403, 'FORBIDDEN');
  }
  return principal.employee;
}

async function parseScanRequest(
  request: Request
): Promise<z.infer<typeof machineOperatorScanRequestSchema> | NextResponse> {
  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > 16 * 1024) {
    return jsonError('Request body too large', 413, 'BODY_TOO_LARGE');
  }
  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return jsonError('Malformed JSON', 400, 'MALFORMED_JSON');
  }
  const parsed = machineOperatorScanRequestSchema.safeParse(body);
  if (!parsed.success) return jsonError('Invalid scanner request', 400, 'INVALID_REQUEST');
  return parsed.data;
}

async function resolveOperatorFromBadge(
  operatorCode: string
): Promise<
  { person: PersonnelRow | undefined; badgeValid: true; selectedOperator: null } | NextResponse
> {
  const [qrBadge] = await readServiceRows(
    'badges',
    'is_active,entity_type,personnel_id,expires_at',
    'qr_code',
    operatorCode,
    badgeRowsSchema.element
  );
  const [rfidBadge] = qrBadge
    ? [undefined]
    : await readServiceRows(
        'badges',
        'is_active,entity_type,personnel_id,expires_at',
        'rfid_code',
        operatorCode,
        badgeRowsSchema.element
      );
  const badge = qrBadge ?? rfidBadge;
  if (
    !badge?.is_active ||
    badge.entity_type !== 'personnel' ||
    !badge.personnel_id ||
    (badge.expires_at && !dateIsCurrent(badge.expires_at, new Date()))
  ) {
    return jsonError('Operator badge is invalid, expired, or not personnel', 403, 'BADGE_INVALID');
  }
  const [person] = await readServiceRows(
    'personnel',
    'emp_code,first_name,surname,job_title,status,medical_expiry,induction_expiry',
    'id',
    badge.personnel_id,
    personnelRowsSchema.element
  );
  return { person, badgeValid: true, selectedOperator: null };
}

async function resolveOperatorFromId(
  supabase: SupabaseServerClient,
  operatorId: string
): Promise<
  | { person: PersonnelRow | undefined; badgeValid: false; selectedOperator: OperatorRow }
  | NextResponse
> {
  const { data, error } = await supabase
    .from('operators')
    .select('id, full_name, employee_code')
    .eq('id', operatorId)
    .eq('active', true)
    .is('deleted_at', null)
    .maybeSingle();
  if (error) throw new Error(`Operator directory lookup failed: ${error.message}`);
  if (!data) return jsonError('Selected operator is not active', 403, 'OPERATOR_INACTIVE');
  const [person] = await readServiceRows(
    'personnel',
    'emp_code,first_name,surname,job_title,status,medical_expiry,induction_expiry',
    'emp_code',
    data.employee_code,
    personnelRowsSchema.element
  );
  return { person, badgeValid: false, selectedOperator: data };
}

function validatePersonnelClearance(
  person: PersonnelRow | undefined,
  machineType: string,
  now: Date
): NextResponse | null {
  if (person?.status?.toLowerCase() !== 'active') {
    return jsonError('Personnel record is not active', 403, 'OPERATOR_INACTIVE');
  }
  if (!matchesMachineType(person.job_title, machineType)) {
    return jsonError(
      `Operator job title does not match ${machineType}`,
      403,
      'MACHINE_TYPE_MISMATCH'
    );
  }
  const medicalValid = dateIsCurrent(person.medical_expiry, now);
  const inductionValid = dateIsCurrent(person.induction_expiry, now);
  if (!medicalValid || !inductionValid) {
    const reasons = [
      !medicalValid ? 'medical clearance missing or expired' : null,
      !inductionValid ? 'induction missing or expired' : null,
    ].filter(Boolean);
    return jsonError(`Assignment blocked: ${reasons.join(' and ')}`, 403, 'OPERATOR_NOT_CLEARED');
  }
  return null;
}

async function resolveActiveOperatorRecord(
  supabase: SupabaseServerClient,
  selectedOperator: OperatorRow | null,
  empCode: string
): Promise<OperatorRow | NextResponse> {
  if (selectedOperator) return selectedOperator;
  const { data: operator, error } = await supabase
    .from('operators')
    .select('id, full_name, employee_code')
    .eq('employee_code', empCode)
    .eq('active', true)
    .is('deleted_at', null)
    .maybeSingle();
  if (error) throw new Error(`Operator directory lookup failed: ${error.message}`);
  if (!operator) {
    return jsonError(
      'Personnel badge has no active Control Room operator record',
      403,
      'OPERATOR_NOT_REGISTERED'
    );
  }
  return operator;
}

async function resolveActiveSiteId(
  supabase: SupabaseServerClient,
  preferredSiteId: string | null | undefined
): Promise<string | NextResponse> {
  let siteId = preferredSiteId ?? null;
  if (!siteId) {
    const { data: defaultSite } = await supabase
      .from('sites')
      .select('id')
      .eq('active', true)
      .is('deleted_at', null)
      .limit(1)
      .maybeSingle();
    siteId = defaultSite?.id ?? null;
  }
  if (!siteId) {
    return jsonError('Select a site before assigning this machine', 422, 'SITE_REQUIRED');
  }
  const { data: site, error } = await supabase
    .from('sites')
    .select('id')
    .eq('id', siteId)
    .eq('active', true)
    .is('deleted_at', null)
    .maybeSingle();
  if (error) throw new Error(`Site lookup failed: ${error.message}`);
  if (!site) return jsonError('Selected site is not active or accessible', 403, 'SITE_INVALID');
  return siteId;
}

async function invalidateScanCaches(): Promise<void> {
  await revalidateTagInRouteHandler(CACHE_TAGS.TABLE_MACHINE_OPERATIONS, { expire: 0 });
  await revalidateTagInRouteHandler(CACHE_TAGS.CONTROL_ROOM, 'max');
  await revalidateTagInRouteHandler(CACHE_TAGS.MACHINE_OPERATIONS, 'max');
}

function buildAssignmentPayload(params: {
  machineDto: ReturnType<typeof buildMachineDto>;
  operator: OperatorRow;
  operationId: string;
  now: Date;
  alreadyAssigned: boolean;
  badgeValid: boolean;
  extraCapabilities?: Record<string, boolean>;
}) {
  const { machineDto, operator, operationId, now, alreadyAssigned, badgeValid, extraCapabilities } =
    params;
  return machineOperatorScanResponseSchema.parse({
    stage: 'assignment',
    machine: {
      ...machineDto,
      capabilities: { ...machineDto.capabilities, ...(extraCapabilities ?? {}) },
    },
    operator: { id: operator.id, name: operator.full_name },
    operationId,
    assignedAt: now.toISOString(),
    alreadyAssigned,
    checks: {
      machineActive: true,
      badgeValid,
      badgeScanned: badgeValid,
      operatorActive: true,
      medicalValid: true,
      inductionValid: true,
      machineQualification: 'not_configured',
    },
  });
}

function mapRpcRejection(rpcObj: {
  allowed?: boolean;
  code?: string;
  reason?: string;
}): NextResponse {
  if (rpcObj.code === 'MACHINE_OCCUPIED') {
    return jsonError(
      rpcObj.reason ?? 'Machine already has an active operator this shift',
      409,
      'MACHINE_ASSIGNED'
    );
  }
  if (rpcObj.code === 'CLEARANCE_EXPIRED') {
    return jsonError(
      rpcObj.reason ?? 'Assignment blocked: medical or induction expired',
      403,
      'OPERATOR_NOT_CLEARED'
    );
  }
  return jsonError(
    rpcObj.reason ?? 'Machine dispatch could not be authorized',
    403,
    rpcObj.code ?? 'DISPATCH_BLOCKED'
  );
}

async function tryRpcDispatch(params: {
  supabase: SupabaseServerClient;
  machineId: string;
  machineDto: ReturnType<typeof buildMachineDto>;
  operator: OperatorRow;
  siteId: string;
  departmentId: string;
  shiftDate: string;
  shiftType: string;
  now: Date;
  employeeId: string;
  badgeValid: boolean;
}): Promise<NextResponse | null> {
  if (typeof params.supabase.rpc !== 'function') return null;
  try {
    const { data: rpcData, error: rpcError } = await params.supabase.rpc(
      'atomic_machine_operator_dispatch',
      {
        p_machine_id: params.machineId,
        p_operator_id: params.operator.id,
        p_site_id: params.siteId,
        p_department_id: params.departmentId,
        p_shift_date: params.shiftDate,
        p_shift_type: params.shiftType,
        p_start_time: operationalTime(params.now),
        p_created_by: params.employeeId,
      }
    );
    if (rpcError || !rpcData || typeof rpcData !== 'object') return null;
    const rpcObj = rpcData as {
      allowed?: boolean;
      code?: string;
      reason?: string;
      alreadyAssigned?: boolean;
      operationId?: string;
      machineCapabilities?: Record<string, boolean>;
    };
    if (rpcObj.allowed === false) return mapRpcRejection(rpcObj);
    if (rpcObj.allowed !== true || !rpcObj.operationId) return null;

    const result = buildAssignmentPayload({
      machineDto: params.machineDto,
      operator: params.operator,
      operationId: rpcObj.operationId,
      now: params.now,
      alreadyAssigned: Boolean(rpcObj.alreadyAssigned),
      badgeValid: params.badgeValid,
      extraCapabilities: rpcObj.machineCapabilities,
    });
    if (!rpcObj.alreadyAssigned) await invalidateScanCaches();
    logger.info(
      { machineId: params.machineId, operatorId: params.operator.id, via: 'rpc' },
      'Machine operator scan processed'
    );
    return NextResponse.json(result, { status: rpcObj.alreadyAssigned ? 200 : 201 });
  } catch (rpcErr) {
    logError(rpcErr, { context: 'control_room_atomic_dispatch_rpc_fallback' });
    return null;
  }
}

async function handleFallbackDispatch(params: {
  supabase: SupabaseServerClient;
  machineId: string;
  machineDto: ReturnType<typeof buildMachineDto>;
  operator: OperatorRow;
  siteId: string;
  departmentId: string;
  shiftDate: string;
  shiftType: string;
  now: Date;
  employeeId: string;
  badgeValid: boolean;
}): Promise<NextResponse> {
  const { data: currentOperation, error: currentError } = await params.supabase
    .from('machine_operations')
    .select('id, operator_id, site_id')
    .eq('department_id', params.departmentId)
    .eq('machine_id', params.machineId)
    .eq('shift_date', params.shiftDate)
    .eq('shift_type', params.shiftType)
    .is('end_time', null)
    .limit(1)
    .maybeSingle();
  if (currentError) {
    throw new Error(`Current machine assignment lookup failed: ${currentError.message}`);
  }
  if (currentOperation) {
    if (
      currentOperation.operator_id === params.operator.id &&
      currentOperation.site_id === params.siteId
    ) {
      return NextResponse.json(
        buildAssignmentPayload({
          machineDto: params.machineDto,
          operator: params.operator,
          operationId: currentOperation.id,
          now: params.now,
          alreadyAssigned: true,
          badgeValid: params.badgeValid,
        })
      );
    }
    return jsonError('Machine already has an active operator this shift', 409, 'MACHINE_ASSIGNED');
  }

  const { data: operation, error: insertError } = await params.supabase
    .from('machine_operations')
    .insert({
      department_id: params.departmentId,
      machine_id: params.machineId,
      operator_id: params.operator.id,
      site_id: params.siteId,
      shift_date: params.shiftDate,
      shift_type: params.shiftType,
      start_time: operationalTime(params.now),
      created_by: params.employeeId,
    })
    .select('id')
    .single();
  if (insertError) {
    if (insertError.code === '23505') {
      return jsonError(
        'Machine assignment conflicts with an existing shift record',
        409,
        'DUPLICATE'
      );
    }
    throw new Error(`Machine assignment insert failed: ${insertError.message}`);
  }

  await invalidateScanCaches();
  logger.info(
    { machineId: params.machineId, operatorId: params.operator.id, via: 'fallback' },
    'Machine operator scan processed'
  );
  return NextResponse.json(
    buildAssignmentPayload({
      machineDto: params.machineDto,
      operator: params.operator,
      operationId: operation.id,
      now: params.now,
      alreadyAssigned: false,
      badgeValid: params.badgeValid,
    }),
    { status: 201 }
  );
}

async function executeScanAssignment(
  supabase: SupabaseServerClient,
  employee: {
    id: string;
    role: string;
    department_id: string | null;
    accessible_departments: string[] | null;
  },
  input: z.infer<typeof machineOperatorScanRequestSchema>
): Promise<NextResponse> {
  if (
    !canAccessDepartment(employee, input.departmentId) ||
    !['admin', 'operator', 'supervisor'].includes(employee.role)
  ) {
    return jsonError('Not authorized for Control Room assignments', 403, 'FORBIDDEN');
  }
  const machine = await findMachine(supabase, input.machineCode, input.machineId);
  if (!machine?.active) {
    return jsonError('Active machine was not found for this scan', 404, 'MACHINE_NOT_FOUND');
  }
  const machineDto = buildMachineDto(machine);
  if (!input.operatorCode && !input.operatorId) {
    return NextResponse.json(
      machineOperatorScanResponseSchema.parse({ stage: 'machine', machine: machineDto })
    );
  }
  const resolved = input.operatorCode
    ? await resolveOperatorFromBadge(input.operatorCode)
    : await resolveOperatorFromId(supabase, input.operatorId!);
  if (resolved instanceof NextResponse) return resolved;

  const now = new Date();
  const clearanceError = validatePersonnelClearance(resolved.person, machine.machine_type, now);
  if (clearanceError) return clearanceError;

  const operator = await resolveActiveOperatorRecord(
    supabase,
    resolved.selectedOperator,
    resolved.person!.emp_code
  );
  if (operator instanceof NextResponse) return operator;

  const siteId = await resolveActiveSiteId(supabase, machine.site_id ?? input.siteId);
  if (siteId instanceof NextResponse) return siteId;

  const dispatchArgs = {
    supabase,
    machineId: machine.id,
    machineDto,
    operator,
    siteId,
    departmentId: input.departmentId,
    shiftDate: getOperationalToday('Africa/Johannesburg'),
    shiftType: getCurrentShift(now, 'Africa/Johannesburg'),
    now,
    employeeId: employee.id,
    badgeValid: resolved.badgeValid,
  };
  return (await tryRpcDispatch(dispatchArgs)) ?? (await handleFallbackDispatch(dispatchArgs));
}

export async function POST(request: Request) {
  return withRateLimit(request, async () => {
    try {
      const supabase = await createServerSupabaseClient();
      const employee = await authorizeScanPost(supabase);
      if (employee instanceof NextResponse) return employee;

      const input = await parseScanRequest(request);
      if (input instanceof NextResponse) return input;

      return await executeScanAssignment(supabase, employee, input);
    } catch (error) {
      logError(error, { context: 'control_room_machine_operator_scan' });
      return jsonError('Machine/operator scan could not be processed', 500, 'SCAN_FAILED');
    }
  });
}
