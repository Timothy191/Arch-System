/**
 * @jest-environment node
 */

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
import { getAuthenticatedEmployee } from '@repo/supabase';
import { createServerSupabaseClient } from '@repo/supabase/server';
import {
  getPlantInventoryWorkspaceData,
  recordPlantInventoryUsageAction,
  updatePlantInventoryAmountsAction,
  upsertPlantInventoryItemAction,
} from './actions';

jest.mock('next/cache', () => ({
  revalidatePath: jest.fn(),
}));

jest.mock('@repo/redis', () => ({
  cacheInvalidateTags: jest.fn(async () => undefined),
}));

jest.mock('@repo/supabase', () => ({
  getAuthenticatedEmployee: jest.fn(),
}));

jest.mock('@repo/supabase/server', () => ({
  createServerSupabaseClient: jest.fn(),
}));

describe('plant-inventory actions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns live source when getPlantInventoryWorkspaceData loads items', async () => {
    (createServerSupabaseClient as jest.Mock).mockResolvedValueOnce({
      from: jest.fn((table: string) => {
        if (table === 'plant_inventory_items') {
          return {
            select: jest.fn().mockReturnThis(),
            order: jest.fn(async () => ({
              data: [
                {
                  id: '550e8400-e29b-41d4-a716-446655440001',
                  stock: 'Magnetite',
                  code: 'DM-MAG-45UM',
                  category: 'Dense Medium',
                  description: 'Dense medium magnetite',
                  plant_equipment: 'DM-301',
                  unit: 't',
                  amount_required: 20,
                  amount_present: 15,
                },
              ],
              error: null,
            })),
          };
        }
        return {
          select: jest.fn().mockReturnThis(),
          order: jest.fn().mockReturnThis(),
          limit: jest.fn(async () => ({ data: [], error: null })),
        };
      }),
    });

    const data = await getPlantInventoryWorkspaceData();
    expect(data).not.toBeNull();
    expect(data?.source).toBe('live');
    expect(data?.items).toHaveLength(1);
    expect(data?.usage).toEqual([]);
  });

  it('rejects unauthenticated and invalid Zod payloads in upsertPlantInventoryItemAction', async () => {
    (createServerSupabaseClient as jest.Mock).mockResolvedValue({});
    (getAuthenticatedEmployee as jest.Mock).mockResolvedValueOnce(null);

    const unauth = await upsertPlantInventoryItemAction({
      stock: 'Magnetite',
      code: 'DM-MAG-45UM',
      category: 'Dense Medium',
      description: 'Dense medium',
      amountRequired: 10,
      amountPresent: 5,
      unit: 't',
      plantEquipment: 'DM-301',
    });
    expect(unauth.success).toBe(false);
    expect(unauth.error).toContain('Unauthorized');

    (getAuthenticatedEmployee as jest.Mock).mockResolvedValueOnce({
      employee: { id: 'emp-1' },
    });
    const invalid = await upsertPlantInventoryItemAction({
      stock: '',
      code: 'DM-MAG-45UM',
      category: 'Dense Medium',
      description: 'Dense medium',
      amountRequired: -5,
      amountPresent: 5,
      unit: 't',
      plantEquipment: 'DM-301',
    });
    expect(invalid.success).toBe(false);
    expect(invalid.error).toContain('Validation failed');
  });

  it('propagates DB errors in updatePlantInventoryAmountsAction and recordPlantInventoryUsageAction', async () => {
    (getAuthenticatedEmployee as jest.Mock).mockResolvedValue({
      employee: { id: 'emp-1' },
    });

    (createServerSupabaseClient as jest.Mock).mockResolvedValue({
      from: jest.fn(() => ({
        update: jest.fn().mockReturnValue({
          eq: jest.fn(async () => ({ data: null, error: { message: 'update failed' } })),
        }),
        insert: jest.fn(async () => ({ data: null, error: { message: 'insert failed' } })),
      })),
    });

    const updateRes = await updatePlantInventoryAmountsAction({
      id: '550e8400-e29b-41d4-a716-446655440001',
      code: 'DM-MAG-45UM',
      amountRequired: 20,
      amountPresent: 10,
    });
    expect(updateRes.success).toBe(false);
    expect(updateRes.error).toBe('update failed');

    const usageRes = await recordPlantInventoryUsageAction({
      stockId: '550e8400-e29b-41d4-a716-446655440001',
      stockCode: 'DM-MAG-45UM',
      stockName: 'Magnetite',
      date: '2026-12-01',
      shift: 'Day',
      amountUsed: 2,
      unit: 't',
      circuitArea: 'DMC',
      plantEquipment: 'DM-301',
      description: 'Shift top-up',
      loggedBy: 'Operator',
    });
    expect(usageRes.success).toBe(false);
    expect(usageRes.error).toBe('insert failed');
  });
});
