#!/usr/bin/env bash
set -euo pipefail

# Arch-System restore drill — restores the latest logical dump pair into a
# scratch database and verifies row counts. NEVER targets DATABASE_URL.
#
# Usage:
#   DRILL_DATABASE_URL=postgres://user:pass@host:5432/scratch ./scripts/restore-drill.sh [timestamp]
#
# Evidence is written to $BACKUP_DIR/drills/<timestamp>-drill.log; record the
# outcome in docs/runbooks/restore-drill.md.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKUP_DIR="${BACKUP_DIR:-$SCRIPT_DIR/backups}"
DRILL_LOG_DIR="$BACKUP_DIR/drills"
VERIFY_TABLES=("employees" "system_logs" "control_room_outbox")

die() {
  echo "❌ [RESTORE-DRILL] $*" >&2
  exit 1
}

[ -n "${DRILL_DATABASE_URL:-}" ] || die "DRILL_DATABASE_URL is required (scratch database, never production)."
if [ -n "${DATABASE_URL:-}" ] && [ "${DRILL_DATABASE_URL}" = "${DATABASE_URL}" ]; then
  die "DRILL_DATABASE_URL matches DATABASE_URL — refusing to restore over production."
fi
command -v psql > /dev/null 2>&1 || die "psql not found — install PostgreSQL client tools."

TIMESTAMP="${1:-}"
if [ -z "${TIMESTAMP}" ]; then
  LATEST_SCHEMA=$(ls -t "$BACKUP_DIR"/backup-schema-*.sql.gz 2>/dev/null | head -1 || true)
  [ -n "${LATEST_SCHEMA}" ] || die "No backup-schema-*.sql.gz found in ${BACKUP_DIR}."
  TIMESTAMP=$(basename "${LATEST_SCHEMA}" | sed -E 's/^backup-schema-(.*)\.sql\.gz$/\1/')
fi

SCHEMA_FILE="$BACKUP_DIR/backup-schema-${TIMESTAMP}.sql.gz"
DATA_FILE="$BACKUP_DIR/backup-data-${TIMESTAMP}.sql.gz"
[ -f "${SCHEMA_FILE}" ] || die "Missing ${SCHEMA_FILE}"
[ -f "${DATA_FILE}" ] || die "Missing ${DATA_FILE}"

mkdir -p "${DRILL_LOG_DIR}"
DRILL_LOG="$DRILL_LOG_DIR/${TIMESTAMP}-drill.log"
exec > >(tee -a "${DRILL_LOG}") 2>&1

echo "[RESTORE-DRILL] $(date -u +%Y-%m-%dT%H:%M:%SZ) restore ${TIMESTAMP} into scratch database"

gunzip -c "${SCHEMA_FILE}" | psql "${DRILL_DATABASE_URL}" -v ON_ERROR_STOP=1 -q
echo "[RESTORE-DRILL] schema restored"

gunzip -c "${DATA_FILE}" | psql "${DRILL_DATABASE_URL}" -v ON_ERROR_STOP=1 -q
echo "[RESTORE-DRILL] data restored"

FAILED=0
for table in "${VERIFY_TABLES[@]}"; do
  count=$(psql "${DRILL_DATABASE_URL}" -tA -v ON_ERROR_STOP=1 -c "SELECT count(*) FROM public.${table}" 2>/dev/null || echo "ERROR")
  if [ "${count}" = "ERROR" ]; then
    echo "❌ [RESTORE-DRILL] count failed for ${table}"
    FAILED=1
  else
    echo "✅ [RESTORE-DRILL] ${table}: ${count} rows"
  fi
done

if [ "${FAILED}" -ne 0 ]; then
  die "restore drill failed — see ${DRILL_LOG}"
fi

echo "[RESTORE-DRILL] PASS — record this run in docs/runbooks/restore-drill.md"
