# apps/portal/features/admin/tabs/

## Responsibility

Implements the twelve Administration console panels and their pure helpers. Panels cover
users, departments, fleet, sites and blocks, minerals, operational targets, integrations,
webhooks, audit logs, system logs, portal settings, and external-content indexing.

## Design

- Each panel renders only when its `?tab=` value is active. Most panels are client islands;
  `IntegrationsTab` and `WebhooksTab` are thin server wrappers around the corresponding
  client managers.
- Read paths either call an admin Server Action, query Supabase through a caller-scoped
  browser client under RLS, or delegate to a read-only feature wrapper
  (`IntegrationManager`, `WebhookManager`).
- Write paths call Server Actions; panels never write privileged data directly from the
  browser.
- `EmployeeAccessPermissionsSection.tsx` is the shared employee/department permission
  editor. `departments-utils.ts`, `fleet-utils.ts`, and `fleet-utils` tests keep pure
  aggregation and formatting out of the render components.
- `FleetAnalyticsPanel.tsx` renders derived fleet utilization and SMR summaries supplied
  by `fleet-utils.ts`.
- Tables expose search, pagination, and CSV export where applicable; CSV cells are
  sanitized and no credential material is rendered.
- Mutations refresh their local data after success and rely on the Server Action layer for
  audit logging and cross-route invalidation.

## Flow

Active tab prop → panel mounts → authorized read (Server Action, RLS query, or feature
wrapper) → normalized records → table/form render → user action → Server Action →
success/error feedback → local refresh.

## Integration

- Parents: `apps/portal/app/admin/page.tsx` and `components/AdminTabsClient.tsx`.
- Actions: `../actions/*` for departments, fleet, sites, minerals, targets, templates, and
  settings; `./actions.ts` for employee access and provisioning.
- Feature wrappers: `~/features/integrations/components/IntegrationManager` and
  `~/features/webhooks/components/WebhookManager`.
- Tests: `UsersTab.test.tsx`, `DepartmentsTab.test.tsx`, `FleetTab.test.tsx`,
  `SitesTab.test.tsx`, `MineralsTargetsSettings.test.tsx`, `LogsTabs.test.tsx`,
  `actions.test.ts`, and `fleet-utils.test.ts`.
