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

import { renderHook, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import { fetchWeather } from '@/lib/weather-api';
import { useWeatherNaturalDelayMonitor } from './useWeatherNaturalDelayMonitor';

const mockFrom = jest.fn();
const mockSelect = jest.fn();
const mockEq = jest.fn();
const mockOrder = jest.fn();
const mockLimit = jest.fn();

jest.mock('@repo/supabase/client', () => ({
  createBrowserSupabaseClient: () => ({
    from: (...args: unknown[]) => mockFrom(...args),
  }),
}));

jest.mock('@/lib/weather-api', () => ({
  fetchWeather: jest.fn(),
}));

jest.mock('sonner', () => ({
  toast: {
    warning: jest.fn(),
  },
}));

describe('useWeatherNaturalDelayMonitor', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    const chain = {
      select: (...args: unknown[]) => {
        mockSelect(...args);
        return chain;
      },
      eq: (...args: unknown[]) => {
        mockEq(...args);
        return chain;
      },
      order: (...args: unknown[]) => {
        mockOrder(...args);
        return chain;
      },
      limit: (...args: unknown[]) => mockLimit(...args),
    };
    mockFrom.mockReturnValue(chain);
  });

  it('queries hourly_loads using total_loads and load_date columns and auto-logs rain delay when stalled', async () => {
    (fetchWeather as jest.Mock).mockResolvedValue({
      weatherCode: 63,
      description: 'Moderate rain',
    });
    const twoHoursAgo = new Date(Date.now() - 130 * 60_000).toISOString();
    mockLimit.mockResolvedValue({
      data: [{ id: 'hl-1', created_at: twoHoursAgo, total_loads: 4 }],
    });

    const onAutoLog = jest.fn();
    const { result } = renderHook(() =>
      useWeatherNaturalDelayMonitor({
        departmentId: 'dept-cr',
        shiftDate: '2026-12-06',
        shiftType: 'night',
        onAutoLogNaturalDelay: onAutoLog,
      })
    );

    await waitFor(() => {
      expect(result.current.lastCheckedAt).not.toBeNull();
    });

    expect(mockFrom).toHaveBeenCalledWith('hourly_loads');
    expect(mockSelect).toHaveBeenCalledWith('id, created_at, total_loads');
    expect(mockEq).toHaveBeenCalledWith('department_id', 'dept-cr');
    expect(mockEq).toHaveBeenCalledWith('load_date', '2026-12-06');
    expect(mockEq).toHaveBeenCalledWith('shift_type', 'night');
    expect(result.current.isRaining).toBe(true);
    expect(onAutoLog).toHaveBeenCalledWith(2.0, expect.stringContaining('Auto-logged 2.0h'));
    expect(toast.warning).toHaveBeenCalled();
  });

  it('estimates elapsed shift minutes when no hourly_loads exist and skips when disabled', async () => {
    (fetchWeather as jest.Mock).mockResolvedValue({
      weatherCode: 0,
      description: 'Clear sky',
    });
    mockLimit.mockResolvedValue({ data: [] });

    const { result, rerender } = renderHook(
      ({ enabled }: { enabled: boolean }) =>
        useWeatherNaturalDelayMonitor({
          departmentId: 'dept-cr',
          shiftDate: '2026-12-06',
          shiftType: 'day',
          enabled,
        }),
      { initialProps: { enabled: false } }
    );

    expect(mockFrom).not.toHaveBeenCalled();

    rerender({ enabled: true });
    await waitFor(() => {
      expect(result.current.lastCheckedAt).not.toBeNull();
    });

    expect(result.current.isRaining).toBe(false);
    expect(result.current.weatherAlertMessage).toBeNull();
  });
});
