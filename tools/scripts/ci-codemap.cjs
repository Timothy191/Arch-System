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
 * @file tools/scripts/ci-codemap.cjs
 * @description Portable runner for `pnpm ci:impact` and `pnpm ci:context`.
 * Prefers federated Python skill scripts when present, falling back cleanly
 * to the native `codemap` CLI (`~/.local/bin/codemap` or PATH).
 */

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { resolveCodeIntelSkillDir } = require('../lib/codegraph-path.cjs');

const ROOT = path.resolve(__dirname, '..', '..');

const LEGACY_SCRIPT_BY_MODE = {
  impact: 'tdad_impact_analyzer.py',
  context: 'context_pack.py',
};

function resolveLegacyScript(mode, rootDir = ROOT) {
  const filename = LEGACY_SCRIPT_BY_MODE[mode];
  if (!filename) return null;
  const candidate = path.join(resolveCodeIntelSkillDir(rootDir), filename);
  return fs.existsSync(candidate) ? candidate : null;
}

function resolveCodemapBin({
  env = process.env,
  existsSyncFn = fs.existsSync,
  spawnSyncFn = spawnSync,
  homedir = os.homedir(),
} = {}) {
  if (env.CODEMAP_BIN && existsSyncFn(env.CODEMAP_BIN)) {
    return env.CODEMAP_BIN;
  }
  const pathProbe = spawnSyncFn('codemap', ['--version'], { stdio: 'ignore' });
  if (!pathProbe.error && pathProbe.status === 0) {
    return 'codemap';
  }
  const localBin = path.join(homedir, '.local', 'bin', 'codemap');
  return existsSyncFn(localBin) ? localBin : null;
}

function buildCodemapArgs(mode, rootDir, rawArgs) {
  if (mode === 'impact') {
    return ['impact', '--root', rootDir, ...rawArgs];
  }
  if (mode === 'context') {
    if (rawArgs.length === 1 && !rawArgs[0].startsWith('-')) {
      return ['context', '--root', rootDir, '--for', rawArgs[0]];
    }
    return ['context', '--root', rootDir, ...rawArgs];
  }
  throw new Error(`Unsupported ci-codemap mode: ${mode}`);
}

function runCiCodemap({
  mode,
  args = [],
  rootDir = ROOT,
  env = process.env,
  existsSyncFn = fs.existsSync,
  spawnSyncFn = spawnSync,
  homedir = os.homedir(),
} = {}) {
  if (!LEGACY_SCRIPT_BY_MODE[mode]) {
    throw new Error(`Unsupported mode "${mode}". Expected "impact" or "context".`);
  }

  const legacyScript = resolveLegacyScript(mode, rootDir);
  if (legacyScript) {
    const res = spawnSyncFn('python3', [legacyScript, ...args], {
      cwd: rootDir,
      stdio: 'inherit',
      env,
    });
    return res.status ?? 1;
  }

  const codemapBin = resolveCodemapBin({ env, existsSyncFn, spawnSyncFn, homedir });
  if (!codemapBin) {
    console.error(
      `❌ [ci:${mode}] Neither code-intelligence Python scripts nor 'codemap' binary was found.`
    );
    return 1;
  }

  const codemapArgs = buildCodemapArgs(mode, rootDir, args);
  const res = spawnSyncFn(codemapBin, codemapArgs, {
    cwd: rootDir,
    stdio: 'inherit',
    env,
  });
  return res.status ?? 1;
}

if (require.main === module) {
  const [mode, ...args] = process.argv.slice(2);
  if (!mode || !LEGACY_SCRIPT_BY_MODE[mode]) {
    console.error('Usage: node tools/scripts/ci-codemap.cjs <impact|context> [args...]');
    process.exit(2);
  }
  process.exit(runCiCodemap({ mode, args }));
}

module.exports = {
  buildCodemapArgs,
  resolveCodemapBin,
  resolveLegacyScript,
  runCiCodemap,
};
