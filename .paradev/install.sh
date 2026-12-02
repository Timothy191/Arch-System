#!/usr/bin/env bash
# Paradev install step: dependency install (cached across workspaces).
set -euo pipefail

WORKSPACE_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$WORKSPACE_ROOT"

# Node 24 + pnpm (mise-managed). Mirrors scripts/dev.sh resolution.
for d in \
  "$HOME/.local/share/mise/installs/node/24.15.0/bin" \
  "$HOME/.local/share/mise/installs/node/24/bin"; do
  [ -x "$d/node" ] && export PATH="$d:$PATH"
done
if ! command -v pnpm >/dev/null 2>&1 && command -v corepack >/dev/null 2>&1; then
  corepack enable >/dev/null 2>&1 || true
fi

pnpm install --frozen-lockfile
