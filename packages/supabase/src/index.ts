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

export type { AuthenticatedPrincipal, EmployeeSummary } from './auth';
export { EMPLOYEE_CACHE_KEY, getAuthenticatedEmployee } from './auth';
export { createBrowserSupabaseClient } from './client';
// Database types - Database is a stub until supabase:gen can run against local DB
export type { Database } from './database.types';
// Json and manual table types from manual-types.ts (tables exist in migrations)
// Manual type stubs for tables missing from auto-generated database.types.ts
export type {
  AccessLogsInsert,
  AccessLogsRow,
  AccessLogsUpdate,
  BadgesInsert,
  BadgesRow,
  BadgesUpdate,
  CardPrintersInsert,
  // Card printing
  CardPrintersRow,
  CardPrintersUpdate,
  CardTemplatesInsert,
  CardTemplatesRow,
  CardTemplatesUpdate,
  DepartmentsInsert,
  // Departments & employees
  DepartmentsRow,
  DepartmentsUpdate,
  EmployeesInsert,
  EmployeesRow,
  EmployeesUpdate,
  IssuedCardsInsert,
  IssuedCardsRow,
  IssuedCardsUpdate,
  Json,
  PersonnelInsert,
  // Access control
  PersonnelRow,
  PersonnelUpdate,
  PrintJobsInsert,
  PrintJobsRow,
  PrintJobsUpdate,
  // Remote support (migration 230)
  RemoteSupportAuditEventsInsert,
  RemoteSupportAuditEventsRow,
  RemoteSupportAuditEventsUpdate,
  RemoteSupportAuditEventType,
  RemoteSupportDeviceClass,
  RemoteSupportDevicesInsert,
  RemoteSupportDevicesRow,
  RemoteSupportDevicesUpdate,
  RemoteSupportProtocol,
  RemoteSupportSessionStatus,
  RemoteSupportSessionsInsert,
  RemoteSupportSessionsRow,
  RemoteSupportSessionsUpdate,
  RemoteSupportTier,
  VisitorsInsert,
  VisitorsRow,
  VisitorsUpdate,
} from './manual-types';
export { createMiddlewareClient, refreshSession } from './middleware';
export { createProxyClient, updateSession } from './proxy';
export { createServerSupabaseClient, getUserSafely, instrumentedFetch } from './server';
export { withSpan } from './tracing';
// Server client must be imported from @repo/supabase/server directly
// to avoid pulling next/headers into client bundles
