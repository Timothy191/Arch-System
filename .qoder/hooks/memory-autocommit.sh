#!/usr/bin/env bash
# Auto-commit live memory-base bookkeeping so session compaction never leaves
# tracked memory files dirty. Retrospectives are gitignored; only the index
# files are committed. Path-scoped, so concurrent agents' staged work and
# in-flight edits are never included. Never bypasses git hooks.
set -uo pipefail

root="$(git rev-parse --show-toplevel 2>/dev/null)" || exit 0
cd "$root" || exit 0

git_dir="$(git rev-parse --git-dir 2>/dev/null)" || exit 0
for marker in MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD rebase-merge rebase-apply; do
  [ -e "$git_dir/$marker" ] && exit 0
done
[ -e "$git_dir/index.lock" ] && exit 0

paths=(
  .agents/memory_base/index.json
  .agents/memory_base/index-snapshot.json
  .agents/memory_base/context-budget.json
  .agents/memory_base/task-meta.json
  .agents/memory_base/workflow-log.json
)

dirty=0
for p in "${paths[@]}"; do
  [ -e "$p" ] || continue
  if ! git diff --quiet -- "$p" 2>/dev/null; then
    dirty=1
    break
  fi
done
if [ "$dirty" -eq 0 ]; then
  for p in "${paths[@]}"; do
    [ -n "$(git ls-files --others --exclude-standard -- "$p" 2>/dev/null)" ] && dirty=1
  done
fi
[ "$dirty" -eq 0 ] && exit 0

git add -- "${paths[@]}" 2>/dev/null || exit 0
if git diff --cached --quiet -- "${paths[@]}" 2>/dev/null; then
  exit 0
fi

if ! git commit -q -m "chore(memory): auto-sync memory base bookkeeping" -- "${paths[@]}" >/dev/null 2>&1; then
  echo "memory-autocommit: commit failed (hook or lock); changes left staged" >&2
fi
exit 0
