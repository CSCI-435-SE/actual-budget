import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import type { BudgetPage } from './page-models/budget-page';
import { ConfigurationPage } from './page-models/configuration-page';
import type { CustomReportPage } from './page-models/custom-report-page';
import { Navigation } from './page-models/navigation';

test.describe('Subcategories in reports', () => {
  let page: Page;
  let navigation: Navigation;
  let budgetPage: BudgetPage;
  let reportPage: CustomReportPage;

  test.beforeEach(async ({ browser }) => {
    page = await browser.newPage();
    navigation = new Navigation(page);

    await page.goto('/');
    budgetPage = await new ConfigurationPage(page).createTestFile();
    await page.mouse.move(0, 0);

    // Food passes 150 of its 400 to a new Dining Out subcategory, which
    // then spends 42.50 of it.
    await budgetPage.setBudgetedAmount('Food', '400');
    await budgetPage.addSubcategory('Food', 'Dining Out');
    await budgetPage.setBudgetedAmount('Dining Out', '150');
    await expect
      .poll(() => budgetPage.getBudgetedForCategory('Dining Out'))
      .toBe(15000);

    const accountPage = await navigation.goToAccountPage(
      'Capital One Checking',
    );
    await accountPage.createSingleTransaction({
      payee: 'Kroger',
      category: 'Dining Out',
      debit: '42.50',
    });

    const reportsPage = await navigation.goToReportsPage();
    await reportsPage.waitToLoad();
    reportPage = await reportsPage.goToCustomReportPage();
    await reportPage.selectViz('Data Table');
    await reportPage.selectMode('total');
  });

  test.afterEach(async () => {
    await page?.close();
  });

  test('lists a subcategory under its parent, counted once', async () => {
    await expect(reportPage.getTableRow('Dining Out')).toBeVisible();

    const names = await reportPage.getTableRowNames();
    const food = names.indexOf('Food');
    expect(names.slice(food, food + 3)).toEqual([
      'Food',
      'Dining Out',
      'Not in a subcategory',
    ]);
    expect(await reportPage.getTableRowIndent('Dining Out')).toBeGreaterThan(
      await reportPage.getTableRowIndent('Food'),
    );

    const [diningOut] = await reportPage.getTableRowAmounts('Dining Out');
    const [ownSpending] = await reportPage.getTableRowAmounts(
      'Not in a subcategory',
    );
    const [foodTotal] = await reportPage.getTableRowAmounts('Food');
    expect(diningOut).toBe(-4250);
    expect(foodTotal).toBe(diningOut + ownSpending);
  });

  test('compares what a subcategory was given with what it spent', async () => {
    await reportPage.selectBalanceType('Payment', 'Budgeted');
    await expect(reportPage.getTableRow('Unallocated')).toBeVisible();

    // Budgeted, Spent, Remaining, Average
    const diningOut = await reportPage.getTableRowAmounts('Dining Out');
    expect(diningOut.slice(0, 3)).toEqual([15000, -4250, 10750]);

    const [foodBudgeted, foodSpent] =
      await reportPage.getTableRowAmounts('Food');
    const [keptBudgeted, keptSpent] =
      await reportPage.getTableRowAmounts('Unallocated');
    expect(foodBudgeted).toBe(15000 + keptBudgeted);
    expect(foodSpent).toBe(-4250 + keptSpent);
  });

  test.describe('in the bar graphs', () => {
    test.beforeEach(async () => {
      // Ticking Food ticks Dining Out with it.
      await reportPage.checkOnlyCategories(['Food']);
      await expect(reportPage.getCategoryCheckbox('Dining Out')).toBeChecked();
    });

    test("splits a parent's bar into a segment per subcategory", async () => {
      await reportPage.selectViz('Bar Graph');
      await reportPage.showLegendButton.click();
      await reportPage.showLabelsButton.click();
      await expect(
        page.locator('#custom-report-content').getByText('Dining Out', {
          exact: true,
        }),
      ).toBeVisible();
      await page.mouse.move(0, 0);
      await expect(page).toMatchThemeScreenshots();

      // Food's own spending, then Dining Out on top of it
      const segments = reportPage.pageContent.locator('.recharts-bar');
      await segments.nth(1).locator('.recharts-bar-rectangle').hover();
      const tooltip = page.locator('.recharts-tooltip-wrapper');
      await expect(tooltip).toContainText('Dining Out');
      await expect(tooltip).toContainText('Not in a subcategory');
      // Then the bar's total: 45.00 of Food's own plus Dining Out's 42.50
      await expect(tooltip).toContainText('Debts:');
      await expect(tooltip).toContainText('87.50');
    });

    test("opens only the parent's own transactions from its segment", async () => {
      await reportPage.selectViz('Bar Graph');
      await reportPage.pageContent
        .locator('.recharts-bar')
        .first()
        .locator('.recharts-bar-rectangle')
        .click();

      await expect(page).toHaveURL(/\/accounts/);
      const rows = page.getByTestId('transaction-table').getByTestId('row');
      await expect(rows.first()).toContainText('Food');
      await expect(rows.filter({ hasText: 'Dining Out' })).toHaveCount(0);
      await expect(rows.filter({ hasText: 'Kroger' })).toHaveCount(0);
    });

    test('shows the segments in a dashboard widget', async () => {
      await reportPage.selectViz('Bar Graph');
      await reportPage.saveNewReport('Food with Dining Out');

      const reportsPage = await navigation.goToReportsPage();
      await reportsPage.waitToLoad();
      const widget = reportsPage.pageContent
        .getByRole('button')
        .filter({ hasText: 'Food with Dining Out' });
      // New widgets go at the bottom, and cards are only drawn once
      // they're scrolled into view.
      await page.mouse.move(700, 400);
      await expect(async () => {
        await page.mouse.wheel(0, 1000);
        await expect(widget).toBeVisible({ timeout: 1000 });
      }).toPass();

      // Food's own segment in Food's color, Dining Out in a shade of it
      const getFills = () =>
        widget
          .locator('.recharts-bar-rectangle path')
          .evaluateAll(paths => paths.map(path => path.getAttribute('fill')));
      await expect.poll(async () => new Set(await getFills()).size).toBe(2);
      expect(
        (await getFills()).some(fill => fill?.startsWith('color-mix(')),
      ).toBe(true);
    });

    test("opens only a subcategory's transactions from its segment", async () => {
      await reportPage.selectViz('Bar Graph');
      await reportPage.pageContent
        .locator('.recharts-bar')
        .nth(1)
        .locator('.recharts-bar-rectangle')
        .click();

      await expect(page).toHaveURL(/\/accounts/);
      const rows = page.getByTestId('transaction-table').getByTestId('row');
      await expect(rows).toHaveCount(1);
      await expect(rows.first()).toContainText('Kroger');
    });

    test('stacks each subcategory next to its parent over time', async () => {
      await reportPage.selectMode('time');
      await reportPage.selectViz('Bar Graph');
      await reportPage.showLegendButton.click();
      await expect(
        page.locator('#custom-report-content').getByText('Dining Out', {
          exact: true,
        }),
      ).toBeVisible();
      await page.mouse.move(0, 0);
      await expect(page).toMatchThemeScreenshots();
    });
  });

  test.describe('in the donut graph', () => {
    // The custom report's chart, and each of its rings: categories inside,
    // their own transactions and subcategories outside.
    const getChart = () =>
      reportPage.pageContent.locator('.recharts-wrapper').first();
    const getRings = () => getChart().locator('.recharts-pie');
    const getSlices = (ring: number) =>
      getRings().nth(ring).locator('.recharts-pie-sector');

    // Where to point at a donut piece, relative to its top-left corner. A
    // piece covering half the ring has the center of its bounding box in
    // the donut's hole, where Playwright would aim by default, so this
    // aims at the point inside the piece farthest from its edges.
    const getPointInside = (slice: Locator) =>
      slice
        .locator('path')
        .first()
        .evaluate((path: SVGPathElement) => {
          const box = path.getBBox();
          const steps = 24;
          const points: { x: number; y: number; inside: boolean }[] = [];
          // One step past each side, so the edges of the box count as
          // outside the piece.
          for (let i = -1; i <= steps; i++) {
            for (let j = -1; j <= steps; j++) {
              const x = box.x + ((i + 0.5) * box.width) / steps;
              const y = box.y + ((j + 0.5) * box.height) / steps;
              points.push({
                x,
                y,
                inside: path.isPointInFill(new DOMPoint(x, y)),
              });
            }
          }
          const outside = points.filter(point => !point.inside);
          const distanceToEdge = (point: { x: number; y: number }) =>
            Math.min(
              ...outside.map(o => Math.hypot(o.x - point.x, o.y - point.y)),
            );
          const best = points
            .filter(point => point.inside)
            .reduce((a, b) => (distanceToEdge(b) > distanceToEdge(a) ? b : a));

          const ctm = path.getScreenCTM();
          const onScreen = ctm
            ? new DOMPoint(best.x, best.y).matrixTransform(ctm)
            : new DOMPoint(best.x, best.y);
          const rect = path.getBoundingClientRect();
          return { x: onScreen.x - rect.left, y: onScreen.y - rect.top };
        });

    // Hovers a piece, retrying while the donut animates into place.
    const hoverSlice = async (slice: Locator, expectedText: string[]) => {
      await expect(async () => {
        await slice
          .locator('path')
          .first()
          .hover({ position: await getPointInside(slice), timeout: 2000 });
        for (const text of expectedText) {
          await expect(getChart()).toContainText(text, { timeout: 1000 });
        }
      }).toPass();
    };

    const clickSlice = async (slice: Locator) => {
      await expect(getSlices(1)).toHaveCount(2);
      await slice
        .locator('path')
        .first()
        .click({ position: await getPointInside(slice) });
    };

    test.beforeEach(async () => {
      // Ticking Food ticks Dining Out with it.
      await reportPage.checkOnlyCategories(['Food']);
      await expect(reportPage.getCategoryCheckbox('Dining Out')).toBeChecked();
      await reportPage.selectViz('Donut Graph');
    });

    test('rings a parent with a piece per subcategory', async () => {
      await reportPage.showLegendButton.click();
      await reportPage.showLabelsButton.click();
      await expect(
        page.locator('#custom-report-content').getByText('Dining Out', {
          exact: true,
        }),
      ).toBeVisible();

      await expect(getRings()).toHaveCount(2);
      // Food's own spending, then Dining Out
      await expect(getSlices(1)).toHaveCount(2);
      // Only the outer ring is labeled, so labels don't overlap: Food's own
      // 45.00 and Dining Out's 42.50 of 87.50, and no 100% for Food's slice.
      const percentLabels = getChart().getByText(/^\d+%$/);
      await expect(percentLabels).toHaveText(['51%', '49%']);

      await page.mouse.move(0, 0);
      await expect(page).toMatchThemeScreenshots();
    });

    test("shows a piece's name and amount when hovered", async () => {
      // Food's own 45.00 first, then Dining Out's 42.50
      await hoverSlice(getSlices(1).nth(0), ['Not in a subcategory', '45.00']);
      await hoverSlice(getSlices(1).nth(1), ['Dining Out', '42.50']);
      // The pieces add up to Food's slice.
      await hoverSlice(getSlices(0).nth(0), ['Food', '87.50']);
    });

    test("opens only a subcategory's transactions from its piece", async () => {
      await clickSlice(getSlices(1).nth(1));

      await expect(page).toHaveURL(/\/accounts/);
      const rows = page.getByTestId('transaction-table').getByTestId('row');
      await expect(rows).toHaveCount(1);
      await expect(rows.first()).toContainText('Kroger');
    });

    test("opens only the parent's own transactions from its piece", async () => {
      await clickSlice(getSlices(1).nth(0));

      await expect(page).toHaveURL(/\/accounts/);
      const rows = page.getByTestId('transaction-table').getByTestId('row');
      await expect(rows.first()).toContainText('Food');
      await expect(rows.filter({ hasText: 'Dining Out' })).toHaveCount(0);
      await expect(rows.filter({ hasText: 'Kroger' })).toHaveCount(0);
    });

    test('opens the parent and its subcategories from its slice', async () => {
      await clickSlice(getSlices(0).nth(0));

      await expect(page).toHaveURL(/\/accounts/);
      const rows = page.getByTestId('transaction-table').getByTestId('row');
      await expect(rows.filter({ hasText: 'Kroger' })).toHaveCount(1);
      await expect(
        rows.filter({ hasText: 'Food' }).filter({ hasNotText: 'Kroger' }),
      ).not.toHaveCount(0);
    });

    test('keeps a single ring for net balance types', async () => {
      await expect(getRings()).toHaveCount(2);
      // Net itself isn't offered for the donut.
      await reportPage.selectBalanceType('Payment', 'Net Payment');
      await expect(getRings()).toHaveCount(1);
    });

    test('shows both rings in a dashboard widget', async () => {
      await reportPage.saveNewReport('Food donut with Dining Out');

      const reportsPage = await navigation.goToReportsPage();
      await reportsPage.waitToLoad();
      const widget = reportsPage.pageContent
        .getByRole('button')
        .filter({ hasText: 'Food donut with Dining Out' });
      // New widgets go at the bottom, and cards are only drawn once
      // they're scrolled into view.
      await page.mouse.move(700, 400);
      await expect(async () => {
        await page.mouse.wheel(0, 1000);
        await expect(widget).toBeVisible({ timeout: 1000 });
      }).toPass();

      await expect(widget.locator('.recharts-pie')).toHaveCount(2);
      // Dining Out's piece is drawn in a shade of Food's color.
      await expect
        .poll(() =>
          widget
            .locator('.recharts-pie-sector path')
            .evaluateAll(paths =>
              paths.some(path =>
                path.getAttribute('fill')?.startsWith('color-mix('),
              ),
            ),
        )
        .toBe(true);
    });

    test('keeps the Category+Group donut as it was', async () => {
      await reportPage.selectSplit('Category', 'Category+Group');
      await reportPage.showLabelsButton.click();
      await expect(getRings()).toHaveCount(2);

      await page.mouse.move(0, 0);
      await expect(page).toMatchThemeScreenshots();
    });
  });

  test('ticks a parent together with its subcategories', async () => {
    const food = reportPage.getCategoryCheckbox('Food');
    const diningOut = reportPage.getCategoryCheckbox('Dining Out');
    await expect(diningOut).toBeChecked();

    await food.click();
    await expect(food).not.toBeChecked();
    await expect(diningOut).not.toBeChecked();

    await food.click();
    await expect(diningOut).toBeChecked();
  });
});
