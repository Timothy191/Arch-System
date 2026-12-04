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

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

// Colors
const RED = '\x1b[31m';
const GREEN = '\x1b[32m';
const YELLOW = '\x1b[33m';
const CYAN = '\x1b[36m';
const NC = '\x1b[0m';
const BOLD = '\x1b[1m';

function checkPort(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(1000);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, host);
  });
}

async function checkHttp(url, customCA = null) {
  if (customCA) {
    return new Promise((resolve) => {
      const options = {
        method: 'GET',
        rejectUnauthorized: false,
        headers: { 'User-Agent': 'MCP-Client' },
        timeout: 5000,
      };
      const req = https.request(url, options, (res) => {
        res.resume();
        resolve(
          res.statusCode < 400 ||
            res.statusCode === 401 ||
            res.statusCode === 403 ||
            res.statusCode === 405
        );
      });
      req.on('error', () => resolve(false));
      req.on('timeout', () => {
        req.destroy();
        resolve(false);
      });
      req.end();
    });
  }
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    return res.status < 400 || res.status === 401 || res.status === 403 || res.status === 405;
  } catch (_err) {
    return false;
  }
}

function checkCommand(cmd) {
  return new Promise((resolve) => {
    const child = spawn('which', [cmd], { stdio: 'ignore' });
    child.on('close', (code) => {
      resolve(code === 0);
    });
  });
}

function testStdioServer(command, args, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      env: { ...process.env, ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdoutData = '';
    let stderrData = '';
    let resolved = false;

    const timeoutId = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        child.kill('SIGKILL');
        resolve({ success: false, error: 'Timeout waiting for response' });
      }
    }, 4000);

    child.on('error', (err) => {
      if (!resolved) {
        resolved = true;
        clearTimeout(timeoutId);
        resolve({ success: false, error: `Failed to spawn: ${err.message}` });
      }
    });

    child.stdout.on('data', (data) => {
      stdoutData += data.toString();
      if (
        stdoutData.includes('jsonrpc') ||
        stdoutData.includes('result') ||
        stdoutData.includes('capabilities')
      ) {
        if (!resolved) {
          resolved = true;
          clearTimeout(timeoutId);
          child.kill('SIGTERM');
          resolve({ success: true });
        }
      }
    });

    child.stderr.on('data', (data) => {
      stderrData += data.toString();
    });

    child.on('close', (code) => {
      if (!resolved) {
        resolved = true;
        clearTimeout(timeoutId);
        resolve({
          success: false,
          error: `Exit code ${code}. Stderr: ${stderrData.trim() || 'none'}`,
        });
      }
    });

    try {
      child.stdin.write(
        `${JSON.stringify({
          jsonrpc: '2.0',
          method: 'tools/list',
          params: {},
          id: 1,
        })}\n`
      );
    } catch (err) {
      if (!resolved) {
        resolved = true;
        clearTimeout(timeoutId);
        child.kill('SIGKILL');
        resolve({ success: false, error: `Stdin write failed: ${err.message}` });
      }
    }
  });
}

async function main() {
  console.log(`${BOLD}Validating MCP Servers Configuration & Connectivity${NC}\n`);

  const mcpJsonPath = path.join(REPO_ROOT, '.mcp.json');
  if (!fs.existsSync(mcpJsonPath)) {
    console.error(
      `${RED}✗ .mcp.json not found in repository root. Please run scripts/sync-mcp-config.js first.${NC}`
    );
    process.exit(1);
  }

  let config;
  try {
    config = JSON.parse(fs.readFileSync(mcpJsonPath, 'utf8'));
  } catch (err) {
    console.error(`${RED}✗ Failed to parse .mcp.json: ${err.message}${NC}`);
    process.exit(1);
  }

  const servers = config.mcpServers || {};
  let errorsCount = 0;
  let warningsCount = 0;

  for (const [name, server] of Object.entries(servers)) {
    process.stdout.write(`  • ${CYAN}${name}${NC} ... `);

    // 1. HTTP/SSE Servers
    if (server.type === 'http' || server.url?.startsWith('http')) {
      const caPath =
        name === 'foursquare' ? '/home/tim/.local/ca-certs/foursquare-fortinet-ca.crt' : null;
      const isOnline = await checkHttp(server.url, caPath);
      if (isOnline) {
        console.log(`${GREEN}✓ Reachable (${server.url})${NC}`);
      } else {
        console.log(`${RED}✗ Unreachable (${server.url})${NC}`);
        errorsCount++;
      }
      continue;
    }

    // 2. STDIO Servers
    if (!server.command) {
      console.log(`${RED}✗ Missing command definition${NC}`);
      errorsCount++;
      continue;
    }

    // Verify command exists in PATH
    const cmdExists = await checkCommand(server.command);
    if (!cmdExists && !fs.existsSync(server.command)) {
      console.log(`${RED}✗ Command "${server.command}" not found in PATH${NC}`);
      errorsCount++;
      continue;
    }

    // Verify script exists if passing a local script file
    if (server.args?.[0] && (server.args[0].endsWith('.js') || server.args[0].endsWith('.cjs'))) {
      if (!fs.existsSync(server.args[0])) {
        console.log(`${RED}✗ Target script "${server.args[0]}" not found${NC}`);
        errorsCount++;
        continue;
      }
    }

    // Server-specific dependency checks
    if (name === 'postgres') {
      const connStr = (server.args || []).find(
        (a) => typeof a === 'string' && a.startsWith('postgres')
      );
      const isRemote =
        connStr && (connStr.includes('pooler.supabase.com') || connStr.includes(':6543'));
      if (isRemote) {
        if (connStr.includes('[PASSWORD]') || connStr.includes('[REGION]')) {
          console.log(
            `${YELLOW}⚠ Supavisor pooler configured (awaiting DB password/region in apps/portal/.env)${NC}`
          );
          warningsCount++;
          continue;
        }
      }
    } else if (name === 'redis') {
      let redisPort = 6381;
      if (server.args) {
        for (const arg of server.args) {
          if (typeof arg === 'string') {
            const m = arg.match(/:(\d{4,5})/);
            if (m) redisPort = parseInt(m[1], 10);
          }
        }
      }
      const isRedisUp =
        (await checkPort(redisPort)) || (await checkPort(6381)) || (await checkPort(6379));
      if (!isRedisUp) {
        console.log(`${YELLOW}⚠ Redis not running on port ${redisPort} or 6379/6381${NC}`);
        warningsCount++;
        continue;
      }
    } else if (name === 'inngest') {
      const isInngestUp = await checkPort(8288);
      if (!isInngestUp) {
        console.log(`${YELLOW}⚠ Inngest dev server not running on port 8288${NC}`);
        warningsCount++;
        continue;
      }
    }

    // AGENT-TRACE: Fast path: skips spawn tests for npx/uvx servers to avoid network/download latency during local preflight
    const isNpxUvx = server.command === 'npx' || server.command === 'uvx';
    if (isNpxUvx) {
      console.log(`${GREEN}✓ Ready (${server.command} verified)${NC}`);
      continue;
    }

    // Run spawn check for local executables and node scripts
    const testResult = await testStdioServer(server.command, server.args || [], server.env || {});
    if (testResult.success) {
      console.log(`${GREEN}✓ Connected & Operational${NC}`);
    } else {
      console.log(`${RED}✗ Connection failed: ${testResult.error}${NC}`);
      errorsCount++;
    }
  }

  console.log(
    `\nValidation complete: ${GREEN}${errorsCount === 0 ? 'PASS' : 'FAIL'}${NC} (${errorsCount} error(s), ${warningsCount} warning(s))\n`
  );
  process.exit(errorsCount > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(`${RED}Fatal error during validation: ${err.message}${NC}`);
  process.exit(1);
});
