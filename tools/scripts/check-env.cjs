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

'use strict';

/**
 * @file tools/scripts/check-env.cjs
 * @description Non-destructive environment preflight validator aligned with
 * libs/shared/utils/src/env.ts. Validates dev, test, or prod configurations
 * without ever printing raw secret values.
 *
 * Usage:
 *   node tools/scripts/check-env.cjs [--target=dev|test|prod]
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const PLACEHOLDER_RE = /^(?:\.\.\.|your[-_]|change[-_]?me|replace[-_]?me|example|todo)/i;
const VALID_TARGETS = new Set(['dev', 'test', 'prod']);

function parseTarget(argv) {
  const arg = argv.find((token) => token.startsWith('--target='));
  const target = arg ? arg.split('=')[1] : 'dev';
  if (!VALID_TARGETS.has(target)) {
    console.error(`❌ Invalid --target="${target}". Expected dev, test, or prod.`);
    process.exit(1);
  }
  return target;
}

function parseDotEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const result = {};
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

function isPlaceholder(value) {
  if (!value) return true;
  const trimmed = value.trim();
  return trimmed.length === 0 || PLACEHOLDER_RE.test(trimmed);
}

function isValidHttpUrl(value) {
  if (isPlaceholder(value)) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function formatPresence(value) {
  if (!value || value.trim().length === 0) return 'MISSING';
  if (PLACEHOLDER_RE.test(value.trim())) return 'PLACEHOLDER';
  return `SET (len=${value.trim().length})`;
}

function main() {
  const target = parseTarget(process.argv.slice(2));
  const rootEnvPath = path.join(ROOT, '.env');
  const portalEnvPath = path.join(ROOT, 'apps', 'portal', '.env');
  const portalLocalEnvPath = path.join(ROOT, 'apps', 'portal', '.env.local');
  const toolsEnvPath = path.join(ROOT, '.env.tools');

  const merged = {
    ...parseDotEnvFile(rootEnvPath),
    ...parseDotEnvFile(portalEnvPath),
    ...parseDotEnvFile(portalLocalEnvPath),
    ...process.env,
  };

  const errors = [];
  const warnings = [];

  if (!fs.existsSync(portalEnvPath) && !fs.existsSync(portalLocalEnvPath)) {
    const msg = 'Missing apps/portal/.env (run ./setup.sh to bootstrap from .env.example).';
    if (target === 'dev') errors.push(msg);
    else warnings.push(msg);
  }

  const supabaseUrl = merged.NEXT_PUBLIC_SUPABASE_URL || merged.SUPABASE_URL || '';
  const supabaseKey =
    merged.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    merged.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    merged.SUPABASE_ANON_KEY ||
    '';
  const redisUrl = merged.REDIS_URL || '';

  if (!isValidHttpUrl(supabaseUrl)) {
    const msg = `Supabase URL (NEXT_PUBLIC_SUPABASE_URL or SUPABASE_URL) is invalid or missing (${formatPresence(supabaseUrl)}).`;
    if (target === 'test') warnings.push(msg);
    else errors.push(msg);
  }

  if (isPlaceholder(supabaseKey)) {
    const msg = `Supabase public/anon key is missing or placeholder (${formatPresence(supabaseKey)}).`;
    if (target === 'test') warnings.push(msg);
    else errors.push(msg);
  }

  if (redisUrl && !/^(?:rediss?|https?):\/\//.test(redisUrl)) {
    errors.push(
      'REDIS_URL must begin with redis://, rediss://, http://, or https:// when configured.'
    );
  }

  const supabaseServiceKey =
    merged.SUPABASE_SECRET_KEY ||
    merged.SUPABASE_SERVICE_ROLE_KEY ||
    merged.SUPABASE_SERVICE_KEY ||
    '';
  const cronSecret = merged.CRON_SECRET || '';
  const scannerApiKey = merged.SCANNER_API_KEY || '';
  const databasePoolerUrl = merged.DATABASE_POOLER_URL || '';

  if (target === 'prod') {
    if (isPlaceholder(supabaseServiceKey)) {
      errors.push(
        `Supabase service-role key (SUPABASE_SERVICE_KEY, SUPABASE_SERVICE_ROLE_KEY, or SUPABASE_SECRET_KEY) is missing or placeholder (${formatPresence(supabaseServiceKey)}).`
      );
    }

    if (isPlaceholder(cronSecret)) {
      errors.push(`CRON_SECRET is missing or placeholder (${formatPresence(cronSecret)}).`);
    } else if (cronSecret.trim().length < 16) {
      errors.push('CRON_SECRET must be at least 16 characters for prod target.');
    }

    if (isPlaceholder(scannerApiKey)) {
      errors.push(`SCANNER_API_KEY is missing or placeholder (${formatPresence(scannerApiKey)}).`);
    } else if (scannerApiKey.trim().length < 16) {
      errors.push('SCANNER_API_KEY must be at least 16 characters for prod target.');
    }

    if (isPlaceholder(databasePoolerUrl)) {
      errors.push(
        `DATABASE_POOLER_URL is missing or placeholder (${formatPresence(databasePoolerUrl)}).`
      );
    } else if (!/^postgres(?:ql)?:\/\//.test(databasePoolerUrl.trim())) {
      errors.push(
        'DATABASE_POOLER_URL must begin with postgres:// or postgresql:// for prod target.'
      );
    }
  }

  if (fs.existsSync(toolsEnvPath)) {
    const toolsVars = parseDotEnvFile(toolsEnvPath);
    const placeholderKeys = Object.entries(toolsVars)
      .filter(([, val]) => isPlaceholder(val))
      .map(([key]) => key);
    if (placeholderKeys.length > 0) {
      warnings.push(
        `.env.tools contains ${placeholderKeys.length} placeholder key(s) (${placeholderKeys.slice(0, 4).join(', ')}${placeholderKeys.length > 4 ? ', ...' : ''}) — advisory only unless running Docker tools.`
      );
    }
  }

  console.log(`🔍 [ENV CHECK] target=${target}`);
  console.log(`   • apps/portal/.env: ${fs.existsSync(portalEnvPath) ? 'PRESENT' : 'ABSENT'}`);
  console.log(`   • SUPABASE_URL:     ${formatPresence(supabaseUrl)}`);
  console.log(`   • SUPABASE_KEY:     ${formatPresence(supabaseKey)}`);
  console.log(`   • REDIS_URL:        ${formatPresence(redisUrl)}`);
  if (target === 'prod') {
    console.log(`   • SERVICE_ROLE_KEY: ${formatPresence(supabaseServiceKey)}`);
    console.log(`   • CRON_SECRET:      ${formatPresence(cronSecret)}`);
    console.log(`   • SCANNER_API_KEY:  ${formatPresence(scannerApiKey)}`);
    console.log(`   • DB_POOLER_URL:    ${formatPresence(databasePoolerUrl)}`);
  }

  for (const w of warnings) {
    console.warn(`⚠️  ${w}`);
  }
  if (errors.length > 0) {
    for (const e of errors) {
      console.error(`❌ ${e}`);
    }
    process.exit(1);
  }

  console.log(`✅ Environment preflight passed (${target}).`);
}

main();
