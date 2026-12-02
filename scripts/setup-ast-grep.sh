#!/usr/bin/env bash
# setup-ast-grep.sh — Install and verify ast-grep (sg / ast-grep)
#
# Installs ast-grep via the best available package manager, then verifies
# the `ast-grep` (alias `sg`) binary is present, executable, and functioning
# on PATH.
#
# Usage: ./scripts/setup-ast-grep.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

log()  { printf '[ast-grep] %s\n' "$*"; }
err()  { printf '[ast-grep] ERROR: %s\n' "$*" >&2; }

have() { command -v "$1" >/dev/null 2>&1; }

install_via_npm() {
  if ! have npm; then
    err "npm is required for the npm install path but was not found."
    return 1
  fi
  log "Installing ast-grep via npm (npm install --global @ast-grep/cli)..."
  npm install --global @ast-grep/cli
}

install_via_pip() {
  local pip_cmd=""
  have pip3 && pip_cmd="pip3" || { have pip && pip_cmd="pip"; } || true
  if [[ -z "${pip_cmd}" ]]; then
    err "pip/pip3 is required for the pip install path but was not found."
    return 1
  fi
  log "Installing ast-grep via pip (pip install ast-grep-cli)..."
  ${pip_cmd} install ast-grep-cli
}

install_via_brew() {
  log "Installing ast-grep via homebrew..."
  brew install ast-grep
}

install_via_cargo() {
  if ! have cargo; then
    err "cargo is required for the cargo install path but was not found."
    return 1
  fi
  log "Installing ast-grep via cargo (cargo install ast-grep --locked)..."
  cargo install ast-grep --locked
}

install_ast_grep() {
  log "Detecting available package manager..."

  if have npm; then
    install_via_npm
  elif have pip3 || have pip; then
    install_via_pip
  elif have brew; then
    install_via_brew
  elif have cargo; then
    install_via_cargo
  else
    err "No supported package manager found (npm/pip/brew/cargo)."
    err "Install one of them first, then re-run this script."
    return 1
  fi
}

verify_ast_grep() {
  log "Verifying ast-grep installation..."

  local bin=""
  if have ast-grep; then bin="ast-grep"; elif have sg; then bin="sg"; fi

  if [[ -z "${bin}" ]]; then
    err "Neither 'ast-grep' nor 'sg' binary is on PATH after installation."
    return 1
  fi

  local version
  version="$(${bin} --version 2>/dev/null | head -n1)"
  log "Installed: ${bin} — ${version}"

  # Confirm the binary is executable and functional with a trivial structural search.
  local test_dir
  test_dir="$(mktemp -d)"
  printf 'const x = 1;\n' > "${test_dir}/verify.ts"
  if ! ${bin} --pattern 'const x = $VAL' --lang ts "${test_dir}" >/dev/null 2>&1; then
    err "ast-grep functional test failed: structural search did not return expected match."
    rm -rf "${test_dir}"
    return 1
  fi
  rm -rf "${test_dir}"

  log "OK: ast-grep is installed, executable, and functioning on PATH."
  return 0
}

main() {
  if have ast-grep || have sg; then
    local bin=""
    have ast-grep && bin="ast-grep" || bin="sg"
    log "ast-grep already installed: ${bin} — $(${bin} --version 2>/dev/null | head -n1)"
  else
    install_ast_grep
  fi

  verify_ast_grep
}

main "$@"
