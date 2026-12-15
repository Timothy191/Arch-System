import { act, renderHook, waitFor } from '@testing-library/react';
import { useHourlyLoadsAutoPull } from './useHourlyLoadsAutoPull';

const mockUseSupabaseRealtime = jest.fn();
jest.mock('@repo/shared/hooks', () => ({
  useSupabaseRealtime: (opts: unknown) => mockUseSupabaseRealtime(opts),
}));

function buildMockSupabase(
  loadsResult: { data: unknown; error: { message: string } | null },
  opsResult: { data: unknown; error: { message: string } | null }
) {
  const from = jest.fn((table: string) => {
    const chain = {
      select: jest.fn(() => chain),
      eq: jest.fn(() => chain),
      in: jest.fn(() => Promise.resolve(opsResult)),
      then: (resolve: (val: unknown) => void) =>
        Promise.resolve(table === 'hourly_loads' ? loadsResult : opsResult).then(resolve),
    };
    return chain;
  });
  return { from } as unknown as Parameters<typeof useHourlyLoadsAutoPull>[0]['supabase'];
}

describe('useHourlyLoadsAutoPull', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('pulls hourly_loads and machine_operations on mount and sets synced status', async () => {
    const onHourlyLoadsPulled = jest.fn();
    const onMachineOperationsPulled = jest.fn();
    const supabase = buildMockSupabase(
      {
        data: [
          {
            id: 'hl-1',
            excavator_id: 'ex-1',
            machine_id: 'dt-1',
            shift_type: 'day',
            total_loads: 12,
          },
        ],
        error: null,
      },
      {
        data: [
          {
            machine_id: 'ex-1',
            shift_type: 'day',
            operator_id: 'op-1',
            start_smu: 100,
            end_smu: 109,
          },
        ],
        error: null,
      }
    );

    const { result } = renderHook(() =>
      useHourlyLoadsAutoPull({
        supabase,
        departmentId: 'dept-1',
        today: '2026-12-10',
        excavatorIds: ['ex-1'],
        onHourlyLoadsPulled,
        onMachineOperationsPulled,
      })
    );

    await waitFor(() => expect(result.current.syncStatus).toBe('synced'));
    expect(onHourlyLoadsPulled).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'hl-1', total_loads: 12 }),
    ]);
    expect(onMachineOperationsPulled).toHaveBeenCalledWith([
      expect.objectContaining({ machine_id: 'ex-1', operator_id: 'op-1', end_smu: 109 }),
    ]);
  });

  it('handles realtime machine_operations updates dynamically', async () => {
    const onHourlyLoadsPulled = jest.fn();
    const onMachineOperationsPulled = jest.fn();
    const supabase = buildMockSupabase({ data: [], error: null }, { data: [], error: null });

    renderHook(() =>
      useHourlyLoadsAutoPull({
        supabase,
        departmentId: 'dept-1',
        today: '2026-12-10',
        excavatorIds: ['ex-1'],
        onHourlyLoadsPulled,
        onMachineOperationsPulled,
      })
    );

    await waitFor(() => expect(mockUseSupabaseRealtime).toHaveBeenCalled());
    const rtArgs = mockUseSupabaseRealtime.mock.calls[0][0] as {
      onChange: (p: { eventType: string; new: Record<string, unknown> }) => void;
    };

    act(() => {
      rtArgs.onChange({
        eventType: 'UPDATE',
        new: {
          machine_id: 'ex-1',
          shift_type: 'day',
          operator_id: 'op-2',
          start_smu: 100,
          end_smu: 110,
          shift_date: '2026-12-10',
        },
      });
    });

    expect(onMachineOperationsPulled).toHaveBeenLastCalledWith([
      expect.objectContaining({ machine_id: 'ex-1', operator_id: 'op-2', end_smu: 110 }),
    ]);
  });

  it('sets error status on connection failure without throwing', async () => {
    const supabase = buildMockSupabase(
      { data: null, error: { message: 'Network timeout' } },
      { data: [], error: null }
    );

    const { result } = renderHook(() =>
      useHourlyLoadsAutoPull({
        supabase,
        departmentId: 'dept-1',
        today: '2026-12-10',
        excavatorIds: ['ex-1'],
        onHourlyLoadsPulled: jest.fn(),
        onMachineOperationsPulled: jest.fn(),
      })
    );

    await waitFor(() => expect(result.current.syncStatus).toBe('error'));
    expect(result.current.syncError).toBe('Network timeout');
  });
});
