import { expect, test, type Page } from '@playwright/test';
import { BENCH_URL, E2E_SESSION_KEY, E2E_SUPABASE_URL, type MainPathWalker } from './bench/config';

/*
 * The taps an expense takes on the main path (NFR-UX-12, US-UX-13): a receipt captured, read,
 * confirmed and submitted, walked through the real app on the bench API. Every touch the page
 * receives is counted as it lands, so a tap added anywhere on the way shows here.
 *
 * Two receipts are walked (the product owner's word of Dec 22): one read with confidence, and one
 * whose total was misread. iOS's own camera takes two more taps, the shutter and Use Photo, which
 * no screen of ours can save, so they are left out.
 */

/**
 * The numbers to beat (R-TAPS-CLEAN, R-TAPS-CORRECTED), counted on Dec 22, 2026 before the main
 * path is rebuilt (#120). The rebuilt path must take fewer (#121).
 */
const CLEAN_TAPS = 9;
const CORRECTED_TAPS = 12;
/** Of either count, the taps that submit the claim; the rest get the receipt right and filed. */
const CLAIM_TAPS = 5;
/** Keys pressed to put the total right, counted apart from taps. */
const CORRECTED_KEYS = 11;

/** Signs a new person in, sends uploads to the bench, and counts what the page is touched with. */
async function walkerAt(page: Page, kind: 'clean' | 'corrected') {
  const made = await page.request.post(`${BENCH_URL}/__bench/main-path/${kind}`);
  expect(made.ok(), 'the bench makes someone to walk the path').toBe(true);
  const { user } = (await made.json()) as MainPathWalker;
  const account = {
    id: user,
    aud: 'authenticated',
    email: `${user}@example.com`,
    app_metadata: {},
    user_metadata: {},
    created_at: '2026-10-01T00:00:00Z',
  };
  const session = {
    access_token: user,
    refresh_token: user,
    token_type: 'bearer',
    expires_in: 86_400,
    expires_at: Math.floor(Date.now() / 1000) + 10 * 365 * 86_400,
    user: account,
  };
  await page.addInitScript(
    ([key, value]) => {
      localStorage.setItem(key!, value!);
      const count = (name: string) => (event: Event) => {
        if (!event.isTrusted) return;
        sessionStorage.setItem(name, String(Number(sessionStorage.getItem(name) ?? 0) + 1));
      };
      window.addEventListener('pointerdown', count('taps'), true);
      window.addEventListener('keydown', count('keys'), true);
    },
    [E2E_SESSION_KEY, JSON.stringify(session)],
  );
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const response = await route.fetch({ url: `${BENCH_URL}${url.pathname}${url.search}` });
    await route.fulfill({ response });
  });
  await page.route(`${E2E_SUPABASE_URL}/**`, (route) => route.fulfill({ json: {} }));
  await page.route(`${E2E_SUPABASE_URL}/auth/v1/user`, (route) => route.fulfill({ json: account }));
  await page.route(`${E2E_SUPABASE_URL}/storage/v1/object/upload/sign/**`, async (route) => {
    const [, path = ''] = /\/upload\/sign\/[^/]+\/([^?]+)/.exec(route.request().url()) ?? [];
    await page.request.put(`${BENCH_URL}/files/${encodeURIComponent(decodeURIComponent(path))}`, {
      data: route.request().postDataBuffer() ?? Buffer.from(''),
    });
    await route.fulfill({ json: { Key: path } });
  });
  await page.goto('/', { waitUntil: 'networkidle' });
  return () =>
    page.evaluate(() => ({
      taps: Number(sessionStorage.getItem('taps') ?? 0),
      keys: Number(sessionStorage.getItem('keys') ?? 0),
    }));
}

/** A photo as the camera hands it over: drawn here, never a real receipt. */
async function photo(page: Page): Promise<Buffer> {
  const url = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 300;
    canvas.height = 600;
    const draw = canvas.getContext('2d')!;
    draw.fillStyle = '#fff';
    draw.fillRect(0, 0, 300, 600);
    draw.fillStyle = '#333';
    for (let y = 40; y < 560; y += 28) draw.fillRect(30, y, 60 + ((y * 7) % 170), 8);
    return canvas.toDataURL('image/png');
  });
  return Buffer.from(url.split(',')[1]!, 'base64');
}

async function capture(page: Page) {
  const buffer = await photo(page);
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('button', { name: 'Capture' })
    .click();
  const sheet = page.getByRole('dialog', { name: 'Bring something in' });
  await page.waitForFunction(() => !document.querySelector('[data-moving]'));
  const [camera] = await Promise.all([
    page.waitForEvent('filechooser'),
    sheet.getByText('Take a photo of a receipt').click(),
  ]);
  await camera.setFiles({ name: 'receipt.png', mimeType: 'image/png', buffer });
  await expect(page).toHaveURL(/\/receipts\/[0-9a-f-]{36}$/);
}

/** Its category and type, as suggested, on the expense the receipt became. */
async function confirmCategory(page: Page) {
  await page.getByRole('link', { name: 'Its expense' }).click();
  const category = page.getByRole('region', { name: 'Category and type' });
  await category.getByRole('button', { name: 'Use this' }).click();
  await expect(category.getByRole('button', { name: 'Change' })).toBeVisible();
}

async function submitTheClaim(page: Page) {
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'Reports' })
    .click();
  await expect(page).toHaveURL(/\/reports$/);
  // The approval and the breakdown arrive after the report, above its buttons, and push them down
  // (GAP-64, #124). A tap in that moment misses, so the walk waits for both, as a person has to.
  const late = ['approval', 'categories'].map((part) =>
    page.waitForResponse((r) => new URL(r.url()).pathname.endsWith(`/${part}`)),
  );
  await page.getByRole('main').locator('a[href^="/reports/"]').first().click();
  await Promise.all(late);
  await expect(page.getByRole('region', { name: 'By category and type' })).toBeVisible();
  await page.getByRole('button', { name: 'Close the report' }).click();
  await page.getByRole('button', { name: 'Submit for approval' }).click();
  await page.getByRole('button', { name: 'Submit it' }).click();
  await expect(page.getByText(/^Submitted /).first()).toBeVisible();
}

// A screen may still be loading through the bench when its test ends; its answer is let go.
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test.describe('the taps an expense takes, from capture to submit (NFR-UX-12)', () => {
  test('counts the taps of a receipt read with confidence', async ({ page }) => {
    const counted = await walkerAt(page, 'clean');
    await capture(page);
    await expect(page.getByText(/read it with confidence/)).toBeVisible();
    await confirmCategory(page);
    const filed = await counted();
    await submitTheClaim(page);
    const done = await counted();
    expect(done.taps, 'taps in all').toBe(CLEAN_TAPS);
    expect(done.taps - filed.taps, 'taps to submit the claim').toBe(CLAIM_TAPS);
    expect(done.keys, 'nothing is typed').toBe(0);
  });

  test('counts the taps of a receipt whose total was misread', async ({ page }) => {
    const counted = await walkerAt(page, 'corrected');
    await capture(page);
    await page.getByRole('button', { name: 'Edit a field' }).click();
    const total = page.getByRole('textbox', { name: 'Total' });
    await total.click();
    // A tap past the figures puts the caret after them, as it does on an iPhone.
    await total.evaluate((el: HTMLInputElement) => el.setSelectionRange(99, 99));
    for (let i = '84.50'.length; i > 0; i--) await total.press('Backspace');
    await total.pressSequentially('101.40');
    await page.getByRole('button', { name: 'Save and file' }).click();
    await expect(page.getByText(/correcting the total/)).toBeVisible();
    await confirmCategory(page);
    const filed = await counted();
    await submitTheClaim(page);
    await expect(page.getByText('$514.00').first()).toBeVisible();
    const done = await counted();
    expect(done.taps, 'taps in all').toBe(CORRECTED_TAPS);
    expect(done.taps - filed.taps, 'taps to submit the claim').toBe(CLAIM_TAPS);
    expect(done.keys, 'keys to put the total right').toBe(CORRECTED_KEYS);
  });
});
