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

/// <reference types="jest" />
/**
 * @jest-environment node
 */

import { NextRequest } from 'next/server';
import { GET } from './route';

// Mock next/server
jest.mock('next/server', () => {
  return {
    NextRequest: jest.fn().mockImplementation((url: string) => {
      return {
        nextUrl: new URL(url),
      } as unknown as NextRequest;
    }),
    NextResponse: {
      json: (body: any, init: any = {}) => ({
        status: init?.status || 200,
        json: async () => body,
        headers: new Headers(init?.headers || {}),
      }),
    },
  };
});

// Mock supabase/server
jest.mock('@repo/supabase/server', () => ({
  createServerSupabaseClient: jest.fn(),
}));

const { createServerSupabaseClient } = jest.requireMock('@repo/supabase/server');

// Mock shift-completeness lib
jest.mock('@/lib/shift-completeness', () => ({
  getShiftCompleteness: jest.fn(),
}));

const { getShiftCompleteness } = jest.requireMock('@/lib/shift-completeness');

// Helper function to mock authenticated Supabase response
function buildSupabaseAuth(user: unknown) {
  return {
    auth: {
      getUser: jest.fn().mockResolvedValue({ data: { user }, error: null }),
    },
    from: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      is: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({
        data: user
          ? {
              id: 'emp-1',
              role: 'control_room_operator',
              accessible_departments: ['control-room'],
            }
          : null,
        error: null,
      }),
      maybeSingle: jest.fn().mockResolvedValue({
        data: user
          ? {
              id: 'emp-1',
              role: 'control_room_operator',
              accessible_departments: ['control-room'],
            }
          : null,
        error: null,
      }),
    })),
  };
}

describe('GET /api/control-room/shift-completeness', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns 401 when the user is not authenticated', async () => {
    createServerSupabaseClient.mockResolvedValue(buildSupabaseAuth(null));

    const req = new NextRequest('http://localhost:3000/api/control-room/shift-completeness');
    const res = await GET(req);

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      success: false,
      error: {
        message: 'Unauthorized',
        code: 'API_ERROR',
      },
    });
  });

  it('returns 400 when required query params are missing', async () => {
    createServerSupabaseClient.mockResolvedValue(buildSupabaseAuth({ id: 'user-1' }));

    const req = new NextRequest('http://localhost:3000/api/control-room/shift-completeness');
    const res = await GET(req);

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      success: false,
      error: {
        message: 'Missing required params: deptId, deptSlug, date, shift',
        code: 'API_ERROR',
      },
    });
  });

  it('returns 200 with completeness payload when authenticated and params are present', async () => {
    createServerSupabaseClient.mockResolvedValue(buildSupabaseAuth({ id: 'user-1' }));
    getShiftCompleteness.mockResolvedValue({
      complete: true,
      missing: [],
      coverage: 1,
    });

    const req = new NextRequest(
      'http://localhost:3000/api/control-room/shift-completeness?deptId=0f160914-d92e-45d9-9547-d3d1a11ef6a1&deptSlug=ops&date=2026-09-07&shift=day'
    );
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      complete: true,
      missing: [],
      coverage: 1,
    });
    expect(getShiftCompleteness).toHaveBeenCalledWith(
      expect.anything(),
      '0f160914-d92e-45d9-9547-d3d1a11ef6a1',
      'ops',
      '2026-09-07',
      'day'
    );
  });

  it('returns 400 when deptId is not a UUID', async () => {
    createServerSupabaseClient.mockResolvedValue(buildSupabaseAuth({ id: 'user-1' }));

    const req = new NextRequest(
      'http://localhost:3000/api/control-room/shift-completeness?deptId=dept-1&deptSlug=ops&date=2026-09-07&shift=day'
    );
    const res = await GET(req);

    expect(res.status).toBe(400);
    expect((await res.json()).error.message).toContain('deptId');
    expect(getShiftCompleteness).not.toHaveBeenCalled();
  });

  it('returns 400 when the date is not a real calendar date', async () => {
    createServerSupabaseClient.mockResolvedValue(buildSupabaseAuth({ id: 'user-1' }));

    const req = new NextRequest(
      'http://localhost:3000/api/control-room/shift-completeness?deptId=0f160914-d92e-45d9-9547-d3d1a11ef6a1&deptSlug=ops&date=2026-02-30&shift=day'
    );
    const res = await GET(req);

    expect(res.status).toBe(400);
    expect((await res.json()).error.message).toContain('date');
    expect(getShiftCompleteness).not.toHaveBeenCalled();
  });

  it('returns 400 when shift is not day or night', async () => {
    createServerSupabaseClient.mockResolvedValue(buildSupabaseAuth({ id: 'user-1' }));

    const req = new NextRequest(
      'http://localhost:3000/api/control-room/shift-completeness?deptId=0f160914-d92e-45d9-9547-d3d1a11ef6a1&deptSlug=ops&date=2026-09-07&shift=swing'
    );
    const res = await GET(req);

    expect(res.status).toBe(400);
    expect((await res.json()).error.message).toContain('shift');
    expect(getShiftCompleteness).not.toHaveBeenCalled();
  });
});
