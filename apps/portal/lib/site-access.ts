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

import { logger } from '@repo/logger/server';
import type { createServiceRoleClient } from '@repo/supabase/service-role';
import { DatabaseError, ForbiddenError } from './errors/error-classes';

/** The slice of an employee principal the site-grant lookup needs. */
export interface SiteAccessPrincipal {
  readonly id?: string | null;
  readonly role?: string | null;
}

export interface SiteAccessContext {
  readonly canWriteAllSites: boolean;
  readonly writableSiteIds: ReadonlySet<string>;
  /**
   * False until migration 245 (`employee_site_access`) is applied to the database.
   * Site gating stays inactive so a deploy that lands before the migration cannot
   * lock every operator out of their shift log.
   */
  readonly grantsConfigured: boolean;
}

export type SiteAccessClient = ReturnType<typeof createServiceRoleClient>;

interface RawSiteAccessRow {
  readonly site_id?: string | null;
  readonly expires_at?: string | null;
}

const READ_ONLY_ROLES = new Set(['viewer']);
const MISSING_RELATION_CODES = new Set(['42P01', 'PGRST205']);

function isMissingRelationError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return (
    (error.code !== undefined && MISSING_RELATION_CODES.has(error.code)) ||
    Boolean(error.message?.includes('does not exist')) ||
    Boolean(error.message?.includes('schema cache'))
  );
}

export function createSiteAccessContext(options: {
  readonly canWriteAllSites: boolean;
  readonly writableSiteIds?: readonly string[];
  readonly grantsConfigured?: boolean;
}): SiteAccessContext {
  return {
    canWriteAllSites: options.canWriteAllSites,
    writableSiteIds: new Set(options.writableSiteIds ?? []),
    grantsConfigured: options.grantsConfigured ?? true,
  };
}

/**
 * Admins write everywhere. Viewers never write. Every other role writes only on
 * sites with a live grant row; unassigned (null-site) writes are admin-only.
 */
export function canWriteSite(
  context: SiteAccessContext,
  siteId: string | null | undefined
): boolean {
  if (context.canWriteAllSites) return true;
  if (!context.grantsConfigured) return true;
  if (!siteId) return false;
  return context.writableSiteIds.has(siteId);
}

function resolveLiveWritableSiteIds(rows: readonly RawSiteAccessRow[], nowMs: number): string[] {
  const siteIds: string[] = [];
  for (const row of rows) {
    if (!row.site_id) continue;
    if (row.expires_at && Date.parse(row.expires_at) <= nowMs) continue;
    siteIds.push(row.site_id);
  }
  return siteIds;
}

function resolveGrantLookupFailure(
  error: { code?: string; message?: string },
  employeeId: string
): SiteAccessContext {
  if (!isMissingRelationError(error)) {
    throw new DatabaseError('Failed to verify site write permissions', {
      operation: 'select',
      table: 'employee_site_access',
      context: { employeeId, error: error.message },
    });
  }
  logger.warn({ event: 'site_access_grants_unconfigured', employeeId });
  return createSiteAccessContext({ canWriteAllSites: false, grantsConfigured: false });
}

export async function loadSiteAccessContext(
  client: SiteAccessClient,
  principal: SiteAccessPrincipal | null | undefined
): Promise<SiteAccessContext> {
  const role = (principal?.role ?? '').toLowerCase();
  if (role === 'admin') {
    return createSiteAccessContext({ canWriteAllSites: true });
  }
  if (!principal?.id || READ_ONLY_ROLES.has(role)) {
    return createSiteAccessContext({ canWriteAllSites: false });
  }

  const { data, error } = await client
    .from('employee_site_access')
    .select('site_id, expires_at')
    .eq('employee_id', principal.id);

  if (error) {
    return resolveGrantLookupFailure(error, principal.id);
  }

  const writableSiteIds = resolveLiveWritableSiteIds(
    (data ?? []) as RawSiteAccessRow[],
    Date.now()
  );
  return createSiteAccessContext({ canWriteAllSites: false, writableSiteIds });
}

/** Throws unless every listed site (null included) accepts a write from this principal. */
export async function assertSitesWritable(
  client: SiteAccessClient,
  principal: SiteAccessPrincipal | null | undefined,
  siteIds: readonly (string | null | undefined)[]
): Promise<SiteAccessContext> {
  const context = await loadSiteAccessContext(client, principal);
  const deniedSiteIds = siteIds.filter((siteId) => !canWriteSite(context, siteId));
  if (deniedSiteIds.length === 0) {
    return context;
  }
  throw new ForbiddenError(
    'Not authorized to modify this site. Ask an administrator to grant site write access.',
    { context: { siteIds: deniedSiteIds, employeeId: principal?.id ?? null } }
  );
}

export async function assertSiteWritable(
  client: SiteAccessClient,
  principal: SiteAccessPrincipal | null | undefined,
  siteId: string | null | undefined
): Promise<SiteAccessContext> {
  return assertSitesWritable(client, principal, [siteId]);
}

/**
 * Reassignment guards both ends: you may not move a machine out of a site you do
 * not control, into a site you do not control, or into "No Site" (unassigned is
 * admin-only). An unassigned machine can be placed into any granted site.
 */
export async function assertReassignmentWritable(
  client: SiteAccessClient,
  principal: SiteAccessPrincipal | null | undefined,
  sites: { readonly fromSiteId: string | null; readonly toSiteId: string | null }
): Promise<void> {
  const context = await loadSiteAccessContext(client, principal);
  const fromAllowed = sites.fromSiteId === null || canWriteSite(context, sites.fromSiteId);
  const toAllowed = canWriteSite(context, sites.toSiteId);
  if (fromAllowed && toAllowed) return;
  throw new ForbiddenError(
    'Not authorized to move this machine between sites. Ask an administrator to grant site write access.',
    { context: { fromSiteId: sites.fromSiteId, toSiteId: sites.toSiteId } }
  );
}
