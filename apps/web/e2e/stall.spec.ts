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

for (let part = 0; part < 30; part++) {
  test(`part ${part}`, async ({ page }) => {
    test.setTimeout(420_000);
    if (VARIANT === 'nospring') await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(([k, v]) => localStorage.setItem(k!, v!), [E2E_SESSION_KEY, JSON.stringify(session)]);
    await page.route('**/api/v1/**', async (route) => {
      const url = new URL(route.request().url());
      const response = await route.fetch({ url: `${BENCH_URL}${url.pathname}${url.search}` });
      await route.fulfill({ response });
    });
    await page.route(`${E2E_SUPABASE_URL}/**`, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
    let step = 'start';
    for (let i = 0; i < 6; i++) {
      const go = async () => {
        step = 'load';
        await page.goto('/', { waitUntil: 'networkidle' });
        if (CSS[VARIANT]) await page.addStyleTag({ content: CSS[VARIANT] });
        for (let j = 0; j < 12; j++) {
          step = 'open';
          await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Capture' }).click();
          const sheet = page.getByRole('dialog', { name: 'Bring something in' });
          await expect(sheet).toBeVisible();
          step = 'settle';
          await page.waitForFunction(() => !document.querySelector('[data-moving]'), undefined, { polling: 50 });
          step = 'close';
          await sheet.getByRole('button', { name: 'Close' }).click();
          await expect(sheet).toBeHidden();
        }
      };
      const fine = await within(go(), 60_000);
      if (!fine) {
        const now = await alive(page);
        console.log(`STALL ${VARIANT} part ${part} round ${i} at ${step}: script ${now.script}, frames ${now.frames}`);
        return;
      }
      console.log(`ROUND ${VARIANT} 12`);
    }
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });
}
