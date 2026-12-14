#!/usr/bin/env node
// Copyright (c) 2025 Timothy Angelo O'Neil. All rights reserved.
// This software is the original work of Timothy Angelo O'Neil. Timothy Angelo O'Neil is
// the original creator and sole owner of this design and system.
//
// All patent rights associated with this work belong exclusively to Timothy Angelo
// O'Neil, independent of any corporate entity affiliation.
//
// THIS SOFTWARE AND ALL ASSOCIATED DOCUMENTATION ARE THE SOLE PROPERTY OF TIMOTHY
// ANGELO O'NEIL. UNAUTHORIZED USE, REPRODUCTION, MODIFICATION, DISTRIBUTION, OR PUBLIC
// DISPLAY IS STRICTLY PROHIBITED AND MAY RESULT IN LEGAL ACTION.

/**
 * @file tools/scripts/verify-branch-protection.mjs
 * @description Read-only drift detector between .github/rulesets/main-branch-protection.json
 * and the live GitHub rulesets for the default branch. GET requests only — never mutates
 * repository settings.
 *
 * Requires an authenticated `gh` CLI (GH_TOKEN or existing gh session).
 *
 * Usage:
 *   node tools/scripts/verify-branch-protection.mjs
 *   node tools/scripts/verify-branch-protection.mjs --repo=owner/name
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DECLARED_PATH = path.join(ROOT, '.github', 'rulesets', 'main-branch-protection.json');

function ghApi(endpoint) {
  const out = execFileSync('gh', ['api', '--method', 'GET', endpoint], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return JSON.parse(out);
}

function resolveRepo(argv) {
  const fromFlag = argv.find((a) => a.startsWith('--repo='))?.slice('--repo='.length);
  if (fromFlag) return fromFlag;
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY;
  try {
    const out = execFileSync(
      'gh',
      ['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner'],
      {
        encoding: 'utf8',
      }
    );
    return out.trim();
  } catch {
    const remote = execFileSync('git', ['remote', 'get-url', 'origin'], {
      encoding: 'utf8',
    }).trim();
    const match = remote.match(/github\.com[:/]([^/]+\/[^/.]+)(?:\.git)?$/);
    if (!match) throw new Error(`Cannot resolve GitHub repo from remote: ${remote}`);
    return match[1];
  }
}

const failures = [];
const notes = [];

function check(label, ok, detail) {
  console.log(`${ok ? '✅' : '❌'} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures.push(label);
}

const repo = resolveRepo(process.argv.slice(2));
const declared = JSON.parse(fs.readFileSync(DECLARED_PATH, 'utf8'));
console.log(`🔍 Verifying branch protection for ${repo} (read-only)\n`);

const rulesets = ghApi(`repos/${repo}/rulesets`);
const live = Array.isArray(rulesets) ? rulesets.find((r) => r.name === declared.name) : undefined;

check(
  `Ruleset "${declared.name}" exists`,
  Boolean(live),
  live
    ? `id ${live.id}, enforcement ${live.enforcement}`
    : 'not found — apply via GitHub Settings → Rules'
);

if (live) {
  const detail = ghApi(`repos/${repo}/rulesets/${live.id}`);
  check(
    'Ruleset enforcement is active',
    detail.enforcement === 'active',
    `live: ${detail.enforcement}`
  );

  const liveRules = new Map((detail.rules ?? []).map((r) => [r.type, r.parameters]));
  const declaredRules = new Map((declared.rules ?? []).map((r) => [r.type, r.parameters]));

  for (const type of declaredRules.keys()) {
    check(`Rule present: ${type}`, liveRules.has(type));
  }

  const prParams = liveRules.get('pull_request') ?? {};
  const declaredPr = declaredRules.get('pull_request') ?? {};
  const approvals = prParams.required_approving_review_count ?? 0;
  check(
    'Pull requests require the declared approval count',
    approvals === declaredPr.required_approving_review_count,
    `live: ${approvals}, declared: ${declaredPr.required_approving_review_count}`
  );

  const statusParams = liveRules.get('required_status_checks')?.parameters ?? {};
  const liveContexts = new Set((statusParams.required_status_checks ?? []).map((c) => c.context));
  const missingContexts = (
    declaredRules.get('required_status_checks')?.required_status_checks ?? []
  )
    .map((c) => c.context)
    .filter((c) => !liveContexts.has(c));
  check(
    'Required status checks cover the declared contexts',
    missingContexts.length === 0,
    missingContexts.length
      ? `missing: ${missingContexts.join(', ')}`
      : `${liveContexts.size} live contexts`
  );

  const bypass = (detail.bypass_actors ?? []).length;
  if (bypass > 0)
    notes.push(`Ruleset has ${bypass} bypass actor(s) — confirm they are intentional.`);
}

try {
  ghApi(`repos/${repo}/branches/main/protection`);
  notes.push(
    'Classic branch protection is also enabled on main — ensure it does not conflict with the ruleset.'
  );
} catch {
  notes.push('No classic branch protection endpoint (404 is expected when using rulesets).');
}

try {
  const { workflows = [] } = ghApi(`repos/${repo}/actions/workflows`);
  const disabled = workflows.filter((w) => w.state !== 'active');
  notes.push(
    disabled.length === 0
      ? `All ${workflows.length} workflows active.`
      : `${disabled.length}/${workflows.length} workflows not active: ${disabled
          .map((w) => `${w.name} (${w.state})`)
          .join(', ')}`
  );
} catch {
  notes.push('Workflow list unavailable (token cannot read Actions workflows).');
}

console.log('');
for (const note of notes) console.log(`ℹ️  ${note}`);

if (failures.length > 0) {
  console.error(
    `\n❌ Branch protection drift: ${failures.length} check(s) failed.\n` +
      'Remediation (repository admin, requires plan/billing health):\n' +
      `  gh api --method PUT repos/${repo}/rulesets/${live?.id ?? '<ruleset-id>'} \\\n` +
      `    --input .github/rulesets/main-branch-protection.json\n` +
      'Or GitHub UI → Settings → Rules → main-branch-protection.'
  );
  process.exit(1);
}

console.log('\n✅ Branch protection matches the declared ruleset.');
