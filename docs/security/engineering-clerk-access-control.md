# Engineering Clerk Access Control & Permission Specification

**Documented Date:** 2026-12-02  
**Account Email / Username:** `EngineeringClerk@plantcormining.co.za`  
**Scope:** Exclusive Read + Write access to the **Engineering** department (`/engineering/*`); strictly denied from all non-Engineering departments, administrative panels, executive dashboards, and cross-department APIs/tables.

---

## 1. Account & Identity Configuration

| Attribute                                   | Value                                                                                                              |
| :------------------------------------------ | :----------------------------------------------------------------------------------------------------------------- |
| **Email / Username**                        | `EngineeringClerk@plantcormining.co.za` (`auth.users.email` normalized to `engineeringclerk@plantcormining.co.za`) |
| **Password**                                | Provisioned via Supabase Auth Admin API (stored hashed in `auth.users`; never committed to source control)         |
| **Email Confirmed**                         | `true` (`email_confirmed_at: 2026-12-02T14:26:52.29752Z`)                                                          |
| **Supabase Auth ID (`auth_id`)**            | `3ce6389e-c470-4f92-ae55-94d1a30a63cb`                                                                             |
| **Employee Row ID (`public.employees.id`)** | `7ef76ddd-21ec-46cb-ae1d-5b9f4b611502`                                                                             |
| **Employee Code (`employee_code`)**         | `EMP-ENG-CLERK`                                                                                                    |
| **Full Name / Job Title**                   | `Engineering Clerk` / `Engineering Clerk`                                                                          |
| **Account Type (`record_type`)**            | `user` (Portal login + R/W permissions)                                                                            |
| **Role (`public.employees.role`)**          | `operator`                                                                                                         |

### Why `role = 'operator'` is Used

- Satisfies `public.employees_role_check` (`operator`, `supervisor`, `admin`, `viewer`, `manager`, `control_room_operator`, `access_control`, `maintenance`).
- Excluded from elevated global/cross-department roles (`admin`, `manager`, `supervisor`, `access_control`, `control_room_operator`) so `/admin`, `/admin/support`, `/database`, `/hub/executive`, `/overview`, `/presentation`, `/*/tools`, and `/docs` remain blocked.
- Excluded from `viewer`, so write operations in Engineering (`breakdowns`, `tires`, `tire_inspections`, `engineering_notes`, `daily_logs`, `documents`) are permitted under RLS and Server Actions.

---

## 2. Database Permission Bindings

| Table                               | Column / Record          | Configured Value                                                                                     |
| :---------------------------------- | :----------------------- | :--------------------------------------------------------------------------------------------------- |
| `public.departments`                | Target Department        | `id = 1046533d-55a4-4dbd-a174-e57717d18812` (`name = 'engineering'`, `display_name = 'Engineering'`) |
| `public.employees`                  | `department_id`          | `1046533d-55a4-4dbd-a174-e57717d18812`                                                               |
| `public.employees`                  | `accessible_departments` | `['1046533d-55a4-4dbd-a174-e57717d18812']`                                                           |
| `public.employees`                  | `areas`                  | `['Engineering']`                                                                                    |
| `public.employee_department_access` | `id`                     | `8012c9ab-ce80-426f-b25c-2a3fe32f7370`                                                               |
| `public.employee_department_access` | `department_id`          | `1046533d-55a4-4dbd-a174-e57717d18812`                                                               |
| `public.employee_department_access` | `access_level`           | `'operate'` (Read + Write within department; cannot supervise/approve or manage admin resources)     |
| `public.employee_department_access` | `expires_at`             | `null`                                                                                               |

No other department rows exist in `accessible_departments` or `employee_department_access` for this user.

---

## 3. Access Control Matrix

### 3.1 Allowed Scope (Engineering Department)

- **Portal Landing (`/hub`)**: Displays **only** the `Engineering` module card (`Active 1`).
- **Engineering Routes**:
  - `/engineering` (Engineering Hub Dashboard)
  - `/engineering/breakdowns` (Overview, Book In, Book Out, Query Data)
  - `/engineering/tire-management` (Tire Inventory, Changeout/Install/Remove/Inspect, Repair Status, PDF Proofs)
  - `/engineering/daily-log` (24-Hour Engineering Breakdown Timeline & Shift Summary)
  - `/engineering/machines` (Read-only Fleet Machine Database)
  - `/engineering/history` (Breakdowns & Tyre Management Historical Ledger + CSV/JSON export)
  - `/engineering/reports` (Engineering Reports, PDF & WhatsApp Dispatch)
- **Engineering APIs & Server Actions**:
  - `createBreakdown`, `bookOutBreakdown`, `directCheckout` (`libs/features/departments/ui/src/engineering/breakdowns/actions.ts`)
  - `logTireActivity`, `updateTireRepairStatus`, `listTireProofDocuments` (`apps/portal/app/(departments)/[department]/tire-management/actions.ts`)
  - `POST /api/engineering/tire-management/proofs` (`apps/portal/app/api/engineering/tire-management/proofs/route.ts`)
  - `POST /api/engineering/breakdown-alert` (`apps/portal/app/api/engineering/breakdown-alert/route.ts`)
  - `createEngineeringNote`, `updateEngineeringNoteStatus` (`apps/portal/app/(departments)/[department]/engineering-notes/actions.ts`)
  - `createDailyLog` (`apps/portal/app/(departments)/[department]/daily-log/actions.ts`)

### 3.2 Blocked Scope (All Non-Engineering Areas)

- **Edge Proxy Route Enforcement (`apps/portal/server/proxy.ts`)**:
  - Redirects to `/hub?error=unauthorized_department` on:
    - `/admin`, `/admin/support`, `/database`, `/hub/executive`
    - `/overview`, `/presentation`
    - `/drilling`, `/production`, `/plant-processing`, `/plant-inventory`, `/access-control`, `/control-room`, `/availability-utilization`, `/office`
    - `/engineering/tools` (`/{dept}/tools` requires `admin` or `supervisor`)
  - `/docs` redirects to `/` -> `/hub` (`apps/portal/app/docs/layout.tsx` requires `admin` or `engineering` role).
- **Non-Engineering API Enforcement**:
  - `GET /api/admin/data/machines` -> `403 Forbidden`
  - `GET /api/departments/2a8151c6-4d4f-4e2b-b8a8-ba765eb342d9/fleet` (Drilling) -> `403 Forbidden`
  - `POST /api/control-room/shift-closeout/approve` -> `403 Forbidden`
- **PostgreSQL RLS Enforcement (User JWT via Anon Key)**:
  - `INSERT` into `breakdowns` (`production` / `drilling` department UUIDs) -> `403` / Postgres error code `42501`
  - `INSERT` into `daily_logs` (`production` UUID) -> `403` / Postgres error code `42501`
  - `INSERT` into `engineering_notes` (`drilling` UUID) -> `403` / Postgres error code `42501`
  - `SELECT` from `daily_logs` (`production`), `production_logs`, `drill_operations` -> `0` rows returned

---

## 4. Authorization & UI Hardening Applied in This Task

1. **`apps/portal/lib/dept-registry.ts`**: Added canonical static UUID for `engineering` (`1046533d-55a4-4dbd-a174-e57717d18812`) to `STATIC_DEPT_UUIDS`.
2. **`apps/portal/app/(departments)/[department]/tire-management/tire-constants.ts` & `actions.ts`**: Updated `hasTireManagementAccess` and consolidated server action checks to evaluate Engineering UUID membership (`department_id`, `accessible_departments`, `writable_departments`) instead of only the `'engineering'` slug string, while keeping `viewer` blocked.
3. **`apps/portal/app/api/engineering/tire-management/proofs/route.ts`**: Resolved Engineering UUID for authorization and scoped proof storage/document ownership to the caller's authorized department when the selected machine is owned by another department (e.g. `production`), preventing RLS upload rejection.
4. **`apps/portal/server/proxy.ts`**: Added `'overview'` to `DEPARTMENT_ROUTES` (with `admin` / `manager` bypass) so department-restricted operators cannot access `/overview`.
5. **`libs/features/departments/ui/src/engineering/breakdowns/BreakdownsDashboard.tsx` & `BreakdownDiagnosticAssistant.tsx`**: Switched `framer-motion` imports from `motion` to `m` so `/engineering/breakdowns` complies with `<LazyMotion strict>` and renders without crashing.

---

## 5. Verification Summary

| Verification Layer                           | Result                                                                                                                                                                                                                | Evidence                                                                                                                                                                              |
| :------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Unit & Authorization Matrix Tests**        | Passed (`10` portal suites / `141` tests; `2` `@repo/departments/ui` suites / `5` tests; Biome clean)                                                                                                                 | `apps/portal/server/authorization-matrix.test.ts`, `tire-management/actions.test.ts`, `proofs/route.test.ts`, `BreakdownsDashboard.test.tsx`, `BreakdownDiagnosticAssistant.test.tsx` |
| **Live Supabase Auth & RLS**                 | Passed (Login OK; R/W on Engineering `breakdowns`, `engineering_notes`, `daily_logs`, `tires`, `tire_inspections`; 403/0-row block on `production` & `drilling`)                                                      | Verified with user JWT (`NEXT_PUBLIC_SUPABASE_ANON_KEY`); synthetic rows cleaned up                                                                                                   |
| **Live Portal Browser E2E**                  | Passed (`/login` -> `/hub` showing only Engineering; all 7 Engineering routes rendered with 0 console errors; Book In + Book Out UI write/edit persisted on `BD-22`; 14/14 non-Engineering routes blocked/redirected) | Verified on `http://127.0.0.1:3000`; synthetic breakdown cleaned up                                                                                                                   |
| **Authenticated Non-Engineering API Checks** | Passed (`403` on `/api/admin/data/machines`, `/api/departments/{drilling}/fleet`, `/api/control-room/shift-closeout/approve`)                                                                                         | Verified with `EngineeringClerk@plantcormining.co.za` session cookie                                                                                                                  |
