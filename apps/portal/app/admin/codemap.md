# apps/portal/app/admin/

**Kind:** Next.js App Router segment · **Runtime modules:** 14 · **Tests:** 5

## Responsibility

Owns the Administration Department route surface: the tabbed admin console at `/admin`
and the standalone operator consoles for remote support, n8n workflows, Redis, AI metrics,
observability, and Cloudflare Edge. Every route is server-gated before any admin UI renders.

## Design

- `layout.tsx` re-authenticates on every request, resolves the active employee role, and
  redirects unauthenticated users to `/login` and unauthorized users to `/`.
- Root console tabs are selected with the `tab` search param; the allowed values are
  `users`, `departments`, `fleet`, `sites`, `minerals`, `targets`, `integrations`,
  `webhooks`, `audit-logs`, `system-logs`, `settings`, and `external-content`.
- An absent or unknown `tab` value falls back to `users`; the page never trusts arbitrary
  query values as component keys.
- `/admin/support` is the only administration route that also permits the `supervisor` role.
  The layout narrows a supervisor sidebar to Support only; every other admin route remains
  admin-only.
- `loading.tsx` and `error.tsx` provide route-level loading and recovery boundaries. The
  error boundary does not expose stack traces or credentials.
- Standalone consoles (`support`, `workflows`, `redis`, `ai-metrics`, `observability`,
  `cloudflare`) live under this segment and are linked from the Administration sidebar.

## Flow

1. Request enters `layout.tsx`; `connection()` opts the segment into request-time auth.
2. The layout reads the trusted pathname header, chooses the allowed role set, calls
   `resolveRolesAccess`, and redirects on failure.
3. `DepartmentLayout` renders the Administration sidebar with its general and standalone
   tabs; `page.tsx` validates `?tab=` and renders exactly one server-selected tab body.
4. Tab bodies are client islands that query their own data through RLS-scoped browser
   clients or invoke admin Server Actions; no service-role client is imported into the UI.
5. Mutations invalidate server tags and revalidate `/admin` and affected operational paths.

## Integration

- UI composition: `apps/portal/features/admin/`, `@repo/ui/DepartmentLayout`,
  `@repo/departments/data-access` (`ADMIN_TABS`, `ADMIN_DEPARTMENT`).
- Data and auth: `@repo/supabase/server`, `@repo/supabase` session helpers, and the
  admin actions described in `features/admin/actions/codemap.md`.
- Verification: `admin-auth.test.ts`, `layout.test.tsx`, `redis/page.test.tsx`,
  `support/page.test.tsx`, `workflows/page.test.tsx`, and
  `e2e/permissions-roles.spec.ts`.
- Keep the tab mirrors in this route, `features/admin/components/AdminTabs.tsx`, and
  `ADMIN_TABS` synchronized when adding or renaming an admin surface.
