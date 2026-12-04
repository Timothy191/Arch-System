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

import { getEmployeeIdForAuthUser } from './employee';

describe('getEmployeeIdForAuthUser', () => {
  it('returns employee id when auth user exists', async () => {
    const supabase = {
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({ data: { id: 'emp-uuid' } }),
          }),
        }),
      }),
    } as unknown as Parameters<typeof getEmployeeIdForAuthUser>[0];

    await expect(getEmployeeIdForAuthUser(supabase, 'auth-uuid')).resolves.toBe('emp-uuid');
  });

  it('returns null when no employee row', async () => {
    const supabase = {
      from: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          eq: jest.fn().mockReturnValue({
            maybeSingle: jest.fn().mockResolvedValue({ data: null }),
          }),
        }),
      }),
    } as unknown as Parameters<typeof getEmployeeIdForAuthUser>[0];

    await expect(getEmployeeIdForAuthUser(supabase, 'auth-uuid')).resolves.toBe(null);
  });
});
