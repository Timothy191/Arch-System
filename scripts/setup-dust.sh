#!/usr/bin/env bash
# setup-dust.sh — Install and verify dust (disk usage analyzer)
#
# Installs dust via cargo (preferred, matches Arch-System Rust toolchain)
# or falls back to pacman, then verifies the `dust` binary is present,
# executable, and functioning on PATH.
#
# Usage: ./scripts/setup-dust.sh
set -euo pipefail

log()  { printf '[dust] %s\n' "$*"; }
err()  { printf '[dust] ERROR: %s\n' "$*" >&2; }

have() { command -v "$1" >/dev/null 2>&1; }

install_via_cargo() {
  if ! have cargo; then
    err "cargo is required for the cargo install path but was not found."
    return 1
  fi
  log "Installing dust via cargo (cargo install du-dust --locked)..."
  cargo install du-dust --locked
}

install_via_pacman() {
  log "Installing dust via pacman..."
  sudo pacman -Sy --noconfirm du-dust
}

install_dust() {
  log "Detecting available package manager..."

  if have cargo; then
    install_via_cargo
  elif have pacman; then
    install_via_pacman
  else
    err "No supported package manager found (cargo/pacman)."
    err "Install one of them first, then re-run this script."
    return 1
  fi
}

verify_dust() {
  log "Verifying dust installation..."

  if ! have dust; then
    err "Binary 'dust' is not on PATH after installation."
    return 1
  fi

  local version
  version="$(dust --version 2>/dev/null | head -n1)"
  log "Installed: ${version}"

  # Functional test: count disk usage of the scripts directory.
  if ! dust -b -n 5 scripts/ >/dev/null 2>&1; then
    err "dust functional test failed: disk-usage scan did not complete."
    return 1
  fi

  log "OK: dust is installed, executable, and functioning on PATH."
  return 0
}

main() {
  if have dust; then
    log "dust already installed: $(dust --version 2>/dev/null | head -n1)"
  else
    install_dust
  fi

  verify_dust
}

main "$@"
