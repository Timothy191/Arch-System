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
// cspell:ignore sheetjs
/**
 * Third-party attribution generator and license-compliance gate.
 *
 * Enumerates the direct production dependencies of every workspace package, resolves
 * each installed package against the frozen `pnpm-lock.yaml` importer graph, records its
 * license and shipped copyright notice, and fails when a dependency is unresolved or
 * uses a license outside the permissive allowlist.
 *
 * Versions come from the lockfile rather than from whichever package copy happens to be
 * present in the local pnpm store, so `--check` is deterministic on stale checkouts and
 * on fresh `--frozen-lockfile` installs alike.
 *
 * Usage:
 *   node tools/scripts/generate-third-party-notices.mjs --write   # regenerate
 *   node tools/scripts/generate-third-party-notices.mjs --check   # CI gate (default)
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import * as prettier from 'prettier';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const OUTPUT = path.join(ROOT, 'THIRD-PARTY-NOTICES.md');
const PNPM_STORE = path.join(ROOT, 'node_modules', '.pnpm');
const LOCKFILE = path.join(ROOT, 'pnpm-lock.yaml');

const REQUIRED_OWNERSHIP_NOTICE = "Copyright (c) 2025 Timothy Angelo O'Neil. All rights reserved.";

/** Permissive licenses approved for production dependencies. */
const LICENSE_ALLOWLIST = new Set([
  '0BSD',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'BlueOak-1.0.0',
  'CC0-1.0',
  'ISC',
  'MIT',
  'MIT-0',
  'Python-2.0',
  'Unlicense',
]);

const LICENSE_ALIASES = new Map([
  ['Apache 2.0', 'Apache-2.0'],
  ['Apache-2', 'Apache-2.0'],
  ['BSD', 'BSD-3-Clause'],
  ['BSD-2', 'BSD-2-Clause'],
  ['BSD-3', 'BSD-3-Clause'],
  ['Expat', 'MIT'],
  ['MIT License', 'MIT'],
]);

const NOTICE_FILES = [
  'LICENSE',
  'LICENSE.md',
  'LICENSE.txt',
  'LICENCE',
  'NOTICE',
  'NOTICE.md',
  'NOTICE.txt',
];

/**
 * Dependencies declared by packages outside the pnpm workspace install graph (for
 * example infra/) cannot be resolved from node_modules. Their licenses are recorded
 * here explicitly and must be re-verified whenever the package is installed.
 */
const MANIFEST_ONLY = new Map([['guacamole-lite', 'MIT']]);

function workspaceManifests() {
  const files = execFileSync('git', ['ls-files', '--', '*package.json'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    .map((line) => line.trim())
    .filter((file) => file && !file.includes('node_modules') && !file.includes('/.next/'));
  return files.map((file) => {
    const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
    return { file, name: manifest.name, dependencies: manifest.dependencies || {} };
  });
}

function normalizeLicense(raw) {
  if (!raw) return '(none)';
  if (typeof raw === 'object') return normalizeLicense(raw.type);
  const value = String(raw).trim();
  return LICENSE_ALIASES.get(value) || value;
}

function isAllowed(expression) {
  if (expression === '(none)') return false;
  return expression
    .split(/\s+(?:AND|OR|WITH)\s+/i)
    .map((part) => normalizeLicense(part))
    .every((part) => LICENSE_ALLOWLIST.has(part));
}

/**
 * Reads the `importers:` block of pnpm-lock.yaml (lockfile v9 layout) without pulling a
 * YAML dependency into the gate. Returns per-importer dependency versions plus a global
 * name→versions map used for manifests that are outside the pnpm workspace.
 */
function parseLockfileImporters() {
  const importers = new Map();
  const versionsByName = new Map();
  if (!fs.existsSync(LOCKFILE)) return { importers, versionsByName };
  const lines = fs.readFileSync(LOCKFILE, 'utf8').split(/\r?\n/);
  const start = lines.indexOf('importers:');
  if (start === -1) return { importers, versionsByName };

  let importerDir = null;
  let section = null;
  let dependency = null;
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^[^\s#]/.test(line)) break;
    if (!line.trim()) continue;
    const indent = line.length - line.trimStart().length;
    const text = line.trim();
    const key = text.replace(/:$/, '').replace(/^['"]|['"]$/g, '');
    if (indent === 2) {
      importerDir = key;
      importers.set(importerDir, new Map());
      section = null;
      dependency = null;
    } else if (indent === 4) {
      section = key;
      dependency = null;
    } else if (indent === 6) {
      dependency = key;
    } else if (
      indent === 8 &&
      section === 'dependencies' &&
      dependency &&
      text.startsWith('version:')
    ) {
      const raw = text.slice('version:'.length).trim();
      if (raw.startsWith('link:') || raw.startsWith('workspace:')) continue;
      let version;
      if (/^https?:\/\//.test(raw)) {
        // Tarball dependencies (e.g. xlsx from cdn.sheetjs.com) resolve to a URL; the
        // installed manifest version is the semver suffix of the tarball file name.
        const fileName = raw.split('/').pop() ?? '';
        const match = /-(\d+\.\d+\.\d+(?:-[^/]*?)?)\.tgz$/.exec(fileName);
        if (!match) continue;
        version = match[1];
      } else {
        version = raw.replace(/\(.*$/, '');
      }
      importers.get(importerDir).set(dependency, version);
      if (!versionsByName.has(dependency)) versionsByName.set(dependency, new Set());
      versionsByName.get(dependency).add(version);
    }
  }
  return { importers, versionsByName };
}

/**
 * Picks the single version the lockfile expects for a dependency name. Manifests inside
 * the workspace resolve per importer; manifests outside it fall back to the lockfile-wide
 * version. Conflicting expectations are reported instead of silently taking the first.
 */
function lockfileVersionFor(name, importerVersions, versionsByName) {
  if (importerVersions.size === 1) return [...importerVersions][0];
  if (importerVersions.size > 1) {
    return {
      error: 'conflicting lockfile versions for ' + name + ': ' + [...importerVersions].join(', '),
    };
  }
  const globalVersions = versionsByName.get(name);
  if (!globalVersions || globalVersions.size === 0) return null;
  if (globalVersions.size > 1) {
    return {
      error: 'conflicting lockfile versions for ' + name + ': ' + [...globalVersions].join(', '),
    };
  }
  return [...globalVersions][0];
}

function indexInstalledPackages() {
  const index = new Map();
  if (!fs.existsSync(PNPM_STORE)) return index;
  for (const entry of fs.readdirSync(PNPM_STORE)) {
    const modulesDir = path.join(PNPM_STORE, entry, 'node_modules');
    if (!fs.existsSync(modulesDir)) continue;
    for (const name of fs.readdirSync(modulesDir)) {
      if (name.startsWith('.')) continue;
      const candidates = name.startsWith('@')
        ? fs
            .readdirSync(path.join(modulesDir, name))
            .map((scoped) => [name + '/' + scoped, path.join(modulesDir, name, scoped)])
        : [[name, path.join(modulesDir, name)]];
      for (const [packageName, packageDir] of candidates) {
        const manifestPath = path.join(packageDir, 'package.json');
        if (!fs.existsSync(manifestPath)) continue;
        try {
          const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
          if (manifest.name !== packageName) continue;
          if (!index.has(packageName)) index.set(packageName, []);
          index.get(packageName).push({
            dir: packageDir,
            version: manifest.version,
            license: manifest.license,
          });
        } catch {
          // Ignore unreadable package manifests.
        }
      }
    }
  }
  return index;
}

function copyrightHolders(packageDir) {
  const holders = new Set();
  for (const file of NOTICE_FILES) {
    const absolute = path.join(packageDir, file);
    if (!fs.existsSync(absolute)) continue;
    const text = fs.readFileSync(absolute, 'utf8');
    for (const line of text.split(/\r?\n/)) {
      const match = /Copyright\s+(?:[^\n]{0,120})/.exec(line.trim());
      if (match && match[0].length > 10) holders.add(match[0].replace(/\s+/g, ' ').trim());
      if (holders.size >= 3) break;
    }
    if (holders.size > 0) break;
  }
  return [...holders];
}

const manifests = workspaceManifests();
const workspaceNames = new Set(manifests.map((manifest) => manifest.name).filter(Boolean));
const { importers, versionsByName } = parseLockfileImporters();
const requested = new Map();
for (const manifest of manifests) {
  const importer = importers.get(path.posix.dirname(manifest.file));
  for (const [name, specifier] of Object.entries(manifest.dependencies)) {
    if (workspaceNames.has(name)) continue;
    if (!requested.has(name)) requested.set(name, { specifier, versions: new Set() });
    const locked = importer?.get(name);
    if (locked) requested.get(name).versions.add(locked);
  }
}

const installed = indexInstalledPackages();
const violations = [];
const packages = [];

for (const name of [...requested.keys()].sort()) {
  const { specifier, versions } = requested.get(name);
  const candidates = installed.get(name);
  if (!candidates || candidates.length === 0) {
    if (MANIFEST_ONLY.has(name)) {
      packages.push({
        name,
        version: String(specifier) + ' (not installed)',
        license: MANIFEST_ONLY.get(name),
        holders: ['See upstream package license'],
      });
      continue;
    }
    violations.push('unresolved production dependency: ' + name);
    continue;
  }
  const expectedVersion = lockfileVersionFor(name, versions, versionsByName);
  if (expectedVersion && typeof expectedVersion === 'object') {
    violations.push(expectedVersion.error);
    continue;
  }
  const resolved = expectedVersion
    ? candidates.find((candidate) => candidate.version === expectedVersion)
    : candidates[0];
  if (!resolved) {
    violations.push(
      'unresolved production dependency: ' +
        name +
        ' (lockfile wants ' +
        expectedVersion +
        ', installed: ' +
        candidates.map((candidate) => candidate.version).join(', ') +
        ')'
    );
    continue;
  }
  const license = normalizeLicense(resolved.license);
  if (!isAllowed(license)) {
    violations.push('disallowed license for ' + name + ': ' + license);
  }
  packages.push({
    name,
    version: resolved.version,
    license,
    holders: copyrightHolders(resolved.dir),
  });
}

function wrapUrls(text) {
  return text.replace(/https?:\/\/[^\s)]+/g, (url) => '<' + url + '>');
}

const rows = packages.map((pkg) => {
  const holder =
    pkg.holders.length > 0 ? wrapUrls(pkg.holders.join('; ')) : 'See package license text';
  return '| `' + pkg.name + '` | ' + pkg.version + ' | ' + pkg.license + ' | ' + holder + ' |';
});

const generated = [
  '# Third-Party Notices',
  '',
  'Arch-System (Plantcor / Arch OS) includes the following third-party open-source',
  'packages in its production dependency graph. Each package remains the property of its',
  'respective copyright holder and is governed by its own license. These notices are',
  'provided to satisfy the attribution and NOTICE-preservation obligations of those',
  'licenses.',
  '',
  '> ' + REQUIRED_OWNERSHIP_NOTICE,
  '>',
  '> This software and associated documentation files are the original work of Timothy',
  "> Angelo O'Neil. Timothy Angelo O'Neil is the original creator and sole owner of this",
  '> design and system.',
  '',
  'This file is generated by `tools/scripts/generate-third-party-notices.mjs`. Do not edit',
  'it by hand; run `pnpm licenses:generate` after changing dependencies.',
  '',
  '## Direct production dependencies',
  '',
  '| Package | Version | License | Copyright notice |',
  '| :------ | :------ | :------ | :--------------- |',
  ...rows,
  '',
  '## Vendored configuration',
  '',
  '- `packages/typescript-config/*.json` — derived from the Turborepo `create-turbo`',
  '  starter templates. Copyright (c) Vercel, Inc. and Turborepo contributors.',
  '  Licensed under the MIT License; the original MIT terms are retained in that package.',
  '',
  '_Generated from ' + packages.length + ' resolved direct production dependencies._',
  'Workspace packages (`@repo/*`, apps, and internal tooling) are first-party and are not',
  'listed here.',
  '',
].join('\n');

// Run the document through the repo's Prettier configuration so the committed artifact
// also satisfies `format:prettier:check` (markdown table alignment would otherwise drift).
const formatted = await prettier.format(generated, {
  ...(await prettier.resolveConfig(OUTPUT)),
  parser: 'markdown',
});

const write = process.argv.includes('--write');
const current = fs.existsSync(OUTPUT) ? fs.readFileSync(OUTPUT, 'utf8') : '';

if (violations.length > 0) {
  console.error('\n❌ [THIRD-PARTY LICENSES] Compliance violations:\n');
  for (const violation of violations) console.error('   - ' + violation);
  console.error('');
  process.exit(1);
}

if (write) {
  fs.writeFileSync(OUTPUT, formatted);
  console.log(
    '\n✅ [THIRD-PARTY LICENSES] Wrote ' + OUTPUT + ' (' + packages.length + ' packages).\n'
  );
  process.exit(0);
}

if (current !== formatted) {
  console.error(
    '\n❌ [THIRD-PARTY LICENSES] THIRD-PARTY-NOTICES.md is out of date. Run `pnpm licenses:generate` and commit the result.\n'
  );
  process.exit(1);
}

console.log(
  '\n✅ [THIRD-PARTY LICENSES] ' +
    packages.length +
    ' direct production dependencies verified and attributed.\n'
);
