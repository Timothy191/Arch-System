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
 * skills-pre-commit — pre-commit guard that blocks commits which would invalidate
 * any STAGED Agent Skill directory (per https://agentskills.io/specification).
 *
 * Walks UP from each staged file and validates directories that contain a `SKILL.md`.
 * Wired from `.husky/pre-commit` after `lint-staged`. Exits 0 (no-op) when:
 *   - no skilled directories are touched by staged files, or
 *   - the validator is unavailable (e.g. CI without `~/.cline/skills-tools`).
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { validateSkillDirectory } = require('../audits/validate-agent-skill.cjs');

const VALIDATOR =
  process.env.SKILL_VALIDATOR || `${process.env.HOME}/.cline/skills-tools/validate-skill.mjs`;

function stagedFiles() {
  try {
    return execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR'], {
      encoding: 'utf8',
    })
      .split('\n')
      .filter(Boolean);
  } catch {
    return [];
  }
}

const hasExternalValidator = fs.existsSync(VALIDATOR);

const files = stagedFiles();
const skillDirs = new Set();

for (const f of files) {
  // Walk up from the staged file until we find a directory containing SKILL.md.
  let dir = path.dirname(f);
  while (dir && dir !== '.' && dir !== '/') {
    if (fs.existsSync(path.join(dir, 'SKILL.md'))) {
      skillDirs.add(dir);
      break;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
}

if (skillDirs.size === 0) process.exit(0);

let failed = 0;
for (const d of skillDirs) {
  process.stdout.write(`Skills pre-commit: validating ${d}\n`);
  if (hasExternalValidator) {
    try {
      execFileSync('node', [VALIDATOR, d], { stdio: 'inherit' });
    } catch {
      failed = 1;
    }
  } else {
    const { errors, warnings } = validateSkillDirectory(d);
    for (const warn of warnings) {
      process.stdout.write(`  WARN [${warn.type}] ${warn.description}\n`);
    }
    for (const err of errors) {
      process.stderr.write(`  ERROR [${err.type}] ${err.description}\n`);
      failed = 1;
    }
  }
}

if (failed !== 0) {
  process.stdout.write(
    '\nSkills pre-commit: skill validation FAILED — fix the errors above before committing.\n'
  );
}
process.exit(failed);
