#!/usr/bin/env bash
# setup-ui-ux-pro-max.sh — Install and verify ui-ux-pro-max-cli (uipro)
#
# Installs the ui-ux-pro-max CLI globally via npm, then verifies the
# `uipro` binary is present, executable, and functioning on PATH.
#
# Usage: ./scripts/setup-ui-ux-pro-max.sh
set -euo pipefail

log()  { printf '[ui-ux-pro-max] %s\n' "$*"; }
err()  { printf '[ui-ux-pro-max] ERROR: %s\n' "$*" >&2; }

have() { command -v "$1" >/dev/null 2>&1; }

install_via_npm() {
  if ! have npm; then
    err "npm is required for the npm install path but was not found."
    return 1
  fi
  log "Installing ui-ux-pro-max-cli via npm (npm install --global ui-ux-pro-max-cli)..."
  npm install --global ui-ux-pro-max-cli
}

install_ui_ux_pro_max() {
  log "Detecting available package manager..."

  if have npm; then
    install_via_npm
  else
    err "No supported package manager found (npm)."
    err "Install Node.js and npm first, then re-run this script."
    return 1
  fi
}

verify_ui_ux_pro_max() {
  log "Verifying ui-ux-pro-max installation..."

  if ! have uipro; then
    err "Binary 'uipro' is not on PATH after installation."
    err "You may need to add your npm global bin directory to PATH."
    return 1
  fi

  local version
  version="$(uipro --version 2>/dev/null || uipro versions 2>/dev/null | head -n1 || true)"
  if [[ -n "${version}" ]]; then
    log "Installed: uipro — ${version}"
  else
    log "Installed: uipro (version command not available, but binary present on PATH)"
  fi

  # Functional test: show help to confirm the CLI is operational.
  if ! uipro --help >/dev/null 2>&1; then
    err "ui-ux-pro-max functional test failed: --help did not run successfully."
    return 1
  fi

  log "OK: ui-ux-pro-max is installed, executable, and functioning on PATH."
  return 0
}

main() {
  if have uipro; then
    log "ui-ux-pro-max already installed: uipro — $(uipro --version 2>/dev/null | head -n1 || echo 'version n/a')"
  else
    install_ui_ux_pro_max
  fi

  verify_ui_ux_pro_max
}

main "$@"
