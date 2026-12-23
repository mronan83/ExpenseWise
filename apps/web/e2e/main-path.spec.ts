import { expect, test, type Page } from '@playwright/test';
import { captureReceipt, onScreen, signInWalker } from './walker';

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
 * What each takes now (R-TAPS-CLEAN, R-TAPS-CORRECTED), since the main path was rebuilt (#121).
 * Before it, counted the same way on Dec 22, 2026 (#120), they took 9 and 12, and 11 keys. A tap
 * more, or one less, fails here, so the number on record is always the app's own.
 */
const CLEAN_TAPS = 5;
const CORRECTED_TAPS = 7;
/** Of either count, the taps that submit the claim; the rest get the receipt right and filed. */
const CLAIM_TAPS = 2;
/** Figures pressed on the keypad to put the total right, counted apart from taps. */
const CORRECTED_KEYS = 5;

/** A new person at the start of the path, with what the page is touched with counted. */
async function walkerAt(page: Page, kind: 'clean' | 'corrected') {
  return signInWalker(page, `main-path/${kind}`);
}

/** A date as every screen writes one. */
const DATE = /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/;

/** Looks right, with what it covers on screen first; it goes Home, which says what was filed. */
async function looksRight(page: Page, shown: (string | RegExp)[]) {
  await expect(page.getByRole('heading', { name: 'Is this right?' })).toBeVisible();
  await onScreen(page, shown);
  await page.getByRole('button', { name: 'Looks right' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('status').filter({ hasText: /^Filed: / })).toBeVisible();
}

/** The claim, checked and submitted from Home, each expense on screen before it goes. */
async function submitTheClaim(page: Page, shown: (string | RegExp)[]) {
  await page.getByRole('button', { name: /^Check and submit/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Your claim' });
  const submit = sheet.getByRole('button', { name: 'Submit the claim' });
  await expect(submit).toBeVisible();
  await page.waitForFunction(() => !document.querySelector('[data-moving]'));
  await onScreen(page, shown, sheet);
  await submit.click();
  await expect(page.getByRole('status').filter({ hasText: /^Submitted: / })).toBeVisible();
}

// A screen may still be loading through the bench when its test ends; its answer is let go.
test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

test.describe('the taps an expense takes, from capture to submit (NFR-UX-12)', () => {
  test('counts the taps of a receipt read with confidence', async ({ page }) => {
    const counted = await walkerAt(page, 'clean');
    await captureReceipt(page);
    await looksRight(page, ['$24.00', DATE, /^Travel › /, 'Yellow Cab Omaha']);
    const filed = await counted();
    await submitTheClaim(page, ['$24.00', '$412.60', /Travel › Lodging/, '$436.60']);
    const done = await counted();
    expect(done.taps, 'taps in all').toBe(CLEAN_TAPS);
    expect(done.taps - filed.taps, 'taps to submit the claim').toBe(CLAIM_TAPS);
    expect(done.keys, 'nothing is typed').toBe(0);
  });

  test('counts the taps of a receipt whose total was misread', async ({ page }) => {
    const counted = await walkerAt(page, 'corrected');
    await captureReceipt(page);
    await page.getByRole('button', { name: /^Total, not sure of it/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Total' });
    await page.waitForFunction(() => !document.querySelector('[data-moving]'));
    for (const figure of '10140') {
      await sheet.getByRole('button', { name: figure, exact: true }).click();
    }
    await expect(sheet.getByRole('textbox', { name: 'Total' })).toHaveValue('$101.40');
    await sheet.getByRole('button', { name: 'Save' }).click();
    await expect(sheet).toBeHidden();
    await looksRight(page, ['$101.40', /corrected from \$84\.50/, DATE, /^Meals/]);
    const filed = await counted();
    await submitTheClaim(page, ['$101.40', '$412.60', '$514.00']);
    const done = await counted();
    expect(done.taps, 'taps in all').toBe(CORRECTED_TAPS);
    expect(done.taps - filed.taps, 'taps to submit the claim').toBe(CLAIM_TAPS);
    expect(done.keys, 'keys to put the total right').toBe(CORRECTED_KEYS);
  });
});
