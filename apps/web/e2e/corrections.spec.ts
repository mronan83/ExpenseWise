import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { layoutProblems, withBarsInPlace } from './layout';
import { signInWalker } from './walker';

/*
 * Correcting an approved drive (FR-EXP-03, ADR-0056), walked through the real app on the bench
 * API: one tap makes its reversal and new version, and each of the three says what the others are.
 */

/** The page fits the screen and passes WCAG 2.2 AA, in light and dark. */
async function holds(page: Page) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    expect(await layoutProblems(page)).toEqual([]);
    const axe = await withBarsInPlace(page, () =>
      new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze(),
    );
    expect(axe.violations.map((v) => v.id)).toEqual([]);
  }
  await page.emulateMedia({ colorScheme: 'light' });
}

test('corrects an approved drive with one tap: its new version opens, beside the reversal that cancels it', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signInWalker(page, 'approved-drive');
  await page.goto('/expenses', { waitUntil: 'networkidle' });
  await page.getByRole('link', { name: /Acme HQ/ }).click();
  const correct = page.getByRole('button', { name: 'Correct this drive' });
  await expect(correct).toBeVisible();
  // Approved, it has nothing to edit.
  await expect(
    page.getByRole('button', { name: /^(Change the drive|Use this|Choose another)$/ }),
  ).toHaveCount(0);
  await holds(page);
  const approved = page.url();

  await correct.click();
  await expect(page.getByText('Replaces')).toBeVisible();
  expect(page.url()).not.toBe(approved);
  await expect(page.getByRole('button', { name: 'Change the drive' })).toBeVisible();
  await holds(page);

  // Back on what was approved: unchanged, and it says what corrected it.
  await page.getByRole('link', { name: /Acme HQ .* \$/ }).click();
  await expect(page).toHaveURL(approved);
  await expect(page.getByText('Corrected by')).toBeVisible();
  await expect(correct).toHaveCount(0);

  await page.goto('/expenses', { waitUntil: 'networkidle' });
  await page.getByRole('link', { name: /Reversal: Acme HQ/ }).click();
  await expect(page.getByText('It cancels an approved drive')).toBeVisible();
  await expect(page.getByText('Cancels', { exact: false }).first()).toBeVisible();
  await expect(
    page.getByRole('button', { name: /^(Change the drive|Use this|Choose another)$/ }),
  ).toHaveCount(0);
  await expect(page.getByRole('alert').filter({ hasText: /./ })).toHaveCount(0);
  await holds(page);
});
