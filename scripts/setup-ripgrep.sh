#!/usr/bin/env bash
# setup-ripgrep.sh — Install and verify ripgrep (rg)
#
# Installs ripgrep via the best available package manager, then verifies
# the `rg` binary is present, executable, and functioning on PATH.
#
# Usage: ./scripts/setup-ripgrep.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

log()  { printf '[ripgrep] %s\n' "$*"; }
err()  { printf '[ripgrep] ERROR: %s\n' "$*" >&2; }

have() { command -v "$1" >/dev/null 2>&1; }

install_via_pacman() {
  log "Installing ripgrep via pacman..."
  sudo pacman -Sy --noconfirm ripgrep
}

install_via_cargo() {
  if ! have cargo; then
    err "cargo is required for the cargo install path but was not found."
    return 1
  fi
  log "Installing ripgrep via cargo (cargo install ripgrep)..."
  cargo install ripgrep --locked
}

install_ripgrep() {
  log "Detecting available package manager..."

  if have pacman; then
    install_via_pacman
  elif have apt-get; then
    log "Installing ripgrep via apt..."
    sudo apt-get update -y
    sudo apt-get install -y ripgrep
  elif have dnf; then
    log "Installing ripgrep via dnf..."
    sudo dnf install -y ripgrep
  elif have brew; then
    log "Installing ripgrep via homebrew..."
    brew install ripgrep
  elif have cargo; then
    install_via_cargo
  else
    err "No supported package manager found (pacman/apt/dnf/brew/cargo)."
    err "Install one of them first, then re-run this script."
    return 1
  fi
}

verify_ripgrep() {
  log "Verifying ripgrep installation..."

  if ! have rg; then
    err "Binary 'rg' is not on PATH after installation."
    return 1
  fi

  local rg_version
  rg_version="$(rg --version | head -n1)"
  log "Installed: ${rg_version}"

  # Confirm the binary is executable and functional with a trivial search.
  local test_dir
  test_dir="$(mktemp -d)"
  printf 'hello ripgrep verification\n' > "${test_dir}/verify.txt"
  if ! rg -q 'ripgrep verification' "${test_dir}"; then
    err "ripgrep functional test failed: search did not return expected match."
    rm -rf "${test_dir}"
    return 1
  fi
  rm -rf "${test_dir}"

  log "OK: ripgrep is installed, executable, and functioning on PATH."
  return 0
}

main() {
  if have rg; then
    log "ripgrep already installed: $(rg --version | head -n1)"
  else
    install_ripgrep
  fi

  verify_ripgrep
}

main "$@"
