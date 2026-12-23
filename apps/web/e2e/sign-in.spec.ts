import { expect, test, type Page } from '@playwright/test';
import { BENCH_URL, E2E_SUPABASE_URL, E2E_USER } from './bench/config';

/*
 * Signing in through the Sign in page itself (US-ACC-01), with the stand-in Supabase project's
 * answers given here and the app's own from the bench. Every other signed-in check starts from a
 * session already made.
 */

const EMAIL = `${E2E_USER}@example.com`;
const RIGHT = 'the right one';

test.beforeEach(async ({ page }) => {
  const user = {
    id: E2E_USER,
    aud: 'authenticated',
    email: EMAIL,
    app_metadata: {},
    user_metadata: {},
    created_at: '2026-10-01T00:00:00Z',
  };
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const response = await route.fetch({ url: `${BENCH_URL}${url.pathname}${url.search}` });
    await route.fulfill({ response });
  });
  await page.route(`${E2E_SUPABASE_URL}/auth/v1/user`, (route) => route.fulfill({ json: user }));
  await page.route(`${E2E_SUPABASE_URL}/auth/v1/token**`, (route) => {
    const sent = route.request().postDataJSON() as { email?: string; password?: string };
    if (sent.email !== EMAIL || sent.password !== RIGHT) {
      return route.fulfill({
        status: 400,
        json: { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' },
      });
    }
    return route.fulfill({
      json: {
        access_token: E2E_USER,
        refresh_token: E2E_USER,
        token_type: 'bearer',
        expires_in: 86_400,
        expires_at: Math.floor(Date.now() / 1000) + 86_400,
        user,
      },
    });
  });
});

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

async function signIn(page: Page, password: string) {
  await page.goto('/sign-in', { waitUntil: 'networkidle' });
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test('signs in with an email and password, and opens Home', async ({ page }) => {
  await signIn(page, RIGHT);
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { level: 1, name: /^Needs you/ })).toBeVisible();
  // Home has the person's own figures, so the session is theirs.
  await expect(page.getByRole('link', { name: 'All reports' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveCount(0);
});

test('says why a wrong password failed, and leaves the person signed out', async ({ page }) => {
  await signIn(page, 'the wrong one');
  await expect(page.getByText('Invalid login credentials')).toBeVisible();
  await expect(page).toHaveURL('/sign-in');
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
});
