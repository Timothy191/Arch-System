#!/usr/bin/env bash
# Copyright (c) 2025 Timothy Angelo O'Neil. All rights reserved.
# Verifies required portal environment variables are present and non-empty
# without ever printing secret values, and confirms .env.local is git-ignored.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_LOCAL="${ENV_LOCAL_PATH:-${REPO_ROOT}/apps/portal/.env.local}"
ENV_PORTAL="${ENV_BASE_PATH:-${REPO_ROOT}/apps/portal/.env}"
ENV_ROOT="${ENV_ROOT_PATH:-${REPO_ROOT}/.env}"

ERRORS=0
PASSED=0

echo "=== Portal Local Environment Verification ==="

# 1. Confirm .env.local is git-ignored
if git -C "${REPO_ROOT}" check-ignore -q "apps/portal/.env.local"; then
  echo "PASS  apps/portal/.env.local is git-ignored"
  PASSED=$((PASSED + 1))
else
  echo "FAIL  apps/portal/.env.local is NOT git-ignored"
  ERRORS=$((ERRORS + 1))
fi

# 2. Confirm at least one local env file exists
if [[ ! -f "${ENV_LOCAL}" && ! -f "${ENV_PORTAL}" && ! -f "${ENV_ROOT}" ]]; then
  echo "FAIL  None of apps/portal/.env.local, apps/portal/.env, or .env exists"
  exit 1
fi

# Parse key=value without executing shell code and without printing values
lookup_env_key() {
  local key="$1"
  local val=""
  local file
  for file in "${ENV_ROOT}" "${ENV_PORTAL}" "${ENV_LOCAL}"; do
    [[ -f "${file}" ]] || continue
    while IFS= read -r raw_line || [[ -n "${raw_line}" ]]; do
      local line="${raw_line%$'\r'}"
      [[ -z "${line}" || "${line}" =~ ^[[:space:]]*# ]] && continue
      if [[ "${line}" =~ ^[[:space:]]*(export[[:space:]]+)?([A-Za-z_][A-Za-z0-9_]*)[[:space:]]*=(.*)$ ]]; then
        local k="${BASH_REMATCH[2]}"
        local v="${BASH_REMATCH[3]}"
        if [[ "${k}" == "${key}" ]]; then
          v="${v#"${v%%[![:space:]]*}"}"
          v="${v%"${v##*[![:space:]]}"}"
          if [[ "${v}" =~ ^\"(.*)\"$ || "${v}" =~ ^\'(.*)\'$ ]]; then
            v="${BASH_REMATCH[1]}"
          fi
          val="${v}"
        fi
      fi
    done < "${file}"
  done
  [[ -n "${val}" ]]
}

check_required() {
  local primary="$1"
  local alias_key="${2:-}"
  if lookup_env_key "${primary}"; then
    echo "PASS  ${primary} is set and non-empty"
    PASSED=$((PASSED + 1))
  elif [[ -n "${alias_key}" ]] && lookup_env_key "${alias_key}"; then
    echo "PASS  ${primary} satisfied via alias ${alias_key}"
    PASSED=$((PASSED + 1))
  else
    if [[ -n "${alias_key}" ]]; then
      echo "FAIL  ${primary} (or ${alias_key}) is missing or empty"
    else
      echo "FAIL  ${primary} is missing or empty"
    fi
    ERRORS=$((ERRORS + 1))
  fi
}

check_required "NEXT_PUBLIC_SUPABASE_URL"
check_required "NEXT_PUBLIC_SUPABASE_ANON_KEY" "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"
check_required "SUPABASE_SERVICE_KEY" "SUPABASE_SERVICE_ROLE_KEY"
check_required "DATABASE_POOLER_URL"
check_required "REDIS_URL" "UPSTASH_REDIS_REST_URL"
check_required "CRON_SECRET"
check_required "SCANNER_API_KEY"

echo "Summary: passed=${PASSED} failed=${ERRORS}"

if [[ "${ERRORS}" -gt 0 ]]; then
  exit 1
fi
exit 0
