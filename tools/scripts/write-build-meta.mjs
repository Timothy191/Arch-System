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
 * @file tools/scripts/write-build-meta.mjs
 * @description Writes build provenance stamp to apps/portal/.next/build-meta.json
 * after a production build. Fails hard if git HEAD SHA cannot be determined.
 */

import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');

const PREBUILD_STAMP_PATHS = new Set([
  'version.json',
  'apps/portal/lib/version.generated.ts',
  '.agents/memory_base/index.json',
]);

function resolveGitSha(cwd) {
  try {
    const sha = execSync('git rev-parse HEAD', {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    if (!/^[0-9a-f]{40}$/i.test(sha)) {
      throw new Error(`Invalid git HEAD SHA: "${sha}"`);
    }
    return { gitSha: sha, hasGitRepo: true };
  } catch (err) {
    const vercelSha = process.env.VERCEL_GIT_COMMIT_SHA?.trim();
    if (process.env.VERCEL === '1' && vercelSha && /^[0-9a-f]{40}$/i.test(vercelSha)) {
      return { gitSha: vercelSha, hasGitRepo: false };
    }
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Unable to determine git HEAD SHA (not a valid git checkout): ${detail}`);
  }
}

function isPrebuildStampOnly(repoRoot, gitSha, porcelainLines) {
  if (porcelainLines.length === 0) return false;
  for (const line of porcelainLines) {
    const filePath = line.slice(3).trim();
    if (!PREBUILD_STAMP_PATHS.has(filePath)) {
      return false;
    }
  }
  const versionJsonPath = path.join(repoRoot, 'version.json');
  if (!existsSync(versionJsonPath)) return false;
  try {
    const parsed = JSON.parse(readFileSync(versionJsonPath, 'utf8'));
    return parsed.gitCommitFull === gitSha;
  } catch {
    return false;
  }
}

function detectDirtyTree(repoRoot, gitSha) {
  const raw = execSync('git status --porcelain', {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const lines = raw
    .split('\n')
    .map((line) => line.replace(/\r$/, ''))
    .filter((line) => line.trim().length > 0);
  if (lines.length === 0) return false;
  if (isPrebuildStampOnly(repoRoot, gitSha, lines)) return false;
  return true;
}

function resolveInstalledNextVersion(portalDir) {
  const portalRequire = createRequire(path.join(portalDir, 'package.json'));
  const nextPkg = portalRequire('next/package.json');
  if (!nextPkg || typeof nextPkg.version !== 'string' || !nextPkg.version.trim()) {
    throw new Error('Unable to read installed Next.js version from next/package.json');
  }
  return nextPkg.version.trim();
}

export function writeBuildMeta(options = {}) {
  const repoRoot = options.repoRoot || REPO_ROOT;
  const portalDir = options.portalDir || path.join(repoRoot, 'apps/portal');
  const nextDir = options.nextDir || path.join(portalDir, '.next');
  const outputPath = path.join(nextDir, 'build-meta.json');

  const { gitSha, hasGitRepo } = resolveGitSha(repoRoot);
  const dirtyTree = hasGitRepo ? detectDirtyTree(repoRoot, gitSha) : false;
  const nextVersion = resolveInstalledNextVersion(portalDir);
  const meta = {
    gitSha,
    builtAt: new Date().toISOString(),
    nodeVersion: process.version,
    nextVersion,
    dirtyTree,
  };

  mkdirSync(nextDir, { recursive: true });
  writeFileSync(outputPath, `${JSON.stringify(meta, null, 2)}\n`, 'utf8');
  return { outputPath, meta };
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  try {
    const { outputPath, meta } = writeBuildMeta();
    console.log(
      `[build-meta] Wrote ${path.relative(REPO_ROOT, outputPath)} (sha=${meta.gitSha.slice(0, 8)}, next=${meta.nextVersion}, dirty=${meta.dirtyTree})`
    );
  } catch (err) {
    console.error(`[build-meta] ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
