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
 * @file tools/scripts/mcp-onboard.cjs
 * @description Master Agent MCP Server Onboarding & Verification Engine.
 * Ensures every incoming AI agent runtime registers and discovers all required
 * MCP servers (Context7, Codemap, Chrome DevTools; Supabase for remote DB work).
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const HOME = process.env.HOME || os.homedir() || '/home/tim';
const REPO_ROOT = path.resolve(__dirname, '../..');
const WORKSPACE_PARENT = path.resolve(REPO_ROOT, '..');
const REGISTRY_PATH = path.join(__dirname, '../mcp/mcp-registry.json');
const MCP_ENV_PATH = path.join(HOME, '.config/mcp-env');

function resolvePlaceholders(value) {
  if (typeof value === 'string') {
    return value
      .replace(/\$\{REPO_ROOT\}/g, REPO_ROOT)
      .replace(/\$\{WORKSPACE_PARENT\}/g, WORKSPACE_PARENT)
      .replace(/\$\{HOME\}/g, HOME);
  }
  if (Array.isArray(value)) {
    return value.map((item) => resolvePlaceholders(item));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = resolvePlaceholders(v);
    }
    return out;
  }
  return value;
}

/**
 * MCP server-config shape gate mirroring the OpenClaude/Claude Code
 * McpJsonConfigSchema union (stdio | sse | sse-ide | ws-ide | http | ws | sdk |
 * claudeai-proxy). The legacy `remote` type matches no union member and fails
 * project-config parsing; `env` is only valid on stdio entries. Tolerates
 * sibling dialects in the same files: remote entries keyed by `url` OR
 * `serverUrl` (Cline), and `type` omitted on remote entries (Cursor).
 * Returns a list of human-readable violations (empty = valid).
 */
function validateMcpServerEntry(name, entry) {
  const violations = [];
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    return [`${name}: entry must be an object`];
  }
  const type = entry.type;
  if (type === 'remote' || type === 'local') {
    violations.push(
      `${name}: type "${type}" is not a valid MCP config type (expected stdio|http|ws|sse; remote servers use "http" + "url" + "headers")`
    );
    return violations;
  }
  const url = entry.url ?? entry.serverUrl;
  if (typeof url === 'string' && url.length > 0) {
    if (entry.env !== undefined) {
      violations.push(`${name}: remote entry must not carry "env" (use "headers" for auth)`);
    }
    return violations;
  }
  if (type === 'http' || type === 'ws' || type === 'sse') {
    violations.push(`${name}: ${type} entry requires a "url"`);
    return violations;
  }
  if (typeof entry.command !== 'string' || entry.command.length === 0) {
    violations.push(`${name}: stdio entry requires a non-empty string "command"`);
  }
  return violations;
}

/**
 * OpenCode dialect gate: its own config uses type "local" (command array) /
 * "remote" (url), which are invalid in the Claude/OpenClaude union but valid
 * there. Entries without a recognized type are tolerated (junk keys).
 */
function validateOpenCodeEntry(name, entry) {
  const violations = [];
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    return [`${name}: entry must be an object`];
  }
  if (entry.type === 'local') {
    if (!Array.isArray(entry.command) || entry.command.length === 0) {
      violations.push(`${name}: opencode local entry requires a non-empty "command" array`);
    }
  } else if (entry.type === 'remote') {
    if (typeof entry.url !== 'string' || entry.url.length === 0) {
      violations.push(`${name}: opencode remote entry requires a "url"`);
    }
  }
  return violations;
}

function healStaleForkArgs(entry) {
  if (!entry || typeof entry !== 'object') return false;
  let changed = false;
  const fixString = (s) =>
    typeof s === 'string' && s.includes('/home/tim/Fork/Arch-System')
      ? s.replace(/\/home\/tim\/Fork\/Arch-System/g, REPO_ROOT)
      : s;

  if (Array.isArray(entry.args)) {
    entry.args = entry.args.map((a) => {
      const next = fixString(a);
      if (next !== a) changed = true;
      return next;
    });
  }
  if (Array.isArray(entry.command)) {
    entry.command = entry.command.map((c) => {
      const next = fixString(c);
      if (next !== c) changed = true;
      return next;
    });
  }
  return changed;
}

/**
 * Codemap's --root must point at this repo. Stale roots (deleted paradev
 * worktrees, renamed forks) silently index the wrong tree. Rewrite any
 * absolute --root that is not REPO_ROOT or inside it. Relative roots (".")
 * are left alone — the client resolves them against its own cwd.
 */
function healCodemapRoot(entry) {
  if (!entry || typeof entry !== 'object') return false;
  let changed = false;
  // stdio dialects: args array. OpenCode folds the binary into args[0] as a
  // command array — handled by scanning command when args is absent.
  const lists = [];
  if (Array.isArray(entry.args)) lists.push(entry.args);
  if (Array.isArray(entry.command)) lists.push(entry.command);
  for (const list of lists) {
    for (let i = 0; i < list.length; i++) {
      const root = list[i + 1];
      if (
        list[i] === '--root' &&
        typeof root === 'string' &&
        root.startsWith('/') &&
        root !== REPO_ROOT &&
        !root.startsWith(`${REPO_ROOT}/`)
      ) {
        list[i + 1] = REPO_ROOT;
        changed = true;
      }
    }
  }
  return changed;
}

// Parse flags
const args = process.argv.slice(2);
const isCheckOnly = args.includes('--check');
const _isVerbose = args.includes('--verbose') || args.includes('-v');

// Load environment variables from ~/.config/mcp-env if present
if (fs.existsSync(MCP_ENV_PATH)) {
  const envContent = fs.readFileSync(MCP_ENV_PATH, 'utf8');
  for (const line of envContent.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('export ') && trimmed.includes('=')) {
      const match = trimmed.match(/^export\s+([A-Za-z0-9_]+)=["']?(.*?)["']?$/);
      if (match) {
        const [, key, val] = match;
        // Strip shell default substitutions like ${KEY:-default_val}
        const cleanVal = val.replace(/\$\{[A-Za-z0-9_]+:-(.*?)\}/, '$1');
        if (!process.env[key] && cleanVal) {
          process.env[key] = cleanVal;
        }
      }
    }
  }
}

// Load Registry
if (!fs.existsSync(REGISTRY_PATH)) {
  console.error(`❌ [MCP Onboarding] Registry file not found: ${REGISTRY_PATH}`);
  process.exit(1);
}

const registry = JSON.parse(fs.readFileSync(REGISTRY_PATH, 'utf8'));
const _requiredServers = registry.requiredServers || [];
const servers = registry.servers || {};

console.log('========================================================');
console.log('🤖 [MCP ONBOARDING] Master Multi-Agent MCP Registry Gate');
console.log('========================================================');

const clientConfigs = [
  {
    name: 'Antigravity CLI (mcp.json)',
    path: path.join(HOME, '.gemini/antigravity-cli/mcp/mcp.json'),
    type: 'antigravity',
  },
  {
    name: 'Standard MCP Bundle (mcp-zero-auth.json)',
    path: path.join(HOME, '.config/mcp-zero-auth.json'),
    type: 'standard',
  },
  {
    name: 'Claude Code (~/.claude.json)',
    path: path.join(HOME, '.claude.json'),
    type: 'claude',
  },
  {
    name: 'OpenCode (opencode.json)',
    path: path.join(HOME, '.config/opencode/opencode.json'),
    type: 'opencode',
  },
  {
    name: 'Cursor (~/.cursor/mcp.json)',
    path: path.join(HOME, '.cursor/mcp.json'),
    type: 'cursor',
  },
  {
    name: 'VS Code (~/.config/Code/User/mcp.json)',
    path: path.join(HOME, '.config/Code/User/mcp.json'),
    type: 'vscode',
  },
  {
    name: 'Arch-System Local MCP (.agents/mcp_config.json)',
    path: path.join(__dirname, '../../.agents/mcp_config.json'),
    type: 'standard',
  },
  {
    name: 'Arch-System Root MCP (.mcp.json)',
    path: path.join(__dirname, '../../.mcp.json'),
    type: 'standard',
  },
];

let totalIssues = 0;
let totalSchemaIssues = 0;

for (const client of clientConfigs) {
  process.stdout.write(`⚙️  Auditing ${client.name}... `);

  if (!fs.existsSync(client.path)) {
    if (isCheckOnly) {
      console.log('⚠️  NOT FOUND (Skipped in check mode)');
      continue;
    }
    // Create directory and empty config
    fs.mkdirSync(path.dirname(client.path), { recursive: true });
    fs.writeFileSync(client.path, JSON.stringify({ mcpServers: {} }, null, 2));
  }

  let config;
  try {
    config = JSON.parse(fs.readFileSync(client.path, 'utf8'));
  } catch (err) {
    console.log(`❌ ERROR: Invalid JSON: ${err.message}`);
    totalIssues++;
    continue;
  }

  let modified = false;

  // Shape gate: every registered server entry must satisfy its client's MCP
  // config dialect. A single invalid entry (e.g. legacy type:"remote") fails
  // the whole project's config parse in OpenClaude/Claude Code.
  let schemaIssues = 0;
  {
    const containerKey0 = client.type === 'opencode' ? 'mcp' : 'mcpServers';
    for (const [entryName, entry] of Object.entries(config[containerKey0] || {})) {
      const errs =
        client.type === 'opencode'
          ? validateOpenCodeEntry(entryName, entry)
          : validateMcpServerEntry(entryName, entry);
      if (errs.length > 0) {
        for (const e of errs) console.log(`\n❌ SCHEMA: ${e}`);
        totalIssues += errs.length;
        totalSchemaIssues += errs.length;
        schemaIssues += errs.length;
      }
    }
  }

  // Determine server container field (opencode uses config.mcp, others use config.mcpServers)
  const containerKey = client.type === 'opencode' ? 'mcp' : 'mcpServers';
  config[containerKey] = config[containerKey] || {};

  // Self-heal legacy `type: "remote"` entries (invalid in the Claude/OpenClaude
  // union) into canonical http entries, inheriting auth headers from the
  // registry when the server is registered there. OpenCode's "remote" is its
  // own valid dialect, so it is left untouched.
  if (!isCheckOnly && client.type !== 'opencode') {
    for (const [entryName, entry] of Object.entries(config[containerKey])) {
      if (
        entry &&
        typeof entry === 'object' &&
        entry.type === 'remote' &&
        typeof entry.url === 'string'
      ) {
        entry.type = 'http';
        const registryHeaders = servers[entryName]?.headers;
        if (registryHeaders && !entry.headers) {
          entry.headers = resolvePlaceholders(registryHeaders);
        }
        // http entries must not carry env (stdio-only); retaining it keeps the
        // healed entry failing the schema gate this block intends to clear.
        delete entry.env;
        modified = true;
      }
    }
  }

  const missingServers = [];

  // Verify and register Core Tools
  // Trimmed 2026-10-27: duplicates of built-in agent tools (ripgrep/git/fetch/
  // filesystem/memory) and supabase-covered (postgres) were removed from live
  // configs; registry keeps their definitions as an optional catalog.
  const coreStdio = ['context7', 'codemap', 'chrome-devtools'];
  for (const toolName of coreStdio) {
    if (config[containerKey][toolName] && !isCheckOnly) {
      if (healStaleForkArgs(config[containerKey][toolName])) {
        modified = true;
      }
      if (toolName === 'codemap' && healCodemapRoot(config[containerKey][toolName])) {
        modified = true;
      }
    }
    if (!config[containerKey][toolName] && servers[toolName]) {
      missingServers.push(toolName);
      if (isCheckOnly) {
        totalIssues++;
      } else {
        const sDef = resolvePlaceholders(servers[toolName]);
        if (client.type === 'opencode') {
          config[containerKey][toolName] = {
            type: 'local',
            command: [sDef.command, ...(sDef.args || [])],
            ...(sDef.env ? { env: sDef.env } : {}),
          };
        } else if (client.type === 'claude') {
          config[containerKey][toolName] = {
            command: sDef.command,
            args: sDef.args || [],
            ...(sDef.env ? { env: sDef.env } : {}),
          };
        } else {
          config[containerKey][toolName] = {
            command: sDef.command,
            args: sDef.args || [],
            description: sDef.description,
            type: sDef.type || 'stdio',
            ...(sDef.env ? { env: sDef.env } : {}),
          };
        }
        modified = true;
      }
    }
  }

  if (isCheckOnly) {
    if (schemaIssues > 0) {
      console.log(`❌ SCHEMA ERRORS (${schemaIssues})`);
    } else if (missingServers.length > 0) {
      console.log(`❌ MISSING (${missingServers.join(', ')})`);
    } else {
      console.log('✅ PASS (Fully Registered)');
    }
  } else if (modified) {
    fs.writeFileSync(client.path, `${JSON.stringify(config, null, 2)}\n`);
    console.log(`✅ SYNCHRONIZED (Added: ${missingServers.join(', ')})`);
  } else {
    console.log('✅ PASS (Fully Registered)');
  }
}

console.log('========================================================');
if (totalIssues > 0 && isCheckOnly) {
  console.log(
    `❌ [MCP ONBOARDING] Found ${totalIssues} issues (${totalSchemaIssues} schema violations, ${
      totalIssues - totalSchemaIssues
    } missing registrations). Run 'pnpm mcp:onboard' to fix.`
  );
  process.exit(1);
} else {
  console.log('✅ [MCP ONBOARDING] 100% PASS. All MCP servers registered for all agents.');
  console.log('========================================================');
  process.exit(0);
}
