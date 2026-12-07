# 04 — Database Intelligence

**Platform:** Arch-System (Plantcor / Arch OS)
**Investigation date:** 2026-12-03
**Classification:** VERIFIED (read-only investigation; no migrations applied, no live DB access)

---

## Migration Inventory

| Item                          | Value                                                                                       | Confidence |
| ----------------------------- | ------------------------------------------------------------------------------------------- | ---------- |
| Source-of-truth migrations    | `packages/database/migrations/`                                                             | VERIFIED   |
| Generated (mirror) migrations | `packages/supabase/migrations/` — byte-identical to source                                  | VERIFIED   |
| Total migration files         | 192 SQL files (`001_initial.sql` → `242_engineering_rls_and_rpc_hardening.sql`)             | VERIFIED   |
| Latest migration version      | `242_engineering_rls_and_rpc_hardening.sql`                                                 | VERIFIED   |
| Migration drift check         | `pnpm --filter @repo/database check-migrations` (drift, rollback safety, offline mutations) | VERIFIED   |
| Migration lint                | `pnpm db:migrate:lint` / `pnpm lint:migrations` (Squawk + RLS lint)                         | VERIFIED   |

### RLS remediation migrations

- `236_harden_fleet_equipment_and_legacy_rls_initplan.sql`
- `241_remediate_production_rls_and_partition_date.sql`
- `242_engineering_rls_and_rpc_hardening.sql`

These convert unwrapped `auth.uid()` calls to `(SELECT auth.uid())` InitPlan form per AGENTS.md invariant, and harden RLS on production tables.

---

## Database Types & Contracts

| Item                 | Path                                                | Size/Count                                           | Confidence         |
| -------------------- | --------------------------------------------------- | ---------------------------------------------------- | ------------------ |
| Generated types      | `packages/supabase/src/database.types.ts`           | 9,023 lines                                          | VERIFIED           |
| Manual types         | `packages/supabase/src/manual-types.ts`             | —                                                    | VERIFIED           |
| Contract package     | `packages/contract/`                                | —                                                    | VERIFIED           |
| Zod table schemas    | `packages/contract/src/schemas/`                    | 93 schemas registered in `_registry.ts`              | VERIFIED           |
| Contract drift audit | `packages/contract/scripts/audit-contract-drift.ts` | Compares schema keys vs `information_schema.columns` | PARTIALLY VERIFIED |

### Contract drift note

The contract registry lists **93** Zod schemas, but the contract drift audit script hardcodes a fallback assertion of **88 tables** — a 5-table discrepancy. This is a minor inconsistency worth investigating but does not indicate a migration gap.

---

## RLS Policies

| Item                                    | Value                                                               | Confidence |
| --------------------------------------- | ------------------------------------------------------------------- | ---------- |
| RLS-enabled tables                      | ~126 distinct tables (archives + partitions included)               | VERIFIED   |
| `ENABLE ROW LEVEL SECURITY` occurrences | 67 migration files                                                  | VERIFIED   |
| `CREATE POLICY` occurrences             | 100+ matches                                                        | VERIFIED   |
| RLS anchor                              | `auth.uid()` and `public.employees` join pattern                    | VERIFIED   |
| InitPlan hardening                      | Migrations 236, 241, 242 wrap `auth.uid()` in `(SELECT auth.uid())` | VERIFIED   |

### Representative department-isolation policy (`004_breakdowns.sql`)

```sql
USING (
  EXISTS (
    SELECT 1 FROM employees e
    WHERE e.auth_id = auth.uid()
      AND (
        e.role = 'admin'
        OR e.department_id = breakdowns.department_id
        OR breakdowns.department_id = ANY(e.accessible_departments)
      )
  )
)
```

### Notable hardening migrations

- **`204_lock_down_partitions_and_anon_privileges.sql`** — Catalog-driven RLS on every partition; `REVOKE ALL FROM anon` on all tables/sequences; `ALTER DEFAULT PRIVILEGES REVOKE FROM anon`; self-verifying `DO $$` block raises exception if any partition lacks RLS or `anon` retains SELECT. Best-in-class.
- **`057_security_p0_fixes.sql`** — `handle_new_user()` hardcodes role to `'operator'` (blocks self-elevation); `enforce_employee_update_constraints` trigger reverts `role`/`department_id`/`accessible_departments`/`auth_id` for non-admins.

---

## Tables & Schema Patterns

| Pattern                | Evidence                                                                                                               | Confidence          |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Table count            | ~93+ tables in contract; more in DB (archives, partitions, materialized views)                                         | VERIFIED (registry) |
| Archival               | `020_partition_time_series.sql`, `033_access_logs_weekly_archival.sql`, `046_control_room_archiving.sql`               | VERIFIED            |
| Partitioning           | `025_machine_telemetry.sql`, `027_drill_shifts_and_archiving.sql`                                                      | VERIFIED            |
| Materialized views     | `022_materialized_views.sql`, `065_materialized_view_refresh_optimization.sql` + `materialized_view_refresh_log` table | VERIFIED            |
| Outbox pattern         | `control_room_outbox` table (`162_idempotency_and_outbox.sql`) + idempotency keys                                      | VERIFIED            |
| Audit logging          | `audit_logs` (007), `integration_audit_logs`, `remote_support_audit_events`, `secrets_rotation_log`                    | VERIFIED            |
| CRDT offline mutations | `171_offline_crdt_mutation_log_and_smr.sql`                                                                            | VERIFIED            |
| Vector embeddings      | `memory_embeddings`, `embedding_cache`, `sync_watermarks`                                                              | VERIFIED            |
| Feature flags          | Present in schema                                                                                                      | VERIFIED            |
| Realtime publication   | Not confirmed in sampled migrations                                                                                    | UNKNOWN             |

---

## Supabase Integration

| Item             | Value                                                                                                                                                                                                    | Confidence         |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Project ref      | `mrwhtxbhrzyttlsyuofc`                                                                                                                                                                                   | VERIFIED           |
| Supabase package | `packages/supabase/src/` — client.ts, server.ts, service-role.ts, middleware.ts, auth.ts, kysely.ts, proxy.ts, read-replica.ts, tracing.ts                                                               | VERIFIED           |
| Env vars         | `DATABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `SUPABASE_JWKS_URL`, `SUPABASE_DATA_API_URL` — all set in `.env` (values not printed) | VERIFIED structure |
| MCP integration  | Supabase remote MCP in `.mcp.json` (Bearer `${SUPABASE_MCP_TOKEN}`)                                                                                                                                      | VERIFIED           |

---

## Migration Drift

| Item                                | Status                                                                                 | Confidence         |
| ----------------------------------- | -------------------------------------------------------------------------------------- | ------------------ |
| `.ci-local/` evidence               | Absent in this checkout                                                                | UNKNOWN/BLOCKED    |
| Audit scripts                       | `tools/audits/audit-rls.cjs`, `audit-rls-matrix.cjs`, `audit-contract-drift.cjs` exist | VERIFIED           |
| Contract registry vs audit hardcode | 93 vs 88 (5-delta)                                                                     | PARTIALLY VERIFIED |
| Live DB schema vs contract          | Not verifiable — no `DATABASE_URL` in this environment                                 | BLOCKED            |

---

## Confidence Summary

| Finding                                             | Confidence                |
| --------------------------------------------------- | ------------------------- |
| 192 migrations, latest v242                         | VERIFIED                  |
| `database` and `supabase` migrations byte-identical | VERIFIED                  |
| ~126 tables RLS-enabled                             | VERIFIED                  |
| 93 contract schemas registered                      | VERIFIED                  |
| Project ref `mrwhtxbhrzyttlsyuofc`                  | VERIFIED                  |
| InitPlan hardening migrations                       | VERIFIED                  |
| Contract drift 93 vs 88                             | PARTIALLY VERIFIED        |
| Live DB table count                                 | BLOCKED (no DATABASE_URL) |
| Realtime publication                                | UNKNOWN                   |

---

## Recommendations

1. **Resolve the 93-vs-88 contract drift** — align the audit script's hardcoded table count with the actual registry count.
2. **Verify live DB schema parity** — run `pnpm audit:drift` against the live Supabase project once `DATABASE_URL` is available.
3. **Confirm Realtime publication** — inspect Supabase realtime configuration for CDC/websocket subscriptions.
