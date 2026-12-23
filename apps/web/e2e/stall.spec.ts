import { expect, test, type Page } from '@playwright/test';
import { BENCH_URL, E2E_SESSION_KEY, E2E_SUPABASE_URL, E2E_USER } from './bench/config';

const session = {
  access_token: E2E_USER,
  refresh_token: E2E_USER,
  token_type: 'bearer',
  expires_in: 86_400,
  // Far off, so a screen seen on a later day of the clock still holds a live session.
  expires_at: Math.floor(Date.now() / 1000) + 10 * 365 * 86_400,
  user: {
    id: E2E_USER,
    aud: 'authenticated',
    email: `${E2E_USER}@example.com`,
    app_metadata: {},
    user_metadata: {},
    created_at: '2026-10-01T00:00:00Z',
  },
};


const VARIANT = process.env.VARIANT ?? 'asis';
const CSS: Record<string, string> = {
  noglass: '*{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}',
  plainbackdrop: 'dialog::backdrop{opacity:1!important}',
};
const within = <T>(work: Promise<T>, ms: number) =>
  Promise.race([work.then(() => true, () => true), new Promise<boolean>((r) => setTimeout(() => r(false), ms))]);

/** Whether the page still runs script at all, and whether it still draws frames. */
async function alive(page: Page) {
  const script = await within(page.evaluate(() => 1), 6_000);
  const frames = script && (await within(page.evaluate(() => new Promise((r) => requestAnimationFrame(r))), 6_000));
  return { script, frames };
}

const BARE = `<!doctype html><title>bare</title><h1>Bare</h1><p>${'word '.repeat(400)}</p>`;

for (let part = 0; part < 30; part++) {
  test(`part ${part}`, async ({ page }) => {
    test.setTimeout(400_000);
    await page.addInitScript(([k, v]) => localStorage.setItem(k!, v!), [E2E_SESSION_KEY, JSON.stringify(session)]);
    const app = true;
    if (app) {
      await page.route('**/api/v1/**', async (route) => {
        const url = new URL(route.request().url());
        const response = await route.fetch({ url: `${BENCH_URL}${url.pathname}${url.search}` });
        await route.fulfill({ response });
      });
      await page.route(`${E2E_SUPABASE_URL}/**`, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
    }
    if (VARIANT === 'bareroute') {
      await page.route('**/bare', (route) => route.fulfill({ contentType: 'text/html', body: BARE }));
      await page.route('**/data/*', (route) => route.fulfill({ json: { ok: true } }));
    }
    // One page of the app's server that holds none of its script.
    const path = app ? '/' : VARIANT === 'bareroute' ? '/bare' : '/api/v1/health';
    let step = 'start';
    const until = Date.now() + 130_000;
    let loads = 0;
    while (Date.now() < until) {
      const go = async () => {
        step = 'load';
        await page.goto(path, { waitUntil: 'networkidle' });
        const button = page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Capture' });
        const sheet = page.getByRole('dialog', { name: 'Bring something in' });
        const still = () => page.waitForFunction(() => !document.querySelector('[data-moving]'), undefined, { polling: 50 });
        if (VARIANT === 'taponly') {
          // Taps that open nothing, as many as opening and closing the sheet takes.
          step = 'tap';
          await page.getByRole('heading', { level: 1 }).first().click();
          await page.waitForTimeout(400);
          await page.getByRole('heading', { level: 1 }).first().click();
          await page.waitForTimeout(400);
          return;
        }
        const press = async (what: typeof button) =>
          VARIANT === 'sheetnotap' ? what.evaluate((el) => (el as HTMLElement).click()) : what.click();
        step = 'open';
        await press(button);
        await expect(sheet).toBeVisible();
        step = 'settle';
        await still();
        step = 'close';
        await press(sheet.getByRole('button', { name: 'Close' }));
        await expect(sheet).toBeHidden();
      };
      if (!(await within(go(), 25_000))) {
        const now = await alive(page);
        console.log(`STALL ${VARIANT} part ${part} load ${loads} at ${step}: script ${now.script}, frames ${now.frames}`);
        break;
      }
      loads++;
    }
    console.log(`LOADS ${VARIANT} ${loads}`);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });
}
