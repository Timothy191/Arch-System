# apps/portal/features/admin/actions/

## Responsibility

Exposes the trusted, server-only mutation boundary for the Administration Department.
Modules cover departments, fleet machines, sites and mine blocks, minerals, operational
targets, card templates and portal settings, plus the shared guard/audit helpers used by
employee provisioning in `../tabs/actions.ts`.

## Design

- Server Actions only; no action module is imported into a client component.
- `shared.ts` provides `assertAdmin()` (session user → active `employees` row → exact
  `admin` role → mutation rate limit) and best-effort audit logging with structured logs.
- Each module validates its payload with the corresponding Zod contract before writing.
  Invalid input returns a typed `{ error }` result instead of reaching the database.
- Machine, site, department, user, target, and settings mutations are rate-limited; the
  limiter result is checked before the write.
- General data mutations use the caller-scoped Supabase client so RLS remains enforced.
  `auth.admin.inviteUserByEmail` plus account suspension and reinstatement are the only
  service-role paths;
  they execute only after `assertAdmin()` succeeds.
- Photo uploads use the `personnel-photos` storage bucket, enforce MIME/size checks, and
  return signed preview URLs rather than persisting base64 images or public object URLs.
- Successful changes write `audit_logs`/structured audit events, call `updateTags(...)`,
  and revalidate the affected admin and operational routes.

## Flow

Client form → Server Action → `assertAdmin()` → Zod parse → rate limit → database/storage
write → audit event → privilege-cache revocation when needed → tag + path invalidation →
`{ success: true }` or a typed error.

## Integration

- Callers: `features/admin/tabs/*`, `features/admin/components/*`, and trusted cron routes.
- Contracts: `@repo/contract/schemas/admin.schema`.
- Persistence: `@repo/supabase/server`, `@repo/supabase/service-role` (server-only),
  `@repo/redis` session revocation, and `@/lib/server-cache`.
- Verification: `sites-minerals.test.ts`, `fleet.test.ts`, `departments.test.ts`,
  `targets.test.ts`, `card-templates.test.ts`, `shared.test.ts`, and
  `../tabs/actions.test.ts`.
