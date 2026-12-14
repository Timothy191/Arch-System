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

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

// Helper to parse simple ENV files
function parseEnvLine(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  const idx = trimmed.indexOf('=');
  if (idx === -1) return null;
  const key = trimmed.slice(0, idx).trim();
  let val = trimmed.slice(idx + 1).trim();
  // remove quotes if any
  if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
    val = val.slice(1, -1);
  }
  return [key, val];
}

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const env = {};
  for (const line of fs.readFileSync(filePath, 'utf8').split('\n')) {
    const parsed = parseEnvLine(line);
    if (parsed) env[parsed[0]] = parsed[1];
  }
  return env;
}

function resolvePath(p) {
  // Replace /home/tim with the current user's HOME
  const home = process.env.HOME || process.env.USERPROFILE || '/home/tim';
  let resolved = p.replace(/\/home\/tim/g, home);
  // Replace $REPO_ROOT with actual repo root
  resolved = resolved.replace(/\$REPO_ROOT/g, REPO_ROOT);
  return resolved;
}

const BASE_CONFIG_CANDIDATES = [
  'tools/mcp/mcp-registry.json',
  'config/tools/mcp.json',
  '.mcp.json',
];

function findBaseConfigPath() {
  for (const candidate of BASE_CONFIG_CANDIDATES) {
    const candidatePath = path.join(REPO_ROOT, candidate);
    if (fs.existsSync(candidatePath)) return candidatePath;
  }
  console.error(`Base MCP config not found at ${BASE_CONFIG_CANDIDATES.join(', ')}`);
  process.exit(1);
}

function loadBaseConfig(mcpJsonPath) {
  try {
    return JSON.parse(fs.readFileSync(mcpJsonPath, 'utf8'));
  } catch (err) {
    console.error(`Error parsing base MCP config: ${err.message}`);
    process.exit(1);
  }
}

function stripServerMeta(rawServers) {
  const mcpServers = {};
  for (const [name, server] of Object.entries(rawServers)) {
    const { name: _n, required: _r, category: _c, toolsCount: _t, note: _note, ...clean } = server;
    mcpServers[name] = clean;
  }
  return mcpServers;
}

function loadMergedEnv() {
  const portalEnv = parseEnvFile(path.join(REPO_ROOT, 'apps/portal/.env'));
  const rootEnv = parseEnvFile(path.join(REPO_ROOT, '.env'));
  return { ...rootEnv, ...portalEnv, ...process.env };
}

function resolvePostgresArg(name, resolved, db) {
  if (name !== 'postgres' || !resolved.includes('pooler.supabase.com')) return resolved;
  if (db.url && !db.url.includes('[PASSWORD]')) return db.url;
  if (!db.password) return resolved;
  return resolved
    .replace('[PASSWORD]', encodeURIComponent(db.password))
    .replace('[REGION]', db.region);
}

function resolveServerArgs(name, server, db) {
  return server.args.map((arg) => {
    if (typeof arg !== 'string') return arg;
    return resolvePostgresArg(name, resolvePath(arg), db);
  });
}

function resolveServer(name, server, db) {
  const resolvedServer = { ...server };
  if (resolvedServer.command) {
    resolvedServer.command = resolvePath(resolvedServer.command);
  }
  if (resolvedServer.args) {
    resolvedServer.args = resolveServerArgs(name, resolvedServer, db);
  }
  if (resolvedServer.url) {
    resolvedServer.url = resolvePath(resolvedServer.url);
  }
  // Canonical MCP http type; legacy `remote` registries normalize here so
  // generated .mcp.json / .vscode/mcp.json never emit the invalid type.
  if (resolvedServer.type === 'remote') {
    resolvedServer.type = 'http';
  }
  return resolvedServer;
}

function resolveAllServers(mcpServers, mergedEnv) {
  const db = {
    url: mergedEnv.DATABASE_URL || mergedEnv.SUPABASE_POOLER_URL || mergedEnv.SUPABASE_DB_URL,
    password: mergedEnv.SUPABASE_DB_PASSWORD || mergedEnv.DB_PASSWORD,
    region: mergedEnv.SUPABASE_REGION || mergedEnv.AWS_REGION || 'us-east-1',
  };
  const resolvedServers = {};
  for (const [name, server] of Object.entries(mcpServers)) {
    resolvedServers[name] = resolveServer(name, server, db);
  }
  return resolvedServers;
}

function writeJsonFile(filePath, payload) {
  if (!fs.existsSync(path.dirname(filePath))) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
  }
  fs.writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(`Generated ${filePath}`);
}

function toAgentsServer(server) {
  const s = { ...server };
  if (s.type === 'http' || s.url?.startsWith('http')) {
    s.serverUrl = s.url;
    delete s.url;
    delete s.type;
  }
  return s;
}

function main() {
  console.log('Syncing MCP configurations...');

  const baseConfig = loadBaseConfig(findBaseConfigPath());
  const rawServers = baseConfig.servers || baseConfig.mcpServers || {};
  const resolvedServers = resolveAllServers(stripServerMeta(rawServers), loadMergedEnv());

  // 1. Write .mcp.json (repo root)
  writeJsonFile(path.join(REPO_ROOT, '.mcp.json'), { mcpServers: resolvedServers });

  // 2. Write .agents/mcp_config.json (map url to serverUrl for HTTP servers)
  const agentsServers = {};
  for (const [name, server] of Object.entries(resolvedServers)) {
    agentsServers[name] = toAgentsServer(server);
  }
  writeJsonFile(path.join(REPO_ROOT, '.agents/mcp_config.json'), {
    mcpServers: agentsServers,
  });

  // 3. Write .vscode/mcp.json (uses "servers" key instead of "mcpServers")
  writeJsonFile(path.join(REPO_ROOT, '.vscode/mcp.json'), { servers: resolvedServers });
}

main();
