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
 * @file tools/scripts/vercel-preflight-helpers.cjs
 * @description Testable pure & filesystem verification helpers for vercel-preflight.cjs.
 */

const { execFileSync, execSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const REQUIRED_REPO_FILES = [
  'vercel.json',
  'turbo.json',
  'biome.json',
  'apps/portal/next.config.mjs',
  'apps/portal/proxy.ts',
  '.vercelignore',
];

const SCOPE_SEPARATION_KEYS = ['SUPABASE_SERVICE_KEY', 'DATABASE_POOLER_URL', 'REDIS_URL'];

function parseEnvContent(content) {
  const result = {};
  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line
      .slice(0, eqIdx)
      .replace(/^export\s+/, '')
      .trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if ((val.includes('<') && val.includes('>')) || val === '[SENSITIVE]') continue;
    if (key && val) {
      result[key] = val;
    }
  }
  return result;
}

function loadMergedLocalEnv(files) {
  const merged = {};
  for (const filePath of files) {
    if (!filePath || !fs.existsSync(filePath)) continue;
    const parsed = parseEnvContent(fs.readFileSync(filePath, 'utf8'));
    Object.assign(merged, parsed);
  }
  return merged;
}

function checkRequiredFiles(rootDir) {
  const results = [];
  for (const relPath of REQUIRED_REPO_FILES) {
    const absPath = path.join(rootDir, relPath);
    const exists = fs.existsSync(absPath);
    results.push({
      ok: exists,
      file: relPath,
      message: exists
        ? `Required config file present (${relPath})`
        : `Required config file missing (${relPath})`,
    });
  }
  return results;
}

function parseMajorMinor(versionStr) {
  const cleaned = String(versionStr || '')
    .trim()
    .replace(/^[v^~>=<\s]+/, '');
  const parts = cleaned.split('.');
  const major = Number.parseInt(parts[0] || '', 10);
  const minor = parts[1] !== undefined ? Number.parseInt(parts[1], 10) : null;
  if (Number.isNaN(major)) return null;
  return { major, minor: minor !== null && !Number.isNaN(minor) ? minor : null };
}

function resolveDeclaredNodeTarget(rootDir) {
  const nvmrcPath = path.join(rootDir, '.nvmrc');
  const pkgPath = path.join(rootDir, 'package.json');
  const misePath = path.join(rootDir, 'mise.toml');

  if (fs.existsSync(misePath)) {
    const miseText = fs.readFileSync(misePath, 'utf8');
    const match = miseText.match(/^node\s*=\s*"([^"]+)"/m);
    if (match) return { source: 'mise.toml', raw: match[1] };
  }
  if (fs.existsSync(nvmrcPath)) {
    const raw = fs.readFileSync(nvmrcPath, 'utf8').trim();
    if (raw) return { source: '.nvmrc', raw };
  }
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    if (pkg.engines?.node) return { source: 'package.json#engines.node', raw: pkg.engines.node };
  }
  return null;
}

function checkRuntimeVersions(options) {
  const { rootDir, runningNodeVersion, runningPnpmVersion } = options;
  const checks = [];

  const nodeTarget = resolveDeclaredNodeTarget(rootDir);
  if (!nodeTarget) {
    checks.push({ ok: false, message: 'No Node.js version declaration found in workspace' });
  } else {
    const expected = parseMajorMinor(nodeTarget.raw);
    const actual = parseMajorMinor(runningNodeVersion);
    const majorMatches = expected && actual && actual.major === expected.major;
    const minorMatches =
      expected && actual && (expected.minor === null || actual.minor === expected.minor);
    const ok = Boolean(majorMatches && minorMatches);
    checks.push({
      ok,
      message: ok
        ? `Node.js ${runningNodeVersion} matches declared ${nodeTarget.raw} (${nodeTarget.source})`
        : `Node.js version mismatch: running ${runningNodeVersion}, expected ${nodeTarget.raw} (${nodeTarget.source})`,
    });
  }

  const pkgPath = path.join(rootDir, 'package.json');
  const pkg = fs.existsSync(pkgPath) ? JSON.parse(fs.readFileSync(pkgPath, 'utf8')) : {};
  const pmMatch = String(pkg.packageManager || '').match(/^pnpm@(.+)$/);
  if (!pmMatch) {
    checks.push({ ok: false, message: 'package.json is missing packageManager pnpm@<version>' });
  } else {
    const expectedPnpm = pmMatch[1].trim();
    const actualPnpm = String(runningPnpmVersion || '').trim();
    const ok = actualPnpm === expectedPnpm;
    checks.push({
      ok,
      message: ok
        ? `pnpm ${actualPnpm} matches packageManager pnpm@${expectedPnpm}`
        : `pnpm version mismatch: running "${actualPnpm || 'unknown'}", expected "${expectedPnpm}" (packageManager)`,
    });
  }

  return checks;
}

function validateEnvValues(envMap) {
  const checks = [];
  const sbUrl = envMap.NEXT_PUBLIC_SUPABASE_URL || '';
  if (!sbUrl) {
    checks.push({ ok: false, message: 'NEXT_PUBLIC_SUPABASE_URL is missing in local env' });
  } else {
    let validSb = false;
    try {
      const parsed = new URL(sbUrl);
      validSb = parsed.protocol === 'https:' && parsed.hostname.endsWith('.supabase.co');
    } catch {
      validSb = false;
    }
    checks.push({
      ok: validSb,
      message: validSb
        ? 'NEXT_PUBLIC_SUPABASE_URL uses https:// and ends with .supabase.co'
        : 'NEXT_PUBLIC_SUPABASE_URL must be an https:// URL whose host ends in .supabase.co',
    });
  }

  const poolerUrl = envMap.DATABASE_POOLER_URL || '';
  if (!poolerUrl) {
    checks.push({ ok: false, message: 'DATABASE_POOLER_URL is missing in local env' });
  } else {
    const hasPort6543 = /:6543(\/|\?|$)/.test(poolerUrl);
    checks.push({
      ok: hasPort6543,
      message: hasPort6543
        ? 'DATABASE_POOLER_URL includes Supavisor transaction pooler port 6543'
        : 'DATABASE_POOLER_URL must include port 6543',
    });
  }

  return checks;
}

function checkBuildMeta(options) {
  const { buildMetaPath, headSha, allowDirty = false } = options;
  if (!fs.existsSync(buildMetaPath)) {
    return {
      ok: false,
      warn: false,
      message:
        'apps/portal/.next/build-meta.json is missing (run production build to stamp provenance)',
    };
  }

  let meta;
  try {
    meta = JSON.parse(fs.readFileSync(buildMetaPath, 'utf8'));
  } catch (err) {
    return {
      ok: false,
      warn: false,
      message: `build-meta.json is invalid JSON: ${err.message}`,
    };
  }

  if (!meta.gitSha || meta.gitSha !== headSha) {
    return {
      ok: false,
      warn: false,
      message: `Stale build artifact: build-meta.json gitSha (${String(meta.gitSha || 'missing').slice(0, 8)}) != HEAD (${String(headSha || 'unknown').slice(0, 8)})`,
    };
  }

  if (meta.dirtyTree !== false) {
    if (allowDirty) {
      return {
        ok: true,
        warn: true,
        message:
          'build-meta.json reports dirtyTree=true (allowed in pre-commit --allow-dirty mode)',
      };
    }
    return {
      ok: false,
      warn: false,
      message: 'Stale/unclean build artifact: build-meta.json reports dirtyTree=true',
    };
  }

  return {
    ok: true,
    warn: false,
    message: `Build provenance verified (gitSha=${meta.gitSha.slice(0, 8)}, dirtyTree=false, next=${meta.nextVersion || 'unknown'})`,
  };
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function compareEnvScopeMaps(previewMap, prodMap) {
  const checks = [];
  for (const key of SCOPE_SEPARATION_KEYS) {
    const previewVal = previewMap[key];
    const prodVal = prodMap[key];
    if (!previewVal || !prodVal) {
      checks.push({
        ok: false,
        key,
        message: `Env scope separation check failed: ${key} is missing in ${!previewVal ? 'preview' : 'production'}`,
      });
      continue;
    }
    const previewHash = sha256(previewVal);
    const prodHash = sha256(prodVal);
    const differs = previewHash !== prodHash;
    checks.push({
      ok: differs,
      key,
      message: differs
        ? `Scope separation verified for ${key} (preview sha256:${previewHash.slice(0, 8)} != prod sha256:${prodHash.slice(0, 8)})`
        : `Scope separation violation: ${key} has identical SHA-256 hash in preview and production`,
    });
  }
  return checks;
}

/**
 * Pulls Preview and Production env files into a temp dir via Vercel CLI
 * (requires `vercel login` or VERCEL_TOKEN), compares SHA-256 hashes only,
 * and guarantees temp file removal via finally + signal cleanup handlers.
 */
function checkVercelEnvScopes(rootDir) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'arch-env-scopes-'));
  const previewFile = path.join(tmpDir, 'preview.env');
  const prodFile = path.join(tmpDir, 'production.env');

  const cleanup = () => {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup errors
    }
  };

  process.once('SIGINT', cleanup);
  process.once('SIGTERM', cleanup);

  try {
    execFileSync('vercel', ['env', 'pull', previewFile, '--environment=preview', '--yes'], {
      cwd: rootDir,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    execFileSync('vercel', ['env', 'pull', prodFile, '--environment=production', '--yes'], {
      cwd: rootDir,
      stdio: ['ignore', 'ignore', 'pipe'],
    });

    const previewMap = parseEnvContent(fs.readFileSync(previewFile, 'utf8'));
    const prodMap = parseEnvContent(fs.readFileSync(prodFile, 'utf8'));
    return compareEnvScopeMaps(previewMap, prodMap);
  } catch (err) {
    return [
      {
        ok: false,
        message: `Vercel env scope pull failed (requires authenticated Vercel CLI): ${err.message}`,
      },
    ];
  } finally {
    cleanup();
    process.removeListener('SIGINT', cleanup);
    process.removeListener('SIGTERM', cleanup);
  }
}

function resolveRunningPnpmVersion(rootDir) {
  try {
    return execSync('pnpm --version', {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

function resolveCurrentHeadSha(rootDir) {
  try {
    return execSync('git rev-parse HEAD', {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

module.exports = {
  REQUIRED_REPO_FILES,
  SCOPE_SEPARATION_KEYS,
  checkBuildMeta,
  checkRequiredFiles,
  checkRuntimeVersions,
  checkVercelEnvScopes,
  compareEnvScopeMaps,
  loadMergedLocalEnv,
  parseEnvContent,
  resolveCurrentHeadSha,
  resolveRunningPnpmVersion,
  validateEnvValues,
};
