#!/usr/bin/env node
/**
 * Generates WebP banner (`<name>.webp`) and 640px card (`<name>-card.webp`)
 * derivatives from `apps/portal/public/images/departments/*.jpg` using `sharp`.
 *
 * Usage:
 *   node scripts/optimize-department-images.mjs          # generate missing/stale
 *   node scripts/optimize-department-images.mjs --force  # regenerate all
 *   node scripts/optimize-department-images.mjs --check  # verify all derivatives exist & are fresh
 */

import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEPT_IMAGES_DIR = path.resolve(__dirname, '../apps/portal/public/images/departments');

const args = new Set(process.argv.slice(2));
const isCheck = args.has('--check');
const isForce = args.has('--force');

const VARIANTS = [
  { suffix: '.webp', maxWidth: null, quality: 80 },
  { suffix: '-card.webp', maxWidth: 640, quality: 78 },
];

function isStaleOrMissing(srcPath, destPath) {
  if (!existsSync(destPath)) return true;
  return statSync(destPath).mtimeMs < statSync(srcPath).mtimeMs;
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

    for (const variant of VARIANTS) {
      const destPath = path.join(DEPT_IMAGES_DIR, `${base}${variant.suffix}`);
      const needsUpdate = isForce || isStaleOrMissing(srcPath, destPath);
      if (!needsUpdate) continue;

      if (isCheck) {
        missingOrStale.push(`${base}${variant.suffix}`);
        continue;
      }

      let pipeline = sharp(srcPath);
      if (variant.maxWidth) {
        pipeline = pipeline.resize({ width: variant.maxWidth, withoutEnlargement: true });
      }
      await pipeline.webp({ quality: variant.quality }).toFile(destPath);
      generatedCount += 1;
    }
  }

  if (isCheck) {
    if (missingOrStale.length > 0) {
      console.error(
        `[optimize-dept-images] Missing or stale derivatives (${missingOrStale.length}): ${missingOrStale.join(', ')}`
      );
      process.exit(1);
    }
    console.log(
      `[optimize-dept-images] OK: ${jpgFiles.length} source JPEGs, all ${jpgFiles.length * VARIANTS.length} WebP derivatives up to date.`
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
