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

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { describe, it } = require('node:test');

const {
  REQUIRED_REPO_FILES,
  checkBuildMeta,
  checkRequiredFiles,
  checkRuntimeVersions,
  compareEnvScopeMaps,
  validateEnvValues,
} = require('./vercel-preflight-helpers.cjs');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('vercel-preflight hardened checks', () => {
  it('validates stale-artifact build-meta.json cases (missing, mismatched SHA, dirtyTree, valid)', () => {
    const dir = makeTempDir('preflight-meta-');
    try {
      const metaPath = path.join(dir, 'build-meta.json');
      const headSha = 'a'.repeat(40);

      // Missing
      const missing = checkBuildMeta({ buildMetaPath: metaPath, headSha });
      assert.equal(missing.ok, false);
      assert.match(missing.message, /missing/i);

      // Mismatched SHA
      fs.writeFileSync(
        metaPath,
        JSON.stringify({ gitSha: 'b'.repeat(40), dirtyTree: false, nextVersion: '16.5.0' })
      );
      const stale = checkBuildMeta({ buildMetaPath: metaPath, headSha });
      assert.equal(stale.ok, false);
      assert.match(stale.message, /Stale build artifact/i);

      // Dirty tree
      fs.writeFileSync(
        metaPath,
        JSON.stringify({ gitSha: headSha, dirtyTree: true, nextVersion: '16.5.0' })
      );
      const dirty = checkBuildMeta({ buildMetaPath: metaPath, headSha });
      assert.equal(dirty.ok, false);
      assert.match(dirty.message, /dirtyTree=true/i);

      // Dirty tree allowed in pre-commit mode
      const dirtyWarn = checkBuildMeta({ buildMetaPath: metaPath, headSha, allowDirty: true });
      assert.equal(dirtyWarn.ok, true);
      assert.equal(dirtyWarn.warn, true);

      // Valid clean artifact
      fs.writeFileSync(
        metaPath,
        JSON.stringify({ gitSha: headSha, dirtyTree: false, nextVersion: '16.5.0' })
      );
      const valid = checkBuildMeta({ buildMetaPath: metaPath, headSha });
      assert.equal(valid.ok, true);
      assert.equal(valid.warn, false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('validates local env URLs and port 6543 without printing secret values', () => {
    const badChecks = validateEnvValues({
      NEXT_PUBLIC_SUPABASE_URL: 'http://evil.example.com',
      DATABASE_POOLER_URL: 'postgresql://user:supersecret@db.host:5432/postgres',
    });
    assert.equal(
      badChecks.every((c) => !c.ok),
      true
    );
    for (const check of badChecks) {
      assert.equal(check.message.includes('supersecret'), false);
      assert.equal(check.message.includes('evil.example.com'), false);
    }

    const goodChecks = validateEnvValues({
      NEXT_PUBLIC_SUPABASE_URL: 'https://proj123.supabase.co',
      DATABASE_POOLER_URL:
        'postgresql://user:supersecret@aws-0-eu.pooler.supabase.com:6543/postgres',
    });
    assert.equal(
      goodChecks.every((c) => c.ok),
      true
    );
    for (const check of goodChecks) {
      assert.equal(check.message.includes('supersecret'), false);
    }
  });

  it('detects Node and pnpm version mismatches against workspace declarations', () => {
    const dir = makeTempDir('preflight-ver-');
    try {
      fs.writeFileSync(
        path.join(dir, 'package.json'),
        JSON.stringify({ packageManager: 'pnpm@9.15.9', engines: { node: '>=24.0.0' } })
      );
      fs.writeFileSync(path.join(dir, 'mise.toml'), '[tools]\nnode = "24.15.0"\npnpm = "9.15.9"\n');

      const mismatch = checkRuntimeVersions({
        rootDir: dir,
        runningNodeVersion: 'v22.12.0',
        runningPnpmVersion: '9.14.0',
      });
      assert.equal(mismatch.length, 2);
      assert.equal(mismatch[0].ok, false);
      assert.equal(mismatch[1].ok, false);

      const match = checkRuntimeVersions({
        rootDir: dir,
        runningNodeVersion: 'v24.15.0',
        runningPnpmVersion: '9.15.9',
      });
      assert.equal(match[0].ok, true);
      assert.equal(match[1].ok, true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('verifies required files presence and compares env scope SHA-256 hashes', () => {
    const dir = makeTempDir('preflight-files-');
    try {
      const missingChecks = checkRequiredFiles(dir);
      assert.equal(missingChecks.length, REQUIRED_REPO_FILES.length);
      assert.equal(
        missingChecks.every((c) => !c.ok),
        true
      );

      for (const rel of REQUIRED_REPO_FILES) {
        const full = path.join(dir, rel);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, 'ok');
      }
      const okChecks = checkRequiredFiles(dir);
      assert.equal(
        okChecks.every((c) => c.ok),
        true
      );

      const sameScope = compareEnvScopeMaps(
        {
          SUPABASE_SERVICE_KEY: 'same-secret',
          DATABASE_POOLER_URL: 'postgres://preview:6543',
          REDIS_URL: 'rediss://preview',
        },
        {
          SUPABASE_SERVICE_KEY: 'same-secret',
          DATABASE_POOLER_URL: 'postgres://prod:6543',
          REDIS_URL: 'rediss://prod',
        }
      );
      assert.equal(sameScope[0].ok, false);
      assert.equal(sameScope[1].ok, true);
      assert.equal(sameScope[2].ok, true);
      assert.equal(sameScope[0].message.includes('same-secret'), false);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
