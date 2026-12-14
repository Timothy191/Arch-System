'use server';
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
  quickAddMineBlockSchema,
  saveHourlyLoadSchema,
  splitHourlyLoadSchema,
  updateExcavatorAssignmentConfigSchema,
  updateHourlyLoadExcavatorSchema,
  updateMachineSiteSchema,
} from '@repo/contract/schemas/form.schema';
import type {
  QuickAddMineBlockInput,
  SaveHourlyLoadInput,
  SplitHourlyLoadInput,
  UpdateExcavatorAssignmentConfigInput,
} from '@repo/contract/types/form.types';
import { cacheInvalidateTags } from '@repo/redis/cache';
import { type EmployeeSummary, getAuthenticatedEmployee } from '@repo/supabase';
import { createServiceRoleClient } from '@repo/supabase/service-role';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { withAsyncSpan } from '@/lib/observability/tracing';
import { assertReassignmentWritable, assertSitesWritable } from '@/lib/site-access';
import {
  deriveExcavatorDumperAssignments,
  formatExcavatorMaterial,
  type HourlyShift,
  isRegularMachineExcavatorActivity,
  normalizeQuickBlockFormat,
  parseExcavatorMaterial,
} from './loads-utils';

const _CONTROL_ROOM_SUPERVISOR_ROLES = ['admin', 'supervisor', 'control_room_operator'] as const;
const _CONTROL_ROOM_OPERATOR_ROLES = [
  'admin',
  'operator',
  'supervisor',
  'control_room_operator',
] as const;

async function invalidateHourlyLoadsCache(departmentId: string, tags: string[]): Promise<void> {
  try {
    await withAsyncSpan(
      'hourly_loads_cache_update',
      {
        department_id: departmentId,
        tag_count: tags.length,
      },
      async () => {
        await cacheInvalidateTags(tags);
      }
    );
  } catch {
    // Best-effort cache invalidation
  }
}

export async function syncExcavatorActivityFromHourlyLoads(
  serviceClient: ReturnType<typeof createServiceRoleClient>,
  params: {
    departmentId: string;
    excavatorId: string;
    loadDate: string;
    shiftType: HourlyShift;
    skipCacheInvalidation?: boolean;
  }
) {
  if (!serviceClient || typeof serviceClient.from !== 'function') {
    const principal = await getAuthenticatedEmployee();
    if (!principal?.employee) {
      throw new Error('Unauthorized');
    }
  }
  const { departmentId, excavatorId, loadDate, shiftType, skipCacheInvalidation } = params;
  if (!excavatorId) return;

  const [{ data: assignedLoads, error: loadsError }, { data: existingActivities }] =
    await Promise.all([
      serviceClient
        .from('hourly_loads')
        .select('id, machine_id, material_type, shift_type, excavator_id, total_loads')
        .eq('department_id', departmentId)
        .eq('load_date', loadDate)
        .eq('shift_type', shiftType)
        .eq('excavator_id', excavatorId),
      serviceClient
        .from('excavator_activity')
        .select('id, site_id, block_mined_id, material_type, operator_id')
        .eq('department_id', departmentId)
        .eq('machine_id', excavatorId)
        .eq('activity_date', loadDate)
        .eq('shift_type', shiftType)
        .order('created_at', { ascending: false }),
    ]);

  if (loadsError || !assignedLoads) return;

  const existingActivity = existingActivities?.[0] ?? null;

  if (assignedLoads.length === 0) {
    if (existingActivity) {
      await Promise.all([
        serviceClient
          .from('excavator_dumper_assignments')
          .delete()
          .eq('excavator_activity_id', existingActivity.id),
        serviceClient.from('excavator_activity').update({ loads: 0 }).eq('id', existingActivity.id),
      ]);
    }
    return;
  }

  const machineIds = Array.from(new Set([excavatorId, ...assignedLoads.map((l) => l.machine_id)]));
  const { data: machinesData } = await serviceClient
    .from('machines')
    .select('id, name, bin_factor, site_id')
    .in('id', machineIds);

  const excavatorMachine = machinesData?.find((m) => m.id === excavatorId);
  const derivedRows = deriveExcavatorDumperAssignments(
    assignedLoads,
    machinesData ?? [],
    excavatorId,
    shiftType
  );
  const totalExcavatorLoads = derivedRows.reduce((sum, r) => sum + r.totalLoads, 0);
  const effectiveMaterial =
    existingActivity?.material_type ?? assignedLoads[0]?.material_type ?? 'Waste';

  let activityId = existingActivity?.id ?? null;

  if (activityId) {
    await serviceClient
      .from('excavator_activity')
      .update({
        loads: totalExcavatorLoads,
        site_id: existingActivity?.site_id ?? excavatorMachine?.site_id ?? null,
        block_mined_id: existingActivity?.block_mined_id ?? null,
        material_type: effectiveMaterial,
      })
      .eq('id', activityId);
  } else {
    let operatorId: string | null = null;
    let opSiteId: string | null = excavatorMachine?.site_id ?? null;
    try {
      const { data: machineOps } = await serviceClient
        .from('machine_operations')
        .select('operator_id, site_id')
        .eq('department_id', departmentId)
        .eq('machine_id', excavatorId)
        .eq('shift_date', loadDate)
        .eq('shift_type', shiftType)
        .order('created_at', { ascending: false });
      if (machineOps?.[0]) {
        operatorId = machineOps[0].operator_id ?? null;
        opSiteId = machineOps[0].site_id ?? opSiteId;
      }
    } catch {
      // Optional operator lookup from machine_operations
    }

    const { data: insertedActivity, error: insertActivityErr } = await serviceClient
      .from('excavator_activity')
      .insert({
        department_id: departmentId,
        machine_id: excavatorId,
        operator_id: operatorId,
        activity_date: loadDate,
        shift_type: shiftType,
        site_id: opSiteId,
        material_type: effectiveMaterial,
        passes: 0,
        loads: totalExcavatorLoads,
      })
      .select('id')
      .single();

    if (insertActivityErr || !insertedActivity) return;
    activityId = insertedActivity.id;
  }

  await serviceClient
    .from('excavator_dumper_assignments')
    .delete()
    .eq('excavator_activity_id', activityId);

  if (derivedRows.length > 0) {
    await serviceClient.from('excavator_dumper_assignments').insert(
      derivedRows.map((row) => ({
        excavator_activity_id: activityId,
        dumper_machine_id: row.dumperMachineId,
        material_type: row.materialType,
        total_loads: row.totalLoads,
        total_bcm: row.totalBcm || null,
      }))
    );
  }

  if (!skipCacheInvalidation) {
    await invalidateHourlyLoadsCache(departmentId, [
      'table:excavator_activity',
      'table:excavator_dumper_assignments',
      `dept:${departmentId}`,
    ]);
  }
}

function assertDepartmentAccess(
  employee: EmployeeSummary | null | undefined,
  departmentId: string,
  allowedRoles: readonly string[]
): asserts employee is EmployeeSummary {
  if (
    !employee ||
    !allowedRoles.includes(employee.role) ||
    (employee.role !== 'admin' &&
      employee.department_id !== departmentId &&
      !employee.accessible_departments?.includes(departmentId))
  ) {
    throw new Error('Not authorized for this Control Room operation');
  }
}

export async function updateMachineSite(machineId: string, siteId: string | null) {
  // Always validate the user at the top
  const principal = await getAuthenticatedEmployee();
  if (!principal?.employee) {
    throw new Error('Unauthorized');
  }

  // AGENT-TRACE: Validate input parameters with @repo/contract schema
  const validated = updateMachineSiteSchema.parse({ machineId, siteId });

  const serviceClient = createServiceRoleClient();
  const { data: machine, error: machineError } = await serviceClient
    .from('machines')
    .select('department_id, site_id')
    .eq('id', validated.machineId)
    .maybeSingle();
  if (machineError) throw machineError;
  if (!machine) throw new Error('Machine not found');
  assertDepartmentAccess(principal.employee, machine.department_id, ['admin', 'supervisor']);
  await assertReassignmentWritable(serviceClient, principal.employee, {
    fromSiteId: machine.site_id ?? null,
    toSiteId: validated.siteId,
  });

  if (validated.siteId) {
    const { data: site, error: siteError } = await serviceClient
      .from('sites')
      .select('id')
      .eq('id', validated.siteId)
      .eq('active', true)
      .maybeSingle();
    if (siteError) throw siteError;
    if (!site) throw new Error('Active site not found');
  }

  // Use the service client only after checking the machine's owning department and role.
  const { error } = await serviceClient
    .from('machines')
    .update({ site_id: validated.siteId })
    .eq('id', validated.machineId)
    .eq('department_id', machine.department_id);

  if (error) {
    throw error;
  }

  await invalidateHourlyLoadsCache(machine.department_id, [
    'table:machines',
    `dept:${machine.department_id}`,
  ]);

  return { success: true };
}

type HourlyLoadServiceClient = ReturnType<typeof createServiceRoleClient>;
type HourlyLoadSaveData = z.infer<typeof saveHourlyLoadSchema>;
type AssignmentConfigData = z.infer<typeof updateExcavatorAssignmentConfigSchema>;
type QuickAddBlockData = z.infer<typeof quickAddMineBlockSchema>;
type UpdateLoadExcavatorData = z.infer<typeof updateHourlyLoadExcavatorSchema>;
type SplitLoadData = z.infer<typeof splitHourlyLoadSchema>;

async function trySyncExcavatorActivity(
  serviceClient: HourlyLoadServiceClient,
  params: {
    readonly departmentId: string;
    readonly excavatorId: string | null | undefined;
    readonly loadDate: string;
    readonly shiftType: HourlyShift;
    readonly skipCacheInvalidation?: boolean;
  }
): Promise<void> {
  if (!params.excavatorId) return;
  try {
    await syncExcavatorActivityFromHourlyLoads(serviceClient, {
      departmentId: params.departmentId,
      excavatorId: params.excavatorId,
      loadDate: params.loadDate,
      shiftType: params.shiftType,
      skipCacheInvalidation: params.skipCacheInvalidation,
    });
  } catch {
    // Best-effort excavator activity sync
  }
}

function resolveHourlyLoadMaterial(
  materialType: string | null | undefined
): 'Coal' | 'Waste' | null {
  if (materialType === 'Coal') return 'Coal';
  if (materialType === 'Waste') return 'Waste';
  return null;
}

async function authorizeAssignmentConfigChange(
  serviceClient: HourlyLoadServiceClient,
  employee: EmployeeSummary,
  validated: AssignmentConfigData
): Promise<string | null> {
  // Machines edited from this page may belong to another department (e.g. the
  // control-room page edits production excavators), so the authoritative key is
  // the machine id alone — the department gate is assertDepartmentAccess above.
  const { data: machineRow, error: machineLookupError } = await serviceClient
    .from('machines')
    .select('site_id')
    .eq('id', validated.excavatorId)
    .maybeSingle();
  if (machineLookupError) throw machineLookupError;
  if (!machineRow) throw new Error('Machine not found');

  const currentSiteId: string | null = machineRow.site_id ?? null;
  if (validated.siteId === undefined) {
    await assertSitesWritable(serviceClient, employee, [currentSiteId]);
    return currentSiteId;
  }
  await assertReassignmentWritable(serviceClient, employee, {
    fromSiteId: currentSiteId,
    toSiteId: validated.siteId,
  });
  const { error: siteUpdateError } = await serviceClient
    .from('machines')
    .update({ site_id: validated.siteId })
    .eq('id', validated.excavatorId);
  if (siteUpdateError) throw siteUpdateError;
  return currentSiteId;
}

function buildActivityMaterialState(
  existingActivity: { material_type?: string | null } | null,
  validated: AssignmentConfigData
) {
  const parsedExistingMaterial = parseExcavatorMaterial(existingActivity?.material_type);
  const nextCategory = validated.materialType ?? parsedExistingMaterial.category;
  const nextSubCategory =
    validated.materialSubCategory !== undefined
      ? validated.materialSubCategory
      : validated.materialType && validated.materialType !== parsedExistingMaterial.category
        ? null
        : parsedExistingMaterial.subCategory || null;
  const formattedActivityMaterial = formatExcavatorMaterial(nextCategory, nextSubCategory);
  return {
    formattedActivityMaterial,
    regularMachineMode: isRegularMachineExcavatorActivity(formattedActivityMaterial),
  };
}

function buildExistingActivityPatch(options: {
  readonly existingActivity: { site_id?: string | null; material_type?: string | null };
  readonly validated: AssignmentConfigData;
  readonly currentSiteId: string | null;
  readonly formattedActivityMaterial: string;
  readonly regularMachineMode: boolean;
}): Record<string, unknown> {
  const { existingActivity, validated, currentSiteId, regularMachineMode } = options;
  const patch: Record<string, unknown> = {};
  if (validated.siteId !== undefined) {
    patch.site_id = validated.siteId;
  } else if (!existingActivity.site_id && currentSiteId) {
    patch.site_id = currentSiteId;
  }
  if (regularMachineMode) {
    patch.block_mined_id = null;
  } else if (validated.blockMinedId !== undefined) {
    patch.block_mined_id = validated.blockMinedId;
  }
  if (validated.materialType !== undefined || validated.materialSubCategory !== undefined) {
    patch.material_type = options.formattedActivityMaterial;
    if (regularMachineMode) {
      patch.notes = `Regular machine activity (${options.formattedActivityMaterial})`;
    }
  }
  return patch;
}

async function persistAssignmentConfigActivity(options: {
  readonly serviceClient: HourlyLoadServiceClient;
  readonly validated: AssignmentConfigData;
  readonly existingActivity: {
    id: string;
    site_id?: string | null;
    material_type?: string | null;
  } | null;
  readonly currentSiteId: string | null;
  readonly formattedActivityMaterial: string;
  readonly regularMachineMode: boolean;
}): Promise<void> {
  const { serviceClient, validated, existingActivity } = options;
  if (existingActivity) {
    const patch = buildExistingActivityPatch({
      existingActivity,
      validated,
      currentSiteId: options.currentSiteId,
      formattedActivityMaterial: options.formattedActivityMaterial,
      regularMachineMode: options.regularMachineMode,
    });
    if (Object.keys(patch).length > 0) {
      await serviceClient
        .from('excavator_activity')
        .update(patch)
        .eq('id', existingActivity.id)
        .eq('department_id', validated.departmentId);
    }
    return;
  }

  await serviceClient.from('excavator_activity').insert({
    department_id: validated.departmentId,
    machine_id: validated.excavatorId,
    activity_date: validated.loadDate,
    shift_type: validated.shiftType,
    site_id: validated.siteId !== undefined ? validated.siteId : options.currentSiteId,
    block_mined_id: options.regularMachineMode ? null : (validated.blockMinedId ?? null),
    material_type: options.formattedActivityMaterial,
    notes: options.regularMachineMode
      ? `Regular machine activity (${options.formattedActivityMaterial})`
      : null,
    passes: 0,
    loads: 0,
  });
}

function parseAssignmentConfigInput(
  rawInput: UpdateExcavatorAssignmentConfigInput
): AssignmentConfigData {
  const normalizedInput: UpdateExcavatorAssignmentConfigInput = {
    ...rawInput,
    materialSubCategory: rawInput.materialSubCategory === '' ? null : rawInput.materialSubCategory,
  };
  return updateExcavatorAssignmentConfigSchema.parse(normalizedInput);
}

async function loadAssignmentConfigActivity(options: {
  readonly serviceClient: HourlyLoadServiceClient;
  readonly validated: AssignmentConfigData;
  readonly hourlyLoadMaterial: 'Coal' | 'Waste' | null;
}): Promise<{ id: string; site_id?: string | null; material_type?: string | null } | null> {
  const { serviceClient, validated, hourlyLoadMaterial } = options;
  const [, { data: existingActivities }] = await Promise.all([
    hourlyLoadMaterial
      ? serviceClient
          .from('hourly_loads')
          .update({ material_type: hourlyLoadMaterial })
          .eq('department_id', validated.departmentId)
          .eq('excavator_id', validated.excavatorId)
          .eq('load_date', validated.loadDate)
          .eq('shift_type', validated.shiftType)
          .eq('is_locked', false)
      : Promise.resolve(null),
    serviceClient
      .from('excavator_activity')
      .select('id, site_id, block_mined_id, material_type')
      .eq('department_id', validated.departmentId)
      .eq('machine_id', validated.excavatorId)
      .eq('activity_date', validated.loadDate)
      .eq('shift_type', validated.shiftType)
      .order('created_at', { ascending: false }),
  ]);
  return existingActivities?.[0] ?? null;
}

async function finalizeAssignmentConfigWrite(
  serviceClient: HourlyLoadServiceClient,
  validated: AssignmentConfigData
): Promise<void> {
  await trySyncExcavatorActivity(serviceClient, {
    departmentId: validated.departmentId,
    excavatorId: validated.excavatorId,
    loadDate: validated.loadDate,
    shiftType: validated.shiftType,
    skipCacheInvalidation: true,
  });
  await invalidateHourlyLoadsCache(validated.departmentId, [
    'table:machines',
    'table:excavator_activity',
    'table:excavator_dumper_assignments',
    `dept:${validated.departmentId}`,
  ]);
}

export async function updateExcavatorAssignmentConfig(
  rawInput: UpdateExcavatorAssignmentConfigInput
) {
  return withAsyncSpan(
    'excavator_assignment_config_update',
    {
      department_id: rawInput.departmentId,
      excavator_id: rawInput.excavatorId,
      load_date: rawInput.loadDate,
      shift_type: rawInput.shiftType,
    },
    async () => {
      const principal = await getAuthenticatedEmployee();
      if (!principal?.employee) {
        throw new Error('Unauthorized');
      }

      const validated = parseAssignmentConfigInput(rawInput);
      assertDepartmentAccess(principal.employee, validated.departmentId, [
        'admin',
        'operator',
        'supervisor',
        'manager',
      ]);

      const serviceClient = createServiceRoleClient();
      const hourlyLoadMaterial = resolveHourlyLoadMaterial(validated.materialType);
      const currentSiteId = await authorizeAssignmentConfigChange(
        serviceClient,
        principal.employee,
        validated
      );
      const existingActivity = await loadAssignmentConfigActivity({
        serviceClient,
        validated,
        hourlyLoadMaterial,
      });

      const { formattedActivityMaterial, regularMachineMode } = buildActivityMaterialState(
        existingActivity,
        validated
      );
      await persistAssignmentConfigActivity({
        serviceClient,
        validated,
        existingActivity,
        currentSiteId,
        formattedActivityMaterial,
        regularMachineMode,
      });

      await finalizeAssignmentConfigWrite(serviceClient, validated);
      return { success: true };
    }
  );
}

async function fetchActiveSiteName(
  serviceClient: HourlyLoadServiceClient,
  siteId: string
): Promise<string | null> {
  const { data: siteRow, error: siteError } = await serviceClient
    .from('sites')
    .select('id, name')
    .eq('id', siteId)
    .eq('active', true)
    .maybeSingle();
  if (siteError) {
    throw new Error('Failed to verify site for mine block');
  }
  if (!siteRow) {
    throw new Error('Active site not found');
  }
  return siteRow.name ?? null;
}

async function findActiveMineBlockByCode(
  serviceClient: HourlyLoadServiceClient,
  formattedCode: string
) {
  const { data: existingBlock } = await serviceClient
    .from('mine_blocks')
    .select('id, name, code, site_id')
    .eq('code', formattedCode)
    .eq('active', true)
    .maybeSingle();
  return existingBlock;
}

async function insertMineBlockRecord(
  serviceClient: HourlyLoadServiceClient,
  validated: QuickAddBlockData,
  formatted: { readonly formattedName: string; readonly formattedCode: string }
) {
  const { data: insertedBlock, error: insertError } = await serviceClient
    .from('mine_blocks')
    .insert({
      name: formatted.formattedName,
      code: formatted.formattedCode,
      site_id: validated.siteId || null,
      active: true,
    })
    .select('id, name, code, site_id')
    .single();
  if (insertError || !insertedBlock) {
    throw new Error('Failed to quick-add mine block');
  }
  return insertedBlock;
}

export async function quickAddMineBlock(rawInput: QuickAddMineBlockInput) {
  return withAsyncSpan(
    'mine_block_quick_add',
    {
      department_id: rawInput.departmentId,
      site_id: rawInput.siteId ?? 'unassigned',
    },
    async () => {
      const principal = await getAuthenticatedEmployee();
      if (!principal?.employee) {
        throw new Error('Unauthorized');
      }

      const validated = quickAddMineBlockSchema.parse(rawInput);
      assertDepartmentAccess(principal.employee, validated.departmentId, [
        'admin',
        'operator',
        'supervisor',
      ]);

      const serviceClient = createServiceRoleClient();
      await assertSitesWritable(serviceClient, principal.employee, [validated.siteId]);

      const siteName = validated.siteId
        ? await fetchActiveSiteName(serviceClient, validated.siteId)
        : null;
      const formatted = normalizeQuickBlockFormat(validated.name, validated.code, siteName);

      const existingBlock = await findActiveMineBlockByCode(serviceClient, formatted.formattedCode);
      if (existingBlock) {
        return { success: true, block: existingBlock };
      }

      const insertedBlock = await insertMineBlockRecord(serviceClient, validated, formatted);
      await invalidateHourlyLoadsCache(validated.departmentId, [
        'table:mine_blocks',
        `dept:${validated.departmentId}`,
      ]);
      return { success: true, block: insertedBlock };
    }
  );
}

async function applyHourlyLoadExcavatorUpdate(
  serviceClient: HourlyLoadServiceClient,
  validated: UpdateLoadExcavatorData,
  loadId?: string | null
): Promise<void> {
  if (loadId && !loadId.startsWith('local-')) {
    const { data, error } = await serviceClient
      .from('hourly_loads')
      .update({ excavator_id: validated.excavatorId })
      .eq('id', loadId)
      .eq('department_id', validated.departmentId)
      .eq('machine_id', validated.machineId)
      .eq('load_date', validated.loadDate)
      .eq('shift_type', validated.shiftType)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      throw new Error('Hourly load not found for the selected department, machine, date and shift');
    }
    return;
  }

  const { error } = await serviceClient
    .from('hourly_loads')
    .update({ excavator_id: validated.excavatorId })
    .eq('department_id', validated.departmentId)
    .eq('machine_id', validated.machineId)
    .eq('load_date', validated.loadDate)
    .eq('shift_type', validated.shiftType);
  if (error) throw error;
}

export async function updateHourlyLoadExcavator(
  departmentId: string,
  machineId: string,
  loadDate: string,
  shiftType: 'day' | 'night',
  excavatorId: string | null,
  loadId?: string | null
) {
  return withAsyncSpan(
    'hourly_loads_update',
    {
      department_id: departmentId,
      machine_id: machineId,
      load_date: loadDate,
      shift_type: shiftType,
    },
    async () => {
      const principal = await getAuthenticatedEmployee();
      if (!principal?.employee) {
        throw new Error('Unauthorized');
      }

      const validated = updateHourlyLoadExcavatorSchema.parse({
        departmentId,
        machineId,
        loadDate,
        shiftType,
        excavatorId,
      });
      assertDepartmentAccess(principal.employee, validated.departmentId, [
        'admin',
        'operator',
        'supervisor',
      ]);

      const serviceClient = createServiceRoleClient();
      await applyHourlyLoadExcavatorUpdate(serviceClient, validated, loadId);
      await trySyncExcavatorActivity(serviceClient, {
        departmentId: validated.departmentId,
        excavatorId: validated.excavatorId,
        loadDate: validated.loadDate,
        shiftType: validated.shiftType,
      });

      return { success: true };
    }
  );
}

function buildSplitLoadPayload(validated: SplitLoadData) {
  return {
    p_department_id: validated.departmentId,
    p_machine_id: validated.machineId,
    p_load_date: validated.loadDate,
    p_shift_type: validated.shiftType,
    p_start_hour: validated.startHour,
    p_excavator_id: validated.excavatorId,
    p_material_type: validated.materialType,
    p_previous_load_id:
      validated.previousLoadId && !validated.previousLoadId.startsWith('local-')
        ? validated.previousLoadId
        : null,
  };
}

export async function splitMachineHourlyLoad(input: SplitHourlyLoadInput) {
  return withAsyncSpan(
    'hourly_loads_update',
    {
      department_id: input.departmentId ?? '',
      machine_id: input.machineId ?? '',
      load_date: input.loadDate ?? '',
      shift_type: input.shiftType ?? '',
    },
    async () => {
      const principal = await getAuthenticatedEmployee();
      if (!principal?.employee) {
        throw new Error('Unauthorized');
      }

      const validated = splitHourlyLoadSchema.parse(input);
      assertDepartmentAccess(principal.employee, validated.departmentId, [
        'admin',
        'operator',
        'supervisor',
      ]);

      const serviceClient = createServiceRoleClient();
      const { data, error } = await serviceClient.rpc(
        'atomic_split_hourly_load',
        buildSplitLoadPayload(validated)
      );
      if (error) throw error;
      const newLoad = data?.[0];
      if (!newLoad) {
        throw new Error('Hourly-load split RPC returned no new segment');
      }

      await trySyncExcavatorActivity(serviceClient, {
        departmentId: validated.departmentId,
        excavatorId: validated.excavatorId,
        loadDate: validated.loadDate,
        shiftType: validated.shiftType,
      });

      return { success: true, newLoad };
    }
  );
}

function buildHourlyLoadCleanPatch(
  validated: HourlyLoadSaveData,
  employeeId: string
): Record<string, unknown> {
  const cleanPatch: Record<string, unknown> = {};
  for (let i = 1; i <= 12; i++) {
    const prop = `hour_${i.toString().padStart(2, '0')}` as keyof typeof validated.patch;
    if (validated.patch[prop] !== undefined) {
      cleanPatch[prop] = validated.patch[prop];
    }
  }
  if (validated.patch.material_type !== undefined) {
    cleanPatch.material_type = validated.patch.material_type;
  }
  if ('excavator_id' in validated.patch) {
    cleanPatch.excavator_id = validated.patch.excavator_id ? validated.patch.excavator_id : null;
  }
  cleanPatch.updated_by = employeeId;
  cleanPatch.updated_at = new Date().toISOString();
  return cleanPatch;
}

async function applyExistingLoadIdUpdate(
  serviceClient: HourlyLoadServiceClient,
  validated: HourlyLoadSaveData,
  cleanPatch: Record<string, unknown>
) {
  const { data: updated, error: updateError } = await serviceClient
    .from('hourly_loads')
    .update(cleanPatch)
    .eq('id', validated.loadId as string)
    .eq('department_id', validated.departmentId)
    .eq('machine_id', validated.machineId)
    .eq('load_date', validated.loadDate)
    .eq('shift_type', validated.shiftType)
    .select('*')
    .maybeSingle();
  if (updateError) throw updateError;
  if (!updated) {
    throw new Error('Hourly load not found for the selected department, machine, date and shift');
  }

  await invalidateHourlyLoadsCache(validated.departmentId, [
    'table:hourly_loads',
    `dept:${validated.departmentId}`,
  ]);

  const syncedExcavatorId =
    (updated.excavator_id as string | null) ?? (cleanPatch.excavator_id as string | null) ?? null;
  await trySyncExcavatorActivity(serviceClient, {
    departmentId: validated.departmentId,
    excavatorId: syncedExcavatorId,
    loadDate: validated.loadDate,
    shiftType: validated.shiftType,
  });

  return { success: true as const, load: updated };
}

async function applyUnlockedLoadUpdate(
  serviceClient: HourlyLoadServiceClient,
  validated: HourlyLoadSaveData,
  cleanPatch: Record<string, unknown>,
  target: { id: string; excavator_id?: string | null }
) {
  const previousExcavatorId = target.excavator_id ?? null;
  const { data: updated, error: updateError } = await serviceClient
    .from('hourly_loads')
    .update(cleanPatch)
    .eq('id', target.id)
    .eq('department_id', validated.departmentId)
    .eq('load_date', validated.loadDate)
    .select('*')
    .maybeSingle();
  if (updateError) throw updateError;
  if (!updated) {
    throw new Error('Failed to update existing hourly load record');
  }

  await invalidateHourlyLoadsCache(validated.departmentId, [
    'table:hourly_loads',
    `dept:${validated.departmentId}`,
  ]);

  const excavatorIdsToSync = new Set<string>();
  if (previousExcavatorId) excavatorIdsToSync.add(previousExcavatorId);
  if (updated.excavator_id) excavatorIdsToSync.add(updated.excavator_id as string);
  for (const excavatorId of excavatorIdsToSync) {
    await trySyncExcavatorActivity(serviceClient, {
      departmentId: validated.departmentId,
      excavatorId,
      loadDate: validated.loadDate,
      shiftType: validated.shiftType,
    });
  }

  return { success: true as const, load: updated };
}

async function resolveOrCreateDailyLog(
  serviceClient: HourlyLoadServiceClient,
  validated: HourlyLoadSaveData,
  employeeId: string
): Promise<string> {
  const { data: existingDailyLog, error: dailyLogError } = await serviceClient
    .from('daily_logs')
    .select('id, log_date')
    .eq('department_id', validated.departmentId)
    .eq('log_date', validated.loadDate)
    .eq('shift', validated.shiftType)
    .maybeSingle();
  if (dailyLogError) throw dailyLogError;
  if (existingDailyLog) return existingDailyLog.id;

  const { data: newDailyLog, error: createLogErr } = await serviceClient
    .from('daily_logs')
    .insert({
      department_id: validated.departmentId,
      log_date: validated.loadDate,
      shift: validated.shiftType,
      created_by: employeeId,
      notes: null,
    })
    .select('id, log_date')
    .single();
  if (!createLogErr) return newDailyLog.id;

  const { data: retryLog, error: retryErr } = await serviceClient
    .from('daily_logs')
    .select('id, log_date')
    .eq('department_id', validated.departmentId)
    .eq('log_date', validated.loadDate)
    .eq('shift', validated.shiftType)
    .maybeSingle();
  if (retryErr || !retryLog) {
    throw createLogErr;
  }
  return retryLog.id;
}

function buildHourlyLoadInsertPayload(options: {
  readonly validated: HourlyLoadSaveData;
  readonly cleanPatch: Record<string, unknown>;
  readonly dailyLogId: string;
  readonly employeeId: string;
}) {
  const { validated, cleanPatch } = options;
  return {
    department_id: validated.departmentId,
    machine_id: validated.machineId,
    load_date: validated.loadDate,
    shift_type: validated.shiftType,
    daily_log_id: options.dailyLogId,
    daily_log_date: validated.loadDate,
    start_hour: 1,
    end_hour: 12,
    is_locked: false,
    material_type: (cleanPatch.material_type as string) ?? 'Waste',
    excavator_id: (cleanPatch.excavator_id as string | null) ?? null,
    created_by: options.employeeId,
    updated_by: options.employeeId,
    hour_01: 0,
    hour_02: 0,
    hour_03: 0,
    hour_04: 0,
    hour_05: 0,
    hour_06: 0,
    hour_07: 0,
    hour_08: 0,
    hour_09: 0,
    hour_10: 0,
    hour_11: 0,
    hour_12: 0,
    ...cleanPatch,
  };
}

async function insertNewHourlyLoad(
  serviceClient: HourlyLoadServiceClient,
  validated: HourlyLoadSaveData,
  cleanPatch: Record<string, unknown>,
  dailyLogId: string,
  employeeId: string
) {
  const { data: inserted, error: insertError } = await serviceClient
    .from('hourly_loads')
    .insert(buildHourlyLoadInsertPayload({ validated, cleanPatch, dailyLogId, employeeId }))
    .select('*')
    .single();
  if (insertError) throw insertError;

  await invalidateHourlyLoadsCache(validated.departmentId, [
    'table:hourly_loads',
    'table:daily_logs',
    `dept:${validated.departmentId}`,
  ]);
  await trySyncExcavatorActivity(serviceClient, {
    departmentId: validated.departmentId,
    excavatorId: inserted?.excavator_id as string | undefined,
    loadDate: validated.loadDate,
    shiftType: validated.shiftType,
  });

  return { success: true as const, load: inserted };
}

function fetchUnlockedHourlyLoads(
  serviceClient: HourlyLoadServiceClient,
  validated: HourlyLoadSaveData
) {
  return serviceClient
    .from('hourly_loads')
    .select('*')
    .eq('department_id', validated.departmentId)
    .eq('machine_id', validated.machineId)
    .eq('load_date', validated.loadDate)
    .eq('shift_type', validated.shiftType)
    .eq('is_locked', false)
    .order('start_hour', { ascending: true });
}

function parseSaveHourlyLoadInput(
  input: SaveHourlyLoadInput,
  span?: { setAttributes?: (attributes: Record<string, string>) => void }
): HourlyLoadSaveData {
  const validated = saveHourlyLoadSchema.parse(input);
  span?.setAttributes?.({
    department_id: validated.departmentId,
    machine_id: validated.machineId,
    load_date: validated.loadDate,
    shift_type: validated.shiftType,
  });
  return validated;
}

export async function saveHourlyLoad(input: SaveHourlyLoadInput) {
  return withAsyncSpan(
    'hourly_loads_update',
    {
      department_id: input.departmentId ?? '',
      machine_id: input.machineId ?? '',
      load_date: input.loadDate ?? '',
      shift_type: input.shiftType ?? '',
    },
    async (span) => {
      const principal = await getAuthenticatedEmployee();
      if (!principal?.employee) {
        throw new Error('Unauthorized');
      }

      const validated = parseSaveHourlyLoadInput(input, span);
      assertDepartmentAccess(principal.employee, validated.departmentId, [
        'admin',
        'operator',
        'supervisor',
      ]);

      const serviceClient = createServiceRoleClient();
      const cleanPatch = buildHourlyLoadCleanPatch(validated, principal.employee.id);

      if (validated.loadId && !validated.loadId.startsWith('local-')) {
        return applyExistingLoadIdUpdate(serviceClient, validated, cleanPatch);
      }

      const { data: existingRows, error: findError } = await fetchUnlockedHourlyLoads(
        serviceClient,
        validated
      );
      if (findError) throw findError;

      const target = existingRows?.[0];
      if (target) {
        return applyUnlockedLoadUpdate(serviceClient, validated, cleanPatch, target);
      }

      const dailyLogId = await resolveOrCreateDailyLog(
        serviceClient,
        validated,
        principal.employee.id
      );
      return insertNewHourlyLoad(
        serviceClient,
        validated,
        cleanPatch,
        dailyLogId,
        principal.employee.id
      );
    }
  );
}

const saveHourlyLoadMachineOpSchema = z.object({
  departmentId: z.uuid(),
  machineId: z.uuid(),
  shiftDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  shiftType: z.enum(['day', 'night']),
  operatorId: z.uuid().nullable().optional(),
  stopSmr: z.number().min(0).nullable().optional(),
  startSmr: z.number().min(0).nullable().optional(),
});

type MachineOperationData = z.infer<typeof saveHourlyLoadMachineOpSchema>;

function buildMachineOperationPatch(
  existing: { start_smu: number | null },
  data: MachineOperationData
): Record<string, unknown> {
  const updatePatch: Record<string, unknown> = {};
  if (data.operatorId !== undefined) updatePatch.operator_id = data.operatorId;
  if (data.stopSmr !== undefined) updatePatch.end_smu = data.stopSmr;
  if (existing.start_smu == null && data.startSmr != null) {
    updatePatch.start_smu = data.startSmr;
  }
  return updatePatch;
}

async function revalidateMachineOperationSurfaces(): Promise<void> {
  revalidatePath('/control-room/machine-operations');
  revalidatePath('/control-room/hourly-loads');
}

async function updateExistingMachineOperation(
  serviceClient: HourlyLoadServiceClient,
  data: MachineOperationData,
  existing: { id: string; start_smu: number | null }
) {
  const { data: updated, error: updateError } = await serviceClient
    .from('machine_operations')
    .update(buildMachineOperationPatch(existing, data))
    .eq('id', existing.id)
    .select('id, machine_id, operator_id, start_smu, end_smu, shift_type')
    .single();
  if (updateError) throw updateError;

  await invalidateHourlyLoadsCache(data.departmentId, [
    'table:machine_operations',
    'table:hourly_loads',
    `dept:${data.departmentId}`,
  ]);
  await revalidateMachineOperationSurfaces();
  return { success: true as const, operation: updated };
}

async function insertMachineOperation(
  serviceClient: HourlyLoadServiceClient,
  data: MachineOperationData
) {
  const { data: inserted, error: insertError } = await serviceClient
    .from('machine_operations')
    .insert({
      department_id: data.departmentId,
      machine_id: data.machineId,
      operator_id: data.operatorId ?? null,
      shift_date: data.shiftDate,
      shift_type: data.shiftType,
      start_time: data.shiftType === 'day' ? '06:00' : '18:00',
      start_smu: data.startSmr ?? data.stopSmr ?? null,
      end_smu: data.stopSmr ?? null,
    } as never)
    .select('id, machine_id, operator_id, start_smu, end_smu, shift_type')
    .single();
  if (insertError) throw insertError;

  await invalidateHourlyLoadsCache(data.departmentId, [
    'table:machine_operations',
    'table:hourly_loads',
    `dept:${data.departmentId}`,
  ]);
  await revalidateMachineOperationSurfaces();
  return { success: true as const, operation: inserted };
}

export async function saveHourlyLoadMachineOperation(
  input: z.infer<typeof saveHourlyLoadMachineOpSchema>
) {
  const principal = await getAuthenticatedEmployee();
  if (!principal?.employee) {
    throw new Error('Unauthorized');
  }
  const role = principal.employee.role ?? '';
  if (!(_CONTROL_ROOM_OPERATOR_ROLES as readonly string[]).includes(role)) {
    throw new Error('Insufficient permissions to update machine operation');
  }

  const parsed = saveHourlyLoadMachineOpSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? 'Invalid machine operation input');
  }

  const data = parsed.data;
  const serviceClient = createServiceRoleClient();
  const { data: existingRows, error: fetchError } = await serviceClient
    .from('machine_operations')
    .select('id, operator_id, start_smu, end_smu')
    .eq('department_id', data.departmentId)
    .eq('machine_id', data.machineId)
    .eq('shift_date', data.shiftDate)
    .eq('shift_type', data.shiftType)
    .order('created_at', { ascending: false })
    .limit(1);
  if (fetchError) throw fetchError;

  const existing = existingRows?.[0];
  if (existing) {
    return updateExistingMachineOperation(serviceClient, data, existing);
  }
  return insertMachineOperation(serviceClient, data);
}
