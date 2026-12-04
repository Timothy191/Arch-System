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
 * AI & Agentic Content Auditor
 *
 * Audits and reviews all agentic configuration files, skills, rules,
 * MCP definitions, root agent directives, and package-level AGENT_TRACER.md files.
 *
 * Checks:
 *   1. .agents/rules/ integrity (non-empty markdown, structured guidelines)
 *   2. Agent skill integrity in .agents/skills/ and .qoder/skills/ (SKILL.md presence,
 *      YAML frontmatter name & description)
 *   3. .agents/mcp_config.json (JSON syntax & server configurations)
 *   4. AGENT_TRACER.md coverage across all workspace packages, apps, and libraries
 *   5. Root agent directives (AGENTS.md, GEMINI.md, CLAUDE.md)
 *
 * Run: node tools/audits/audit-agentic-content.cjs
 *      node tools/audits/audit-agentic-content.cjs --check   (verify only; never writes)
 * Exit code: 0 (pass) or 1 (fail)
 *
 * Idempotency contract: the emitted report is a pure function of the audited
 * inputs. It carries no wall-clock timestamp, and its markdown matches the
 * repository's prettier/markdownlint canonical layout — so re-running this
 * auditor on an unchanged tree rewrites nothing and leaves `git status` clean.
 * Generation provenance lives in `git log -1 -- documentation/03-audit-reports/`.
 */

const fs = require('node:fs');
const path = require('node:path');
const { getActiveSkillDirectories } = require('./active-skill-directories.cjs');
const { validateSkillDirectory } = require('./validate-agent-skill.cjs');

const ROOT = path.resolve(__dirname, '..', '..');
const AGENTS_DIR = path.join(ROOT, '.agents');
const REPORT_DIR = path.join(ROOT, 'documentation', '03-audit-reports');
const REPORT_PATH = path.join(REPORT_DIR, 'agentic-audit-report.md');

/** When set, the auditor validates the on-disk report instead of rewriting it. */
const CHECK_ONLY = process.argv.includes('--check');

console.log('\n🤖 Initiating AI & Agentic Content Audit...\n');

const violations = [];
const warnings = [];

// ── 1. Audit .agents/rules/ ───────────────────────────────────────────────────
console.log('1️⃣  Auditing .agents/rules/ directives...');
const rulesDir = path.join(AGENTS_DIR, 'rules');
let rulesCount = 0;
if (fs.existsSync(rulesDir)) {
  const ruleFiles = fs.readdirSync(rulesDir).filter((f) => f.endsWith('.md'));
  ruleFiles.forEach((file) => {
    rulesCount++;
    const fullPath = path.join(rulesDir, file);
    const content = fs.readFileSync(fullPath, 'utf8').trim();
    if (content.length < 20) {
      violations.push({
        file: `.agents/rules/${file}`,
        type: 'EMPTY_RULE_FILE',
        description: 'Rule file is empty or lacks substantive content.',
      });
    }
  });
  console.log(`   ✓ Audited ${rulesCount} agent rule definitions.`);
} else {
  warnings.push({
    file: '.agents/rules',
    type: 'MISSING_RULES_DIR',
    description: 'No .agents/rules directory found.',
  });
}

// ── 2. Audit agent skills (.agents/skills + .qoder/skills) ────────────────────
console.log('2️⃣  Auditing agent skill packages (.agents/skills/, .qoder/skills)...');
const SKILL_ROOTS = ['.agents/skills', '.qoder/skills'];
const skillCounts = new Map();
let skillsCount = 0;
for (const skillRoot of SKILL_ROOTS) {
  const skillRootPath = path.join(ROOT, skillRoot);
  if (!fs.existsSync(skillRootPath)) {
    warnings.push({
      file: skillRoot,
      type: 'MISSING_SKILLS_DIR',
      description: `No ${skillRoot} directory found.`,
    });
    continue;
  }
  const skillEntries = getActiveSkillDirectories(
    fs.readdirSync(skillRootPath, { withFileTypes: true }),
    skillRootPath
  );
  skillEntries.forEach((entry) => {
    skillsCount++;
    const skillDir = path.join(skillRootPath, entry.name);
    const { errors, warnings: skillWarnings } = validateSkillDirectory(skillDir);
    for (const err of errors) {
      violations.push({
        file: `${skillRoot}/${entry.name}/SKILL.md`,
        type: err.type,
        description: err.description,
      });
    }
    for (const warn of skillWarnings) {
      warnings.push({
        file: `${skillRoot}/${entry.name}/SKILL.md`,
        type: warn.type,
        description: warn.description,
      });
    }
  });
  skillCounts.set(skillRoot, skillEntries.length);
  console.log(`   ✓ Audited ${skillEntries.length} skills in ${skillRoot}/.`);
}

// ── 3. Audit .agents/mcp_config.json ──────────────────────────────────────────
console.log('3️⃣  Auditing MCP server configurations...');
const mcpFile = path.join(AGENTS_DIR, 'mcp_config.json');
if (fs.existsSync(mcpFile)) {
  try {
    const raw = fs.readFileSync(mcpFile, 'utf8');
    const parsed = JSON.parse(raw);
    const serverCount = parsed.mcpServers ? Object.keys(parsed.mcpServers).length : 0;
    console.log(`   ✓ Validated MCP configuration with ${serverCount} configured server(s).`);
  } catch (err) {
    violations.push({
      file: '.agents/mcp_config.json',
      type: 'INVALID_JSON',
      description: `mcp_config.json is invalid JSON: ${err.message}`,
    });
  }
}

// ── 4. Audit Consolidated AGENT_TRACER.md Ledger & Naming Hygiene ─────────────
console.log('4️⃣  Auditing consolidated AGENT_TRACER.md ledger & naming hygiene...');
const consolidatedTracerFile = path.join(ROOT, 'AGENT_TRACER.md');
let tracerCount = 0;
if (fs.existsSync(consolidatedTracerFile)) {
  const content = fs.readFileSync(consolidatedTracerFile, 'utf8').trim();
  if (content.length < 100) {
    violations.push({
      file: 'AGENT_TRACER.md',
      type: 'INCOMPLETE_TRACER',
      description: 'AGENT_TRACER.md exists but lacks consolidated historical entries.',
    });
  } else {
    tracerCount = 1;
  }
} else {
  violations.push({
    file: 'AGENT_TRACER.md',
    type: 'MISSING_CONSOLIDATED_TRACER',
    description: 'Consolidated root AGENT_TRACER.md ledger is missing.',
  });
}

// Ensure no misspelled root tracer variants or distributed per-package AGENT_TRACER.md exist
const FORBIDDEN_ROOT_TRACER_NAMES = [
  `AGENTS-TRACER${'RS'}.md`,
  `AGENTS_TRACER${'RS'}.md`,
  `AGENT_TRACER${'RS'}.md`,
  'AGENTS_TRACER.md',
  'AGENTS-TRACER.md',
];
for (const forbiddenName of FORBIDDEN_ROOT_TRACER_NAMES) {
  if (fs.existsSync(path.join(ROOT, forbiddenName))) {
    violations.push({
      file: forbiddenName,
      type: 'MISSPELLED_TRACER_FILENAME',
      description: `Misspelled or non-canonical tracer file "${forbiddenName}" found. Use root "AGENT_TRACER.md" only.`,
    });
  }
}

const EXCLUDED_WALK_DIRS = new Set(['node_modules', '.next', 'dist', 'build', '.turbo', '.git']);
function findNestedTracerFiles(dirPath, found = []) {
  if (!fs.existsSync(dirPath)) return found;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (EXCLUDED_WALK_DIRS.has(entry.name)) continue;
      findNestedTracerFiles(path.join(dirPath, entry.name), found);
    } else if (entry.isFile() && /^AGENTS?[-_]TRACER.*\.md$/i.test(entry.name)) {
      found.push(path.relative(ROOT, path.join(dirPath, entry.name)).split(path.sep).join('/'));
    }
  }
  return found;
}

for (const scanSubdir of ['apps', 'packages', 'libs', 'tools', 'scripts']) {
  for (const nestedTracer of findNestedTracerFiles(path.join(ROOT, scanSubdir))) {
    violations.push({
      file: nestedTracer,
      type: 'DISTRIBUTED_TRACER_FORBIDDEN',
      description:
        'Distributed per-package tracer file found. Append exclusively to root AGENT_TRACER.md.',
    });
  }
}

// Enforce canonical file-naming conventions (.agents/rules/lexical-and-naming-governance.md §2)
const schemasDir = path.join(ROOT, 'packages', 'contract', 'src', 'schemas');
if (fs.existsSync(schemasDir)) {
  for (const file of fs.readdirSync(schemasDir)) {
    if (file === '_registry.ts' || file === 'codemap.md' || file.endsWith('.test.ts')) continue;
    if (!/^[a-z0-9-]+\.schema\.ts$/.test(file)) {
      violations.push({
        file: `packages/contract/src/schemas/${file}`,
        type: 'INVALID_SCHEMA_FILENAME',
        description: 'Contract schema files must follow kebab-case.schema.ts naming.',
      });
    }
  }
}

const typesDir = path.join(ROOT, 'packages', 'contract', 'src', 'types');
if (fs.existsSync(typesDir)) {
  for (const file of fs.readdirSync(typesDir)) {
    if (file === 'codemap.md' || file.endsWith('.test.ts')) continue;
    if (!/^[a-z0-9-]+\.types\.ts$/.test(file)) {
      violations.push({
        file: `packages/contract/src/types/${file}`,
        type: 'INVALID_TYPES_FILENAME',
        description: 'Contract type files must follow kebab-case.types.ts naming.',
      });
    }
  }
}

const migrationsDir = path.join(ROOT, 'packages', 'database', 'migrations');
if (fs.existsSync(migrationsDir)) {
  for (const file of fs.readdirSync(migrationsDir)) {
    if (!file.endsWith('.sql')) continue;
    if (!/^\d{3}_[a-z0-9_]+\.sql$/.test(file)) {
      violations.push({
        file: `packages/database/migrations/${file}`,
        type: 'INVALID_MIGRATION_FILENAME',
        description: 'SQL migrations must follow NNN_snake_case.sql naming.',
      });
    }
  }
}

console.log(`   ✓ Verified consolidated AGENT_TRACER.md ledger (${tracerCount} active SSoT file).`);

// ── 5. Audit Root Agent Directives ────────────────────────────────────────────
console.log('5️⃣  Auditing Root Directives (AGENTS.md, GEMINI.md, CLAUDE.md)...');
const ROOT_DOCS = ['AGENTS.md', 'GEMINI.md', 'CLAUDE.md'];
ROOT_DOCS.forEach((doc) => {
  const docPath = path.join(ROOT, doc);
  if (!fs.existsSync(docPath)) {
    violations.push({
      file: doc,
      type: 'MISSING_ROOT_DIRECTIVE',
      description: `Essential root AI instruction file "${doc}" is missing.`,
    });
  } else {
    const content = fs.readFileSync(docPath, 'utf8');
    if (content.length < 100) {
      violations.push({
        file: doc,
        type: 'EMPTY_ROOT_DIRECTIVE',
        description: `Root instruction file "${doc}" has insufficient content.`,
      });
    }
  }
});
console.log(`   ✓ Verified all ${ROOT_DOCS.length} root AI agent guidelines.`);

// ── 6. Audit Nested AGENTS.md Hygiene ─────────────────────────────────────────
console.log('6️⃣  Auditing nested AGENTS.md directives...');
const NESTED_DIRECTIVE_ROOTS = ['apps', 'packages', 'libs', 'docs', 'tools', 'scripts'];
const CANONICAL_MANDATE_HEADINGS = [
  '## Real-World Production Mandate',
  '## Anti-Assumption Mandate (CRITICAL)',
  '## Grounded Reasoning Mandate (CRITICAL)',
];
let nestedDirectiveCount = 0;

function findNestedAgentDirectives(dirPath, found = []) {
  if (!fs.existsSync(dirPath)) return found;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (EXCLUDED_WALK_DIRS.has(entry.name)) continue;
      findNestedAgentDirectives(path.join(dirPath, entry.name), found);
    } else if (entry.isFile() && /^AGENTS\.md$/.test(entry.name)) {
      found.push(path.relative(ROOT, path.join(dirPath, entry.name)).split(path.sep).join('/'));
    }
  }
  return found;
}

for (const scanRoot of NESTED_DIRECTIVE_ROOTS) {
  for (const nestedDirective of findNestedAgentDirectives(path.join(ROOT, scanRoot))) {
    nestedDirectiveCount++;
    const content = fs.readFileSync(path.join(ROOT, nestedDirective), 'utf8');
    for (const heading of CANONICAL_MANDATE_HEADINGS) {
      if (content.includes(heading)) {
        violations.push({
          file: nestedDirective,
          type: 'DUPLICATED_MANDATE',
          description: `Nested AGENTS.md restates "${heading.slice(3)}". Reference .agents/rules/ instead of copying shared mandates.`,
        });
      }
    }
  }
}
console.log(`   ✓ Verified ${nestedDirectiveCount} nested AGENTS.md directive(s).`);

// ── 7. Results Summary & Report Generation ────────────────────────────────────
console.log('\n==================================================');
console.log('📊 AI & Agentic Content Audit Results');
console.log('==================================================');

if (violations.length > 0) {
  console.error(`\n❌  ${violations.length} Critical Violation(s) Found:`);
  violations.forEach((v) => {
    console.error(`   [${v.type}] ${v.file} — ${v.description}`);
  });
} else {
  console.log('✅  0 Critical Violations. All AI & Agentic content is 100% compliant!');
}

if (warnings.length > 0) {
  console.warn(`\n⚠️   ${warnings.length} Advisory Notice(s):`);
  warnings.forEach((w) => {
    console.warn(`   [${w.type}] ${w.file} — ${w.description}`);
  });
}

const skillRootSummary =
  SKILL_ROOTS.filter((root) => skillCounts.has(root))
    .map((root) => `${skillCounts.get(root)} in \`${root}/\``)
    .join(', ') || 'none';

/**
 * Deterministic report body. Deliberately carries no wall-clock field: the
 * report must be a pure function of the audited inputs, or every invocation
 * rewrites it and the working tree can never be clean. Blank lines around
 * headings keep this byte-identical to the markdownlint/prettier canonical form.
 */
const reportMd = `# AI & Agentic Content Audit Report

## Summary Metrics

- **Agent Rules**: ${rulesCount} verified in \`.agents/rules/\`
- **Agent Skills**: ${skillsCount} verified (${skillRootSummary})
- **Workspace Tracers**: ${tracerCount} consolidated \`AGENT_TRACER.md\` ledger active
- **Root Directives**: ${ROOT_DOCS.join(', ')} validated
- **Nested Directives**: ${nestedDirectiveCount} scoped \`AGENTS.md\` addenda verified

## Critical Findings

${violations.length === 0 ? '✅ None' : violations.map((v) => `- **[${v.type}]** \`${v.file}\`: ${v.description}`).join('\n')}

## Advisories & Warnings

${warnings.length === 0 ? '✅ None' : warnings.map((w) => `- **[${w.type}]** \`${w.file}\`: ${w.description}`).join('\n')}
`;

const REPORT_REL = 'documentation/03-audit-reports/agentic-audit-report.md';
const previousMd = fs.existsSync(REPORT_PATH) ? fs.readFileSync(REPORT_PATH, 'utf8') : null;
const drifted = previousMd !== reportMd;

if (CHECK_ONLY) {
  if (drifted) {
    console.error(`\n❌ Report is stale: ${REPORT_REL}`);
    console.error('   Regenerate with: node tools/audits/audit-agentic-content.cjs');
    process.exit(1);
  }
  console.log(`\n📄 Report is up to date: ${REPORT_REL}`);
} else if (drifted) {
  if (!fs.existsSync(REPORT_DIR)) fs.mkdirSync(REPORT_DIR, { recursive: true });
  fs.writeFileSync(REPORT_PATH, reportMd, 'utf8');
  console.log(`\n📄 Report written to: ${REPORT_REL}`);
} else {
  // Byte-identical: skip the write so mtime and `git status` stay untouched.
  console.log(`\n📄 Report unchanged: ${REPORT_REL}`);
}

const score = violations.length === 0 ? 100.0 : Math.max(0, 100.0 - violations.length * 15);
console.log(`🎯 Agentic Compliance Score: ${score.toFixed(1)}%`);
console.log('==================================================\n');

process.exit(violations.length > 0 ? 1 : 0);
