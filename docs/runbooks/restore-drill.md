# Restore Drill Log

Quarterly proof that backups are restorable. Run:

```bash
DRILL_DATABASE_URL=postgres://<user>:<pass>@<host>:5432/<scratch_db> \
  ./scripts/restore-drill.sh            # latest dump pair
DRILL_DATABASE_URL=... ./scripts/restore-drill.sh 2026-12-09_020001  # explicit timestamp
```

The script restores `backup-schema-<TS>.sql.gz` + `backup-data-<TS>.sql.gz` into the scratch
database, verifies row counts for `employees`, `system_logs`, and `control_room_outbox`, and
refuses to run when `DRILL_DATABASE_URL` equals `DATABASE_URL`. Raw output is appended to
`scripts/backups/drills/<TS>-drill.log`.

| Date (UTC) | Backup timestamp | Operator | Row counts (employees / system_logs / outbox) | Result |
| ---------- | ---------------- | -------- | --------------------------------------------- | ------ |
| _pending_  |                  |          |                                               |        |

A drill is only "recorded" when this table has a row and the corresponding
`scripts/backups/drills/<TS>-drill.log` exists.
