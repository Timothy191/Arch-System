/**
 * lint-staged configuration
 *
 * Goals:
 * 1. No glob overlap — each staged file hits at most one task set.
 * 2. Secretlint skips .env* templates and files already handled by eslint/prettier.
 * 3. Chunk large file batches to avoid OOM / SIGKILL on constrained systems.
 * 4. Run specialized tools (stylelint, theme lint, project tags) where appropriate.
 */

const PRETTIER_BIN = './node_modules/.bin/prettier';

const PRETTIER_GLOBS = ['*.css', '*.yaml', '*.yml'];

const ESLINT_GLOBS = ['*.js', '*.jsx', '*.ts', '*.tsx', '*.cjs', '*.mjs'];

const PACKAGE_JSON_GLOB = 'package.json';

function matchesAny(filename, patterns) {
  return patterns.some((p) => filename.endsWith(p.slice(1)));
}

function chunk(arr, size) {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

export default {
  // package.json → syncpack fix then biome
  [PACKAGE_JSON_GLOB]: (files) => {
    const filtered = files.filter((f) => f.endsWith(PACKAGE_JSON_GLOB));
    if (filtered.length === 0) return [];
    const commands = [];
    // Run syncpack fix-mismatches for all package.json files at once
    commands.push('pnpm syncpack fix-mismatches --config config/tools/.syncpackrc.js');
    // Then format and lint each package.json with Biome
    for (const file of filtered) {
      commands.push(`pnpm biome check --write --no-errors-on-unmatched ${file}`);
    }
    return commands;
  },

  // CSS/SCSS → stylelint then prettier
  '*.{css,scss}': (files) => {
    const filtered = files.filter((f) => f.endsWith('.css') || f.endsWith('.scss'));
    if (filtered.length === 0) return [];
    const commands = [];
    for (const batch of chunk(filtered, 20)) {
      commands.push(`stylelint --fix ${batch.join(' ')}`);
      commands.push(`${PRETTIER_BIN} --write ${batch.join(' ')}`);
    }
    return commands;
  },

  // JS/TS/JSX/CJS/MJS → governed checks then biome then cspell
  '*.{js,jsx,ts,tsx,cjs,mjs}': (files) => {
    const filtered = files.filter((f) => {
      const relativePath = f.replace(`${process.cwd()}/`, '');
      if (!relativePath.includes('/')) return false;
      if (!matchesAny(f, ESLINT_GLOBS)) return false;
      if (f.endsWith('database.types.ts')) return false;
      // Skip files ignored by ESLint (tools, scripts, config, load-tests, scratch, docs, e2e, k6, and dotfiles/dot-directories)
      const pathParts = f.split('/');
      const isIgnored = pathParts.some(
        (part) =>
          part.startsWith('.') ||
          part === 'tools' ||
          part === 'scripts' ||
          part === 'config' ||
          part === 'eslint-config' ||
          part === 'load-tests' ||
          part === 'scratch' ||
          part === 'docs' ||
          part === 'e2e' ||
          part === 'k6'
      );
      return !isIgnored;
    });
    if (files.length === 0) return [];
    // Agent governance check — single JS/TS owner so each staged file matches exactly one task set.
    // NOTE: pre-tool-guard.sh is a PreToolUse stdin hook and must NOT run here (it would block on
    // `cat -`); only the shared package type-check is a valid lint-staged governance task.
    const commands = [
      'pnpm --filter @repo/shared/hooks type-check',
      'pnpm cycles',
      'pnpm audit:tailwind',
    ];
    if (filtered.some((f) => f.includes('/apps/portal/'))) {
      commands.push('pnpm --filter portal type-check');
    }
    // Process in chunks of 20 to keep memory low
    for (const batch of chunk(filtered, 20)) {
      commands.push(`pnpm biome check --write --no-errors-on-unmatched ${batch.join(' ')}`);
    }
    const spellFiles = files.filter((f) => !f.endsWith('database.types.ts'));
    for (const batch of chunk(spellFiles, 20)) {
      commands.push(
        `cspell --config config/tools/cspell.json --no-progress --gitignore --no-must-find-files ${batch.join(' ')}`
      );
    }
    return commands;
  },

  // Markdown → markdownlint then prettier then cspell
  '*.md': (files) => {
    const filtered = files.filter((f) => f.endsWith('.md'));
    if (filtered.length === 0) return [];
    const commands = [];
    for (const batch of chunk(filtered, 20)) {
      commands.push(
        `markdownlint --config config/tools/.markdownlint.json --fix --ignore node_modules --ignore '**/node_modules' --ignore '**/.next' --ignore '**/dist' ${batch.join(' ')}`
      );
      commands.push(`${PRETTIER_BIN} --write ${batch.join(' ')}`);
      commands.push(
        `cspell --config config/tools/cspell.json --no-progress --gitignore --no-must-find-files ${batch.join(' ')}`
      );
    }
    return commands;
  },

  // Non-package JSON → Biome (matches root biome.json formatting; skips vercel.json & generated files)
  '*.json': (files) => {
    const filtered = files.filter(
      (f) =>
        f.endsWith('.json') &&
        !f.endsWith('package.json') &&
        !f.endsWith('vercel.json') &&
        !f.includes('.generated.') &&
        !f.includes('/.agents/memory_base/') &&
        !f.startsWith('.agents/memory_base/')
    );
    if (filtered.length === 0) return [];
    const commands = [];
    for (const batch of chunk(filtered, 30)) {
      commands.push(`pnpm biome check --write --no-errors-on-unmatched ${batch.join(' ')}`);
    }
    return commands;
  },

  // YAML → prettier only (.mjs and .json are owned by Biome; CSS is handled above)
  '*.{css,yaml,yml}': (files) => {
    const filtered = files.filter(
      (f) =>
        matchesAny(f, PRETTIER_GLOBS) &&
        !f.endsWith('package.json') &&
        !f.endsWith('.css') &&
        !f.endsWith('.scss')
    );
    if (filtered.length === 0) return [];
    const commands = [];
    for (const batch of chunk(filtered, 30)) {
      commands.push(`${PRETTIER_BIN} --write ${batch.join(' ')}`);
    }
    return commands;
  },

  // Theme package → lint:tokens
  'packages/theme/**/*': (files) => {
    if (files.length === 0) return [];
    return ['pnpm --filter @repo/theme lint:tokens'];
  },

  // Database migrations → Squawk + RLS gate, rollback safety & contract drift
  'packages/database/migrations/*.sql': (files) => {
    if (files.length === 0) return [];
    const quoted = files.map((file) => JSON.stringify(file)).join(' ');
    return [
      `node packages/database/scripts/lint-migrations.mjs ${quoted}`,
      'pnpm --filter @repo/database test:migration-rollback',
      'pnpm audit:drift',
    ];
  },

  // Contract schemas → contract drift
  'packages/contract/src/schemas/*.ts': (files) => {
    if (files.length === 0) return [];
    return ['pnpm audit:drift'];
  },

  // Agent rules & skills → audit:agents
  '.agents/**/*': (files) => {
    if (files.length === 0) return [];
    return ['pnpm audit:agents'];
  },
};
