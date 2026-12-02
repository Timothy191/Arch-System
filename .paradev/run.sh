#!/usr/bin/env bash
# Paradev Run button: start the portal dev server on this workspace's port.
set -euo pipefail

WORKSPACE_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$WORKSPACE_ROOT"

# Node 24 + pnpm on PATH (same resolution as scripts/dev.sh).
for d in \
  "$HOME/.local/share/mise/installs/node/24.15.0/bin" \
  "$HOME/.local/share/mise/installs/node/24/bin"; do
  [ -x "$d/node" ] && export PATH="$d:$PATH"
done

# Per-workspace ports reserved by setup.sh (falls back to dev.sh defaults).
if [ -f .paradev/ports.env ]; then
  # shellcheck disable=SC1091
  . .paradev/ports.env
fi
export PORT="${PORT:-3000}"
export OVERVIEW_PORT="${OVERVIEW_PORT:-3003}"
export HOST="${HOST:-127.0.0.1}"

echo "[run] starting dev server on http://localhost:$PORT (workspace: ${SUPERSET_WORKSPACE_NAME:-unknown})"
exec pnpm dev:quick
