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

// Portal driver: browse, log in, and screenshot the running portal.
//
// Usage (from any cwd):
//   node driver.mjs [--login] [paths...]
//
//   --login   authenticate first with the smoke-test credentials from apps/portal/.env
//   paths...  app paths to visit (default: "/" and "/hub"; with --login: "/hub")
//
// Screenshots land in $PORTAL_SHOT_DIR (default /tmp/portal-shots).
// Console/page errors are captured and printed at the end. Exit 0 on success.
//
// Credentials are read from apps/portal/.env and are NEVER printed.
// Playwright comes from the global mise install - see SKILL.md "Gotchas".

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SKILL_DIR = dirname(fileURLToPath(import.meta.url));
const PORTAL_DIR = join(SKILL_DIR, '..', '..', '..');

function resolvePlaywrightDir() {
  if (process.env.PLAYWRIGHT_MISE_DIR) return process.env.PLAYWRIGHT_MISE_DIR;
  const pwRoot = join(
    process.env.HOME ?? '',
    '.local',
    'share',
    'mise',
    'installs',
    'npm-playwright'
  );
  if (!existsSync(pwRoot)) {
    console.error(`FATAL: Playwright mise install not found at ${pwRoot}; set PLAYWRIGHT_MISE_DIR`);
    process.exit(2);
  }
  const version = readdirSync(pwRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .at(-1);
  if (!version) {
    console.error(`FATAL: no Playwright version installed under ${pwRoot}`);
    process.exit(2);
  }
  return join(pwRoot, version);
}

const { chromium } = await import(
  pathToFileURL(join(resolvePlaywrightDir(), 'node_modules', 'playwright', 'index.mjs')).href
);

const BASE = process.env.PORTAL_BASE || 'http://localhost:3000';
const SHOT_DIR = process.env.PORTAL_SHOT_DIR || '/tmp/portal-shots';
const EXEC = '/usr/bin/chromium';

const args = process.argv.slice(2);
const doLogin = args.includes('--login');
const paths = args.filter((a) => a !== '--login');

let email = null;
let password = null;
if (doLogin) {
  const envText = readFileSync(join(PORTAL_DIR, '.env'), 'utf8');
  const pick = (k) => {
    const m = envText.match(new RegExp(`^${k}=(.*)$`, 'm'));
    return m ? m[1].trim() : null;
  };
  email = pick('SMOKE_TEST_EMAIL');
  password = pick('SMOKE_TEST_PASSWORD');
  if (!email || !password) {
    console.error('FATAL: set SMOKE_TEST_EMAIL / SMOKE_TEST_PASSWORD in apps/portal/.env');
    process.exit(2);
  }
}

const browser = await chromium.launch({
  headless: true,
  executablePath: EXEC,
  args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

const consoleErrors = [];
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300));
});
page.on('pageerror', (e) => {
  consoleErrors.push(`PAGEERROR: ${String(e).slice(0, 300)}`);
});

let loginOk = !doLogin;

if (doLogin) {
  await page.goto(`${BASE}/login?redirect=${encodeURIComponent('/hub')}`, {
    waitUntil: 'networkidle',
    timeout: 60000,
  });
  await page.waitForTimeout(1000);

  for (const label of ['Decline Optional', 'Accept All']) {
    const btn = page.getByRole('button', { name: label });
    const visible = await btn
      .first()
      .isVisible()
      .catch(() => false);
    if (visible) {
      await btn
        .first()
        .click({ force: true })
        .catch(() => {});
      await page.waitForTimeout(400);
      break;
    }
  }

  await page.fill('#email', email);
  await page.fill('#password', password);
  await page.click('form[data-testid="login-form"] button[type="submit"]');
  try {
    await page.waitForURL('**/hub**', { timeout: 20000 });
    await page.waitForTimeout(2500);
  } catch (_e) {
    // fall through; the URL check below decides the verdict
  }
  const u = page.url();
  loginOk = u.includes('/hub') && !u.includes('/login');
  console.log(`login: ${loginOk ? 'SUCCESS' : 'FAILED'} (final url ${u})`);
}

if (paths.length === 0) {
  paths.push.apply(paths, doLogin ? ['/hub'] : ['/', '/hub']);
}

for (const t of paths) {
  const url = BASE + t;
  try {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(1200);
  } catch (e) {
    console.log(`!! goto ${t}: ${e.message.split('\n')[0]}`);
  }
  const title = await page.title().catch(() => '?');
  const bodyText = (await page.textContent('body').catch(() => ''))
    .trim()
    .slice(0, 220)
    .replace(/\s+/g, ' ');
  const name = t === '/' ? 'home' : t.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '');
  const shot = `${SHOT_DIR}/${name}.png`;
  await page.screenshot({ path: shot });
  console.log(`\n=== ${t} -> finalUrl=${page.url()}`);
  console.log(`    title=${JSON.stringify(title)}`);
  console.log(`    body=${JSON.stringify(bodyText)}`);
  console.log(`    shot=${shot}`);
}

if (consoleErrors.length) {
  console.log('\n=== console errors ===');
  console.log(consoleErrors.join('\n'));
}
await browser.close();
process.exit(loginOk ? 0 : 1);
