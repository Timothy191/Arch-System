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
 * @file tools/scripts/quality-gate-complexity.cjs
 * @brief QG-X: Code complexity gate — enforces cyclomatic complexity ≤ 8 and
 *        function length ≤ 50 lines on changed TypeScript/JavaScript files.
 *
 * Trigger point: pre-commit (via QG-1) and pre-merge (via QG-3).
 * Blocking: Yes — any function exceeding thresholds fails the gate.
 *
 * Usage: node tools/scripts/quality-gate-complexity.cjs [--staged | --all | --files <file>...]
 *
 * Measurable criteria:
 *   - Cyclomatic complexity per function <= 8 (1 base + 1 per decision point)
 *   - Function body length <= 50 lines (exclusive of comments/blank lines)
 *   - Zero functions exceeding either threshold across scanned files
 */

'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const EVIDENCE_DIR = path.join(ROOT, '.ci-local');
const EVIDENCE_PATH = path.join(EVIDENCE_DIR, 'qg-complexity-evidence.json');

const MAX_COMPLEXITY = 8;
const MAX_FUNCTION_LINES = 50;

let failures = 0;
const results = [];

function run(name, ok, detail = '') {
  const status = ok ? 'PASSED' : 'FAILED';
  results.push({ name, status, detail });
  if (!ok) {
    failures += 1;
    console.error(`\n❌ [QG-COMPLEXITY FAIL] ${name}${detail ? `\n  ${detail}` : ''}`);
  } else {
    console.log(`✅ [QG-COMPLEXITY PASS] ${name}`);
  }
}

// ── File selection ─────────────────────────────────────────────────────────

const args = process.argv.slice(2);
let targetFiles = [];

if (args.includes('--all')) {
  targetFiles = execFileSync('git', ['ls-files', '*.ts', '*.tsx', '*.js', '*.jsx'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .trim()
    .split('\n')
    .filter(Boolean);
} else if (args.includes('--staged')) {
  targetFiles = execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACM'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .trim()
    .split('\n')
    .filter(Boolean);
} else {
  const filesIdx = args.indexOf('--files');
  if (filesIdx >= 0) {
    targetFiles = args.slice(filesIdx + 1);
  }
}

targetFiles = targetFiles.filter(
  (f) => f.endsWith('.ts') || f.endsWith('.tsx') || f.endsWith('.js') || f.endsWith('.jsx')
);

if (targetFiles.length === 0) {
  console.log('ℹ️ [QG-COMPLEXITY] No TypeScript/JavaScript files to scan — gate passes trivially.');
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  const evidence = {
    gate: 'QG-COMPLEXITY',
    name: 'Code Complexity Gate',
    stage: 'pre-commit / pre-merge',
    enforcedAt: 'git commit (QG-1) / CI PR (QG-3)',
    criteria: {
      maxCyclomaticComplexity: MAX_COMPLEXITY,
      maxFunctionLines: MAX_FUNCTION_LINES,
    },
    scannedFiles: 0,
    functionsFound: 0,
    violations: [],
    runId: `qg-complexity_${new Date().toISOString().replace(/[:.-]/g, '')}`,
    startedAt: new Date().toISOString(),
    overallStatus: 'PASSED',
    totalChecks: 1,
    passedChecks: 1,
    failedChecks: 0,
    results: [{ name: 'Complexity scan', status: 'PASSED', detail: 'No files to scan' }],
  };
  fs.writeFileSync(EVIDENCE_PATH, JSON.stringify(evidence, null, 2) + '\n', 'utf8');
  console.log('\n========================================================');
  console.log('🔍 [QG-COMPLEXITY] 1/1 checks passed');
  console.log('📋 Overall: PASSED');
  console.log('📄 Evidence:', EVIDENCE_PATH);
  console.log('========================================================\n');
  process.exit(0);
}

// ── Complexity analysis (ast-grep based) ───────────────────────────────────

function countDecisionPoints(code) {
  let count = 0;
  const lines = code.split('\n');

  for (const line of lines) {
    const trimmed = line.trim();
    const clean = trimmed.replace(/'[^']*'|"[^"]*"|`[^`]*`/g, '');

    if (/\bif\b/.test(clean)) count += 1;
    if (/\belse\s+if\b/.test(clean)) count += 1;
    if (/\belse\b/.test(clean) && !/\belse\s+if\b/.test(clean)) count += 1;
    if (/\bswitch\b/.test(clean)) count += 1;
    if (/\bcase\b/.test(clean)) count += 1;
    if (/\bdefault\b/.test(clean)) count += 1;
    if (/\bfor\b/.test(clean)) count += 1;
    if (/\bwhile\b/.test(clean)) count += 1;
    if (/\bdo\b/.test(clean)) count += 1;
    if (/\bcatch\b/.test(clean)) count += 1;
    const ternaryMatches = clean.match(/\?[^:]*:/g);
    if (ternaryMatches) count += ternaryMatches.length;
    count += (clean.match(/&&/g) || []).length;
    count += (clean.match(/\|\|/g) || []).length;
  }

  return count;
}

function stripComments(source) {
  const chars = source.split('');
  let inString = false;
  let stringChar = '';
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const next = chars[i + 1];

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      else chars[i] = ' ';
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        chars[i] = ' ';
        chars[i + 1] = ' ';
        i += 1;
        inBlockComment = false;
      } else if (ch !== '\n') {
        chars[i] = ' ';
      }
      continue;
    }
    if (inString) {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === stringChar) inString = false;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      inString = true;
      stringChar = ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      inLineComment = true;
      chars[i] = ' ';
      chars[i + 1] = ' ';
      i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      chars[i] = ' ';
      chars[i + 1] = ' ';
      i += 1;
    }
  }
  return chars.join('');
}

function analyzeFile(filePath) {
  const fullPath = path.join(ROOT, filePath);
  let code;
  try {
    code = fs.readFileSync(fullPath, 'utf8');
  } catch (err) {
    return { file: filePath, error: err.message, functions: [], violations: [] };
  }

  const violations = [];
  const functions = [];

  // Length-preserving strip keeps comment text out of brace matching without
  // shifting offsets or mangling string literals that contain `//` (URLs, DSNs).
  const codeNoComments = stripComments(code);

  const fnRegex =
    /(?:^|\n|\s)(?:(?:async\s+)?(?:function\s+([\w$]+))|(?:(?:const|let|var)\s+([\w$]+)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[\w$]+)\s*=>)|(?:([\w$]+)\s*\([^)]*\)\s*\{))/g;

  let match;
  while ((match = fnRegex.exec(codeNoComments)) !== null) {
    const fnName = match[1] || match[2] || match[3] || '<anonymous>';
    const openBraceIdx = codeNoComments.indexOf('{', match.index);
    if (openBraceIdx === -1) continue;

    let depth = 0;
    let closeBraceIdx = -1;
    let inString = false;
    let stringChar = '';
    for (let i = openBraceIdx; i < codeNoComments.length; i++) {
      const ch = codeNoComments[i];
      if (inString) {
        if (ch === stringChar && codeNoComments[i - 1] !== '\\') inString = false;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === '`') {
        inString = true;
        stringChar = ch;
        continue;
      }
      if (ch === '{') depth += 1;
      if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          closeBraceIdx = i;
          break;
        }
      }
    }

    if (closeBraceIdx === -1) continue;

    const fnBody = codeNoComments.slice(openBraceIdx + 1, closeBraceIdx);
    const fnStartLineNum = code.slice(0, openBraceIdx).split('\n').length;
    const fnEndLineNum = code.slice(0, closeBraceIdx).split('\n').length;
    const bodyLines = fnBody.split('\n');

    let codeLines = 0;
    for (const bodyLine of bodyLines) {
      const t = bodyLine.trim();
      if (t.length > 0 && !t.startsWith('//') && !t.startsWith('*') && t !== '*/') {
        codeLines += 1;
      }
    }

    const complexity = 1 + countDecisionPoints(fnBody);

    functions.push({
      name: fnName,
      file: filePath,
      startLine: fnStartLineNum,
      endLine: fnEndLineNum,
      complexity,
      lines: codeLines,
    });

    const vio = [];
    if (complexity > MAX_COMPLEXITY) {
      vio.push(`cyclomatic complexity ${complexity} > ${MAX_COMPLEXITY}`);
    }
    if (codeLines > MAX_FUNCTION_LINES) {
      vio.push(`length ${codeLines} lines > ${MAX_FUNCTION_LINES}`);
    }
    if (vio.length > 0) {
      violations.push({ name: fnName, file: filePath, startLine: fnStartLineNum, violations: vio });
    }
  }

  return { file: filePath, functions, violations };
}

// ── Run analysis ───────────────────────────────────────────────────────────

const allFunctions = [];
const allViolations = [];

for (const file of targetFiles) {
  const result = analyzeFile(file);
  allFunctions.push(...result.functions);
  allViolations.push(...result.violations);
}

const totalFunctions = allFunctions.length;
const totalViolations = allViolations.length;

run(
  'Cyclomatic complexity <= 8',
  totalViolations === 0,
  totalViolations > 0
    ? `${totalViolations} function(s) exceed complexity or length thresholds.`
    : `${totalFunctions} function(s) scanned, all within thresholds (complexity <= ${MAX_COMPLEXITY}, length <= ${MAX_FUNCTION_LINES} lines).`
);

for (const v of allViolations) {
  run(`Function ${v.name} (${v.file}:${v.startLine})`, false, v.violations.join('; '));
}

// ── Summary ────────────────────────────────────────────────────────────────

fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const passed = results.filter((r) => r.status === 'PASSED').length;
const total = results.length;

const evidence = {
  gate: 'QG-COMPLEXITY',
  name: 'Code Complexity Gate',
  stage: 'pre-commit / pre-merge',
  enforcedAt: 'git commit (QG-1) / CI PR (QG-3)',
  criteria: {
    maxCyclomaticComplexity: MAX_COMPLEXITY,
    maxFunctionLines: MAX_FUNCTION_LINES,
  },
  scannedFiles: targetFiles.length,
  functionsFound: totalFunctions,
  violations: allViolations,
  runId: `qg-complexity_${new Date().toISOString().replace(/[:.-]/g, '')}`,
  startedAt: new Date().toISOString(),
  overallStatus: failures === 0 ? 'PASSED' : 'FAILED',
  totalChecks: total,
  passedChecks: passed,
  failedChecks: failures,
  results,
};
fs.writeFileSync(EVIDENCE_PATH, JSON.stringify(evidence, null, 2) + '\n', 'utf8');

console.log('\n========================================================');
console.log(`🔍 [QG-COMPLEXITY] ${passed}/${total} checks passed`);
console.log(`📋 Overall: ${evidence.overallStatus}`);
console.log(`📄 Evidence: ${EVIDENCE_PATH}`);
console.log('========================================================\n');

process.exit(failures === 0 ? 0 : 1);
