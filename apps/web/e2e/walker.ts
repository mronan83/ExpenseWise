import { expect, type Page } from '@playwright/test';
import { BENCH_URL, E2E_SESSION_KEY, E2E_SUPABASE_URL, type MainPathWalker } from './bench/config';

/** The file in an upload: supabase-js sends it as one part of a form, after its own headers. */
function fileIn(body: Buffer): Buffer {
  const boundary = body.subarray(0, body.indexOf('\r\n'));
  if (!boundary.toString('latin1').startsWith('--')) return body;
  // The file is the one part with a type; it starts after that part's headers.
  const from = body.indexOf('\r\n\r\n', body.lastIndexOf('Content-Type:'));
  const end = body.indexOf(Buffer.concat([Buffer.from('\r\n'), boundary]), from);
  return body.subarray(from + 4, end === -1 ? undefined : end);
}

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
      const count = (event: Event) => {
        if (!event.isTrusted) return;
        // A figure on the amount keypad is a key, as one on the phone's own keyboard is.
        const typed =
          event.type === 'keydown' ||
          (event.target instanceof Element && event.target.closest('[data-key]') !== null);
        const name = typed ? 'keys' : 'taps';
        sessionStorage.setItem(name, String(Number(sessionStorage.getItem(name) ?? 0) + 1));
      };
      window.addEventListener('pointerdown', count, true);
      window.addEventListener('keydown', count, true);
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
      data: fileIn(route.request().postDataBuffer() ?? Buffer.from('')),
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

/** A receipt photographed from the Capture sheet, up to where its review opens. */
export async function captureReceipt(page: Page) {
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

/** Whether each is on the screen as it is (WebKit rounds a whole one to a hair under 1), not above, below or behind anything (US-UX-11 AC3). */
export async function onScreen(
  page: Page,
  texts: (string | RegExp)[],
  within = page.locator('main'),
) {
  // The sheet it came from has gone, as a person would wait to see.
  await page.waitForFunction(() => !document.querySelector('[data-moving]'));
  for (const text of texts) {
    const shown = within.getByText(text).first();
    await expect(shown, `${text} is on the screen`).toBeInViewport({ ratio: 0.99 });
    // Something opaque over its middle hides it; a link's invisible touch area doesn't.
    const covered = await shown.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const stack = document.elementsFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      const own = stack.findIndex((e) => e === el || el.contains(e) || e.contains(el));
      const opaque = (e: Element) =>
        !/^(transparent|rgba\(.*, 0\))$/.test(getComputedStyle(e).backgroundColor);
      return own === -1 || stack.slice(0, own).some((e) => e.matches('img') || opaque(e));
    });
    expect(covered, `nothing covers ${text}`).toBe(false);
  }
}
