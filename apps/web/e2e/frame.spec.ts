import { expect, test, type Locator, type Page } from '@playwright/test';
import { still } from './layout';

/*
 * The frame of every screen (#119): the Capture sheet that follows a finger (US-UX-08), the
 * glass bars (US-UX-09) and a press that shows at once (US-UX-12). Signed out is enough: Home
 * has its header, the tab bar and Capture.
 */

/** How far below its resting place the element is drawn, in pixels. */
const drawnY = (target: Locator) =>
  target.evaluate((el) => {
    const t = getComputedStyle(el).transform;
    return t === 'none' ? 0 : new DOMMatrix(t).m42;
  });

const captureButton = (page: Page) =>
  page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('button', { name: 'Capture', exact: true });

const captureSheet = (page: Page) => page.getByRole('dialog', { name: 'Bring something in' });

async function openCapture(page: Page) {
  await page.goto('/', { waitUntil: 'networkidle' });
  await captureButton(page).click();
  const sheet = captureSheet(page);
  await expect(sheet).toBeVisible();
  return sheet;
}

/** A mouse pressed on the sheet's handle, as a finger taking hold of it. */
async function takeHold(page: Page, sheet: Locator) {
  const box = (await sheet.locator('[data-sheet-handle]').boundingBox())!;
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  return at;
}

test.describe('the Capture sheet (#119, US-UX-08)', () => {
  test('rises from the tab bar and settles without bouncing, the screen dimmed behind it', async ({
    page,
  }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await captureButton(page).click();
    const sheet = captureSheet(page);
    const path = await sheet.evaluate(async (el) => {
      const ys: number[] = [];
      for (let i = 0; i < 50; i++) {
        const t = getComputedStyle(el).transform;
        ys.push(t === 'none' ? 0 : new DOMMatrix(t).m42);
        await new Promise((r) => requestAnimationFrame(r));
      }
      return ys;
    });
    expect(path[0], 'it starts below where it rests').toBeGreaterThan(20);
    for (let i = 1; i < path.length; i++) {
      expect(path[i]!, `it only rises, frame ${i}`).toBeLessThanOrEqual(path[i - 1]! + 0.5);
    }
    expect(Math.min(...path), 'it never overshoots its resting place').toBeGreaterThan(-0.5);
    await still(page);
    expect(await drawnY(sheet)).toBeCloseTo(0, 0);
    const dim = await sheet.evaluate((el) => getComputedStyle(el, '::backdrop').backgroundColor);
    expect(dim, 'the screen behind it is dimmed').not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
  });

  test('opens and closes all the way even when the browser stops drawing frames', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const real = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (callback) =>
        real((now) => {
          if (!document.documentElement.hasAttribute('data-no-frames')) callback(now);
        });
    });
    await page.goto('/', { waitUntil: 'networkidle' });
    await captureButton(page).evaluate((el) => {
      document.documentElement.setAttribute('data-no-frames', '');
      (el as HTMLElement).click();
    });
    const sheet = captureSheet(page);
    await expect(sheet).toBeVisible();
    await still(page);
    expect(await drawnY(sheet)).toBeCloseTo(0, 0);
    await sheet
      .getByRole('button', { name: 'Close' })
      .evaluate((el) => (el as HTMLElement).click());
    await expect(sheet).toBeHidden();
  });

  test('follows a finger from where it took hold, and gives less the further it is pulled up', async ({
    page,
  }) => {
    const sheet = await openCapture(page);
    await still(page);
    const at = await takeHold(page, sheet);
    await page.mouse.move(at.x, at.y + 60, { steps: 6 });
    expect(await drawnY(sheet), 'it follows the finger 1:1').toBeCloseTo(60, 0);
    await page.mouse.move(at.x, at.y - 100, { steps: 8 });
    const up = await drawnY(sheet);
    expect(up, 'pulled up past its top it goes a little way').toBeLessThan(-5);
    expect(up, 'but much less than the finger did').toBeGreaterThan(-75);
    await page.mouse.move(at.x, at.y, { steps: 4 });
    await page.waitForTimeout(150);
    await page.mouse.up();
    await still(page);
    expect(await drawnY(sheet)).toBeCloseTo(0, 0);
  });

  test('closes when flicked, and springs back when let go slowly short of halfway', async ({
    page,
  }) => {
    const sheet = await openCapture(page);
    await still(page);
    // A slow, short drag, held a moment before letting go: it goes back to where it rests.
    let at = await takeHold(page, sheet);
    for (const dy of [12, 24, 36]) {
      await page.mouse.move(at.x, at.y + dy);
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(200);
    await page.mouse.up();
    await still(page);
    await expect(sheet).toBeVisible();
    expect(await drawnY(sheet)).toBeCloseTo(0, 0);
    // A quick flick down: it carries on and closes.
    at = await takeHold(page, sheet);
    await page.mouse.move(at.x, at.y + 90, { steps: 3 });
    await page.mouse.up();
    await expect(sheet).toBeHidden();
  });

  test('stops under a finger that catches it while it moves, and follows it', async ({ page }) => {
    const sheet = await openCapture(page);
    await still(page);
    // Close sets it moving; a finger then takes hold of its title row mid-way.
    const caught = await sheet.evaluate(async (el) => {
      const y = () => {
        const t = getComputedStyle(el).transform;
        return t === 'none' ? 0 : new DOMMatrix(t).m42;
      };
      const pointer = (type: string, target: Element, clientY: number) =>
        target.dispatchEvent(
          new PointerEvent(type, { bubbles: true, pointerId: 7, clientX: 100, clientY }),
        );
      el.querySelector<HTMLButtonElement>('button')!.click();
      await new Promise((r) => setTimeout(r, 80));
      const grip = el.querySelector('[data-sheet-grip]')!;
      const box = grip.getBoundingClientRect();
      const fingerY = box.top + 8;
      pointer('pointerdown', grip, fingerY);
      const caughtAt = y();
      await new Promise((r) => setTimeout(r, 150));
      const held = y();
      pointer('pointermove', grip, fingerY + 20);
      const followed = y();
      pointer('pointerup', grip, fingerY + 20);
      return { caughtAt, held, followed };
    });
    expect(caught.caughtAt, 'it had started to move').toBeGreaterThan(1);
    expect(caught.held, 'it stays under the finger').toBeCloseTo(caught.caughtAt, 0);
    expect(caught.followed - caught.caughtAt, 'it follows the finger').toBeCloseTo(20, 0);
    // Close had been asked for, so letting go finishes closing it.
    await expect(sheet).toBeHidden();
  });

  test('closes with Close, with Escape and with a tap outside it, moving away as it goes', async ({
    page,
  }) => {
    let sheet = await openCapture(page);
    await still(page);
    await sheet.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toBeHidden();

    sheet = await openCapture(page);
    await still(page);
    await page.keyboard.press('Escape');
    await expect.poll(() => drawnY(sheet), { message: 'it moves away' }).toBeGreaterThan(5);
    await expect(sheet).toBeHidden();
    await expect(captureButton(page), 'focus goes back to Capture').toBeFocused();

    sheet = await openCapture(page);
    await still(page);
    await page.mouse.click(10, 10);
    await expect(sheet).toBeHidden();
  });

  test('fades in and out instead of sliding when the phone asks for less motion', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/', { waitUntil: 'networkidle' });
    await captureButton(page).click();
    const sheet = captureSheet(page);
    const opening = await sheet.evaluate(async (el) => {
      const frames: { transform: string; opacity: number }[] = [];
      for (let i = 0; i < 20; i++) {
        const style = getComputedStyle(el);
        frames.push({ transform: style.transform, opacity: Number(style.opacity) });
        await new Promise((r) => requestAnimationFrame(r));
      }
      return frames;
    });
    expect(new Set(opening.map((f) => f.transform)), 'it never slides').toEqual(new Set(['none']));
    expect(opening.at(-1)!.opacity, 'it fades in').toBe(1);
    expect(opening[0]!.opacity, 'from nothing').toBeLessThan(1);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  });
});

test.describe('glass bars (#119, US-UX-09)', () => {
  /** Reads a computed colour as red, green, blue (0–255) and alpha (0–1). */
  const rgba = (css: string): [number, number, number, number] => {
    const srgb = /color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)/.exec(css);
    if (srgb) {
      const [, r, g, b, a] = srgb;
      return [Number(r) * 255, Number(g) * 255, Number(b) * 255, a === undefined ? 1 : Number(a)];
    }
    const [r, g, b, a] = (/rgba?\(([^)]+)\)/.exec(css)?.[1] ?? '0,0,0,0')
      .split(/[\s,/]+/)
      .filter(Boolean)
      .map(Number);
    return [r!, g!, b!, a === undefined ? 1 : a];
  };
  const hex = (c: number[]) =>
    `#${c
      .slice(0, 3)
      .map((v) => Math.round(v).toString(16).padStart(2, '0'))
      .join('')}`;
  const fromHex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const contrast = (a: string, b: string) => {
    const lum = (h: string) => {
      const f = (c: number) => {
        const v = c / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      };
      const [r, g, b] = fromHex(h);
      return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
    };
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (hi! + 0.05) / (lo! + 0.05);
  };

  /** The tab bar and the screen's header, as drawn, with the theme's colours. */
  async function bars(page: Page) {
    return page.evaluate(() => {
      const css = getComputedStyle(document.documentElement);
      const names = ['paper', 'sheet', 'ink', 'ink-2', 'ink-3', 'rule', 'carbon', 'carbon-wash'];
      const all = [...names, 'ok', 'warn', 'bad'];
      const tokens = Object.fromEntries(all.map((n) => [n, css.getPropertyValue(`--${n}`).trim()]));
      const tabBar = document.querySelector('nav[aria-label="Main"]')!.parentElement!;
      const header = document.querySelector('[data-screen-header]')!;
      return {
        tokens,
        bars: [tabBar, header].map((el) => {
          const style = getComputedStyle(el);
          return {
            background: style.backgroundColor,
            filter: style.backdropFilter || style.getPropertyValue('-webkit-backdrop-filter'),
            position: style.position,
            edge: style.borderTopColor,
          };
        }),
      };
    });
  }

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`puts the tab bar and the header on glass the screen scrolls under, their labels at 4.5:1 over anything, ${colorScheme}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto('/');
      const { tokens, bars: drawn } = await bars(page);
      const short: string[] = [];
      for (const bar of drawn) {
        expect(bar.position, 'it stays put while the screen scrolls under it').toBe('sticky');
        expect(bar.filter, 'it blurs what is under it').toMatch(/blur\(/);
        const [r, g, b, alpha] = rgba(bar.background);
        expect(alpha, 'it is near solid').toBeGreaterThanOrEqual(0.8);
        expect(alpha, 'it is glass, not solid').toBeLessThan(1);
        // The worst case is a large patch of one colour of the theme right under the glass.
        for (const [under, colour] of Object.entries(tokens)) {
          const beneath = fromHex(colour);
          const seen = hex([r, g, b].map((c, i) => c * alpha + beneath[i]! * (1 - alpha)));
          for (const label of ['ink', 'ink-2', 'carbon']) {
            const ratio = contrast(tokens[label]!, seen);
            if (ratio < 4.5) short.push(`${label} over ${under}: ${ratio.toFixed(2)}`);
          }
        }
      }
      expect(short).toEqual([]);
    });
  }

  test('makes the bars solid, with a clear edge, when the phone asks for more contrast or less transparency', async ({
    page,
    browserName,
  }) => {
    await page.emulateMedia({ contrast: 'more' });
    await page.goto('/');
    const { tokens, bars: drawn } = await bars(page);
    for (const bar of drawn) {
      const [r, g, b, alpha] = rgba(bar.background);
      expect(alpha, 'more contrast: solid').toBe(1);
      expect(hex([r, g, b])).toBe(tokens.paper);
    }
    expect(hex(rgba(drawn[0]!.edge)), 'more contrast: a clear edge').toBe(tokens['ink-3']);

    // Less transparency: the theme's own rule for it, which every browser here can read.
    await page.emulateMedia({ contrast: 'no-preference' });
    const rule = await page.evaluate(() => {
      for (const sheet of document.styleSheets) {
        for (const r of sheet.cssRules) {
          if (
            r instanceof CSSMediaRule &&
            r.conditionText.includes('prefers-reduced-transparency')
          ) {
            return r.cssText;
          }
        }
      }
      return '';
    });
    expect(rule).toMatch(/--bar:\s*var\(--paper\)/);
    expect(rule).toMatch(/--bar-blur:\s*0(px)?/);
    // Chromium can also be asked for less transparency, so see it drawn.
    if (browserName === 'chromium') {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
      });
      const { bars: plain } = await bars(page);
      for (const bar of plain) expect(rgba(bar.background)[3], 'less transparency: solid').toBe(1);
    }
  });
});

test.describe('a press (#119, US-UX-12)', () => {
  test('shows a press the moment a finger lands, and acts only when it lifts', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    const capture = captureButton(page);
    const box = (await capture.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    const pressed = await capture.evaluate((el) => getComputedStyle(el).filter);
    expect(pressed, 'it shows pressed at once').toMatch(/opacity\(0\.7\)/);
    await expect(captureSheet(page), 'nothing happens before lifting').toBeHidden();
    await page.mouse.up();
    await expect(captureSheet(page), 'lifting acts').toBeVisible();
  });

  test('lets go and does nothing when the finger slides off before lifting', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    const capture = captureButton(page);
    const box = (await capture.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y - 160, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    await expect(captureSheet(page)).toBeHidden();
    await expect
      .poll(() => capture.evaluate((el) => getComputedStyle(el).filter), { message: 'unpressed' })
      .toBe('none');
  });
});
