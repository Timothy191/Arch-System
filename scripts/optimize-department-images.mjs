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
 * Generates 768x432 WebP banner (`<name>.webp`) and 480x270 card (`<name>-card.webp`)
 * derivatives from `apps/portal/public/images/departments/*.jpg` using `sharp`,
 * sharing the canonical `DEPARTMENT_WEBP_DERIVATIVES` spec from `scripts/sync-assets-smart.cjs`.
 *
 * Usage:
 *   node scripts/optimize-department-images.mjs          # generate missing/stale/out-of-spec
 *   node scripts/optimize-department-images.mjs --force  # regenerate all
 *   node scripts/optimize-department-images.mjs --check  # verify all derivatives exist, are fresh & match spec
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const require = createRequire(import.meta.url);
const { DEPARTMENT_WEBP_DERIVATIVES } = require('./sync-assets-smart.cjs');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEPT_IMAGES_DIR = path.resolve(__dirname, '../apps/portal/public/images/departments');

const args = new Set(process.argv.slice(2));
const isCheck = args.has('--check');
const isForce = args.has('--force');

async function needsRegeneration(destPath, variant) {
  if (!existsSync(destPath)) return true;
  const destStat = statSync(destPath);
  if (destStat.size > variant.maxBytes) return true;
  const meta = await sharp(readFileSync(destPath)).metadata();
  return meta.format !== 'webp' || meta.width !== variant.width || meta.height !== variant.height;
}

async function processJpgDerivatives({ dir, jpgName, check, force, outOfSpec }) {
  const base = jpgName.slice(0, -4);
  const srcPath = path.join(dir, jpgName);
  let generated = 0;

  for (const variant of DEPARTMENT_WEBP_DERIVATIVES) {
    const destPath = path.join(dir, `${base}${variant.suffix}`);
    const needsUpdate = force || (await needsRegeneration(destPath, variant));
    if (!needsUpdate) continue;

    if (check) {
      outOfSpec.push(`${base}${variant.suffix}`);
      continue;
    }

    await sharp(srcPath)
      .resize({ width: variant.width, height: variant.height, fit: 'cover' })
      .webp({
        quality: variant.quality,
        effort: variant.effort,
        smartSubsampling: true,
      })
      .toFile(destPath);
    generated += 1;
  }

  return generated;
}

export async function optimizeDepartmentImages({
  dir = DEPT_IMAGES_DIR,
  check = false,
  force = false,
} = {}) {
  if (!existsSync(dir)) {
    throw new Error(`Directory not found: ${dir}`);
  }

  const jpgFiles = readdirSync(dir)
    .filter((name) => name.endsWith('.jpg'))
    .sort();

  const outOfSpec = [];
  let generatedCount = 0;

  for (const jpgName of jpgFiles) {
    generatedCount += await processJpgDerivatives({ dir, jpgName, check, force, outOfSpec });
  }

  return {
    jpgCount: jpgFiles.length,
    expectedCount: jpgFiles.length * DEPARTMENT_WEBP_DERIVATIVES.length,
    generatedCount,
    outOfSpec,
  };
}

async function main() {
  const result = await optimizeDepartmentImages({
    dir: DEPT_IMAGES_DIR,
    check: isCheck,
    force: isForce,
  });

  if (isCheck) {
    if (result.outOfSpec.length > 0) {
      console.error(
        `[optimize-dept-images] Missing, stale, or out-of-spec derivatives (${result.outOfSpec.length}): ${result.outOfSpec.join(', ')}`
      );
      process.exit(1);
    }
    console.log(
      `[optimize-dept-images] OK: ${result.jpgCount} source JPEGs, all ${result.expectedCount} WebP derivatives up to date.`
    );
    return;
  }

  console.log(
    `[optimize-dept-images] Done: checked ${result.jpgCount} JPEGs, generated ${result.generatedCount} WebP derivative(s).`
  );
}

const isCliEntry = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isCliEntry) {
  main().catch((err) => {
    console.error('[optimize-dept-images] Failed:', err);
    process.exit(1);
  });
}
