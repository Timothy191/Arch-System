#!/bin/bash
export PATH="/home/tim/.local/share/mise/installs/node/24.15.0/bin:/home/tim/.local/share/mise/installs/node/26.8.1/bin:$PATH"

if [ -f tools/scripts/compact-context.cjs ]; then
  node tools/scripts/compact-context.cjs --hook --quiet 2>/dev/null || true
fi

if [ -f .handoff/handoff.json ]; then
  node -e "
    const h = JSON.parse(require('fs').readFileSync('.handoff/handoff.json', 'utf8'));
    if (h && h.skillState && h.skillState.state) {
      console.log('### Active Compaction SKILL.state Spine (.handoff/handoff.json)');
      console.log(JSON.stringify(h.skillState.state));
    }
  " 2>/dev/null || true
fi

if [ -f .agents/context/architecture.md ]; then
  cat .agents/context/architecture.md
fi

if [ -f .agents/memory_base/index.json ]; then
  echo -e "\n### Autonomous Memory Guardrails (.agents/memory_base/)"
  node -e "
    const idx = JSON.parse(require('fs').readFileSync('.agents/memory_base/index.json', 'utf8'));
    idx.entries.slice(0, 5).forEach(e => console.log('- [' + e.category + '] ' + e.preventionRule));
  " 2>/dev/null || true
fi

echo -e "\n### Universal Cross-Agent Flow (.agents/rules/universal-agent-workflow.md)"
echo "- Flow: Assess -> Atomic [ ] Checklist (1 task = 1 checkbox) -> Branch (pnpm agent:start) -> Complete all primary, related & recommended items (0 [ ] left) -> Verify -> Safe commit (pnpm agent:finish -- --message \"<type>(<scope>): <summary>\") -> Open/update PR; never merge without explicit owner approval."
if [ -f .ci-local/active-checklist.md ]; then
  echo -e "\n### Open Active Checklist (.ci-local/active-checklist.md)"
  cat .ci-local/active-checklist.md
fi

echo -e "\n### Autonomous CI Gatekeeper (.agents/rules/autonomous-ci-gatekeeper.md)"
echo "- GitHub Actions may be locked by billing. NEVER wait on GH Actions; after 'pnpm agent:verify' passes, run 'pnpm ci:gatekeeper --from-evidence' (or 'pnpm ci:gatekeeper --pr <N>') to publish required Commit Statuses via gh api."

exit 0
