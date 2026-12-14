#!/usr/bin/env bash
# Copyright (c) 2025 Timothy Angelo O'Neil. All rights reserved.
# Verifies every route in apps/portal/.next/app-path-routes-manifest.json
# against expected HTTP status regexes without printing bodies or following redirects.

set -uo pipefail

if [[ $# -lt 1 || $# -gt 3 ]]; then
  echo "Usage: scripts/verify-endpoints.sh <base-url> [manifest] [expectations.tsv]" >&2
  exit 2
fi

BASE_URL="${1%/}"
MANIFEST="${2:-apps/portal/.next/app-path-routes-manifest.json}"
EXPECTATIONS="${3:-}"
DEFAULT_EXPECTATIONS="endpoint-expectations.tsv"

if [[ -z "${EXPECTATIONS}" && -f "${DEFAULT_EXPECTATIONS}" ]]; then
  EXPECTATIONS="${DEFAULT_EXPECTATIONS}"
fi

if ! command -v jq >/dev/null 2>&1; then
  echo "ERROR: jq is required but not found in PATH." >&2
  exit 2
fi

if ! command -v curl >/dev/null 2>&1; then
  echo "ERROR: curl is required but not found in PATH." >&2
  exit 2
fi

if [[ ! -f "${MANIFEST}" ]]; then
  echo "ERROR: Route manifest not found: ${MANIFEST}" >&2
  exit 2
fi

if [[ $# -eq 3 && ! -f "${EXPECTATIONS}" ]]; then
  echo "ERROR: Expectations file not found: ${EXPECTATIONS}" >&2
  exit 2
fi

declare -A ROUTE_CONCRETE=()
declare -A ROUTE_REGEX=()

if [[ -n "${EXPECTATIONS}" && -f "${EXPECTATIONS}" ]]; then
  while IFS=$'\t' read -r col_route col_concrete col_regex _rest || [[ -n "${col_route}" ]]; do
    col_route="${col_route%$'\r'}"
    col_concrete="${col_concrete%$'\r'}"
    col_regex="${col_regex%$'\r'}"
    [[ -z "${col_route}" || "${col_route}" =~ ^# ]] && continue
    [[ "${col_route}" == "route" && "${col_concrete}" == "concrete_path" ]] && continue
    ROUTE_CONCRETE["${col_route}"]="${col_concrete}"
    ROUTE_REGEX["${col_route}"]="${col_regex}"
  done < "${EXPECTATIONS}"
fi

mapfile -t ROUTES < <(jq -r 'values[]' "${MANIFEST}" 2>/dev/null | sort -u)

if [[ ${#ROUTES[@]} -eq 0 ]]; then
  echo "ERROR: No routes found in manifest: ${MANIFEST}" >&2
  exit 2
fi

TOTAL=0
PASSED=0
FAILED=0
DEFAULT_REGEX='^2[0-9][0-9]$'

for route in "${ROUTES[@]}"; do
  [[ -z "${route}" ]] && continue
  TOTAL=$((TOTAL + 1))

  concrete_path="${route}"
  expected_regex="${DEFAULT_REGEX}"

  if [[ -n "${ROUTE_CONCRETE[${route}]+x}" ]]; then
    concrete_path="${ROUTE_CONCRETE[${route}]}"
  fi
  if [[ -n "${ROUTE_REGEX[${route}]+x}" && -n "${ROUTE_REGEX[${route}]}" ]]; then
    expected_regex="${ROUTE_REGEX[${route}]}"
  fi

  if [[ "${route}" == *"["* ]]; then
    if [[ -z "${ROUTE_CONCRETE[${route}]+x}" || -z "${ROUTE_CONCRETE[${route}]}" || "${concrete_path}" == *"["* ]]; then
      echo "FAIL  ---  ${route} (missing dynamic route override; expected concrete path)"
      FAILED=$((FAILED + 1))
      continue
    fi
  fi

  target_url="${BASE_URL}${concrete_path}"
  http_code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 20 "${target_url}" 2>/dev/null)" || true
  [[ "${http_code}" =~ ^[0-9]{3}$ ]] || http_code="000"

  if [[ "${http_code}" =~ ${expected_regex} ]]; then
    echo "PASS  ${http_code}  ${concrete_path}  (expected ${expected_regex})"
    PASSED=$((PASSED + 1))
  else
    echo "FAIL  ${http_code}  ${concrete_path}  (expected ${expected_regex})"
    FAILED=$((FAILED + 1))
  fi
done

echo "Summary: Base URL: ${BASE_URL} | Total: ${TOTAL} | Passed: ${PASSED} | Failed: ${FAILED}"

if [[ "${FAILED}" -gt 0 ]]; then
  exit 1
fi
exit 0
