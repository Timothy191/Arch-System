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
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { describe, it } = require('node:test');

const {
  IGNORED_ENTRY,
  sanitizeFunctionsDir,
  stripIgnoredEntries,
} = require('./vercel-prebuilt-sanitize.cjs');

const REPO_ROOT = path.resolve(__dirname, '../..');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('vercel-prebuilt-sanitize', () => {
  it('matches root and nested .env* and codemap.md paths without false positives', () => {
    const shouldMatch = [
      '.env',
      '.env.local',
      '.env.production.local',
      'apps/portal/.env.local',
      'codemap.md',
      'apps/portal/app/admin/codemap.md',
      'packages/redis/src/codemap.md',
    ];
    for (const entry of shouldMatch) {
      assert.equal(IGNORED_ENTRY.test(entry), true, `Expected IGNORED_ENTRY to match ${entry}`);
    }

    const shouldNotMatch = [
      'apps/portal/my-codemap.md',
      'apps/portal/codemap.md.bak',
      'apps/portal/env.ts',
      'apps/portal/server.js',
      'apps/portal/.environment',
    ];
    for (const entry of shouldNotMatch) {
      assert.equal(
        IGNORED_ENTRY.test(entry),
        false,
        `Expected IGNORED_ENTRY NOT to match ${entry}`
      );
    }
  });

  it('strips root and nested .env* and codemap.md entries while preserving runtime entries', () => {
    const dir = makeTempDir('prebuilt-sanitize-');
    try {
      const fn1Dir = path.join(dir, 'index.func');
      const fn2Dir = path.join(dir, 'api/health.func');
      const fn3Dir = path.join(dir, 'api/no-map.func');
      fs.mkdirSync(fn1Dir, { recursive: true });
      fs.mkdirSync(fn2Dir, { recursive: true });
      fs.mkdirSync(fn3Dir, { recursive: true });

      const fn1Config = path.join(fn1Dir, '.vc-config.json');
      const fn2Config = path.join(fn2Dir, '.vc-config.json');
      const fn3Config = path.join(fn3Dir, '.vc-config.json');

      fs.writeFileSync(
        fn1Config,
        JSON.stringify({
          runtime: 'nodejs24.x',
          filePathMap: {
            '.env': { fsPath: '.env' },
            'apps/portal/.env.local': { fsPath: 'apps/portal/.env.local' },
            'codemap.md': { fsPath: 'codemap.md' },
            'apps/portal/app/admin/codemap.md': { fsPath: 'apps/portal/app/admin/codemap.md' },
            'apps/portal/server.js': { fsPath: 'apps/portal/server.js' },
          },
        })
      );
      const cleanOriginal = `${JSON.stringify({ runtime: 'nodejs24.x', filePathMap: { 'apps/portal/health.js': { fsPath: 'apps/portal/health.js' } } }, null, 2)}\n`;
      fs.writeFileSync(fn2Config, cleanOriginal);
      fs.writeFileSync(fn3Config, JSON.stringify({ runtime: 'nodejs24.x' }));

      const result = sanitizeFunctionsDir(dir);
      assert.deepEqual(result, { found: true, configs: 3, stripped: 4 });

      const updatedFn1 = JSON.parse(fs.readFileSync(fn1Config, 'utf8'));
      assert.deepEqual(Object.keys(updatedFn1.filePathMap), ['apps/portal/server.js']);
      assert.equal(fs.readFileSync(fn2Config, 'utf8'), cleanOriginal);
      assert.equal(stripIgnoredEntries(fn3Config), 0);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('handles a missing functions directory gracefully', () => {
    const missing = path.join(os.tmpdir(), `missing-prebuilt-${Date.now()}`);
    assert.deepEqual(sanitizeFunctionsDir(missing), { found: false, configs: 0, stripped: 0 });
  });

  it('runs CLI smoke test against .vercel/output/functions in a temp workspace', () => {
    const dir = makeTempDir('prebuilt-cli-');
    try {
      const fnDir = path.join(dir, '.vercel/output/functions/hub.func');
      fs.mkdirSync(fnDir, { recursive: true });
      const configPath = path.join(fnDir, '.vc-config.json');
      fs.writeFileSync(
        configPath,
        JSON.stringify({
          filePathMap: {
            '.env.production.local': {},
            'packages/redis/src/codemap.md': {},
            'apps/portal/app/hub/page.js': {},
          },
        })
      );

      const scriptPath = path.join(__dirname, 'vercel-prebuilt-sanitize.cjs');
      const res = spawnSync(process.execPath, [scriptPath], {
        cwd: dir,
        encoding: 'utf8',
      });
      assert.equal(res.status, 0, res.stderr);
      assert.match(res.stdout, /Removed 2 ignored \(\.env\* \/ codemap\.md\) filePathMap entries/);

      const updated = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      assert.deepEqual(Object.keys(updated.filePathMap), ['apps/portal/app/hub/page.js']);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps .vercelignore, next.config.mjs traceExcludes, and WebP derivative specs aligned', () => {
    const vercelIgnore = fs.readFileSync(path.join(REPO_ROOT, '.vercelignore'), 'utf8');
    assert.match(vercelIgnore, /^\*\*\/codemap\.md$/m);
    assert.match(vercelIgnore, /^\.env\*$/m);

    const nextConfig = fs.readFileSync(path.join(REPO_ROOT, 'apps/portal/next.config.mjs'), 'utf8');
    assert.equal(nextConfig.includes("'**/codemap.md'"), true);
    assert.equal(nextConfig.includes("'**/.env*'"), true);

    const { DEPARTMENT_WEBP_DERIVATIVES } = require(
      path.join(REPO_ROOT, 'scripts/sync-assets-smart.cjs')
    );
    const banner = DEPARTMENT_WEBP_DERIVATIVES.find((d) => d.suffix === '.webp');
    const card = DEPARTMENT_WEBP_DERIVATIVES.find((d) => d.suffix === '-card.webp');
    assert.ok(banner);
    assert.ok(card);
    assert.equal(banner.width, 768);
    assert.equal(banner.height, 432);
    assert.equal(card.width, 480);
    assert.equal(card.height, 270);
  });
});
