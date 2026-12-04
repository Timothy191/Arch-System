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

'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { getActiveSkillDirectories } = require('./active-skill-directories.cjs');
const { validateSkillDirectory } = require('./validate-agent-skill.cjs');

function directory(name) {
  return { name, isDirectory: () => true };
}

function file(name) {
  return { name, isDirectory: () => false };
}

const archiveEntries = [directory('.archived'), directory('supabase')];
assert.deepEqual(getActiveSkillDirectories(archiveEntries), [archiveEntries[1]]);

const malformedSkillEntries = [directory('broken-skill')];
assert.deepEqual(getActiveSkillDirectories(malformedSkillEntries), malformedSkillEntries);

const mixedEntries = [file('README.md'), directory('supabase')];
assert.deepEqual(getActiveSkillDirectories(mixedEntries), [mixedEntries[1]]);

const symlinkDir = path.resolve(__dirname, '../../.agents/skills');
const realFs = require('node:fs');
const activeSkills = getActiveSkillDirectories(
  realFs.readdirSync(symlinkDir, { withFileTypes: true }),
  symlinkDir
);
assert.ok(activeSkills.some((e) => e.name === 'audit-federation'));

for (const entry of activeSkills) {
  const { errors, warnings } = validateSkillDirectory(path.join(symlinkDir, entry.name));
  assert.deepEqual(errors, [], `Unexpected errors in skill ${entry.name}`);
  assert.deepEqual(warnings, [], `Unexpected warnings in skill ${entry.name}`);
}

const qoderSkillsDir = path.resolve(__dirname, '../../.qoder/skills');
const qoderSkills = getActiveSkillDirectories(
  realFs.readdirSync(qoderSkillsDir, { withFileTypes: true }),
  qoderSkillsDir
);
assert.ok(qoderSkills.some((e) => e.name === 'repo-verify'));

for (const entry of qoderSkills) {
  const { errors, warnings } = validateSkillDirectory(path.join(qoderSkillsDir, entry.name));
  assert.deepEqual(errors, [], `Unexpected errors in .qoder skill ${entry.name}`);
  assert.deepEqual(warnings, [], `Unexpected warnings in .qoder skill ${entry.name}`);
}

console.log('Active skill directory regression checks passed.');
