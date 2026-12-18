#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Vercel Deployment Runner for Arch-System Monorepo
# Usage:
#   ./tools/scripts/vercel-deploy.sh           # Deploy Preview
#   ./tools/scripts/vercel-deploy.sh --prod    # Deploy Production
# ==============================================================================

MODE="preview"
DEPLOY_FLAGS="--yes"
PREBUILT="${VERCEL_PREBUILT:-0}"

for arg in "$@"; do
  case $arg in
    --prod|--production)
      MODE="production"
      DEPLOY_FLAGS="--prod --yes"
      shift
      ;;
    --preview)
      MODE="preview"
      DEPLOY_FLAGS="--yes"
      shift
      ;;
    --prebuilt)
      PREBUILT="1"
      shift
      ;;
  esac
done

echo "========================================================"
echo "🚀 [VERCEL DEPLOY] Target Environment: ${MODE^^}"
echo "========================================================"

# Step 1: Run preflight audit
echo "🔍 Step 1: Running Vercel deployment preflight (${MODE})..."
node tools/scripts/vercel-preflight.cjs --env="${MODE}"

# Step 1b: Run QG-4 Pre-Deploy Quality Gate (production deployments)
if [ "${MODE}" = "production" ]; then
  echo "🔍 Step 1b: Running QG-4 Pre-Deploy Quality Gate..."
  node tools/scripts/quality-gate-pre-deploy.cjs
fi


# Step 2: Check project linkage
if [ ! -f ".vercel/project.json" ]; then
  echo "⚠️  No .vercel/project.json found. Linking project..."
  vercel link --yes
fi

# Step 3: Optional prebuilt build + trigger deployment and capture URL
if [ "${PREBUILT}" = "1" ]; then
  echo "🛠️  Step 2a: Building prebuilt Vercel output (${MODE})..."
  BUILD_FLAGS="--yes"
  if [ "${MODE}" = "production" ]; then
    BUILD_FLAGS="--prod --yes"
  fi
  vercel build ${BUILD_FLAGS}
  # @vercel/next maps local .env* and codemap.md files (at any depth) into every
  # function; .vercelignore excludes them, so the uploader would fail with ENOENT.
  node tools/scripts/vercel-prebuilt-sanitize.cjs
  DEPLOY_FLAGS="--prebuilt ${DEPLOY_FLAGS}"
fi

echo "🚀 Step 2: Triggering Vercel deployment (${DEPLOY_FLAGS})..."
DEPLOY_LOG=$(mktemp)
trap 'rm -f "${DEPLOY_LOG}"' EXIT
vercel deploy ${DEPLOY_FLAGS} 2>&1 | tee "${DEPLOY_LOG}"

DEPLOY_URL=$(grep -Eo 'https://[^[:space:]]+\.vercel\.app' "${DEPLOY_LOG}" | tail -n 1 || true)
if [ "${MODE}" = "production" ]; then
  VERIFY_URL="${PRODUCTION_URL:-https://plantcorarch.app}"
else
  VERIFY_URL="${DEPLOY_URL:-}"
fi

# Expected commit for verification: the stamp baked into the build artifact
# (prebuilt) or HEAD (hosted build); independent of commits landing mid-run.
EXPECTED_COMMIT=""
if [ "${PREBUILT}" = "1" ] && [ -f "apps/portal/lib/version.generated.ts" ]; then
  EXPECTED_COMMIT=$(grep -Eo "GIT_COMMIT_FULL = '[0-9a-f]{40}'" apps/portal/lib/version.generated.ts | grep -Eo '[0-9a-f]{40}' | head -n 1 || true)
fi
if [ -z "${EXPECTED_COMMIT}" ]; then
  EXPECTED_COMMIT=$(git rev-parse HEAD 2>/dev/null || true)
fi

# Step 4: Post-deploy live verification & autonomous rollback
if [ -n "${VERIFY_URL}" ]; then
  echo "🔍 Step 3: Running post-deploy live verification against ${VERIFY_URL}..."
  if ! node tools/scripts/quality-gate-post-deploy.cjs --url="${VERIFY_URL}" --expected-commit="${EXPECTED_COMMIT}"; then
    echo "❌ [VERCEL DEPLOY] Post-deploy verification failed for ${VERIFY_URL}."
    if [ "${MODE}" = "production" ] && [ "${AUTO_ROLLBACK:-1}" = "1" ]; then
      echo "⏪ [AUTO-ROLLBACK] Reverting production deployment via 'vercel rollback --yes'..."
      vercel rollback --yes || echo "⚠️  [AUTO-ROLLBACK] Automatic rollback command failed; manual intervention required."
    fi
    exit 1
  fi
fi

echo "========================================================"
echo "✅ [VERCEL DEPLOY] Deployment & post-deploy verification succeeded."
if [ -n "${DEPLOY_URL}" ]; then
  echo "🌐 Deployed URL: ${DEPLOY_URL}"
fi
echo "========================================================"
