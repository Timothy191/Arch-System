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
 * @fileoverview Compiles architectural and dependency boundary policies into ESLint configurations.
 * Usage: node tools/repo/policy-compiler.cjs [--check]
 */
/**
 * Policy SSoT Compiler (CommonJS runtime)
 *
 * This compiler is the direct Single Source of Truth (SSoT) for architectural boundaries and rules,
 * generating:
 *   - tools/repo/policy/dependency.rules.json
 *   - tools/repo/policy/architecture.rules.json
 *   - tools/repo/policy/security.checks.json
 *   - tools/repo/policy/intent-map.json
 *   - tools/repo/policy/eslint-boundaries.generated.cjs
 *
 * Run via: pnpm policy:gen
 * Check via: pnpm policy:check (fails if drift detected)
 */

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const POLICY_VERSION = '1.0.0';

const DEPENDENCY_RULES = [
  // Forbidden: apps must not reach into the database internals
  {
    sourceTag: 'scope:app',
    targetTag: 'scope:package:db-internal',
    allowed: false,
    reason: 'apps/* must not import packages/database directly; use packages/supabase client',
  },
  {
    sourceTag: 'scope:app',
    targetTag: 'scope:package:db',
    allowed: false,
    reason: 'apps/* must not import packages/database directly; use packages/supabase client',
  },

  // Forbidden: UI components must remain pure (no data layer)
  {
    sourceTag: 'scope:package:ui',
    targetTag: 'scope:package:db',
    allowed: false,
    reason: 'UI components must be pure; no data layer access',
  },
  {
    sourceTag: 'scope:package:ui',
    targetTag: 'scope:package:db-internal',
    allowed: false,
    reason: 'UI must not reach database internals',
  },
  {
    sourceTag: 'scope:package:ui',
    targetTag: 'scope:package:supabase',
    allowed: false,
    reason: 'UI is presentational; data fetching belongs in features/',
  },

  // Forbidden: theme is consumed by UI, not the other way around
  {
    sourceTag: 'scope:package:theme',
    targetTag: 'scope:package:ui',
    allowed: false,
    reason: 'Theme must not depend on UI; theme is consumed by UI',
  },
  {
    sourceTag: 'scope:package:theme',
    targetTag: 'scope:package:supabase',
    allowed: false,
    reason: 'Theme must not depend on Supabase',
  },
  {
    sourceTag: 'scope:package:theme',
    targetTag: 'scope:package:db',
    allowed: false,
    reason: 'Theme must not depend on database',
  },
  {
    sourceTag: 'scope:package:theme',
    targetTag: 'scope:app',
    allowed: false,
    reason: 'Theme must not depend on apps/*',
  },

  // Forbidden: tools/* are build-time scripts; cannot import apps/* at runtime
  {
    sourceTag: 'scope:tool',
    targetTag: 'scope:app',
    allowed: false,
    reason: 'tools/* are build-time scripts; cannot import apps/* at runtime',
  },
  {
    sourceTag: 'scope:tool',
    targetTag: 'scope:package:supabase',
    allowed: false,
    reason: 'tools/* must not import runtime server/client code',
  },

  // Allow: apps may import any other package except those forbidden above
  // (apps are not restricted to a single package — they compose many)

  // Allow: packages may import other packages except forbidden combinations
  {
    sourceTag: 'scope:package',
    targetTag: 'scope:app',
    allowed: false,
    reason: 'packages/* must not depend on apps/* (inversion of dependency)',
  },

  // Forbidden: feature libraries must not depend on apps/* or database internals
  {
    sourceTag: 'scope:feature',
    targetTag: 'scope:app',
    allowed: false,
    reason: 'libs/features/* must not depend on apps/* (inversion of dependency)',
  },
  {
    sourceTag: 'scope:feature',
    targetTag: 'scope:package:db-internal',
    allowed: false,
    reason:
      'libs/features/* must not import packages/database directly; use packages/supabase client',
  },
  {
    sourceTag: 'scope:feature',
    targetTag: 'scope:package:db',
    allowed: false,
    reason:
      'libs/features/* must not import packages/database directly; use packages/supabase client',
  },
];

const REQUIRED_CHECKS = [
  {
    projectType: 'app',
    targets: ['build', 'lint', 'type-check', 'test'],
    blocking: true,
  },
  {
    projectType: 'package',
    targets: ['build', 'lint', 'type-check'],
    blocking: true,
  },
  { projectType: 'tool', targets: ['lint', 'type-check'], blocking: false },
];

const INTENT_CAPABILITIES = [
  {
    name: 'authentication',
    allowedClients: ['scope:app', 'scope:package:supabase'],
    dbAccess: true,
    auditRequired: true,
    description: 'User authentication via Supabase Auth',
  },
  {
    name: 'authorization',
    allowedClients: ['scope:app', 'scope:package:supabase'],
    dbAccess: true,
    auditRequired: true,
    description: 'Role and department-based access control via employees table',
  },
  {
    name: 'database-access',
    allowedClients: ['scope:package:supabase', 'scope:package:db'],
    dbAccess: true,
    auditRequired: false,
    description: 'Direct database access (must go through supabase or database packages)',
  },
  {
    name: 'ai-orchestration',
    allowedClients: ['scope:app', 'scope:package'],
    dbAccess: true,
    auditRequired: true,
    description: 'LangGraph AI agent; only portal and agent packages can orchestrate',
  },
  {
    name: 'design-tokens',
    allowedClients: ['scope:app', 'scope:package:ui', 'scope:package:theme', 'scope:feature'],
    dbAccess: false,
    auditRequired: false,
    description: 'OKLCH design tokens from @repo/theme',
  },
  {
    name: 'ui-rendering',
    allowedClients: ['scope:app', 'scope:package:ui', 'scope:feature'],
    dbAccess: false,
    auditRequired: false,
    description: 'React components and shadcn primitives',
  },
];

const SECURITY_CHECKS = [
  {
    id: 'no-eval',
    rule: 'No eval() or Function() constructor',
    // Excludes method calls such as redis.eval() (server-side Lua); bare eval()
    // and global-object eval remain banned.
    pattern:
      '(?<![.\\w$]|async\\s)eval\\s*\\([^)]+\\)|\\b(?:window|globalThis|self|global)\\.eval\\s*\\(|\\bnew\\s+Function\\s*\\(',
    paths: [
      'apps/**/*.{ts,tsx,js,jsx}',
      'packages/**/*.{ts,tsx,js,jsx}',
      'libs/**/*.{ts,tsx,js,jsx}',
      'workers/**/*.{ts,tsx,js,jsx}',
    ],
    severity: 'error',
    enforceAt: ['ci', 'local'],
  },
  {
    id: 'no-sql-concat',
    rule: 'No string-concatenated SQL queries',
    pattern: '`\\s*(SELECT|INSERT|UPDATE|DELETE).*\\$\\{',
    paths: ['apps/**/*.{ts,tsx}', 'packages/**/*.{ts,tsx}', 'libs/**/*.{ts,tsx}'],
    severity: 'error',
    enforceAt: ['ci', 'local'],
  },
  {
    id: 'no-raw-rls-disable',
    rule: 'No RLS disabled in migrations',
    pattern: 'ALTER\\s+TABLE.*DISABLE\\s+ROW\\s+LEVEL\\s+SECURITY',
    paths: ['packages/database/migrations/**'],
    severity: 'error',
    enforceAt: ['ci', 'local'],
  },
  {
    id: 'no-hardcoded-secrets',
    rule: 'No hardcoded API keys or tokens',
    pattern: '(sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})',
    paths: [
      'apps/**/*.{ts,tsx,js,jsx}',
      'packages/**/*.{ts,tsx,js,jsx}',
      'libs/**/*.{ts,tsx,js,jsx}',
      'workers/**/*.{ts,tsx,js,jsx}',
    ],
    severity: 'error',
    enforceAt: ['ci', 'local'],
  },
  {
    id: 'no-console-log',
    rule: 'No console.log statements in production code',
    pattern: 'console\\.log\\s*\\(',
    paths: ['apps/portal/**/*.{ts,tsx}'],
    severity: 'warning',
    enforceAt: ['local'],
  },
  {
    id: 'no-mutable-search-path',
    rule: 'PL/pgSQL functions must explicitly set search_path',
    pattern: 'CREATE\\s+(OR\\s+REPLACE\\s+)?FUNCTION(?!.*SET\\s+search_path)',
    paths: ['packages/database/migrations/*.sql'],
    severity: 'warning',
    enforceAt: ['ci', 'local'],
  },
  {
    id: 'require-extension-schema',
    rule: 'Extensions created in migrations must specify SCHEMA extensions',
    pattern:
      'CREATE\\s+EXTENSION\\s+(?!.*SCHEMA\\s+extensions)(?!.*(uuid-ossp|vector|pg_cron|vectorscale|pgcrypto|pg_net|pg_stat_statements))',
    paths: ['packages/database/migrations/*.sql'],
    severity: 'warning',
    enforceAt: ['ci', 'local'],
  },
];

const CHECK_MODE = process.argv.includes('--check');
const OUTPUT_DIR = path.join(__dirname, 'policy');

if (!fs.existsSync(OUTPUT_DIR)) {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

/**
 * Strips volatile generatedAt field from policy object to allow deterministic drift checks.
 *
 * @param {object} o - The policy object.
 * @returns {object} Copy of the object without the volatile field.
 */
function stripVolatile(o) {
  const copy = JSON.parse(JSON.stringify(o));
  if (copy.generatedAt) delete copy.generatedAt;
  return copy;
}

/**
 * Either writes policy content to the target file path, or compares it with the existing content
 * depending on check mode.
 *
 * @param {string} filePath - Absolute path to target file.
 * @param {string} content - Expected JSON/file content.
 * @returns {boolean} True if write succeeded or check passed (no drift), false otherwise.
 */
function writeOrCheck(filePath, content) {
  if (CHECK_MODE) {
    if (!fs.existsSync(filePath)) {
      console.error(`❌ Missing: ${filePath}`);
      return false;
    }
    const existing = stripVolatile(JSON.parse(fs.readFileSync(filePath, 'utf-8')));
    const incoming = stripVolatile(JSON.parse(content));
    if (JSON.stringify(existing, null, 2) !== JSON.stringify(incoming, null, 2)) {
      console.error(`❌ Drift detected: ${filePath}`);
      return false;
    }
    console.log(`✓ ${filePath}`);
    return true;
  } else {
    if (fs.existsSync(filePath)) {
      try {
        const existing = stripVolatile(JSON.parse(fs.readFileSync(filePath, 'utf-8')));
        const incoming = stripVolatile(JSON.parse(content));
        if (JSON.stringify(existing, null, 2) === JSON.stringify(incoming, null, 2)) {
          console.log(`✓ Unchanged ${filePath}`);
          return true;
        }
      } catch {
        // Re-write malformed or non-JSON file
      }
    }
    fs.writeFileSync(filePath, content, 'utf-8');
    console.log(`✓ Generated ${filePath}`);
    return true;
  }
}

const _JSON_FILES = [
  'dependency.rules.json',
  'architecture.rules.json',
  'security.checks.json',
  'intent-map.json',
];

const timestamp = new Date().toISOString();
let allOk = true;

/**
 * Wraps policy payload with metadata (version and timestamp) and converts it to JSON format.
 *
 * @param {object} data - Policy payload rules/checks/capabilities.
 * @returns {string} Formatted JSON string.
 */
function generateJson(data) {
  return `${JSON.stringify({ version: POLICY_VERSION, generatedAt: timestamp, ...data }, null, 2)}\n`;
}

const jsonOutputs = [
  ['dependency.rules.json', { rules: DEPENDENCY_RULES }],
  ['architecture.rules.json', { checks: REQUIRED_CHECKS }],
  ['security.checks.json', { checks: SECURITY_CHECKS }],
];

for (const [name, data] of jsonOutputs) {
  allOk &= writeOrCheck(path.join(OUTPUT_DIR, name), generateJson(data));
}

const intentMap = {};
for (const cap of INTENT_CAPABILITIES) {
  intentMap[cap.name] = {
    allowedClients: cap.allowedClients,
    dbAccess: cap.dbAccess,
    auditRequired: cap.auditRequired,
    description: cap.description,
  };
}
allOk &= writeOrCheck(
  path.join(OUTPUT_DIR, 'intent-map.json'),
  generateJson({ capabilities: intentMap })
);

const elementTypes = [
  { type: 'scope:app', pattern: 'apps/*' },
  { type: 'scope:package:db-internal', pattern: 'packages/database/**' },
  { type: 'scope:package:db', pattern: 'packages/database' },
  { type: 'scope:package:supabase', pattern: 'packages/supabase' },
  { type: 'scope:package:ui', pattern: 'packages/ui' },
  { type: 'scope:package:theme', pattern: 'packages/theme' },
  { type: 'scope:package', pattern: 'packages/*' },
  { type: 'scope:feature', pattern: 'libs/features/*/*' },
  { type: 'scope:package', pattern: 'libs/shared/*' },
  { type: 'scope:tool', pattern: 'tools/*' },
];

const boundaryRules = DEPENDENCY_RULES.map((r) => {
  if (r.allowed) {
    return {
      from: r.sourceTag,
      allow: [r.targetTag],
    };
  }
  return {
    from: r.sourceTag,
    disallow: [r.targetTag],
    message: r.reason,
  };
});

const eslintContent = `// GENERATED FROM tools/repo/policy-compiler.cjs — DO NOT EDIT
// Run 'pnpm policy:gen' to regenerate.

module.exports = {
  plugins: ['boundaries'],
  settings: {
    'boundaries/elements': ${JSON.stringify(elementTypes, null, 6)},
    'boundaries/ignore': [
      '**/*.test.{ts,tsx,js,jsx}',
      '**/*.spec.{ts,tsx,js,jsx}',
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      '**/.turbo/**'
    ]
  },
  rules: {
    'boundaries/element-types': [
      'error',
      {
        default: 'allow',
        rules: ${JSON.stringify(boundaryRules, null, 8)},
      },
    ],
  },
};
`;

// Check mode: compare eslint file literally (no timestamp in CJS).
if (CHECK_MODE) {
  const eslintPath = path.join(OUTPUT_DIR, 'eslint-boundaries.generated.cjs');
  if (!fs.existsSync(eslintPath)) {
    console.error(`❌ Missing: ${eslintPath}`);
    allOk = false;
  } else if (fs.readFileSync(eslintPath, 'utf-8') !== eslintContent) {
    console.error(`❌ Drift detected: ${eslintPath}`);
    allOk = false;
  } else {
    console.log(`✓ ${eslintPath}`);
  }
} else {
  const eslintPath = path.join(OUTPUT_DIR, 'eslint-boundaries.generated.cjs');
  if (fs.existsSync(eslintPath) && fs.readFileSync(eslintPath, 'utf-8') === eslintContent) {
    console.log(`✓ Unchanged ${eslintPath}`);
  } else {
    fs.writeFileSync(eslintPath, eslintContent, 'utf-8');
    console.log(`✓ Generated ${eslintPath}`);
  }
}

if (CHECK_MODE && !allOk) {
  console.error('\n🔴 DRIFT DETECTED. Run `pnpm policy:gen` locally and commit generated files.');
  process.exit(1);
}

if (!CHECK_MODE) {
  const jsonPaths = _JSON_FILES.map((name) => path.join(OUTPUT_DIR, name));
  spawnSync('pnpm', ['exec', 'biome', 'format', '--write', ...jsonPaths], {
    cwd: path.resolve(__dirname, '..', '..'),
    stdio: 'ignore',
  });
  console.log(`\n✅ All 5 policy files generated.`);
  console.log(
    'Next: git add tools/repo/policy/ tools/repo/policy-compiler.cjs package.json and commit.'
  );
}
