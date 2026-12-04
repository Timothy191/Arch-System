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

import { getDepartmentContext, requireDepartment } from './dept-context';
import { clearDeptCache } from './dept-registry';

jest.mock('@repo/redis/cache', () => ({
  cacheGet: jest.fn().mockResolvedValue(null),
  cacheSet: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('next/navigation', () => ({
  notFound: jest.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

jest.mock('@repo/supabase/server', () => ({
  createServerSupabaseClient: jest.fn(),
}));

const { createServerSupabaseClient } = jest.requireMock('@repo/supabase/server');
const { notFound } = jest.requireMock('next/navigation');

describe('getDepartmentContext', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearDeptCache();
  });

  it('returns context for a valid department', async () => {
    createServerSupabaseClient.mockResolvedValue({
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            single: jest.fn().mockResolvedValue({
              data: { id: 'dept-uuid-123' },
            }),
          }),
        }),
      }),
    });

    const result = await getDepartmentContext({ department: 'drilling' });

    expect(result.dept.name).toBe('drilling');
    expect(result.deptId).toBe('dept-uuid-123');
    expect(result.supabase).toBeDefined();
    expect(result.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('calls notFound for an invalid department slug', async () => {
    await expect(getDepartmentContext({ department: 'nonexistent-dept' })).rejects.toThrow(
      'NEXT_NOT_FOUND'
    );

    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it('calls notFound when department row is missing in DB', async () => {
    createServerSupabaseClient.mockResolvedValue({
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            single: jest.fn().mockResolvedValue({
              data: null,
            }),
          }),
        }),
      }),
    });

    await expect(getDepartmentContext({ department: 'drilling' })).rejects.toThrow(
      'NEXT_NOT_FOUND'
    );

    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it('resolves control-room via STATIC_DEPT_UUIDS fast-path without querying departments table', async () => {
    const fromSpy = jest.fn();
    createServerSupabaseClient.mockResolvedValue({
      from: fromSpy,
    });

    const result = await getDepartmentContext({ department: 'control-room' });

    expect(result.dept.name).toBe('control-room');
    expect(result.deptId).toBe('0f160914-d92e-45d9-9547-d3d1a11ef6a1');
    expect(fromSpy).not.toHaveBeenCalled();
  });
});

describe('requireDepartment', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('does nothing when department is allowed', () => {
    expect(() => requireDepartment('control-room', 'control-room')).not.toThrow();
  });

  it('calls notFound when department is not allowed', () => {
    expect(() => requireDepartment('drilling', 'control-room')).toThrow('NEXT_NOT_FOUND');
    expect(notFound).toHaveBeenCalledTimes(1);
  });

  it('allows department when in array of allowed departments', () => {
    expect(() => requireDepartment('drilling', ['control-room', 'drilling'])).not.toThrow();
  });

  it('calls notFound when department is not in allowed array', () => {
    expect(() => requireDepartment('drilling', ['control-room', 'production'])).toThrow(
      'NEXT_NOT_FOUND'
    );
    expect(notFound).toHaveBeenCalledTimes(1);
  });
});
