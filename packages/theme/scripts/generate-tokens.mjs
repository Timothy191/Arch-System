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
 * generate-tokens.mjs
 * Arch System — Token Generation Script
 *
 * Parses packages/theme/src/css/variables.css and emits a typed TypeScript
 * token map at packages/theme/src/tokens/generated.ts.
 *
 * Run: node packages/theme/scripts/generate-tokens.mjs
 * Turbo task: "codegen" → runs before build
 */

import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const CSS_SRC = resolve(ROOT, 'src/css/variables.css');
const OUT = resolve(ROOT, 'src/tokens/generated.ts');

const css = readFileSync(CSS_SRC, 'utf8');

const SHADCN_HSL_KEYS = new Set([
  'background',
  'foreground',
  'card',
  'card-foreground',
  'popover',
  'popover-foreground',
  'primary',
  'primary-foreground',
  'secondary',
  'secondary-foreground',
  'muted',
  'muted-foreground',
  'accent',
  'accent-foreground',
  'destructive',
  'destructive-foreground',
  'border',
  'input',
  'ring',
  'chart-1',
  'chart-2',
  'chart-3',
  'chart-4',
  'chart-5',
]);

function toCamelCase(key) {
  return key.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase());
}

/** Extract shadcn HSL components (--primary: 240 6% 10%;) */
function extractHsl(cssText) {
  const hsl = {};
  for (const line of cssText.split('\n')) {
    const match = line.match(/^\s*--([\w-]+)\s*:\s*([^;/]+)\s*;/);
    if (!match) continue;
    const [, name, rawValue] = match;
    if (!SHADCN_HSL_KEYS.has(name)) continue;
    hsl[toCamelCase(name)] = rawValue.trim();
  }
  return hsl;
}

/** Extract all --token: value; pairs from the :root block */
function extractTokens(cssText) {
  const tokens = {
    color: {
      bg: {},
      border: {},
      text: {},
      accent: {},
      mac: {},
      glass: {},
      vibrancy: {},
    },
    primitives: {},
    hsl: extractHsl(cssText),
    shadow: {},
    radius: {},
    wave: {},
  };

  const declPattern = /^\s*(--[\w-]+)\s*:\s*([^;]+);/gm;
  const lines = [];
  let declMatch = declPattern.exec(cssText);
  while (declMatch) {
    // Collapse wrapping whitespace so multi-line declarations (long shadow
    // stacks) resolve to a single token value instead of being skipped.
    lines.push([declMatch[1], declMatch[2].replace(/\s+/g, ' ').trim()]);
    declMatch = declPattern.exec(cssText);
  }
  for (const [name, value] of lines) {
    // Capture primitives
    if (name.startsWith('--arch') || name === '--white') {
      const key = name.replace('--', '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      tokens.primitives[key] = value;
      continue;
    }

    // Categorize by name prefix
    if (name.startsWith('--bg-')) {
      const key = name.replace('--bg-', '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      tokens.color.bg[key] = `var(${name})`;
    } else if (name.startsWith('--border-')) {
      const key = name.replace('--border-', '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      tokens.color.border[key] = `var(${name})`;
    } else if (name.startsWith('--text-')) {
      const key = name.replace('--text-', '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      tokens.color.text[key] = `var(${name})`;
    } else if (name.startsWith('--accent-')) {
      const key = name.replace('--accent-', '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      tokens.color.accent[key] = `var(${name})`;
    } else if (name.startsWith('--mac-')) {
      const key = name.replace('--mac-', '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      tokens.color.mac[key] = `var(${name})`;
    } else if (name.startsWith('--glass-')) {
      const key = name.replace('--glass-', '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      tokens.color.glass[key] = `var(${name})`;
    } else if (name === '--vibrancy-surface' || name === '--vibrancy-border') {
      const key = name.replace('--vibrancy-', '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      tokens.color.vibrancy[key] = `var(${name})`;
    } else if (name.startsWith('--shadow-')) {
      const key = name.replace('--shadow-', '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      tokens.shadow[key] = `var(${name})`;
    } else if (name.startsWith('--radius-')) {
      const key = name.replace('--radius-', '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      tokens.radius[key] = `var(${name})`;
    } else if (name.startsWith('--wave-')) {
      const key = name.replace('--wave-', '').replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      tokens.wave[key] = value; // wave tokens are numbers, keep raw value
    }
  }
  return tokens;
}

function renderObject(obj, indent = 2) {
  const pad = ' '.repeat(indent);
  const innerPad = ' '.repeat(indent + 2);
  const entries = Object.entries(obj);
  if (entries.length === 0) return '{}';
  const lines = entries.map(([k, v]) => {
    if (typeof v === 'object') {
      return `${innerPad}${k}: ${renderObject(v, indent + 2)},`;
    }
    return `${innerPad}${k}: ${JSON.stringify(v)},`;
  });
  return `{\n${lines.join('\n')}\n${pad}}`;
}

const tokens = extractTokens(css);

const output = `/**
 * generated.ts — AUTO-GENERATED. DO NOT EDIT.
 *
 * Generated by: packages/theme/scripts/generate-tokens.mjs
 * Source:       packages/theme/src/css/variables.css
 *
 * Re-run with: node packages/theme/scripts/generate-tokens.mjs
 * Or via Turbo: pnpm --filter @repo/theme codegen
 *
 * This file provides typed \`var(--token)\` references for use in:
 * - Framer Motion style props
 * - Canvas/WebGL drawing
 * - Runtime style injection
 *
 * For static Tailwind usage, use the className utilities instead
 * (e.g. \`text-[var(--text-heading)]\` or \`shadow-card\`).
 */

export const tokens = ${renderObject(tokens, 0)} as const;

export type Tokens = typeof tokens;
export type ColorTokens = typeof tokens.color;
export type PrimitiveTokens = typeof tokens.primitives;
export type HslTokens = typeof tokens.hsl;
export type ShadowTokens = typeof tokens.shadow;
export type RadiusTokens = typeof tokens.radius;
`;

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, output, 'utf8');

// AGENT-TRACE: `renderObject` emits values via JSON.stringify, so the raw output uses
// double quotes while the repository canonicalizes on single quotes. Biome owns that
// layout decision, so hand the file to it rather than hand-rolling a quote serializer
// (which would have to re-implement escaping and line-width rules).
// This script is the LAST writer in the `codegen` chain (sd.config.mjs && this), so the
// format step must live here — adding OUT to sd.config.mjs's generatedFiles list would be
// immediately undone. Skipped on Vercel for the same reason as sd.config.mjs: npx biome
// resolution crashes there.
if (!process.env.VERCEL) {
  try {
    execSync(`npx biome format --write ${OUT}`, { stdio: 'ignore' });
  } catch (_err) {
    console.warn(`⚠️ Warning: Could not format ${OUT} with Biome.`);
  }
}

console.log(`✅  Token map generated → ${OUT.replace(process.cwd(), '.')}`);
