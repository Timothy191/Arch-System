#!/usr/bin/env bash
# setup-pre-commit.sh — Install and verify pre-commit (git hook framework)
#
# Installs pre-commit via pip (Python package manager), then verifies
# the `pre-commit` binary is present, executable, and functioning on PATH.
#
# Usage: ./scripts/setup-pre-commit.sh
set -euo pipefail

log()  { printf '[pre-commit] %s\n' "$*"; }
err()  { printf '[pre-commit] ERROR: %s\n' "$*" >&2; }

have() { command -v "$1" >/dev/null 2>&1; }

install_via_pip() {
  local pip_cmd=""
  have pip3 && pip_cmd="pip3" || { have pip && pip_cmd="pip"; } || true
  if [[ -z "${pip_cmd}" ]]; then
    err "pip/pip3 is required for the pip install path but was not found."
    return 1
  fi
  log "Installing pre-commit via pip (pip install pre-commit)..."
  ${pip_cmd} install pre-commit
}

install_pre_commit() {
  log "Detecting available package manager..."

  if have pip3 || have pip; then
    install_via_pip
  else
    err "No supported package manager found (pip/pip3)."
    err "Install Python and pip first, then re-run this script."
    return 1
  fi
}

verify_pre_commit() {
  log "Verifying pre-commit installation..."

  if ! have pre-commit; then
    err "Binary 'pre-commit' is not on PATH after installation."
    err "You may need to add your Python user scripts directory to PATH."
    return 1
  fi

  local version
  version="$(pre-commit --version 2>/dev/null | head -n1)"
  log "Installed: ${version}"

  # Functional test: show help to confirm the CLI is operational.
  if ! pre-commit --help >/dev/null 2>&1; then
    err "pre-commit functional test failed: --help did not run successfully."
    return 1
  fi

  log "OK: pre-commit is installed, executable, and functioning on PATH."
  return 0
}

main() {
  if have pre-commit; then
    log "pre-commit already installed: $(pre-commit --version 2>/dev/null | head -n1)"
  else
    install_pre_commit
  fi

  verify_pre_commit
}

main "$@"
