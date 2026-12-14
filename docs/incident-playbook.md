# Incident Response Playbooks

## Severity Levels

| Level         | Response Time | Example                    |
| ------------- | ------------- | -------------------------- |
| P1 - Critical | Immediate     | Complete outage, data loss |
| P2 - High     | 1 hour        | Major feature broken       |
| P3 - Medium   | 4 hours       | Performance degradation    |
| P4 - Low      | 24 hours      | Minor issues, cosmetic     |

**Every P1/P2** opens a GitHub issue labeled `incident`: name an Incident Commander (repository
owner unless delegated), record T+0 declaration time, post an update every 30 minutes, and close
with an RCA link (8D template in `.agents/skills/industrial-rca`). Communication follows
`docs/operations/status-communication.md`.

---

## Playbook 1: Database Outage

> Production runs on **cloud Supabase** — there is no local Docker database to restart.

### Detection

- `/api/health` reports the `supabase` probe unhealthy (503)
- Portal returns 500 errors on DB-backed routes

### Response

1. **Confirm scope**: `curl -s https://plantcorarch.app/api/health | jq '.checks'`
2. **Check Supabase status**: status.supabase.com and the project dashboard (Database → health/logs;
   Connection Pooler metrics).
3. **Bad deploy implicated?** `vercel rollback --yes`, then re-run
   `node tools/scripts/quality-gate-post-deploy.cjs --url=https://plantcorarch.app`.
4. **Provider-side incident**: stop local debugging; communicate per the status procedure; do not
   attempt to "restart" managed Postgres.
5. **Suspected data damage**: follow the restore procedure in `docs/DISASTER_RECOVERY.md`.

### Post-Incident

- Check for data loss
- Review slow query logs (`SELECT * FROM get_slow_queries(10)`)
- Update runbook if new root cause found

---

## Playbook 2: Authentication Failures

### Detection

- Users unable to log in
- "Session expired" errors

### Response

1. **Check Supabase Auth status**
2. **Verify env vars**:
   ```bash
   grep SUPABASE .env
   ```
3. **Check RLS policies** not blocking access

### Post-Incident

- Review auth logs in Supabase dashboard
- Check for rate limiting

---

## Playbook 3: High Error Rate

### Detection

- Sentry shows spike in errors
- `/api/health` returns errors

### Response

1. **Identify error type**: Check Sentry for common pattern
2. **Check recent deployments**: Any new code?
3. **Check dependencies**: Any npm package issues?
4. **Rollback if needed**:
   ```bash
   git checkout <previous-commit>
   pnpm build
   ```

---

## Playbook 4: Performance Degradation

### Detection

- Slow page loads
- API latency > 2s

### Response

1. **Check slow queries**:
   ```sql
   SELECT * FROM get_slow_queries(20);
   ```
2. **Check Redis cache**:
   ```bash
   redis-cli info stats | grep hit
   ```
3. **Check database connections**

---

## Playbook 5: Data Integrity Issue

### Detection

- Reports showing incorrect data
- User reports data mismatch

### Response

1. **Identify affected table(s)**
2. **Check recent migrations**
3. **Verify RLS policies**:
   ```sql
   SELECT * FROM pg_policies WHERE tablename = 'affected_table';
   ```
4. **Restore from backup** if critical

---

## Escalation

| P1                    | P2         | P3/P4      |
| --------------------- | ---------- | ---------- |
| Call on-call engineer | Slack #ops | Email team |

---

## Post-Incident Review Template

1. **What happened?**
2. **When detected?**
3. **Root cause?**
4. **Resolution?**
5. **Prevent recurrence?**
