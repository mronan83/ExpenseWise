import { expect, test, type Page } from '@playwright/test';
import { BENCH_URL } from './bench/config';
import { captureReceipt, onScreen, signInWalker } from './walker';

/*
 * The rebuilt main path past its tap count (US-UX-11, #121): a correction stays over the receipt
 * and isn't lost, what is confirmed is on screen on the smallest iPhone, and a claim is never
 * submitted other than as it was shown. main-path.spec.ts counts the taps.
 */

const DATE = /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/;
const settled = (page: Page) =>
  page.waitForFunction(() => !document.querySelector('[data-moving]'));

/** The API's answer to a path, changed on its way to the page. */
async function answer(
  page: Page,
  path: RegExp,
  change: (json: Record<string, unknown>, nth: number) => Record<string, unknown>,
) {
  let nth = 0;
  await page.route(
    (url) => path.test(url.pathname),
    async (route) => {
      const url = new URL(route.request().url());
      const response = await route.fetch({ url: `${BENCH_URL}${url.pathname}${url.search}` });
      const json = (await response.json()) as Record<string, unknown>;
      nth += 1;
      await route.fulfill({ response, json: change(json, nth) });
    },
  );
}

/** From a clean receipt to its claim, open over Home. */
async function openTheClaim(page: Page) {
  await page.getByRole('button', { name: 'Looks right' }).click();
  await page.getByRole('button', { name: /^Check and submit/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Your claim' });
  await expect(sheet.getByRole('button', { name: 'Submit the claim' })).toBeVisible();
  await settled(page);
  return sheet;
}

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test('corrects a field on a sheet over the receipt, and keeps it when the person leaves and comes back', async ({
  page,
}) => {
  await signInWalker(page, 'main-path/corrected');
  await captureReceipt(page);
  const receipt = page.url();
  await page.getByRole('button', { name: /^Total, not sure of it/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Total' });
  await settled(page);
  await expect(sheet.getByRole('group', { name: 'The receipt, at its total' })).toBeVisible();
  // A keyboard types into it as the keypad does: the first figure replaces what was read.
  await page.keyboard.type('10140');
  await expect(sheet.getByRole('textbox', { name: 'Total' })).toHaveValue('$101.40');
  await page.keyboard.press('Enter');
  await expect(sheet).toBeHidden();
  expect(page.url(), 'it never left the receipt').toBe(receipt);
  await expect(page.getByRole('button', { name: /^Total, corrected from \$84\.50/ })).toBeVisible();

  await page.getByRole('link', { name: 'Later' }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto(receipt, { waitUntil: 'networkidle' });
  await expect(page.getByRole('button', { name: /^Total, corrected from \$84\.50/ })).toBeVisible();
  await page.getByRole('button', { name: 'Looks right' }).click();
  await expect(page.getByRole('status').filter({ hasText: '$101.40' })).toBeVisible();
});

test('shows the amount, date and category with Looks right on the smallest iPhone, and Change opens the receipt again', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await signInWalker(page, 'main-path/corrected');
  await captureReceipt(page);
  await expect(page.getByRole('heading', { name: 'Is this right?' })).toBeVisible();
  await onScreen(page, ['$84.50', DATE, /^Meals/, 'Looks right']);
  const receipt = page.url();
  await page.getByRole('button', { name: 'Looks right' }).click();
  await page.getByRole('status').getByRole('link', { name: 'Change' }).click();
  await expect(page).toHaveURL(receipt);
  // Filed, and still open to correct until its claim is submitted.
  await expect(page.getByRole('heading', { level: 1, name: 'Juniper Grill' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Total/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Looks right' })).toHaveCount(0);
});

test('shows the claim again instead of submitting it when something on it changed meanwhile', async ({
  page,
}) => {
  await signInWalker(page, 'main-path/clean');
  await captureReceipt(page);
  let submitted = 0;
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/submit')) submitted += 1;
  });
  await answer(page, /\/approval$/, (json, nth) =>
    nth === 1
      ? {
          ...json,
          expenses: (json.expenses as Record<string, unknown>[]).map((e) => ({
            ...e,
            merchant: `Before: ${String(e.merchant)}`,
          })),
        }
      : json,
  );
  const sheet = await openTheClaim(page);
  await expect(sheet.getByText('Before: Yellow Cab Omaha')).toBeVisible();
  await sheet.getByRole('button', { name: 'Submit the claim' }).click();
  await expect(sheet.getByRole('alert')).toContainText('Check it again');
  await expect(sheet.getByText('Yellow Cab Omaha', { exact: true })).toBeVisible();
  expect(submitted, 'nothing was submitted unseen').toBe(0);
  await sheet.getByRole('button', { name: 'Submit the claim' }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Submitted: / })).toBeVisible();
  expect(submitted).toBe(1);
});

test('keeps the claim open, saying why, when it can’t be submitted, and submits it on the next tap', async ({
  page,
}) => {
  await signInWalker(page, 'main-path/clean');
  await captureReceipt(page);
  let refused = false;
  let closes = 0;
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/close')) closes += 1;
  });
  // The report is read slowly, so the next tap comes before it is read again.
  await page.route(
    (url) => /\/v1\/reports\/[^/]+$/.test(url.pathname),
    async (route) => {
      if (refused) await new Promise((done) => setTimeout(done, 700));
      await route.fallback();
    },
  );
  await page.route(
    (url) => url.pathname.endsWith('/submit'),
    async (route) => {
      if (refused) return route.fallback();
      refused = true;
      return route.fulfill({
        status: 503,
        contentType: 'application/problem+json',
        body: JSON.stringify({ title: 'Try again in a moment', status: 503 }),
      });
    },
  );
  const sheet = await openTheClaim(page);
  await sheet.getByRole('button', { name: 'Submit the claim' }).click();
  await expect(sheet.getByRole('alert')).toContainText('Try again in a moment');
  await expect(sheet.getByText('$436.60')).toBeVisible();
  await sheet.getByRole('button', { name: 'Submit the claim' }).click();
  await expect(page.getByRole('status').filter({ hasText: /^Submitted: / })).toBeVisible();
  expect(closes, 'the report is closed once').toBe(1);
});

test('keeps a report’s buttons where they first appear while the rest of it loads', async ({
  page,
}) => {
  await signInWalker(page, 'main-path/clean');
  await captureReceipt(page);
  await page.getByRole('button', { name: 'Looks right' }).click();
  await expect(page).toHaveURL(/\/$/);
  // Everything read after the report itself arrives late, as on a slow connection.
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route(
    (url) => /\/reports\/[^/]+\/(approval|categories)$/.test(url.pathname),
    async (route) => {
      await held;
      await route.fallback();
    },
  );
  await page.getByRole('link', { name: 'Reports', exact: true }).click();
  await page.getByRole('main').locator('a[href^="/reports/"]').first().click();
  const buttons = ['Check and submit', 'Close the report'].map((name) =>
    page.getByRole('button', { name }),
  );
  await expect(buttons[0]!).toBeVisible();
  const at = () => Promise.all(buttons.map((b) => b.boundingBox()));
  const before = await at();
  release();
  await expect(page.getByRole('heading', { name: 'Approval' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'By category and type' })).toBeVisible();
  expect(await at()).toEqual(before);
});
