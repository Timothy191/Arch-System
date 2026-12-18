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
  buildCodemapArgs,
  resolveCodemapBin,
  resolveLegacyScript,
  runCiCodemap,
} = require('./ci-codemap.cjs');

describe('ci-codemap portable runner', () => {
  it('builds impact and context arguments with root and bare intent mapping', () => {
    assert.deepEqual(buildCodemapArgs('impact', '/repo', ['apps/portal/lib/server-cache.ts']), [
      'impact',
      '--root',
      '/repo',
      'apps/portal/lib/server-cache.ts',
    ]);
    assert.deepEqual(buildCodemapArgs('context', '/repo', ['server-cache']), [
      'context',
      '--root',
      '/repo',
      '--for',
      'server-cache',
    ]);
    assert.deepEqual(buildCodemapArgs('context', '/repo', ['--compact']), [
      'context',
      '--root',
      '/repo',
      '--compact',
    ]);
  });

  it('prefers CODEMAP_BIN, then PATH codemap, then ~/.local/bin/codemap', () => {
    assert.equal(
      resolveCodemapBin({
        env: { CODEMAP_BIN: '/custom/codemap' },
        existsSyncFn: (p) => p === '/custom/codemap',
        spawnSyncFn: () => ({ status: 1 }),
      }),
      '/custom/codemap'
    );

    assert.equal(
      resolveCodemapBin({
        env: {},
        existsSyncFn: () => false,
        spawnSyncFn: () => ({ status: 0 }),
      }),
      'codemap'
    );

    assert.equal(
      resolveCodemapBin({
        env: {},
        homedir: '/home/tester',
        existsSyncFn: (p) => p === '/home/tester/.local/bin/codemap',
        spawnSyncFn: () => ({ error: new Error('ENOENT') }),
      }),
      '/home/tester/.local/bin/codemap'
    );
  });

  it('prefers legacy Python script when present in skill dir and falls back cleanly otherwise', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-codemap-test-'));
    try {
      const skillDir = path.join(tmpRoot, '.agents', 'skills', 'code-intelligence', 'scripts');
      fs.mkdirSync(skillDir, { recursive: true });
      const pyPath = path.join(skillDir, 'tdad_impact_analyzer.py');
      fs.writeFileSync(pyPath, '# stub\n');

      assert.equal(resolveLegacyScript('impact', tmpRoot), pyPath);

      const calls = [];
      const exitCode = runCiCodemap({
        mode: 'impact',
        args: ['apps/portal/lib/server-cache.ts'],
        rootDir: tmpRoot,
        spawnSyncFn: (cmd, args) => {
          calls.push({ cmd, args });
          return { status: 0 };
        },
      });
      assert.equal(exitCode, 0);
      assert.deepEqual(calls, [
        { cmd: 'python3', args: [pyPath, 'apps/portal/lib/server-cache.ts'] },
      ]);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('returns 1 with an error message when neither legacy script nor codemap binary exists', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-codemap-missing-'));
    try {
      const origErr = console.error;
      const logged = [];
      console.error = (msg) => logged.push(msg);
      try {
        const code = runCiCodemap({
          mode: 'context',
          rootDir: tmpRoot,
          env: {},
          homedir: tmpRoot,
          existsSyncFn: () => false,
          spawnSyncFn: () => ({ error: new Error('ENOENT') }),
        });
        assert.equal(code, 1);
        assert.equal(logged.length, 1);
        assert.match(logged[0], /codemap/);
      } finally {
        console.error = origErr;
      }
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
