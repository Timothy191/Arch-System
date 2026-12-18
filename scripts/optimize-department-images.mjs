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

import { existsSync, readdirSync, statSync } from 'node:fs';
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

async function needsRegeneration(srcPath, destPath, variant) {
  if (!existsSync(destPath)) return true;
  const destStat = statSync(destPath);
  if (destStat.mtimeMs < statSync(srcPath).mtimeMs) return true;
  if (destStat.size > variant.maxBytes) return true;
  const meta = await sharp(destPath).metadata();
  return meta.width !== variant.width || meta.height !== variant.height;
}

async function run() {
  if (!existsSync(DEPT_IMAGES_DIR)) {
    console.error(`[optimize-dept-images] Directory not found: ${DEPT_IMAGES_DIR}`);
    process.exit(1);
  }

  const jpgFiles = readdirSync(DEPT_IMAGES_DIR)
    .filter((name) => name.endsWith('.jpg'))
    .sort();

  const missingOrStale = [];
  let generatedCount = 0;

  for (const jpgName of jpgFiles) {
    const base = jpgName.slice(0, -4);
    const srcPath = path.join(DEPT_IMAGES_DIR, jpgName);

    for (const variant of DEPARTMENT_WEBP_DERIVATIVES) {
      const destPath = path.join(DEPT_IMAGES_DIR, `${base}${variant.suffix}`);
      const needsUpdate = isForce || (await needsRegeneration(srcPath, destPath, variant));
      if (!needsUpdate) continue;

      if (isCheck) {
        missingOrStale.push(`${base}${variant.suffix}`);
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
      generatedCount += 1;
    }
  }

  if (isCheck) {
    if (missingOrStale.length > 0) {
      console.error(
        `[optimize-dept-images] Missing, stale, or out-of-spec derivatives (${missingOrStale.length}): ${missingOrStale.join(', ')}`
      );
      process.exit(1);
    }
    console.log(
      `[optimize-dept-images] OK: ${jpgFiles.length} source JPEGs, all ${jpgFiles.length * DEPARTMENT_WEBP_DERIVATIVES.length} WebP derivatives up to date.`
    );
    return;
  }

  console.log(
    `[optimize-dept-images] Done: checked ${jpgFiles.length} JPEGs, generated ${generatedCount} WebP derivative(s).`
  );
}

run().catch((err) => {
  console.error('[optimize-dept-images] Failed:', err);
  process.exit(1);
});
