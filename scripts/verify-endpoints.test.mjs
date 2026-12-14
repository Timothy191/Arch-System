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

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

async function runScript(args) {
  try {
    const { stdout, stderr } = await execFileAsync('bash', [SCRIPT_PATH, ...args], {
      encoding: 'utf8',
    });
    return { status: 0, stdout, stderr };
  } catch (err) {
    return {
      status: typeof err.code === 'number' ? err.code : 1,
      stdout: err.stdout ?? '',
      stderr: err.stderr ?? '',
    };
  }
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SCRIPT_PATH = path.join(__dirname, 'verify-endpoints.sh');

function startTestServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      if (req.url === '/ok' || req.url === '/api/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"status":"ok"}');
        return;
      }
      if (req.url === '/protected-page') {
        res.writeHead(307, { Location: '/login' });
        res.end();
        return;
      }
      if (req.url === '/api/cron') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end('{"error":"Unauthorized"}');
        return;
      }
      if (req.url === '/api/items/nonexistent-id') {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end('{"error":"Not Found"}');
        return;
      }
      res.writeHead(500);
      res.end('Server Error');
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

describe('scripts/verify-endpoints.sh', () => {
  let server;
  let baseUrl;
  let tmpDir;

  before(async () => {
    const started = await startTestServer();
    server = started.server;
    baseUrl = started.baseUrl;
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-endpoints-test-'));
  });

  after(() => {
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('exits 0 when all static, protected, and dynamic routes match expectations', async () => {
    const manifest = path.join(tmpDir, 'manifest-pass.json');
    const expectations = path.join(tmpDir, 'expectations-pass.tsv');

    fs.writeFileSync(
      manifest,
      JSON.stringify({
        '/ok/page': '/ok',
        '/api/health/route': '/api/health',
        '/protected-page/page': '/protected-page',
        '/api/cron/route': '/api/cron',
        '/api/items/[id]/route': '/api/items/[id]',
      })
    );
    fs.writeFileSync(
      expectations,
      [
        'route\tconcrete_path\texpected_status_regex',
        '/protected-page\t/protected-page\t^(307|302)$',
        '/api/cron\t/api/cron\t^(401|403)$',
        '/api/items/[id]\t/api/items/nonexistent-id\t^404$',
      ].join('\n') + '\n'
    );

    const res = await runScript([baseUrl, manifest, expectations]);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.match(res.stdout, /Total: 5 \| Passed: 5 \| Failed: 0/);
  });

  it('exits 1 when a route fails its expected status regex', async () => {
    const manifest = path.join(tmpDir, 'manifest-fail.json');
    const expectations = path.join(tmpDir, 'expectations-empty.tsv');

    fs.writeFileSync(manifest, JSON.stringify({ '/ok/page': '/ok', '/broken/page': '/broken' }));
    fs.writeFileSync(expectations, 'route\tconcrete_path\texpected_status_regex\n');

    const res = await runScript([baseUrl, manifest, expectations]);
    assert.equal(res.status, 1);
    assert.match(res.stdout, /FAIL\s+500\s+\/broken/);
    assert.match(res.stdout, /Total: 2 \| Passed: 1 \| Failed: 1/);
  });

  it('exits 1 (FAIL, never skip) when a dynamic route has no override', async () => {
    const manifest = path.join(tmpDir, 'manifest-dyn.json');
    const expectations = path.join(tmpDir, 'expectations-dyn.tsv');

    fs.writeFileSync(manifest, JSON.stringify({ '/api/items/[id]/route': '/api/items/[id]' }));
    fs.writeFileSync(expectations, 'route\tconcrete_path\texpected_status_regex\n');

    const res = await runScript([baseUrl, manifest, expectations]);
    assert.equal(res.status, 1);
    assert.match(res.stdout, /FAIL.*\/api\/items\/\[id\]/);
    assert.match(res.stdout, /Failed: 1/);
  });

  it('exits 2 on missing manifest', async () => {
    const res = await runScript([baseUrl, path.join(tmpDir, 'nonexistent.json')]);
    assert.equal(res.status, 2);
    assert.match(res.stderr, /manifest not found/i);
  });

  it('applies override regex on static routes without following redirects', async () => {
    const manifest = path.join(tmpDir, 'manifest-override.json');
    const expectations = path.join(tmpDir, 'expectations-override.tsv');

    fs.writeFileSync(manifest, JSON.stringify({ '/protected-page/page': '/protected-page' }));
    fs.writeFileSync(
      expectations,
      'route\tconcrete_path\texpected_status_regex\n/protected-page\t/protected-page\t^307$\n'
    );

    const res = await runScript([baseUrl, manifest, expectations]);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.match(res.stdout, /PASS\s+307\s+\/protected-page\s+\(expected \^307\$\)/);
  });
});
