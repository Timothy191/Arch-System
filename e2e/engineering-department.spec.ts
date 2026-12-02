/* cspell:ignore Tyre tyre bookin bookout mttr mtbf smr smu */
import fs from 'node:fs';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { AUTH_FILE, loginWithTestUser } from './helpers/auth';

const PAGE_LOAD_TIMEOUT_MS = 20_000;
const MIN_SETTLED_OPACITY = 0.95;

interface RouteHealthMonitor {
  readonly pageErrors: string[];
  readonly serverErrors: string[];
}

interface EngineeringRouteSpec {
  readonly path: string;
  readonly label: string;
  readonly headingName: string | RegExp;
  readonly assertContent: (page: Page) => Promise<void>;
}

const hasSavedAuthState = (): boolean => {
  try {
    return fs.existsSync(AUTH_FILE) && fs.statSync(AUTH_FILE).size > 100;
  } catch {
    return false;
  }
};

function attachRouteHealthMonitor(page: Page): RouteHealthMonitor {
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  page.on('response', (res) => {
    const status = res.status();
    const url = res.url();
    if (status >= 500 && (url.includes('localhost') || url.includes('127.0.0.1'))) {
      serverErrors.push(`${status} ${url}`);
    }
  });

  return { pageErrors, serverErrors };
}

/**
 * Computes the effective opacity of an element across its entire ancestor chain
 * up to document.body. Playwright's `.toBeVisible()` does not fail when a parent
 * motion wrapper remains stuck at `opacity: 0` (e.g. pre-hydration LazyMotion SSR),
 * so this helper enforces real visual paint visibility.
 */
async function computeEffectiveOpacity(locator: Locator): Promise<number> {
  return locator.evaluate((element) => {
    let cumulativeOpacity = 1;
    let current: HTMLElement | null = element as HTMLElement;
    while (current && current !== document.documentElement) {
      const style = window.getComputedStyle(current);
      if (style.display === 'none' || style.visibility === 'hidden') {
        return 0;
      }
      const parsed = Number.parseFloat(style.opacity);
      if (Number.isFinite(parsed)) {
        cumulativeOpacity *= parsed;
      }
      current = current.parentElement;
    }
    return cumulativeOpacity;
  });
}

async function assertEngineeringShellAndHeading(
  page: Page,
  expectedPath: string,
  headingName: string | RegExp
): Promise<Locator> {
  const escapedPath = expectedPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  await expect(page).toHaveURL(new RegExp(`${escapedPath}(?:\\?.*)?$`));
  expect(page.url()).not.toContain('/login');

  const themeAttr = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  expect(themeAttr).toBe('light');

  const rootMain = page.locator('main#main-content');
  await expect(rootMain).toBeVisible({ timeout: PAGE_LOAD_TIMEOUT_MS });

  const engineeringContent = page
    .locator(
      '[aria-label="Engineering content"], [aria-label="Department workspace"], [aria-label="Engineering workspace"]'
    )
    .first();
  await expect(engineeringContent).toBeVisible({ timeout: PAGE_LOAD_TIMEOUT_MS });

  const heading = page.getByRole('heading', { name: headingName }).first();
  await expect(heading).toBeVisible({ timeout: PAGE_LOAD_TIMEOUT_MS });

  await expect
    .poll(() => computeEffectiveOpacity(heading), {
      timeout: PAGE_LOAD_TIMEOUT_MS,
      message: `Expected heading "${String(headingName)}" on ${expectedPath} to settle with non-zero ancestor opacity`,
    })
    .toBeGreaterThan(MIN_SETTLED_OPACITY);

  const viewportWidth = page.viewportSize()?.width ?? 1280;
  if (viewportWidth >= 768) {
    await expect(page.getByRole('navigation', { name: 'Engineering navigation' })).toBeAttached();
  }

  return heading;
}

const ENGINEERING_ROUTES: readonly EngineeringRouteSpec[] = [
  {
    path: '/engineering',
    label: 'Engineering Hub Dashboard',
    headingName: 'Engineering Hub',
    assertContent: async (page) => {
      await expect(page.getByRole('heading', { name: 'Breakdowns' })).toBeVisible();
      await expect(page.getByRole('heading', { name: /Tire Management & Fleet/i })).toBeVisible();
      await expect(page.getByText('Fleet Availability').first()).toBeVisible();
      await expect(page.getByRole('link', { name: /24h Daily Log/i })).toBeVisible();
      await expect(page.getByRole('link', { name: /Machine Panels/i })).toBeVisible();
    },
  },
  {
    path: '/engineering/breakdowns',
    label: 'Breakdowns Management',
    headingName: 'Breakdown Management',
    assertContent: async (page) => {
      const workflowTabs = page.getByRole('tablist', { name: 'Breakdown workflow views' });
      await expect(workflowTabs).toBeVisible();
      await expect(workflowTabs.getByRole('tab', { name: /Overview/i })).toHaveAttribute(
        'aria-selected',
        'true'
      );
      await expect(workflowTabs.getByRole('tab', { name: /Book In/i })).toBeVisible();
      await expect(workflowTabs.getByRole('tab', { name: /Book Out/i })).toBeVisible();
      await expect(workflowTabs.getByRole('tab', { name: /Query Data/i })).toBeVisible();
    },
  },
  {
    path: '/engineering/tire-management',
    label: 'Tire Management',
    headingName: 'Tire Management',
    assertContent: async (page) => {
      await expect(page.getByTestId('tire-management-header-panel')).toBeVisible();
      await expect(page.getByText('Total Tires')).toBeVisible();
      await expect(page.getByText('Installed Active')).toBeVisible();
      await expect(page.getByText('Inventory / Spares')).toBeVisible();
      await expect(page.getByText('Critical Alerts')).toBeVisible();
      await expect(
        page.getByRole('heading', { name: 'Machine Tyre Activity & Changeout Workflow' })
      ).toBeVisible();
      await expect(page.getByTestId('tire-activity-form')).toBeVisible();
    },
  },
  {
    path: '/engineering/daily-log',
    label: '24-Hour Daily Log',
    headingName: '24-Hour Machine Breakdowns Daily Log',
    assertContent: async (page) => {
      const kpiGrid = page.getByTestId('daily-log-kpi-grid');
      await expect(kpiGrid).toBeVisible();
      await expect(kpiGrid.getByText('Logged Last 24h')).toBeVisible();
      await expect(kpiGrid.getByText('Still Active')).toBeVisible();
      await expect(kpiGrid.getByText('Completed / Resolved')).toBeVisible();
      await expect(page.getByRole('button', { name: /Print Report/i })).toBeVisible();
      await expect(page.getByRole('button', { name: /Export CSV/i })).toBeVisible();
    },
  },
  {
    path: '/engineering/machines',
    label: 'Machine Database & Telemetry Panels',
    headingName: 'Machine Database',
    assertContent: async (page) => {
      await expect(page.getByTestId('machine-database-header-panel')).toBeVisible();
      await expect(page.getByText('Total Machines')).toBeVisible();
      await expect(page.getByText('Active').first()).toBeVisible();
    },
  },
  {
    path: '/engineering/history',
    label: 'Engineering History Ledger',
    headingName: 'Engineering History',
    assertContent: async (page) => {
      const historyTablist = page.getByRole('tablist', { name: 'Engineering history view' });
      await expect(historyTablist).toBeVisible();
      await expect(historyTablist.getByRole('tab', { name: /Breakdowns/i })).toHaveAttribute(
        'aria-selected',
        'true'
      );
      await expect(historyTablist.getByRole('tab', { name: /Tyre Management/i })).toBeVisible();
      await expect(page.getByTestId('history-export-csv-btn')).toBeVisible();
      await expect(page.getByTestId('history-export-json-btn')).toBeVisible();
    },
  },
  {
    path: '/engineering/reports',
    label: 'Engineering Reports Dashboard',
    headingName: 'Engineering Reports & Dispatch Suite',
    assertContent: async (page) => {
      const reportNav = page.getByRole('navigation', { name: 'Engineering report types' });
      await expect(reportNav).toBeVisible();
      await expect(reportNav.getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
        'aria-current',
        'page'
      );
      const dashboardView = page.getByTestId('engineering-dashboard-view');
      await expect(dashboardView).toBeVisible();
      await expect(dashboardView.getByText('Fleet Availability')).toBeVisible();
      await expect(dashboardView.getByText('Hours Worked')).toBeVisible();
    },
  },
  {
    path: '/engineering/reports/pdf',
    label: 'Engineering PDF Report Preview',
    headingName: 'Engineering Reports & Dispatch Suite',
    assertContent: async (page) => {
      const reportNav = page.getByRole('navigation', { name: 'Engineering report types' });
      await expect(reportNav).toBeVisible();
      await expect(reportNav.getByRole('link', { name: 'PDF Report' })).toHaveAttribute(
        'aria-current',
        'page'
      );
      const pdfView = page.getByTestId('engineering-pdf-view');
      await expect(pdfView).toBeVisible();
      await expect(pdfView.getByText('Live A4 Executive Preview')).toBeVisible();
      await expect(pdfView.getByRole('group', { name: 'Preview Zoom Controls' })).toBeVisible();
    },
  },
  {
    path: '/engineering/reports/whatsapp',
    label: 'Engineering WhatsApp Dispatch Report',
    headingName: 'Engineering Reports & Dispatch Suite',
    assertContent: async (page) => {
      const reportNav = page.getByRole('navigation', { name: 'Engineering report types' });
      await expect(reportNav).toBeVisible();
      await expect(reportNav.getByRole('link', { name: 'WhatsApp Report' })).toHaveAttribute(
        'aria-current',
        'page'
      );
      const whatsappView = page.getByTestId('engineering-whatsapp-view');
      await expect(whatsappView).toBeVisible();
      await expect(
        whatsappView.getByRole('heading', { name: 'Recipient Management' })
      ).toBeVisible();
      await expect(
        whatsappView.getByRole('heading', { name: 'WhatsApp Engineering Shift Dispatch' })
      ).toBeVisible();
      await expect(whatsappView.getByTestId('copy-whatsapp-report-btn')).toBeVisible();
      await expect(whatsappView.getByTestId('whatsapp-message-preview')).toBeVisible();
    },
  },
  {
    path: '/engineering/engineering-notes',
    label: 'Engineering Delays & Notes Workspace',
    headingName: 'Delays',
    assertContent: async (page) => {
      const subNav = page.getByRole('tablist', { name: 'Engineering Notes Sub-Navigation' });
      await expect(subNav).toBeVisible();
      await expect(subNav.getByRole('tab', { name: /Overview/i })).toHaveAttribute(
        'aria-selected',
        'true'
      );
      await expect(
        subNav.getByRole('tab', { name: /Engineering Notes & Breakdowns/i })
      ).toBeVisible();
    },
  },
];

test.describe('Engineering Department Unauthenticated Access Guard', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('should redirect unauthenticated users from /engineering and sub-routes to /login without page errors', async ({
    page,
  }) => {
    // Arrange
    const { pageErrors } = attachRouteHealthMonitor(page);

    // Act & Assert — static department hub route
    await page.goto('/engineering', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/.*\/login.*/);
    await expect(page.locator("form[data-testid='login-form']")).toBeVisible({
      timeout: PAGE_LOAD_TIMEOUT_MS,
    });

    // Act & Assert — dynamic [department] sub-route
    await page.goto('/engineering/breakdowns', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/.*\/login.*/);
    await expect(page.locator("form[data-testid='login-form']")).toBeVisible({
      timeout: PAGE_LOAD_TIMEOUT_MS,
    });

    expect(pageErrors).toEqual([]);
  });
});

test.describe('Engineering Department Authenticated Routes & Operational Workflows', () => {
  test.use({
    storageState: hasSavedAuthState() ? AUTH_FILE : { cookies: [], origins: [] },
  });

  test.beforeEach(async ({ context, page }) => {
    const isAuthenticated = await loginWithTestUser(context, page);
    test.skip(
      !isAuthenticated,
      'Skipped: E2E auth credentials (TEST_EMAIL / TEST_PASSWORD or e2e/.auth/user.json) are not configured.'
    );
  });

  for (const routeSpec of ENGINEERING_ROUTES) {
    test(`should render ${routeSpec.label} (${routeSpec.path}) with HTTP 200, visible landmarks, and zero page errors`, async ({
      page,
    }) => {
      // Arrange
      const { pageErrors, serverErrors } = attachRouteHealthMonitor(page);

      // Act
      const response = await page.goto(routeSpec.path, { waitUntil: 'domcontentloaded' });

      // Assert
      expect(response, `Expected navigation response for ${routeSpec.path}`).not.toBeNull();
      expect(response?.status()).toBe(200);
      await assertEngineeringShellAndHeading(page, routeSpec.path, routeSpec.headingName);
      await routeSpec.assertContent(page);
      expect(pageErrors).toEqual([]);
      expect(serverErrors).toEqual([]);
    });
  }

  test('should switch interactive tabs across Breakdowns, History, and Engineering Notes without runtime errors', async ({
    page,
  }) => {
    // Arrange
    const { pageErrors, serverErrors } = attachRouteHealthMonitor(page);

    // Act & Assert 1: Breakdowns tab switching (Overview -> Book In -> Query Data -> Overview)
    const breakdownsRes = await page.goto('/engineering/breakdowns', {
      waitUntil: 'domcontentloaded',
    });
    expect(breakdownsRes?.status()).toBe(200);
    await assertEngineeringShellAndHeading(page, '/engineering/breakdowns', 'Breakdown Management');

    const breakdownTabs = page.getByRole('tablist', { name: 'Breakdown workflow views' });
    const bookInTab = breakdownTabs.getByRole('tab', { name: /Book In/i });
    const queryTab = breakdownTabs.getByRole('tab', { name: /Query Data/i });
    const overviewTab = breakdownTabs.getByRole('tab', { name: /Overview/i });

    await bookInTab.click();
    await expect(bookInTab).toHaveAttribute('aria-selected', 'true');

    await queryTab.click();
    await expect(queryTab).toHaveAttribute('aria-selected', 'true');

    await overviewTab.click();
    await expect(overviewTab).toHaveAttribute('aria-selected', 'true');

    // Act & Assert 2: History view switching (Breakdowns -> Tyre Management)
    const historyRes = await page.goto('/engineering/history', { waitUntil: 'domcontentloaded' });
    expect(historyRes?.status()).toBe(200);
    await assertEngineeringShellAndHeading(page, '/engineering/history', 'Engineering History');

    const historyTabs = page.getByRole('tablist', { name: 'Engineering history view' });
    const tyreHistoryTab = historyTabs.getByRole('tab', { name: /Tyre Management/i });
    await tyreHistoryTab.click();
    await expect(tyreHistoryTab).toHaveAttribute('aria-selected', 'true');

    // Act & Assert 3: Engineering Notes sub-navigation switching (Overview -> Notes & Breakdowns)
    const notesRes = await page.goto('/engineering/engineering-notes', {
      waitUntil: 'domcontentloaded',
    });
    expect(notesRes?.status()).toBe(200);
    await assertEngineeringShellAndHeading(page, '/engineering/engineering-notes', 'Delays');

    const notesSubNav = page.getByRole('tablist', { name: 'Engineering Notes Sub-Navigation' });
    const notesFeedTab = notesSubNav.getByRole('tab', {
      name: /Engineering Notes & Breakdowns/i,
    });
    await notesFeedTab.click();
    await expect(notesFeedTab).toHaveAttribute('aria-selected', 'true');
    await expect(
      page.getByRole('heading', { name: /Today's Engineering Issues & Activity/i })
    ).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
