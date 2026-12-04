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

import { plantInventoryItemsSchema, plantInventoryUsageSchema } from '@repo/contract';
import { cacheInvalidateTags } from '@repo/redis';
import { getAuthenticatedEmployee } from '@repo/supabase';
import { createServerSupabaseClient } from '@repo/supabase/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import {
  computeStockAutomatedFlags,
  type PlantInventoryCategory,
  type PlantInventoryStockItemRecord,
  type PlantInventoryUsageEntryRecord,
  type PlantStockStatusFlag,
} from './stock-flags';

const updatePlantInventoryAmountsSchema = z.object({
  id: z.string().trim().min(1, 'Item ID is required'),
  code: z.string().trim().min(1, 'Item code is required').max(80),
  amountRequired: z.number().finite().min(0),
  amountPresent: z.number().finite().min(0),
});

interface UntypedTableBuilder {
  select: (columns: string) => {
    order: (
      col: string,
      opts?: { ascending?: boolean }
    ) => Promise<{ data: unknown[] | null; error: { message: string } | null }> & {
      limit: (n: number) => Promise<{ data: unknown[] | null; error: { message: string } | null }>;
    };
    maybeSingle: () => Promise<{ data: unknown | null; error: { message: string } | null }>;
  };
  upsert: (
    values: Record<string, unknown>,
    opts?: { onConflict?: string }
  ) => {
    select: (columns: string) => {
      maybeSingle: () => Promise<{ data: unknown | null; error: { message: string } | null }>;
    };
  };
  update: (values: Record<string, unknown>) => {
    eq: (
      col: string,
      val: string
    ) => Promise<{ data: unknown | null; error: { message: string } | null }>;
  };
  insert: (
    values: Record<string, unknown>
  ) => Promise<{ data: unknown | null; error: { message: string } | null }>;
}

function fromTable(supabase: unknown, table: string): UntypedTableBuilder {
  return (supabase as { from: (t: string) => UntypedTableBuilder }).from(table);
}

function invalidatePlantInventoryCache() {
  cacheInvalidateTags(['plant-inventory', 'department:plant-inventory']).catch(() => undefined);
  revalidatePath('/plant-inventory');
  revalidatePath('/plant-inventory/daily-log');
  revalidatePath('/plant-inventory/machines');
  revalidatePath('/plant-inventory/history');
  revalidatePath('/plant-inventory/tools');
  revalidatePath('/plant-inventory/reports');
}

export async function getPlantInventoryWorkspaceData(): Promise<{
  items: PlantInventoryStockItemRecord[];
  usage: PlantInventoryUsageEntryRecord[];
  source: 'live';
} | null> {
  try {
    const supabase = await createServerSupabaseClient();
    const [{ data: itemsData, error: itemsErr }, { data: usageData, error: usageErr }] =
      await Promise.all([
        fromTable(supabase, 'plant_inventory_items')
          .select(
            'id, stock, code, category, description, plant_equipment, unit, amount_required, amount_present, shortfall_amount, surplus_amount, coverage_pct, needs_replenishment, stock_status'
          )
          .order('created_at', { ascending: true }),
        fromTable(supabase, 'plant_inventory_usage')
          .select(
            'id, item_id, stock_code, stock_name, usage_date, shift, amount_used, unit, circuit_area, plant_equipment, description, logged_by'
          )
          .order('usage_date', { ascending: false })
          .limit(100),
      ]);

    if (itemsErr || !itemsData || itemsData.length === 0) {
      return null;
    }

    const items: PlantInventoryStockItemRecord[] = (
      itemsData as Array<{
        id: string;
        stock: string;
        code: string;
        category: PlantInventoryCategory;
        description: string;
        plant_equipment: string;
        unit: string;
        amount_required: number;
        amount_present: number;
        shortfall_amount?: number;
        surplus_amount?: number;
        coverage_pct?: number;
        needs_replenishment?: boolean;
        stock_status?: PlantStockStatusFlag;
      }>
    ).map((row) => {
      const req = Number(row.amount_required) || 0;
      const pres = Number(row.amount_present) || 0;
      const flags = computeStockAutomatedFlags(req, pres);
      return {
        id: row.id,
        stock: row.stock,
        code: row.code,
        category: row.category,
        description: row.description,
        amountRequired: req,
        amountPresent: pres,
        unit: row.unit || 'units',
        plantEquipment: row.plant_equipment,
        shortfallAmount:
          row.shortfall_amount !== undefined ? Number(row.shortfall_amount) : flags.shortfallAmount,
        surplusAmount:
          row.surplus_amount !== undefined ? Number(row.surplus_amount) : flags.surplusAmount,
        coveragePct: row.coverage_pct !== undefined ? Number(row.coverage_pct) : flags.coveragePct,
        needsReplenishment:
          row.needs_replenishment !== undefined
            ? Boolean(row.needs_replenishment)
            : flags.needsReplenishment,
        stockStatus: row.stock_status ?? flags.stockStatus,
      };
    });

    const usage: PlantInventoryUsageEntryRecord[] =
      !usageErr && usageData
        ? (
            usageData as Array<{
              id: string;
              item_id: string | null;
              stock_code: string;
              stock_name: string;
              usage_date: string;
              shift: 'Day' | 'Night';
              amount_used: number;
              unit: string;
              circuit_area: string;
              plant_equipment: string;
              description: string;
              logged_by: string;
            }>
          ).map((u) => ({
            id: u.id,
            date: u.usage_date,
            shift: u.shift,
            stockId: u.item_id ?? u.stock_code,
            stock: u.stock_name,
            description: u.description,
            amountUsed: Number(u.amount_used) || 0,
            unit: u.unit || 'units',
            circuitArea: u.circuit_area,
            plantEquipment: u.plant_equipment,
            loggedBy: u.logged_by,
          }))
        : [];

    return { items, usage, source: 'live' };
  } catch {
    return null;
  }
}

export async function upsertPlantInventoryItemAction(input: {
  stock: string;
  code: string;
  category: PlantInventoryCategory;
  description: string;
  amountRequired: number;
  amountPresent: number;
  unit: string;
  plantEquipment: string;
}): Promise<{ success: boolean; item?: PlantInventoryStockItemRecord; error?: string }> {
  try {
    const supabase = await createServerSupabaseClient();
    const authEmployee = await getAuthenticatedEmployee().catch(() => null);
    if (!authEmployee?.employee) {
      return { success: false, error: 'Unauthorized: valid session required.' };
    }
    const employeeId = authEmployee.employee.id;

    const parsed = plantInventoryItemsSchema.safeParse({
      stock: input.stock.trim(),
      code: input.code.trim().toUpperCase(),
      category: input.category,
      description: input.description.trim(),
      plant_equipment: input.plantEquipment.trim(),
      unit: input.unit.trim() || 'units',
      amount_required: Number(input.amountRequired),
      amount_present: Number(input.amountPresent),
    });

    if (!parsed.success) {
      return {
        success: false,
        error: `Validation failed: ${parsed.error.issues.map((i) => i.message).join('; ')}`,
      };
    }

    const { data: deptRow } = await supabase
      .from('departments')
      .select('id')
      .eq('name', 'plant-inventory')
      .maybeSingle();
    const departmentId = (deptRow as { id?: string } | null)?.id ?? null;

    const { data, error } = await fromTable(supabase, 'plant_inventory_items')
      .upsert(
        {
          stock: parsed.data.stock,
          code: parsed.data.code,
          category: parsed.data.category,
          description: parsed.data.description,
          amount_required: parsed.data.amount_required,
          amount_present: parsed.data.amount_present,
          unit: parsed.data.unit,
          plant_equipment: parsed.data.plant_equipment,
          ...(departmentId ? { department_id: departmentId } : {}),
          ...(employeeId ? { updated_by: employeeId } : {}),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'code' }
      )
      .select(
        'id, stock, code, category, description, plant_equipment, unit, amount_required, amount_present, shortfall_amount, surplus_amount, coverage_pct, needs_replenishment, stock_status'
      )
      .maybeSingle();

    invalidatePlantInventoryCache();

    if (error || !data) {
      return {
        success: false,
        error: error?.message || 'Failed to save inventory item.',
      };
    }

    const row = data as {
      id: string;
      stock: string;
      code: string;
      category: PlantInventoryCategory;
      description: string;
      plant_equipment: string;
      unit: string;
      amount_required: number;
      amount_present: number;
      shortfall_amount?: number;
      surplus_amount?: number;
      coverage_pct?: number;
      needs_replenishment?: boolean;
      stock_status?: PlantStockStatusFlag;
    };
    const req = Number(row.amount_required) || 0;
    const pres = Number(row.amount_present) || 0;
    const flags = computeStockAutomatedFlags(req, pres);

    return {
      success: true,
      item: {
        id: row.id,
        stock: row.stock,
        code: row.code,
        category: row.category,
        description: row.description,
        amountRequired: req,
        amountPresent: pres,
        unit: row.unit,
        plantEquipment: row.plant_equipment,
        shortfallAmount:
          row.shortfall_amount !== undefined ? Number(row.shortfall_amount) : flags.shortfallAmount,
        surplusAmount:
          row.surplus_amount !== undefined ? Number(row.surplus_amount) : flags.surplusAmount,
        coveragePct: row.coverage_pct !== undefined ? Number(row.coverage_pct) : flags.coveragePct,
        needsReplenishment:
          row.needs_replenishment !== undefined
            ? Boolean(row.needs_replenishment)
            : flags.needsReplenishment,
        stockStatus: row.stock_status ?? flags.stockStatus,
      },
    };
  } catch {
    return { success: false };
  }
}

export async function updatePlantInventoryAmountsAction(input: {
  id: string;
  code: string;
  amountRequired: number;
  amountPresent: number;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createServerSupabaseClient();
    const authEmployee = await getAuthenticatedEmployee().catch(() => null);
    if (!authEmployee?.employee) {
      return { success: false, error: 'Unauthorized: valid session required.' };
    }
    const employeeId = authEmployee.employee.id;

    const parsed = updatePlantInventoryAmountsSchema.safeParse({
      id: input.id,
      code: input.code,
      amountRequired: Number(input.amountRequired),
      amountPresent: Number(input.amountPresent),
    });

    if (!parsed.success) {
      return {
        success: false,
        error: `Validation failed: ${parsed.error.issues.map((i) => i.message).join('; ')}`,
      };
    }

    const payload = {
      amount_required: parsed.data.amountRequired,
      amount_present: parsed.data.amountPresent,
      ...(employeeId ? { updated_by: employeeId } : {}),
      updated_at: new Date().toISOString(),
    };

    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      parsed.data.id
    );
    const { error } = isUuid
      ? await fromTable(supabase, 'plant_inventory_items').update(payload).eq('id', parsed.data.id)
      : await fromTable(supabase, 'plant_inventory_items')
          .update(payload)
          .eq('code', parsed.data.code.toUpperCase());

    if (error) {
      return { success: false, error: error.message };
    }

    invalidatePlantInventoryCache();
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update stock amounts.',
    };
  }
}

export async function recordPlantInventoryUsageAction(input: {
  stockId: string;
  stockCode: string;
  stockName: string;
  date: string;
  shift: 'Day' | 'Night';
  amountUsed: number;
  unit: string;
  circuitArea: string;
  plantEquipment: string;
  description: string;
  loggedBy: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createServerSupabaseClient();
    const authEmployee = await getAuthenticatedEmployee().catch(() => null);
    if (!authEmployee?.employee) {
      return { success: false, error: 'Unauthorized: valid session required.' };
    }
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      input.stockId
    );

    const parsed = plantInventoryUsageSchema.safeParse({
      item_id: isUuid ? input.stockId : null,
      stock_code: input.stockCode.trim().toUpperCase(),
      stock_name: input.stockName.trim(),
      usage_date: input.date,
      shift: input.shift,
      amount_used: Number(input.amountUsed),
      unit: input.unit.trim() || 'units',
      circuit_area: input.circuitArea.trim(),
      plant_equipment: input.plantEquipment.trim(),
      description: input.description.trim(),
      logged_by: input.loggedBy.trim(),
    });

    if (!parsed.success) {
      return {
        success: false,
        error: `Validation failed: ${parsed.error.issues.map((i) => i.message).join('; ')}`,
      };
    }

    const { error } = await fromTable(supabase, 'plant_inventory_usage').insert({
      ...(parsed.data.item_id ? { item_id: parsed.data.item_id } : {}),
      stock_code: parsed.data.stock_code,
      stock_name: parsed.data.stock_name,
      usage_date: parsed.data.usage_date,
      shift: parsed.data.shift,
      amount_used: parsed.data.amount_used,
      unit: parsed.data.unit,
      circuit_area: parsed.data.circuit_area,
      plant_equipment: parsed.data.plant_equipment,
      description: parsed.data.description,
      logged_by: parsed.data.logged_by,
    });

    if (error) {
      return { success: false, error: error.message };
    }

    invalidatePlantInventoryCache();
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to record stock usage.',
    };
  }
}
