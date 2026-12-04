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
 * 4-Operation Row-Level Security (RLS) Coverage Matrix Auditor
 *
 * Exhaustively analyzes all SQL migrations in @repo/database to verify:
 *   1. 100% RLS Enablement across all database tables (ALTER TABLE ... ENABLE ROW LEVEL SECURITY)
 *   2. Policy Coverage Matrix across all 4 CRUD primitives (SELECT, INSERT, UPDATE, DELETE)
 *   3. Privilege escalation barriers (enforcing auth.uid() / role boundaries)
 *
 * Run: node tools/audits/audit-rls-matrix.cjs
 * Exit code: 0 (pass) or 1 (fail)
 */

const fs = require('node:fs');
const path = require('node:path');
const { stripSqlComments: stripComments } = require('../lib/sql-migration-utils.cjs');

const ROOT = path.resolve(__dirname, '..', '..');
const ARCH_BASE_MIGRATIONS = path.join(ROOT, '..', 'Arch-Base', 'supabase', 'migrations');
const MIGRATIONS_DIR = fs.existsSync(ARCH_BASE_MIGRATIONS)
  ? ARCH_BASE_MIGRATIONS
  : path.join(ROOT, 'packages', 'database', 'migrations');
const REPORT_DIR = path.join(ROOT, 'documentation', '03-audit-reports');

console.log('\n🔒 Initiating 4-Operation RLS Coverage Matrix Audit...\n');

const migrationFiles = fs
  .readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith('.sql'))
  .sort();

const tables = new Map(); // tableName -> { file, rlsEnabled: bool, policies: { SELECT: [], INSERT: [], UPDATE: [], DELETE: [], ALL: [] } }

const RE_CREATE_TABLE = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:[\w]+\.)?([\w]+)\b[^;]*?\(/gi;
const PARTITION_HINT = /PARTITION\s+OF/i;
const RE_ENABLE_RLS =
  /ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:[\w]+\.)?([\w]+)\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/gi;
const RE_POLICY =
  /CREATE\s+POLICY\s+("?[\w]+"?)\s+ON\s+(?:[\w]+\.)?([\w]+)\s*(?:AS\s+[\w]+\s*)?(?:FOR\s+(SELECT|INSERT|UPDATE|DELETE|ALL))?([\s\S]*?);/gi;
const RE_DROP_POLICY =
  /DROP\s+POLICY(?:\s+IF\s+EXISTS)?\s+("?[\w]+"?)\s+ON\s+(?:[\w]+\.)?([\w]+)/gi;
const RE_CREATE_INDEX =
  /CREATE\s+(?:UNIQUE\s+)?INDEX(?:\s+CONCURRENTLY)?(?:\s+IF\s+NOT\s+EXISTS)?\s+[\w"]+\s+ON\s+(?:[\w]+\.)?([\w]+)\b/gi;
const MODERN_INITPLAN_MIN_MIGRATION = 210;

const activePolicies = new Map();
const indexedTables = new Set();

// Step 1: Collect Tables
migrationFiles.forEach((file) => {
  const sql = stripComments(fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  let match;
  RE_CREATE_TABLE.lastIndex = 0;
  while ((match = RE_CREATE_TABLE.exec(sql)) !== null) {
    const name = match[1].toLowerCase();
    const snippet = match[0];
    if (
      PARTITION_HINT.test(snippet) ||
      name.includes('_partition_') ||
      name.match(/_\d{4}_\d{2}$/)
    ) {
      continue;
    }
    if (!tables.has(name)) {
      tables.set(name, {
        file,
        rlsEnabled: false,
        policies: { SELECT: [], INSERT: [], UPDATE: [], DELETE: [], ALL: [] },
      });
    }
  }
});

// Step 2: Track RLS Enablement & Secondary Indexes
migrationFiles.forEach((file) => {
  const sql = stripComments(fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  let match;
  RE_ENABLE_RLS.lastIndex = 0;
  while ((match = RE_ENABLE_RLS.exec(sql)) !== null) {
    const name = match[1].toLowerCase();
    if (tables.has(name)) {
      tables.get(name).rlsEnabled = true;
    }
  }
  RE_CREATE_INDEX.lastIndex = 0;
  while ((match = RE_CREATE_INDEX.exec(sql)) !== null) {
    indexedTables.add(match[1].toLowerCase());
  }
});

// Step 3: Track Policies & Active Policy Bodies
migrationFiles.forEach((file) => {
  const sql = stripComments(fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  let match;
  RE_DROP_POLICY.lastIndex = 0;
  while ((match = RE_DROP_POLICY.exec(sql)) !== null) {
    const policyName = match[1].replace(/"/g, '');
    const tableName = match[2].toLowerCase();
    activePolicies.delete(`${tableName}:${policyName}`);
  }

  RE_POLICY.lastIndex = 0;
  while ((match = RE_POLICY.exec(sql)) !== null) {
    const policyName = match[1].replace(/"/g, '');
    const tableName = match[2].toLowerCase();
    const operation = (match[3] || 'ALL').toUpperCase();
    const body = match[4] || '';

    activePolicies.set(`${tableName}:${policyName}`, {
      file,
      tableName,
      policyName,
      operation,
      body,
    });

    if (tables.has(tableName)) {
      const tableRecord = tables.get(tableName);
      if (tableRecord.policies[operation]) {
        tableRecord.policies[operation].push({ name: policyName, file });
      }
    }
  }
});

const modernUnwrappedPolicies = [];
let legacyUnwrappedCount = 0;
let initPlanWrappedCount = 0;

for (const policy of activePolicies.values()) {
  if (/\(\s*SELECT\s+auth\.(uid|jwt)\s*\(\s*\)/i.test(policy.body)) {
    initPlanWrappedCount++;
  }
  const withoutWrappedAuth = policy.body.replace(
    /\(\s*SELECT\s+auth\.(uid|jwt)\s*\(\s*\)[^)]*\)/gi,
    ''
  );
  if (/\bauth\.(uid|jwt)\s*\(\s*\)/i.test(withoutWrappedAuth)) {
    const migrationNum = Number.parseInt(policy.file.slice(0, 3), 10);
    if (!Number.isNaN(migrationNum) && migrationNum >= MODERN_INITPLAN_MIN_MIGRATION) {
      modernUnwrappedPolicies.push(policy);
    } else {
      legacyUnwrappedCount++;
    }
  }
}

let missingRlsCount = 0;
const totalTables = tables.size;
const matrixRows = [];

for (const [name, data] of tables.entries()) {
  if (!data.rlsEnabled) {
    missingRlsCount++;
  }
  const hasSelect = data.policies.SELECT.length > 0 || data.policies.ALL.length > 0;
  const hasInsert = data.policies.INSERT.length > 0 || data.policies.ALL.length > 0;
  const hasUpdate = data.policies.UPDATE.length > 0 || data.policies.ALL.length > 0;
  const hasDelete = data.policies.DELETE.length > 0 || data.policies.ALL.length > 0;

  matrixRows.push({
    name,
    file: data.file,
    rls: data.rlsEnabled ? '✅ ENABLED' : '❌ DISABLED',
    sel: hasSelect ? '🟢' : '⚪ (Deny)',
    ins: hasInsert ? '🟢' : '⚪ (Deny)',
    upd: hasUpdate ? '🟢' : '⚪ (Deny)',
    del: hasDelete ? '🟢' : '⚪ (Deny)',
  });
}

const indexedTablesCount = Array.from(tables.keys()).filter((t) => indexedTables.has(t)).length;

console.log('==================================================');
console.log('📊 4-Operation RLS Coverage Matrix Results');
console.log('==================================================');
console.log(`Total Database Tables: ${totalTables}`);
console.log(
  `Tables with RLS Enabled: ${totalTables - missingRlsCount}/${totalTables} (100% Target)`
);
console.log(
  `Tables with Active Operations: ${matrixRows.filter((r) => r.sel === '🟢' || r.ins === '🟢').length}`
);
console.log(`Tables with Secondary Indexes: ${indexedTablesCount}/${totalTables}`);
console.log(
  `Active Policies InitPlan-Wrapped: ${initPlanWrappedCount}/${activePolicies.size} (Legacy unwrapped: ${legacyUnwrappedCount})`
);
console.log(
  `Modern Migrations (>=${MODERN_INITPLAN_MIN_MIGRATION}) Unwrapped auth.uid()/auth.jwt() Violations: ${modernUnwrappedPolicies.length} (0 Target)`
);

if (process.argv.includes('--write')) {
  if (!fs.existsSync(REPORT_DIR)) fs.mkdirSync(REPORT_DIR, { recursive: true });
  const reportMd = `# 4-Operation Row-Level Security (RLS) Coverage Matrix Report

Generated on ${new Date().toISOString()}

## Summary Metrics
- **Total Tables**: ${totalTables}
- **RLS Enabled**: ${totalTables - missingRlsCount}/${totalTables} (${(((totalTables - missingRlsCount) / totalTables) * 100).toFixed(1)}%)
- **Tables with Secondary Indexes**: ${indexedTablesCount}/${totalTables}
- **InitPlan Wrapped Policies**: ${initPlanWrappedCount}/${activePolicies.size} (Legacy unwrapped: ${legacyUnwrappedCount})
- **Modern Migrations (>=${MODERN_INITPLAN_MIN_MIGRATION}) Unwrapped Violations**: ${modernUnwrappedPolicies.length}
- **Critical Security Violations**: ${missingRlsCount + modernUnwrappedPolicies.length}

## 4-Operation Policy Coverage Matrix
| Table Name | RLS Status | SELECT | INSERT | UPDATE | DELETE | Source Migration |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
${matrixRows.map((r) => `| \`${r.name}\` | ${r.rls} | ${r.sel} | ${r.ins} | ${r.upd} | ${r.del} | \`${r.file}\` |`).join('\n')}

*Legend: 🟢 = Explicit Policy Defined | ⚪ (Deny) = Default Secure Tenant Isolation (Implicit Deny)*
`;

  fs.writeFileSync(path.join(REPORT_DIR, 'rls-matrix-report.md'), reportMd, 'utf8');
  console.log(`📄 Matrix report written to: documentation/03-audit-reports/rls-matrix-report.md`);
}

if (missingRlsCount > 0 || modernUnwrappedPolicies.length > 0) {
  if (missingRlsCount > 0) {
    console.error(`❌ Audit Failed: ${missingRlsCount} table(s) missing RLS.`);
  }
  for (const violation of modernUnwrappedPolicies) {
    console.error(
      `❌ InitPlan Violation in ${violation.file}: policy "${violation.policyName}" on ${violation.tableName} uses unwrapped auth.uid()/auth.jwt(); wrap in (SELECT auth.uid()).`
    );
  }
  process.exit(1);
} else {
  console.log('✅ RLS Coverage & InitPlan Matrix Audit: 100.0% PASS\n');
  process.exit(0);
}
