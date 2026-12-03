# apps/portal/features/admin/

## Responsibility

Encapsulates the Administration Department domain: privileged employee and department
management, fleet and site registries, operational target and mineral settings, audit and
system log consoles, external-content indexing, and the admin shell that connects those
surfaces to the `/admin` route.

## Design

- `actions/` contains admin-only Server Actions; every mutation starts with `assertAdmin()`
  and uses Zod parsing, rate limiting, audit logging, and cache invalidation.
- `components/` owns the admin tab shell and URL synchronization. The desktop sidebar is
  supplied by `@repo/ui/DepartmentLayout`; the client shell owns the mobile tab strip.
- `tabs/` contains the twelve console panels and their pure helpers. Most reads use the
  caller-scoped browser Supabase client so RLS remains the final authorization boundary.
- `lib/admin-auth.ts` is the shared session/role resolver. It treats `employees.deleted_at`
  as a soft-delete fence and supports explicit role allowlists.
- Privileged service-role use is confined to server-side user provisioning and account
  suspension/reinstatement
  operations after the admin guard succeeds; service-role credentials never reach a client
  component.
- Admin mutations write operational audit rows and revoke affected session/privilege caches
  where a role or department-access change requires immediate re-evaluation.

## Flow

`/admin` role gate → `AdminTabsClient` → selected tab →
RLS-scoped read **or** admin Server Action → Zod validation → rate limit → database write
→ audit log → tag/path invalidation → refreshed server data.

## Integration

- Routes: `apps/portal/app/admin/` and `apps/portal/app/api/admin/`.
- Shared contracts: `@repo/contract/schemas/admin.schema`.
- Data/auth/cache: `@repo/supabase`, `@repo/redis`, `@repo/rate-limiter`,
  `@/lib/server-cache`, and Next.js `revalidatePath`.
- Cross-feature wrappers: `features/integrations/` and `features/webhooks/`.
- Tests: `actions/*.test.ts`, `tabs/*.test.tsx`, `components/AdminTabs.test.tsx`, and
  the admin route/auth tests under `apps/portal/app/admin/`.
