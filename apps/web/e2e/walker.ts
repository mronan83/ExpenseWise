import { expect, type Page } from '@playwright/test';
import { BENCH_URL, E2E_SESSION_KEY, E2E_SUPABASE_URL, type MainPathWalker } from './bench/config';

/**
 * Has the bench make a person of their own at `path`, signs them in, sends their uploads to the
 * bench, and counts what the page is touched with.
 */
export async function signInWalker(page: Page, path: string) {
  const made = await page.request.post(`${BENCH_URL}/__bench/${path}`);
  expect(made.ok(), 'the bench makes someone of their own').toBe(true);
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
