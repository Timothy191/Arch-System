#!/usr/bin/env bash
# setup-tokei.sh — Install and verify tokei
#
# Installs tokei via the best available package manager, then verifies
# the `tokei` binary is present, executable, and functioning on PATH.
#
# Usage: ./scripts/setup-tokei.sh
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

log()  { printf '[tokei] %s\n' "$*"; }
err()  { printf '[tokei] ERROR: %s\n' "$*" >&2; }

have() { command -v "$1" >/dev/null 2>&1; }

install_via_cargo() {
  if ! have cargo; then
    err "cargo is required for the cargo install path but was not found."
    return 1
  fi
  log "Installing tokei via cargo (cargo install tokei --locked)..."
  cargo install tokei --locked
}

install_via_pacman() {
  log "Installing tokei via pacman..."
  sudo pacman -Sy --noconfirm tokei
}

install_via_brew() {
  log "Installing tokei via homebrew..."
  brew install tokei
}

install_via_apt() {
  log "Installing tokei via apt..."
  sudo apt-get update -y
  sudo apt-get install -y tokei
}

install_tokei() {
  log "Detecting available package manager..."

  if have cargo; then
    install_via_cargo
  elif have pacman; then
    install_via_pacman
  elif have brew; then
    install_via_brew
  elif have apt-get; then
    install_via_apt
  else
    err "No supported package manager found (cargo/pacman/brew/apt-get)."
    err "Install one of them first, then re-run this script."
    return 1
  fi
}

verify_tokei() {
  log "Verifying tokei installation..."

  if ! have tokei; then
    err "Binary 'tokei' is not on PATH after installation."
    return 1
  fi

  local version
  version="$(tokei --version | head -n1)"
  log "Installed: ${version}"

  # Confirm the binary is executable and functional with a trivial count.
  local test_dir
  test_dir="$(mktemp -d)"
  printf 'print("hello tokei")\n' > "${test_dir}/verify.py"
  if ! tokei "${test_dir}" >/dev/null 2>&1; then
    err "tokei functional test failed: code count did not run successfully."
    rm -rf "${test_dir}"
    return 1
  fi
  rm -rf "${test_dir}"

  log "OK: tokei is installed, executable, and functioning on PATH."
  return 0
}

main() {
  if have tokei; then
    log "tokei already installed: $(tokei --version | head -n1)"
  else
    install_tokei
  fi

  verify_tokei
}

main "$@"
