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

import { getLivePerimeterGates } from './gates';
import { assertAccessControlRole } from './shared';

jest.mock('./shared', () => ({
  assertAccessControlRole: jest.fn(),
}));

jest.mock('@repo/logger/server', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  },
}));

describe('getLivePerimeterGates', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('maps active sites into perimeter gate cards and aggregates today access logs', async () => {
    const sitesQuery = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      is: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue({
        data: [
          { id: 'site-1', name: 'Brakfontein Pit', site_code: 'BRAK-PIT', active: true },
          { id: 'site-2', name: 'Extension Pit', site_code: 'EXT-PIT', active: true },
        ],
        error: null,
      }),
    };

    const gatesQuery = {
      select: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue({
        data: [],
        error: null,
      }),
    };

    const logsQuery = {
      select: jest.fn().mockReturnThis(),
      gte: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      eq: jest.fn().mockResolvedValue({
        data: [
          {
            gate_location: 'Brakfontein Pit',
            scanned_at: new Date().toISOString(),
            badge_id: null,
          },
        ],
        error: null,
      }),
    };

    const supabase = {
      from: jest.fn((table: string) => {
        if (table === 'sites') return sitesQuery;
        if (table === 'perimeter_gates') return gatesQuery;
        if (table === 'access_logs') return logsQuery;
        throw new Error(`Unexpected table: ${table}`);
      }),
    };

    (assertAccessControlRole as jest.Mock).mockResolvedValue({
      supabase,
      departmentId: 'dept-access-001',
    });

    const result = await getLivePerimeterGates();

    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      id: 'BRAK-PIT',
      name: 'Brakfontein Pit',
      gateLocation: 'Brakfontein Pit',
      zone: 'Registered Site • BRAK-PIT',
      status: 'OFFLINE',
      cycleCountToday: 1,
    });
    expect(result[1]).toMatchObject({
      id: 'EXT-PIT',
      name: 'Extension Pit',
      gateLocation: 'Extension Pit',
      zone: 'Registered Site • EXT-PIT',
      status: 'OFFLINE',
      cycleCountToday: 0,
    });
  });

  it('falls back to perimeter_gates rows when no active sites exist', async () => {
    const sitesQuery = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      is: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue({ data: [], error: null }),
    };

    const gatesQuery = {
      select: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue({
        data: [
          {
            id: 'GATE-01-NORTH',
            name: 'Main Gate North Turnstile',
            gate_location: 'Main Gate North Turnstile',
            zone: 'ZONE-01 (Primary Perimeter)',
            gate_type: 'TURNSTILE_ARRAY',
            interlock_active: false,
            is_maintenance: false,
            last_heartbeat_at: null,
          },
        ],
        error: null,
      }),
    };

    const logsQuery = {
      select: jest.fn().mockReturnThis(),
      gte: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      eq: jest.fn().mockResolvedValue({ data: [], error: null }),
    };

    const supabase = {
      from: jest.fn((table: string) => {
        if (table === 'sites') return sitesQuery;
        if (table === 'perimeter_gates') return gatesQuery;
        if (table === 'access_logs') return logsQuery;
        throw new Error(`Unexpected table: ${table}`);
      }),
    };

    (assertAccessControlRole as jest.Mock).mockResolvedValue({
      supabase,
      departmentId: 'dept-access-001',
    });

    const result = await getLivePerimeterGates();
    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe('GATE-01-NORTH');
  });
});
