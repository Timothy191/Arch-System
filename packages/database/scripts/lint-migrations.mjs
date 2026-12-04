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
 * Lint changed SQL migrations with Squawk and enforce the project's RLS policy:
 * every table created by a migration must enable row level security and define
 * at least one policy.
 *
 * Usage:
 *   node scripts/lint-migrations.mjs --all
 *   node scripts/lint-migrations.mjs --staged
 *   node scripts/lint-migrations.mjs --changed[=<git-ref>]
 *   node scripts/lint-migrations.mjs <file> [<file>...]
 *
 * Exemptions must include a reason:
 *   -- rls-exempt: <reason>
 *   -- rls-exempt-table <schema.table>: <reason>
 */

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MIGRATIONS_DIR = 'packages/database/migrations';
const SQUAWK_BASELINE_PATH = 'packages/database/scripts/squawk-baseline.json';
const HISTORICAL_MIGRATION_CEILING = 241;
const MIN_EXEMPTION_REASON_LENGTH = 8;

const IDENT_PART = '(?:"(?:[^"]|"")*"|[A-Za-z_][A-Za-z0-9_$]*)';
const QUALIFIED_NAME = String.raw`${IDENT_PART}(?:\s*\.\s*${IDENT_PART})?`;

const CREATE_TABLE_RE = new RegExp(
  String.raw`\bCREATE\s+(?:(?:GLOBAL|LOCAL)\s+)?(?:(TEMP|TEMPORARY|UNLOGGED)\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(${QUALIFIED_NAME})`,
  'gi'
);
const ENABLE_RLS_RE = new RegExp(
  String.raw`\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?(${QUALIFIED_NAME})\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY\b`,
  'gi'
);
const CREATE_POLICY_RE = new RegExp(
  String.raw`\bCREATE\s+POLICY\s+(?:${IDENT_PART})\s+ON\s+(${QUALIFIED_NAME})`,
  'gi'
);

const FILE_EXEMPT_RE = /^\s*--\s*rls-exempt\s*:\s*(.*)$/gim;
const TABLE_EXEMPT_RE = /^\s*--\s*rls-exempt-table\s+([^\s:]+)\s*:\s*(.*)$/gim;

/**
 * Remove comments and string literals while preserving character offsets.
 * Dollar-quoted DO blocks are retained (recursively masked) so policies written
 * inside `DO $$ ... $$` guards are still detected. Function bodies are masked.
 *
 * @param {string} sql
 * @param {{ keepDoBlocks?: boolean }} [options]
 * @returns {string}
 */
export function maskSql(sql, { keepDoBlocks = false } = {}) {
  let out = '';
  let i = 0;

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (ch === '-' && next === '-') {
      while (i < sql.length && sql[i] !== '\n') {
        out += ' ';
        i++;
      }
      continue;
    }

    if (ch === '/' && next === '*') {
      let depth = 1;
      out += '  ';
      i += 2;
      while (i < sql.length && depth > 0) {
        if (sql[i] === '/' && sql[i + 1] === '*') {
          depth++;
          out += '  ';
          i += 2;
        } else if (sql[i] === '*' && sql[i + 1] === '/') {
          depth--;
          out += '  ';
          i += 2;
        } else {
          out += sql[i] === '\n' ? '\n' : ' ';
          i++;
        }
      }
      continue;
    }

    if (ch === "'") {
      out += "'";
      i++;
      while (i < sql.length) {
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") {
            out += '  ';
            i += 2;
            continue;
          }
          out += "'";
          i++;
          break;
        }
        out += sql[i] === '\n' ? '\n' : ' ';
        i++;
      }
      continue;
    }

    if (ch === '"') {
      out += '"';
      i++;
      while (i < sql.length) {
        if (sql[i] === '"') {
          if (sql[i + 1] === '"') {
            out += '""';
            i += 2;
            continue;
          }
          out += '"';
          i++;
          break;
        }
        out += sql[i];
        i++;
      }
      continue;
    }

    if (ch === '$') {
      const match = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i));
      if (match) {
        const tag = match[0];
        const bodyStart = i + tag.length;
        const closing = sql.indexOf(tag, bodyStart);
        const bodyEnd = closing === -1 ? sql.length : closing;
        const body = sql.slice(bodyStart, bodyEnd);
        const isDoBlock = keepDoBlocks && /\bDO(?:\s+LANGUAGE\s+\w+)?\s*$/i.test(out.trimEnd());
        const maskedBody = isDoBlock
          ? maskSql(body, { keepDoBlocks: false })
          : body.replace(/[^\n]/g, ' ');
        out += ' '.repeat(tag.length) + maskedBody;
        if (closing !== -1) {
          out += ' '.repeat(tag.length);
          i = closing + tag.length;
        } else {
          i = sql.length;
        }
        continue;
      }
    }

    out += ch;
    i++;
  }

  return out;
}

/**
 * @param {string} raw
 * @returns {string}
 */
export function normalizeTableName(raw) {
  const parts = [];
  let current = '';
  let quoted = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '"') {
      if (quoted && raw[i + 1] === '"') {
        current += '"';
        i++;
        continue;
      }
      quoted = !quoted;
      continue;
    }
    if (ch === '.' && !quoted) {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  parts.push(current);

  const normalized = parts.map((part) => part.trim().toLowerCase());
  if (normalized.length === 1) return `public.${normalized[0]}`;
  return `${normalized[0]}.${normalized[1]}`;
}

/**
 * @param {string} sql
 * @returns {{ fileLevel: string | null, tables: Map<string, string>, invalid: Array<{ marker: string, reason: string }> }}
 */
export function parseExemptions(sql) {
  let fileLevel = null;
  const tables = new Map();
  const invalid = [];

  for (const match of sql.matchAll(FILE_EXEMPT_RE)) {
    const reason = (match[1] || '').trim();
    if (reason.length < MIN_EXEMPTION_REASON_LENGTH) {
      invalid.push({ marker: 'rls-exempt', reason });
    } else {
      fileLevel = reason;
    }
  }

  for (const match of sql.matchAll(TABLE_EXEMPT_RE)) {
    const table = normalizeTableName(match[1]);
    const reason = (match[2] || '').trim();
    if (reason.length < MIN_EXEMPTION_REASON_LENGTH) {
      invalid.push({ marker: `rls-exempt-table ${match[1]}`, reason });
    } else {
      tables.set(table, reason);
    }
  }

  return { fileLevel, tables, invalid };
}

/**
 * @param {string} sql
 * @param {{ file?: string }} [options]
 * @returns {{
 *   file: string,
 *   tables: Array<{ name: string, line: number }>,
 *   violations: Array<{ code: string, table?: string, line?: number, message: string }>
 * }}
 */
export function analyzeMigration(sql, { file = '<memory>' } = {}) {
  const structure = maskSql(sql, { keepDoBlocks: false });
  const withDoBlocks = maskSql(sql, { keepDoBlocks: true });
  const exemptions = parseExemptions(sql);
  const violations = [];

  for (const marker of exemptions.invalid) {
    violations.push({
      code: 'invalid-exemption',
      message: `Exemption "${marker.marker}" needs a reason of at least ${MIN_EXEMPTION_REASON_LENGTH} characters.`,
    });
  }

  const rlsEnabled = new Set();
  for (const match of withDoBlocks.matchAll(ENABLE_RLS_RE)) {
    rlsEnabled.add(normalizeTableName(match[1]));
  }

  const policies = new Set();
  for (const match of withDoBlocks.matchAll(CREATE_POLICY_RE)) {
    policies.add(normalizeTableName(match[1]));
  }

  const tables = [];
  for (const match of structure.matchAll(CREATE_TABLE_RE)) {
    const modifier = (match[1] || '').toUpperCase();
    const rawName = match[2];
    const tail = structure.slice(match.index + match[0].length, match.index + match[0].length + 60);

    if (modifier === 'TEMP' || modifier === 'TEMPORARY') continue;
    if (/^\s*PARTITION\s+OF\b/i.test(tail)) continue;

    const name = normalizeTableName(rawName);
    const line = sql.slice(0, match.index).split('\n').length;
    tables.push({ name, line });
  }

  for (const table of tables) {
    if (exemptions.fileLevel || exemptions.tables.has(table.name)) continue;

    if (!rlsEnabled.has(table.name)) {
      violations.push({
        code: 'missing-rls',
        table: table.name,
        line: table.line,
        message:
          'new table does not enable row level security. Add `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;` ' +
          'or an `-- rls-exempt-table <table>: <reason>` marker.',
      });
      continue;
    }

    if (!policies.has(table.name)) {
      violations.push({
        code: 'missing-policy',
        table: table.name,
        line: table.line,
        message:
          'new table has RLS enabled but no policy. Add at least one `CREATE POLICY ... ON ...` ' +
          'or an `-- rls-exempt-table <table>: <reason>` marker.',
      });
    }
  }

  return { file, tables, violations };
}

function git(args, options = {}) {
  return execFileSync('git', args, {
    cwd: options.cwd,
    encoding: 'utf8',
    stdio: options.stdio || ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function getRepoRoot() {
  try {
    return git(['rev-parse', '--show-toplevel'], { cwd: process.cwd() });
  } catch {
    throw new Error(
      'Unable to locate the git repository root. Run this script from inside Arch-System.'
    );
  }
}

const SAFE_REF_RE = /^(?!-)[A-Za-z0-9][A-Za-z0-9._/-]*$/;

function assertSafeRef(ref) {
  if (!SAFE_REF_RE.test(ref)) {
    throw new Error(`Invalid base ref "${ref}". Use a commit SHA or branch name.`);
  }
}

function refExists(repoRoot, ref) {
  try {
    git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd: repoRoot });
    return true;
  } catch {
    return false;
  }
}

function resolveBaseRef() {
  const explicit = process.env.MIGRATION_BASE_REF;
  if (explicit) {
    assertSafeRef(explicit);
    return explicit;
  }

  const pullRequestBase = process.env.GITHUB_BASE_REF;
  if (pullRequestBase) {
    assertSafeRef(pullRequestBase);
    return refExists(process.cwd(), `origin/${pullRequestBase}`)
      ? `origin/${pullRequestBase}`
      : pullRequestBase;
  }

  const pushBefore = process.env.GITHUB_EVENT_BEFORE;
  if (pushBefore && /^[0-9a-f]{40}$/i.test(pushBefore) && !/^0+$/.test(pushBefore)) {
    return pushBefore;
  }

  return null;
}

function selectFiles({ mode, base, explicitFiles, repoRoot }) {
  const migrationsDir = path.join(repoRoot, MIGRATIONS_DIR);

  if (explicitFiles.length > 0) {
    return explicitFiles.map((file) => {
      if (path.isAbsolute(file)) {
        return path.relative(repoRoot, file).split(path.sep).join('/');
      }
      const normalized = file.split(path.sep).join('/');
      if (normalized.startsWith(`${MIGRATIONS_DIR}/`)) {
        return normalized;
      }
      const absolute = path.resolve(process.cwd(), file);
      return path.relative(repoRoot, absolute).split(path.sep).join('/');
    });
  }

  if (mode === 'all') {
    return fs
      .readdirSync(migrationsDir)
      .filter((name) => name.endsWith('.sql'))
      .map((name) => `${MIGRATIONS_DIR}/${name}`)
      .sort();
  }

  const args =
    mode === 'staged'
      ? ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '--', MIGRATIONS_DIR]
      : ['diff', '--name-only', '--diff-filter=ACMR', `${base}...HEAD`, '--', MIGRATIONS_DIR];

  const output = git(args, { cwd: repoRoot });
  if (!output) return [];
  return output
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function usage() {
  return [
    'Usage: node scripts/lint-migrations.mjs [--all | --staged | --changed[=<ref>]] [files...]',
    '',
    '  --all              Lint every migration against the historical Squawk baseline (<= 241).',
    '  --staged           Lint migrations staged for commit.',
    '  --changed[=ref]    Lint migrations changed against a git ref (default: CI/base or HEAD~1).',
    '  --ignore-baseline  Report and fail on all Squawk issues, including baselined legacy migrations.',
    '  --no-squawk        Skip Squawk (RLS checks still run).',
    '  --help             Show this help.',
    '',
    'Exemptions:',
    `  -- rls-exempt: <reason of ${MIN_EXEMPTION_REASON_LENGTH}+ characters>`,
    `  -- rls-exempt-table <schema.table>: <reason of ${MIN_EXEMPTION_REASON_LENGTH}+ characters>`,
  ].join('\n');
}

export function parseArgs(argv) {
  const options = {
    mode: 'changed',
    base: null,
    files: [],
    runSquawk: true,
    ignoreBaseline: false,
    help: false,
  };
  let modeCount = 0;

  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--all') {
      options.mode = 'all';
      modeCount++;
    } else if (arg === '--staged') {
      options.mode = 'staged';
      modeCount++;
    } else if (arg === '--changed') {
      options.mode = 'changed';
      modeCount++;
    } else if (arg.startsWith('--changed=')) {
      options.mode = 'changed';
      options.base = arg.slice('--changed='.length);
      if (!options.base)
        throw new Error('--changed requires a git ref, e.g. --changed=origin/main');
      modeCount++;
    } else if (arg === '--ignore-baseline') {
      options.ignoreBaseline = true;
    } else if (arg === '--no-squawk') {
      options.runSquawk = false;
    } else if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      options.files.push(arg);
    }
  }

  if (modeCount > 1) {
    throw new Error('Choose only one of --all, --staged, or --changed.');
  }
  if (modeCount > 0 && options.files.length > 0) {
    throw new Error('Pass either a mode flag or explicit files, not both.');
  }

  return options;
}

/**
 * Parse numeric prefix from `packages/database/migrations/NNN_*.sql`.
 *
 * @param {string} file
 * @returns {number | null}
 */
export function extractMigrationNumber(file) {
  const baseName = path.posix.basename(file.split(path.sep).join('/'));
  const match = /^(\d+)_/.exec(baseName);
  return match ? Number.parseInt(match[1], 10) : null;
}

/**
 * @param {string} repoRoot
 * @returns {{ maxMigrationNumber: number, files: Record<string, Record<string, number>> }}
 */
export function loadSquawkBaseline(repoRoot) {
  const baselinePath = path.join(repoRoot, SQUAWK_BASELINE_PATH);
  if (!fs.existsSync(baselinePath)) {
    return { maxMigrationNumber: HISTORICAL_MIGRATION_CEILING, files: {} };
  }
  const parsed = JSON.parse(fs.readFileSync(baselinePath, 'utf8'));
  return {
    maxMigrationNumber:
      typeof parsed.maxMigrationNumber === 'number'
        ? parsed.maxMigrationNumber
        : HISTORICAL_MIGRATION_CEILING,
    files: parsed.files && typeof parsed.files === 'object' ? parsed.files : {},
  };
}

/**
 * Filter Squawk JSON findings against the immutable historical baseline (`<= 241`).
 * Any migration `> maxMigrationNumber` (`>= 242`), non-numbered migration, or rule count
 * exceeding its recorded baseline in `squawk-baseline.json` is returned as an active failure.
 *
 * @param {Array<{ file: string, line?: number, column?: number, level?: string, rule_name: string, message: string, help?: string | null }>} findings
 * @param {{ maxMigrationNumber?: number, files?: Record<string, Record<string, number>> }} baseline
 * @param {{ ignoreBaseline?: boolean }} [options]
 * @returns {{
 *   unbaselined: Array<{ file: string, line?: number, column?: number, level?: string, rule_name: string, message: string, help?: string | null }>,
 *   suppressedCount: number,
 *   suppressedFilesCount: number
 * }}
 */
export function evaluateSquawkFindings(findings, baseline, { ignoreBaseline = false } = {}) {
  if (ignoreBaseline) {
    return {
      unbaselined: [...findings],
      suppressedCount: 0,
      suppressedFilesCount: 0,
    };
  }

  const ceiling =
    typeof baseline?.maxMigrationNumber === 'number'
      ? baseline.maxMigrationNumber
      : HISTORICAL_MIGRATION_CEILING;
  const baselineFiles = baseline?.files ?? {};

  /** @type {Map<string, number>} */
  const consumed = new Map();
  const suppressedFiles = new Set();
  const unbaselined = [];
  let suppressedCount = 0;

  for (const finding of findings) {
    const normalizedFile = finding.file.split(path.sep).join('/');
    const migrationNumber = extractMigrationNumber(normalizedFile);
    const isHistorical = migrationNumber !== null && migrationNumber <= ceiling;

    if (!isHistorical) {
      unbaselined.push(finding);
      continue;
    }

    const allowedForRule = baselineFiles[normalizedFile]?.[finding.rule_name] ?? 0;
    const key = `${normalizedFile}::${finding.rule_name}`;
    const seenCount = consumed.get(key) ?? 0;

    if (seenCount < allowedForRule) {
      consumed.set(key, seenCount + 1);
      suppressedCount++;
      suppressedFiles.add(normalizedFile);
    } else {
      unbaselined.push(finding);
    }
  }

  return {
    unbaselined,
    suppressedCount,
    suppressedFilesCount: suppressedFiles.size,
  };
}

function formatSquawkFindings(findings) {
  return findings
    .map((finding) => {
      const location =
        typeof finding.line === 'number'
          ? `:${finding.line}${typeof finding.column === 'number' ? `:${finding.column}` : ''}`
          : '';
      const level = (finding.level || 'Warning').toLowerCase();
      const help = finding.help ? `\n  help: ${finding.help}` : '';
      return `${finding.file}${location}: ${level}[${finding.rule_name}]: ${finding.message}${help}`;
    })
    .join('\n');
}

function runSquawk(repoRoot, files, { ignoreBaseline = false } = {}) {
  if (files.length === 0) return true;

  const configPath = path.join(repoRoot, '.squawk.toml');
  const localBin = path.join(repoRoot, 'packages/database/node_modules/.bin/squawk');
  const binary =
    process.platform === 'win32' && fs.existsSync(`${localBin}.cmd`) ? `${localBin}.cmd` : localBin;
  const command = fs.existsSync(binary) ? binary : 'squawk';

  const result = spawnSync(command, ['--config', configPath, '--reporter', 'json', ...files], {
    cwd: repoRoot,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });

  if (result.error) {
    console.error(`\nERROR: could not run Squawk: ${result.error.message}`);
    console.error('Install it with: pnpm --filter @repo/database add -D squawk-cli');
    return false;
  }

  const stdout = (result.stdout || '').trim();
  const stderr = (result.stderr || '').trim();

  if (!stdout) {
    if (result.status === 0) {
      console.log(`Squawk passed for ${files.length} migration(s) (0 issues).`);
      return true;
    }
    if (stderr) console.error(stderr);
    return false;
  }

  let findings;
  try {
    findings = JSON.parse(stdout);
    if (!Array.isArray(findings)) {
      throw new Error('Expected JSON array from Squawk reporter.');
    }
  } catch (error) {
    if (stderr) console.error(stderr);
    console.error(`\nERROR: unable to parse Squawk JSON output: ${error.message}`);
    return false;
  }

  const baseline = loadSquawkBaseline(repoRoot);
  const { unbaselined, suppressedCount, suppressedFilesCount } = evaluateSquawkFindings(
    findings,
    baseline,
    { ignoreBaseline }
  );

  if (suppressedCount > 0) {
    console.log(
      `Squawk baseline suppressed ${suppressedCount} historical issue(s) across ${suppressedFilesCount} migration(s) (<= ${baseline.maxMigrationNumber}).`
    );
  }

  if (unbaselined.length > 0) {
    console.error(`\n${formatSquawkFindings(unbaselined)}`);
    console.error(
      `\nSquawk reported ${unbaselined.length} unbaselined issue(s)${ignoreBaseline ? ' (--ignore-baseline)' : ''}.`
    );
    return false;
  }

  if (result.status !== 0 && findings.length === 0) {
    if (stderr) console.error(stderr);
    return false;
  }

  console.log(`Squawk gate passed for ${files.length} migration(s).`);
  return true;
}

export function formatResults(results) {
  const lines = [];
  for (const result of results) {
    if (result.violations.length === 0) continue;
    lines.push(`\nERROR: ${result.file}`);
    for (const violation of result.violations) {
      const location = violation.line ? `:${violation.line}` : '';
      const table = violation.table ? ` [${violation.table}]` : '';
      lines.push(`  ${result.file}${location}${table}: ${violation.message}`);
    }
  }
  return lines.join('\n');
}

export function main(argv = process.argv.slice(2)) {
  let options;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error(`ERROR: ${error.message}\n\n${usage()}`);
    return 1;
  }

  if (options.help) {
    console.log(usage());
    return 0;
  }

  const repoRoot = getRepoRoot();
  let files;
  let base = options.base;

  try {
    if (options.mode === 'changed') {
      if (base) {
        assertSafeRef(base);
        if (!refExists(repoRoot, base)) {
          throw new Error(`Base ref "${base}" does not exist.`);
        }
      } else {
        base = resolveBaseRef();
        if (base) {
          if (!refExists(repoRoot, base)) {
            throw new Error(
              `Base ref "${base}" does not exist. Set MIGRATION_BASE_REF to a valid commit.`
            );
          }
        } else if (refExists(repoRoot, 'origin/main')) {
          base = 'origin/main';
        } else if (refExists(repoRoot, 'HEAD~1')) {
          base = 'HEAD~1';
        } else {
          console.warn('No base ref found; linting all migrations.');
          options.mode = 'all';
        }
      }
    }

    files = selectFiles({
      mode: options.mode,
      base,
      explicitFiles: options.files,
      repoRoot,
    });
  } catch (error) {
    console.error(`ERROR: ${error.message}`);
    return 1;
  }

  files = [...new Set(files)].filter((file) => {
    const absolute = path.join(repoRoot, file);
    return (
      file.startsWith(`${MIGRATIONS_DIR}/`) && file.endsWith('.sql') && fs.existsSync(absolute)
    );
  });

  if (files.length === 0) {
    console.log('No changed migrations to lint.');
    return 0;
  }

  const scope =
    options.mode === 'all'
      ? 'all migrations'
      : options.mode === 'staged'
        ? 'staged migrations'
        : `migrations changed against ${base || 'the selected base'}`;
  console.log(`Linting ${files.length} migration(s) (${scope})...`);

  let squawkOk = true;
  if (options.runSquawk) {
    squawkOk = runSquawk(repoRoot, files, { ignoreBaseline: options.ignoreBaseline });
  }

  const results = files.map((file) =>
    analyzeMigration(fs.readFileSync(path.join(repoRoot, file), 'utf8'), { file })
  );
  const violationCount = results.reduce((count, result) => count + result.violations.length, 0);

  if (violationCount > 0) {
    console.error(formatResults(results));
    console.error(
      `\nRLS gate failed: ${violationCount} violation(s) across ${files.length} migration(s).`
    );
  } else {
    console.log(`RLS gate passed for ${files.length} migration(s).`);
  }

  if (!squawkOk) {
    console.error(
      '\nSquawk failed. Fix the warnings above or add a reviewed rule exclusion to .squawk.toml.'
    );
  }

  return squawkOk && violationCount === 0 ? 0 : 1;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  process.exitCode = main();
}
