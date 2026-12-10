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
  assertSitesWritable,
  canWriteSite,
  createSiteAccessContext,
  loadSiteAccessContext,
  type SiteAccessClient,
} from './site-access';

jest.mock('@repo/logger/server', () => ({
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

const EMPLOYEE_ID = 'd290f1ee-6c54-4b01-90e6-d701748f0859';
const SITE_A = 'd290f1ee-6c54-4b01-90e6-d701748f0854';
const SITE_B = 'd290f1ee-6c54-4b01-90e6-d701748f0855';

function makeClient(result: {
  data?: unknown;
  error?: { code?: string; message?: string } | null;
}): SiteAccessClient {
  const selectChain = {
    eq: jest.fn().mockResolvedValue({ data: result.data ?? null, error: result.error ?? null }),
  };
  return {
    from: jest.fn().mockReturnValue({ select: jest.fn().mockReturnValue(selectChain) }),
  } as unknown as SiteAccessClient;
}

describe('canWriteSite', () => {
  it('admins write everywhere, including unassigned', () => {
    const context = createSiteAccessContext({ canWriteAllSites: true });
    expect(canWriteSite(context, SITE_A)).toBe(true);
    expect(canWriteSite(context, null)).toBe(true);
  });

  it('non-admins need a grant and cannot write unassigned machines', () => {
    const context = createSiteAccessContext({ canWriteAllSites: false, writableSiteIds: [SITE_A] });
    expect(canWriteSite(context, SITE_A)).toBe(true);
    expect(canWriteSite(context, SITE_B)).toBe(false);
    expect(canWriteSite(context, null)).toBe(false);
    expect(canWriteSite(context, '')).toBe(false);
  });

  it('stays permissive until the grants table exists', () => {
    const context = createSiteAccessContext({ canWriteAllSites: false, grantsConfigured: false });
    expect(canWriteSite(context, SITE_A)).toBe(true);
  });
});

describe('loadSiteAccessContext', () => {
  it('skips the grant query for admins', async () => {
    const client = makeClient({ data: [] });
    const context = await loadSiteAccessContext(client, { id: EMPLOYEE_ID, role: 'admin' });
    expect(context.canWriteAllSites).toBe(true);
    expect(client.from).not.toHaveBeenCalled();
  });

  it('keeps viewers read-only without a grant query', async () => {
    const client = makeClient({ data: [] });
    const context = await loadSiteAccessContext(client, { id: EMPLOYEE_ID, role: 'viewer' });
    expect(context.canWriteAllSites).toBe(false);
    expect(context.writableSiteIds.size).toBe(0);
    expect(client.from).not.toHaveBeenCalled();
  });

  it('loads live grants and drops expired ones', async () => {
    const client = makeClient({
      data: [
        { site_id: SITE_A, expires_at: null },
        { site_id: SITE_B, expires_at: '2020-01-01T00:00:00.000Z' },
      ],
    });
    const context = await loadSiteAccessContext(client, {
      id: EMPLOYEE_ID,
      role: 'control_room_operator',
    });
    expect(Array.from(context.writableSiteIds)).toEqual([SITE_A]);
    expect(canWriteSite(context, SITE_B)).toBe(false);
  });

  it('treats a missing grants table as unconfigured (deploy before migration)', async () => {
    const client = makeClient({ error: { code: '42P01', message: 'relation does not exist' } });
    const context = await loadSiteAccessContext(client, {
      id: EMPLOYEE_ID,
      role: 'control_room_operator',
    });
    expect(context.grantsConfigured).toBe(false);
    expect(canWriteSite(context, SITE_A)).toBe(true);
  });

  it('fails closed on unexpected database errors', async () => {
    const client = makeClient({ error: { code: '08006', message: 'connection failure' } });
    await expect(
      loadSiteAccessContext(client, { id: EMPLOYEE_ID, role: 'supervisor' })
    ).rejects.toThrow('Failed to verify site write permissions');
  });

  it('treats a principal without an employee id as read-only', async () => {
    const client = makeClient({ data: [] });
    const context = await loadSiteAccessContext(client, { id: null, role: 'supervisor' });
    expect(context.writableSiteIds.size).toBe(0);
    expect(client.from).not.toHaveBeenCalled();
  });
});

describe('assertSitesWritable', () => {
  it('resolves when every site is granted', async () => {
    const client = makeClient({ data: [{ site_id: SITE_A, expires_at: null }] });
    await expect(
      assertSitesWritable(client, { id: EMPLOYEE_ID, role: 'operator' }, [SITE_A])
    ).resolves.toBeDefined();
  });

  it('rejects when any site is not granted', async () => {
    const client = makeClient({ data: [{ site_id: SITE_A, expires_at: null }] });
    await expect(
      assertSitesWritable(client, { id: EMPLOYEE_ID, role: 'operator' }, [SITE_A, SITE_B])
    ).rejects.toThrow('Not authorized to modify this site');
  });

  it('rejects null-site writes for non-admins', async () => {
    const client = makeClient({ data: [{ site_id: SITE_A, expires_at: null }] });
    await expect(
      assertSitesWritable(client, { id: EMPLOYEE_ID, role: 'operator' }, [null])
    ).rejects.toThrow('Not authorized to modify this site');
  });

  it('lets admins write without any grant rows', async () => {
    const client = makeClient({ data: null });
    await expect(
      assertSitesWritable(client, { id: EMPLOYEE_ID, role: 'admin' }, [SITE_B, null])
    ).resolves.toBeDefined();
  });
});
