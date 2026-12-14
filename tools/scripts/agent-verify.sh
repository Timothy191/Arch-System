#!/bin/bash
# Autonomous Agent Real-World Verification Gate (29-Gate Enterprise Suite)
# Preserves the foundational 15 static/architectural gates and expands with
# Gates 16-29 covering authorization matrices, database migration integrity,
# performance/load budgets, E2E user journeys, supply-chain security,
# observability/resilience, deployment preflight, accessibility, evidence
# integrity (JSON + JUnit), AI agent governance/hallucination controls,
# Code-Intelligence Substrate Integrity, and Agentic Engineer interoperability
# plus documentation governance.
#
# Numbering note: gates 24 and 27 are not run_gate invocations — they are
# self-recorded by tools/audits/verify-gates.cjs during the evidence-integrity
# epilogue (see that script's hasGate24 / hasGate27 guards). The manifest footer
# is dynamic (${TOTAL_GATES}/${TOTAL_GATES}) so it tracks the real count.

set -uo pipefail
if command -v locale >/dev/null 2>&1 && locale -a 2>/dev/null | grep -qiE '^en_US\.(utf8|UTF-8)$'; then
  export LC_ALL=en_US.UTF-8
  export LANG=en_US.UTF-8
else
  export LC_ALL=C.UTF-8
  export LANG=C.UTF-8
fi

FAST_MODE=false
if [[ "${1:-}" == "--fast" ]]; then
  FAST_MODE=true
fi

EVIDENCE_DIR=".ci-local"
EVIDENCE_JSON="${EVIDENCE_DIR}/agent-verify-evidence.json"
TMP_GATES_NDJSON="${EVIDENCE_DIR}/.gates-run-$$.ndjson"
mkdir -p "${EVIDENCE_DIR}"
rm -f "${TMP_GATES_NDJSON}"
trap 'rm -f "${TMP_GATES_NDJSON}"' EXIT

RUN_ID="verify_$(date -u +%Y%m%dT%H%M%SZ)"
STARTED_AT="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

run_gate() {
  local id="$1"
  local icon="$2"
  local name="$3"
  local cmd="$4"
  local directive="$5"
  local policy="${6:-mandatory}"
  local evidence_type="${7:-STATIC_INVARIANT}"

  echo -n "${icon} ${id}. ${name}... "
  local start_ms
  start_ms=$(date +%s%3N)

  local tmp_out
  tmp_out=$(mktemp)

  if eval "${cmd}" > "${tmp_out}" 2>&1; then
    local end_ms
    end_ms=$(date +%s%3N)
    local duration_ms=$((end_ms - start_ms))
    local sha256
    sha256=$(sha256sum "${tmp_out}" | awk '{print $1}')
    rm -f "${tmp_out}"
    echo "✅ PASS (${duration_ms}ms)"
    local safe_cmd="${cmd//\\/\\\\}"
    safe_cmd="${safe_cmd//\"/\\\"}"
    printf '{"id":%d,"name":"%s","command":"%s","policy":"%s","evidenceType":"%s","status":"PASS","exitCode":0,"durationMs":%d,"outputSha256":"%s"}\n' \
      "${id}" "${name}" "${safe_cmd}" "${policy}" "${evidence_type}" "${duration_ms}" "${sha256}" >> "${TMP_GATES_NDJSON}"
  else
    local exit_code=$?
    local end_ms
    end_ms=$(date +%s%3N)
    local duration_ms=$((end_ms - start_ms))
    local sha256
    sha256=$(sha256sum "${tmp_out}" | awk '{print $1}')
    echo "❌ FAIL (exit ${exit_code})"
    echo "AGENT DIRECTIVE: ${directive}"
    tail -n 25 "${tmp_out}" || true
    rm -f "${tmp_out}"
    local safe_cmd="${cmd//\\/\\\\}"
    safe_cmd="${safe_cmd//\"/\\\"}"
    printf '{"id":%d,"name":"%s","command":"%s","policy":"%s","evidenceType":"%s","status":"FAIL","exitCode":%d,"durationMs":%d,"outputSha256":"%s"}\n' \
      "${id}" "${name}" "${safe_cmd}" "${policy}" "${evidence_type}" "${exit_code}" "${duration_ms}" "${sha256}" >> "${TMP_GATES_NDJSON}"
    exit 1
  fi
}

echo "========================================================"
echo "🔍 [AGENT VERIFICATION] Starting 29-Gate Quality & Runtime Suite..."
echo "========================================================"

# ── Stage 1: Foundational Static, Boundary & Architecture Gates (1–15) ────────
run_gate 1  "⚙️ " "Type Checking" \
  "pnpm type-check" \
  "Fix TypeScript errors." \
  "mandatory" "RUNTIME_EMPIRICAL"

run_gate 2  "🧹" "Linting, Styles & Spelling" \
  "pnpm turbo run //#lint:ci && pnpm lint:styles && pnpm lint:spelling && pnpm md:lint" \
  "Fix Biome, Stylelint, CSpell, or Markdownlint errors."

run_gate 3  "🧪" "Unit Tests" \
  "pnpm test" \
  "Fix failing unit tests." \
  "mandatory" "RUNTIME_EMPIRICAL"

run_gate 4  "🛡️ " "Architectural Boundaries" \
  "pnpm policy:check" \
  "Fix cross-domain imports."

run_gate 5  "📊" "Contract Drift Audit" \
  "pnpm audit:drift" \
  "Align Zod types with DB."

run_gate 6  "🛡️ " "Agent Skill Security (SkillSpector)" \
  "bash tools/audits/skill-spector.sh" \
  "Security vulnerability in .agents/skills or .qoder/skills."

run_gate 7  "🤖" "MCP Server Registration & Toolchain" \
  "pnpm mcp:verify" \
  "Run 'pnpm mcp:onboard' to register required MCP servers."

run_gate 9  "📜" "Agent Rule Drift (workspace ↔ project)" \
  "node tools/audits/audit-agent-rules-drift.cjs && node tools/audits/audit-agentic-content.cjs --check && node tools/audits/audit-ssot-duplicates.cjs" \
  "Run 'node tools/audits/audit-agent-rules-drift.cjs' and sync the diverged rule to BOTH .agents/rules/ trees."

run_gate 10 "🗺️ " "Architecture Maps Parity" \
  "node tools/repo/generate-codebase-maps.cjs --check" \
  "Run 'pnpm maps:sync' or 'pnpm maps:gen' to refresh codebase-maps."

run_gate 11 "🔐" "Security Headers & Client Hooks" \
  "pnpm audit:hooks" \
  "Fix security-related hooks and clients."

run_gate 12 "📦" "Dependency License & Version Sync" \
  "pnpm deps:lint" \
  "Fix dependency license or version mismatch issues."

run_gate 13 "🔄" "Circular Dependencies" \
  "pnpm cycles" \
  "Run 'pnpm cycles' and break the reported import cycle (dependency inversion or extract shared code)."

run_gate 14 "🎨" "Tailwind Utility Composition" \
  "pnpm audit:tailwind" \
  "Run 'pnpm audit:tailwind' and combine repeated utility chains into a component, CVA variant, or cn() constant."

run_gate 15 "✂️ " "Dead Code & Unresolved Imports (Knip)" \
  "pnpm knip" \
  "Run 'pnpm knip' and remove dead files/unresolved imports."

# ── Stage 2: Security, Database, Performance, E2E & Resilience Gates (16–23) ─
if [[ "${FAST_MODE}" == "false" ]]; then
  run_gate 16 "🔒" "Security & Module Authorization Matrix" \
    "node tools/audits/audit-authorization-matrix.cjs --static-only && node tools/audits/audit-rls-matrix.cjs && pnpm --filter portal test -- --testPathPatterns=\"route\\.test\"" \
    "Run 'pnpm audit:auth-matrix' and fix missing route/action auth guards, RLS policies, or failing route auth tests." \
    "mandatory" "RUNTIME_EMPIRICAL"

  run_gate 17 "🗄️ " "Database & Migration Integrity" \
    "pnpm --filter @repo/database check-migrations && pnpm --filter @repo/database lint:migrations && node packages/database/scripts/lint-migrations.mjs --all --no-squawk" \
    "Run 'pnpm db:migrate:check' and 'pnpm lint:migrations' to resolve migration drift, rollback, or Squawk/RLS issues." \
    "mandatory" "RUNTIME_EMPIRICAL"

  run_gate 18 "🚀" "Build, Deployment & Rollback Verification" \
    "SKIP_VERSION_SYNC=1 pnpm --filter portal build && node tools/scripts/vercel-preflight.cjs --allow-dirty" \
    "Fix Next.js build errors or run 'pnpm audit:vercel' to fix Vercel monorepo preflight errors." \
    "mandatory" "RUNTIME_EMPIRICAL"

  run_gate 19 "⚡" "Performance & Load Regression Budgets" \
    "node tools/audits/audit-performance-budgets.cjs" \
    "Run 'pnpm audit:perf-budgets' to fix CSS/bundle size overruns, sequential waterfalls, or missing k6 SLA thresholds." \
    "mandatory" "RUNTIME_EMPIRICAL"

  run_gate 20 "🎭" "End-to-End User Journey Coverage" \
    "node tools/audits/audit-e2e-journeys.cjs && (if [[ \"\${RUN_LIVE_E2E:-0}\" == \"1\" ]]; then pnpm test:e2e --project=chromium --grep @smoke; fi)" \
    "Run 'pnpm audit:e2e-journeys' or 'RUN_LIVE_E2E=1 pnpm test:e2e' to fix missing E2E workflow coverage or failing smoke specs." \
    "mandatory" "RUNTIME_EMPIRICAL"

  run_gate 21 "⛓️ " "Dependency & Supply-Chain Security" \
    "node tools/audits/audit-supply-chain.cjs" \
    "Run 'pnpm audit:supply-chain' to resolve exposed secrets, unsafe lifecycle scripts, or high/critical advisories."

  if ! node -e 'const s=require("node:net").createConnection({host:"127.0.0.1",port:6379});s.setTimeout(500);s.once("connect",()=>{s.destroy();process.exit(0);});s.once("timeout",()=>{s.destroy();process.exit(1);});s.once("error",()=>{s.destroy();process.exit(1);});' >/dev/null 2>&1; then
    if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1 && [[ -f infra/docker/compose.redis.yml ]]; then
      pnpm redis:up >/dev/null 2>&1 || true
      node -e '
        const net = require("node:net");
        const deadline = Date.now() + 15000;
        function probe() {
          let settled = false;
          const sock = net.createConnection({ host: "127.0.0.1", port: 6379 });
          sock.setTimeout(500);
          const finish = (connected) => {
            if (settled) return;
            settled = true;
            sock.destroy();
            if (connected) process.exit(0);
            if (Date.now() >= deadline) process.exit(1);
            setTimeout(probe, 500);
          };
          sock.once("connect", () => finish(true));
          sock.once("timeout", () => finish(false));
          sock.once("error", () => finish(false));
        }
        probe();
      ' >/dev/null 2>&1 || true
    fi
  fi

  run_gate 22 "📡" "Production Observability, Resilience & Redis Integration" \
    "node tools/audits/audit-observability-resilience.cjs" \
    "Run 'pnpm audit:resilience' or 'pnpm test:redis:integration' to fix health/readiness probes, OpenTelemetry spans, or Redis integration resilience." \
    "mandatory" "RUNTIME_EMPIRICAL"

  run_gate 23 "♿" "Accessibility & Frontend Regression" \
    "node tools/audits/check-html-meta-tags.cjs && node tools/audits/audit-design-tokens.cjs && node tools/audits/audit-image-optimization.cjs" \
    "Fix HTML meta/landmark tags, light-mode OKLCH token violations, or image optimization regressions." \
    "mandatory" "RUNTIME_EMPIRICAL"
fi

# ── Stage 3: AI Agent Governance, Hallucination & Evidence Gates (24–28) ─────
# Gates 24 and 27 are meta-gates: they verify the manifest produced by the run_gate
# loop above, so they cannot be run_gate invocations. They are self-recorded by
# tools/audits/verify-gates.cjs during the evidence-integrity epilogue below.
run_gate 25 "🛡️ " "Agent Execution & Tool Permissions" \
  "node tools/audits/audit-agent-permissions.cjs" \
  "Run 'pnpm audit:agent-permissions' to fix .qoder hook bindings or path/commit guard scripts."

run_gate 26 "🧠" "AI Output Quality & Hallucination Controls" \
  "node tools/audits/audit-ai-hallucination.cjs" \
  "Run 'pnpm audit:ai-hallucination' to remove hallucinated imports, unexported @repo/* subpaths, or Next.js 16 boundary drift."

run_gate 28 "🧠" "Code-Intelligence Substrate Integrity" \
  "node tools/audits/audit-code-intelligence-drift.cjs" \
  "Run 'pnpm ci:reindex' to rebuild the CodeGraph index, then 'pnpm ci:snapshot' to refresh the baseline." \
  "mandatory" "RUNTIME_EMPIRICAL"

run_gate 29 "🤝" "Agentic Engineer Interoperability & Documentation" \
  "node tools/agentic-engineer/bin/agentic-engineer.cjs gate --ci" \
  "Fix agent-content interoperability or update the required docs and regenerate the catalog via 'pnpm agent:engineer:docs --write'."

# Assemble machine-readable JSON manifest for Gates 24 & 27 independent verification
GIT_TREE_HASH=$(git rev-parse "HEAD^{tree}" 2>/dev/null || echo "unknown")
node -e '
const fs = require("node:fs");
const lines = fs.readFileSync(process.argv[1], "utf8").trim().split("\n").filter(Boolean);
const gates = lines.map((l) => JSON.parse(l));
const manifest = {
  runId: process.argv[2],
  startedAt: process.argv[3],
  gitTreeHash: process.argv[5],
  gates,
};
fs.writeFileSync(process.argv[4], JSON.stringify(manifest, null, 2) + "\n", "utf8");
' "${TMP_GATES_NDJSON}" "${RUN_ID}" "${STARTED_AT}" "${EVIDENCE_JSON}" "${GIT_TREE_HASH}"
rm -f "${TMP_GATES_NDJSON}"

VERIFY_FLAGS=""
if [[ "${FAST_MODE}" == "true" ]]; then
  VERIFY_FLAGS="--fast"
fi
echo -n "🔎 24 & 27. Evidence Integrity & Independent Reproducibility... "
if node tools/audits/verify-gates.cjs --verify-manifest "${EVIDENCE_JSON}" ${VERIFY_FLAGS} > /dev/null 2>&1; then
  echo "✅ PASS"
else
  echo "❌ FAIL"
  echo "AGENT DIRECTIVE: Run 'node tools/audits/verify-gates.cjs --verify-manifest ${EVIDENCE_JSON}' to inspect evidence or reproducibility failures."
  exit 1
fi

READINESS_TIER=$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).readinessClassification)' "${EVIDENCE_JSON}")

TOTAL_GATES=$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")).gates.length)' "${EVIDENCE_JSON}")

echo "========================================================"
echo "✅ [AGENT VERIFICATION] ${TOTAL_GATES}/${TOTAL_GATES} GATES PASSED (100% PASS)"
echo "📋 Readiness Tier: ${READINESS_TIER}"
echo "📄 Evidence JSON:  ${EVIDENCE_JSON}"
echo "📄 JUnit Report:   .ci-local/agent-verify-junit.xml"
echo "========================================================"
