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

import { getAuthenticatedEmployee } from '@repo/supabase';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { getCurrentShift, getOperationalToday } from '@repo/utils';
import { NextResponse } from 'next/server';
import { withRateLimit } from '@/lib/api/rate-limit-middleware';
import { CACHE_TAGS } from '@/lib/cache-tags';
import { isAdtOrDumpTruck, isDozer, isDrill, isExcavator } from '@/lib/control-room/machine-utils';
import { logError } from '@/lib/errors/error-logger';
import { revalidateTagInRouteHandler, updateTag } from '@/lib/server-cache';

const ALLOWED_SCAN_ROLES = new Set(['admin', 'operator', 'control_room_operator', 'supervisor']);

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

async function readQualifiedPersonnel(machineType: string) {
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

  const params = new URLSearchParams({
    select: 'emp_code,first_name,surname,job_title,status,medical_expiry,induction_expiry',
    status: 'ilike.Active',
    limit: '1000',
  });

  if (isAdtOrDumpTruck(machineType)) {
    params.set(
      'or',
      '(job_title.ilike.*adt*,job_title.ilike.*dump*,job_title.ilike.*truck*,job_title.ilike.*articulated*)'
    );
  } else if (isExcavator(machineType)) {
    params.set('job_title', 'ilike.*excavator*');
  } else if (isDozer(machineType)) {
    params.set('job_title', 'ilike.*dozer*');
  } else if (isDrill(machineType)) {
    params.set('job_title', 'ilike.*drill*');
  } else {
    params.set('job_title', `ilike.*${machineType}*`);
  }

  const response = await fetch(`${baseUrl}/rest/v1/personnel?${params}`, {
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
    },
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

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const departmentId = url.searchParams.get('departmentId') ?? '';
    const machineId = url.searchParams.get('machineId') ?? '';
    const supabase = await createServerSupabaseClient();
    const principal = await getAuthenticatedEmployee(supabase);
    if (!principal) return jsonError('Authentication required', 401, 'UNAUTHENTICATED');
    if (!principal.employee) return jsonError('Employee record not found', 403, 'NO_EMPLOYEE');
    if (
      !canAccessDepartment(principal.employee, departmentId) ||
      !['admin', 'operator', 'supervisor'].includes(principal.employee.role)
    ) {
      return jsonError('Not authorized for Control Room assignments', 403, 'FORBIDDEN');
    }
    if (
      !z.string().uuid({ version: undefined }).safeParse(departmentId).success ||
      !z.string().uuid({ version: undefined }).safeParse(machineId).success
    ) {
      return jsonError('Select a valid machine', 400, 'INVALID_MACHINE');
    }

    const machine = await findMachine(supabase, undefined, machineId);
    if (!machine?.active) {
      return jsonError('Active machine was not found', 404, 'MACHINE_NOT_FOUND');
    }
    const personnel = (await readQualifiedPersonnel(machine.machine_type)).filter((person) => {
      const now = new Date();
      return (
        person.status?.toLowerCase() === 'active' &&
        dateIsCurrent(person.medical_expiry, now) &&
        dateIsCurrent(person.induction_expiry, now)
      );
    });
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

export async function POST(request: Request) {
  return withRateLimit(request, async () => {
    try {
      const supabase = await createServerSupabaseClient();
      const principal = await getAuthenticatedEmployee(supabase);
      if (!principal) return jsonError('Authentication required', 401, 'UNAUTHENTICATED');
      if (!principal.employee) return jsonError('Employee record not found', 403, 'NO_EMPLOYEE');
      if (!ALLOWED_SCAN_ROLES.has(principal.employee.role)) {
        return jsonError('Role not authorized for machine operator scans', 403, 'FORBIDDEN');
      }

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
      const input = parsed.data;

      const employee = principal.employee;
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
        const preview = machineOperatorScanResponseSchema.parse({
          stage: 'machine',
          machine: machineDto,
        });
        return NextResponse.json(preview);
      }

      let person: z.infer<typeof personnelRowsSchema.element> | undefined;
      let badgeValid = false;
      let selectedOperator: { id: string; full_name: string; employee_code: string } | null = null;
      if (input.operatorCode) {
        const [qrBadge] = await readServiceRows(
          'badges',
          'is_active,entity_type,personnel_id,expires_at',
          'qr_code',
          input.operatorCode,
          badgeRowsSchema.element
        );
        const [rfidBadge] = qrBadge
          ? [undefined]
          : await readServiceRows(
              'badges',
              'is_active,entity_type,personnel_id,expires_at',
              'rfid_code',
              input.operatorCode,
              badgeRowsSchema.element
            );
        const badge = qrBadge ?? rfidBadge;
        if (
          !badge?.is_active ||
          badge.entity_type !== 'personnel' ||
          !badge.personnel_id ||
          (badge.expires_at && !dateIsCurrent(badge.expires_at, new Date()))
        ) {
          return jsonError(
            'Operator badge is invalid, expired, or not personnel',
            403,
            'BADGE_INVALID'
          );
        }
        badgeValid = true;
        [person] = await readServiceRows(
          'personnel',
          'emp_code,first_name,surname,job_title,status,medical_expiry,induction_expiry',
          'id',
          badge.personnel_id,
          personnelRowsSchema.element
        );
      } else if (input.operatorId) {
        const { data, error } = await supabase
          .from('operators')
          .select('id, full_name, employee_code')
          .eq('id', input.operatorId)
          .eq('active', true)
          .is('deleted_at', null)
          .maybeSingle();
        if (error) throw new Error(`Operator directory lookup failed: ${error.message}`);
        selectedOperator = data;
        if (!selectedOperator) {
          return jsonError('Selected operator is not active', 403, 'OPERATOR_INACTIVE');
        }
        [person] = await readServiceRows(
          'personnel',
          'emp_code,first_name,surname,job_title,status,medical_expiry,induction_expiry',
          'emp_code',
          selectedOperator.employee_code,
          personnelRowsSchema.element
        );
      }
      const now = new Date();
      if (person?.status?.toLowerCase() !== 'active') {
        return jsonError('Personnel record is not active', 403, 'OPERATOR_INACTIVE');
      }
      if (!matchesMachineType(person.job_title, machine.machine_type)) {
        return jsonError(
          `Operator job title does not match ${machine.machine_type}`,
          403,
          'MACHINE_TYPE_MISMATCH'
        );
      }
      const medicalValid = dateIsCurrent(person.medical_expiry, now);
      const inductionValid = dateIsCurrent(person.induction_expiry, now);
      if (!medicalValid || !inductionValid) {
        return jsonError(
          `Assignment blocked: ${[
            !medicalValid ? 'medical clearance missing or expired' : null,
            !inductionValid ? 'induction missing or expired' : null,
          ]
            .filter(Boolean)
            .join(' and ')}`,
          403,
          'OPERATOR_NOT_CLEARED'
        );
      }

      const { data: operator, error: operatorError } = selectedOperator
        ? { data: selectedOperator, error: null }
        : await supabase
            .from('operators')
            .select('id, full_name, employee_code')
            .eq('employee_code', person.emp_code)
            .eq('active', true)
            .is('deleted_at', null)
            .maybeSingle();
      if (operatorError)
        throw new Error(`Operator directory lookup failed: ${operatorError.message}`);
      if (!operator) {
        return jsonError(
          'Personnel badge has no active Control Room operator record',
          403,
          'OPERATOR_NOT_REGISTERED'
        );
      }

      let siteId = machine.site_id ?? input.siteId ?? null;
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
      const { data: site, error: siteError } = await supabase
        .from('sites')
        .select('id')
        .eq('id', siteId)
        .eq('active', true)
        .is('deleted_at', null)
        .maybeSingle();
      if (siteError) throw new Error(`Site lookup failed: ${siteError.message}`);
      if (!site) return jsonError('Selected site is not active or accessible', 403, 'SITE_INVALID');

      const shiftDate = getOperationalToday('Africa/Johannesburg');
      const shiftType = getCurrentShift(now, 'Africa/Johannesburg');

      // Attempt atomic database dispatch RPC if available in current schema environment
      if (typeof supabase.rpc === 'function') {
        try {
          const { data: rpcData, error: rpcError } = await supabase.rpc(
            'atomic_machine_operator_dispatch',
            {
              p_machine_id: machine.id,
              p_operator_id: operator.id,
              p_site_id: siteId,
              p_department_id: input.departmentId,
              p_shift_date: shiftDate,
              p_shift_type: shiftType,
              p_start_time: operationalTime(now),
              p_created_by: employee.id,
            }
          );

          if (!rpcError && rpcData && typeof rpcData === 'object') {
            const rpcObj = rpcData as {
              allowed?: boolean;
              code?: string;
              reason?: string;
              alreadyAssigned?: boolean;
              operationId?: string;
              machineCapabilities?: Record<string, boolean>;
            };

            if (rpcObj.allowed === false) {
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

            if (rpcObj.allowed === true && rpcObj.operationId) {
              const capabilities = {
                ...machineDto.capabilities,
                ...(rpcObj.machineCapabilities ?? {}),
              };

              const result = machineOperatorScanResponseSchema.parse({
                stage: 'assignment',
                machine: {
                  ...machineDto,
                  capabilities,
                },
                operator: { id: operator.id, name: operator.full_name },
                operationId: rpcObj.operationId,
                assignedAt: now.toISOString(),
                alreadyAssigned: Boolean(rpcObj.alreadyAssigned),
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
              if (!rpcObj.alreadyAssigned) {
                await updateTag(CACHE_TAGS.TABLE_MACHINE_OPERATIONS);
                await revalidateTagInRouteHandler(CACHE_TAGS.CONTROL_ROOM, 'max');
                await revalidateTagInRouteHandler(CACHE_TAGS.MACHINE_OPERATIONS, 'max');
              }
              return NextResponse.json(result, { status: rpcObj.alreadyAssigned ? 200 : 201 });
            }
          }
        } catch (rpcErr) {
          logError(rpcErr, { context: 'control_room_atomic_dispatch_rpc_fallback' });
        }
      }

      const { data: currentOperation, error: currentOperationError } = await supabase
        .from('machine_operations')
        .select('id, operator_id, site_id')
        .eq('department_id', input.departmentId)
        .eq('machine_id', machine.id)
        .eq('shift_date', shiftDate)
        .eq('shift_type', shiftType)
        .is('end_time', null)
        .limit(1)
        .maybeSingle();
      if (currentOperationError) {
        throw new Error(
          `Current machine assignment lookup failed: ${currentOperationError.message}`
        );
      }
      if (currentOperation) {
        if (currentOperation.operator_id === operator.id && currentOperation.site_id === siteId) {
          const alreadyAssigned = machineOperatorScanResponseSchema.parse({
            stage: 'assignment',
            machine: machineDto,
            operator: { id: operator.id, name: operator.full_name },
            operationId: currentOperation.id,
            assignedAt: now.toISOString(),
            alreadyAssigned: true,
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
          return NextResponse.json(alreadyAssigned);
        }
        return jsonError(
          'Machine already has an active operator this shift',
          409,
          'MACHINE_ASSIGNED'
        );
      }

      const { data: operation, error: insertError } = await supabase
        .from('machine_operations')
        .insert({
          department_id: input.departmentId,
          machine_id: machine.id,
          operator_id: operator.id,
          site_id: siteId,
          shift_date: shiftDate,
          shift_type: shiftType,
          start_time: operationalTime(now),
          created_by: employee.id,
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

      const result = machineOperatorScanResponseSchema.parse({
        stage: 'assignment',
        machine: machineDto,
        operator: { id: operator.id, name: operator.full_name },
        operationId: operation.id,
        assignedAt: now.toISOString(),
        alreadyAssigned: false,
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
      await updateTag(CACHE_TAGS.TABLE_MACHINE_OPERATIONS);
      await revalidateTagInRouteHandler(CACHE_TAGS.CONTROL_ROOM, 'max');
      await revalidateTagInRouteHandler(CACHE_TAGS.MACHINE_OPERATIONS, 'max');
      return NextResponse.json(result, { status: 201 });
    } catch (error) {
      logError(error, { context: 'control_room_machine_operator_scan' });
      return jsonError('Machine/operator scan could not be processed', 500, 'SCAN_FAILED');
    }
  });
}
