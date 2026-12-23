import type { Page } from '@playwright/test';

/** One thing wrong with how a screen is laid out, in words a person can act on. */
export interface LayoutProblem {
  readonly check: string;
  readonly what: string;
  readonly detail?: string;
}

/**
 * Runs in the page. Finds what a person would see as broken at this width: the page wider
 * than the screen, something off the screen or out of its card, controls on top of each
 * other, a date or number cut off in its field, a target too small to tap, and a date field
 * still drawn natively, which iOS Safari widens past its column. Long names cut off with an
 * ellipsis are meant, and the tab bar and a screen's header stay put while the page scrolls
 * under them.
 */
function findProblems(): LayoutProblem[] {
  const out: LayoutProblem[] = [];
  const width = document.documentElement.clientWidth;
  const name = (el: Element) => {
    const input = el as HTMLInputElement;
    const text = (
      el.getAttribute('aria-label') ??
      input.labels?.[0]?.textContent ??
      el.textContent ??
      ''
    )
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 40);
    return `${el.tagName.toLowerCase()}${input.type ? `[${input.type}]` : ''}${text ? ` "${text}"` : ''}`;
  };
  const shown = (el: Element) => {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    // Screen-reader-only text is 1px and clipped on purpose.
    return (
      box.width > 1 && box.height > 1 && style.visibility !== 'hidden' && style.display !== 'none'
    );
  };
  const insideScroller = (el: Element) => {
    for (let a = el.parentElement; a; a = a.parentElement) {
      const overflow = getComputedStyle(a).overflowX;
      if (overflow !== 'visible') return true;
    }
    return false;
  };
  const boxed = (el: Element) => {
    const style = getComputedStyle(el);
    const background = style.backgroundColor;
    return (
      parseFloat(style.borderLeftWidth) > 0 ||
      parseFloat(style.borderRightWidth) > 0 ||
      (background !== 'rgba(0, 0, 0, 0)' && background !== 'transparent')
    );
  };
  // The tab bar, a screen's header and its one action above the tab bar (#121) stay put while the
  // page scrolls under them (#119), so
  // what is under them is meant to be covered, not overlapping.
  const inTabBar = (el: Element) =>
    el.closest('nav[aria-label="Main"], [data-screen-header], [data-action-bar], [data-notice]') !==
    null;

  if (document.documentElement.scrollWidth > width + 1) {
    out.push({
      check: 'page wider than the screen',
      what: `${document.documentElement.scrollWidth - width}px`,
    });
  }
  const all = [...document.body.querySelectorAll('*')].filter(shown);
  for (const el of all) {
    const box = el.getBoundingClientRect();
    if (!insideScroller(el) && (box.right > width + 1 || box.left < -1)) {
      out.push({
        check: 'off the screen',
        what: name(el),
        detail: `${Math.round(box.left)}–${Math.round(box.right)} of ${width}`,
      });
    }
  }
  const leaves = all.filter((el) =>
    el.matches('input,select,textarea,button,a,img,h1,h2,h3,p,dd,dt,td,th,li,label'),
  );
  for (const el of leaves) {
    const box = el.getBoundingClientRect();
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      if (!boxed(a)) continue;
      const card = a.getBoundingClientRect();
      if (box.right > card.right + 1 || box.left < card.left - 1) {
        out.push({ check: 'out of its card', what: name(el), detail: name(a) });
      }
      break;
    }
  }
  const controls = all.filter(
    (el) => el.matches('input:not([type=hidden]),select,textarea,button,a[href]') && !inTabBar(el),
  );
  const sheet = document.querySelector('dialog[open]');
  for (let i = 0; i < controls.length; i++) {
    for (let j = i + 1; j < controls.length; j++) {
      const a = controls[i]!;
      const b = controls[j]!;
      if (a.contains(b) || b.contains(a)) continue;
      // An open sheet is modal: what is behind it can't be reached until it goes (#121).
      if (sheet && sheet.contains(a) !== sheet.contains(b)) continue;
      const p = a.getBoundingClientRect();
      const q = b.getBoundingClientRect();
      const across = Math.min(p.right, q.right) - Math.max(p.left, q.left);
      const down = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
      if (across > 1 && down > 1) {
        out.push({
          check: 'controls overlap',
          what: `${name(a)} and ${name(b)}`,
          detail: `${Math.round(across)}×${Math.round(down)}px`,
        });
      }
    }
  }
  for (const el of all.filter((e) =>
    e.matches('input[type=date],input[type=time],input[type=number],select'),
  )) {
    const field = el as HTMLInputElement;
    if (field.value && field.scrollWidth > field.clientWidth + 1) {
      out.push({
        check: 'value cut off',
        what: name(el),
        detail: `${field.scrollWidth} in ${field.clientWidth}`,
      });
    }
  }
  for (const el of all.filter((e) =>
    e.matches('input[type=date],input[type=time],input[type=datetime-local]'),
  )) {
    if (getComputedStyle(el).appearance !== 'none') {
      out.push({
        check: 'date field drawn natively, which iOS widens past its column',
        what: name(el),
      });
    }
  }
  for (const el of controls) {
    const box = el.getBoundingClientRect();
    const inline =
      el.matches('a') &&
      el.closest('p,li,dd,td') !== null &&
      getComputedStyle(el).display === 'inline';
    const label = el.matches('input[type=radio],input[type=checkbox]') ? el.closest('label') : null;
    const throughLabel = label !== null && label.getBoundingClientRect().height >= 24;
    // A .tap link or button has a 44-point touch area drawn by its ::after.
    const height = el.classList.contains('tap') ? Math.max(box.height, 44) : box.height;
    if (!inline && !throughLabel && (height < 24 || box.width < 24)) {
      out.push({
        check: 'too small to tap',
        what: name(el),
        detail: `${Math.round(box.width)}×${Math.round(box.height)}`,
      });
    }
  }
  return out;
}

export function layoutProblems(page: Page): Promise<LayoutProblem[]> {
  return page.evaluate(findProblems);
}

/**
 * Runs in the page. Finds text, headings, buttons and fields that aren't set as every screen
 * sets them (#122, US-UX-10, docs/brand.md): sizes outside the type scale, a section heading of
 * its own look, small print where someone has to read, an amount in the receipt's typeface, a
 * button too short for a thumb, and a field an iPhone would zoom in on.
 */
function findTypeProblems(): LayoutProblem[] {
  const out: LayoutProblem[] = [];
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const inRem = (el: Element) => parseFloat(getComputedStyle(el).fontSize) / rem;
  const text = (el: Element) => (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 50);
  const add = (check: string, el: Element, detail?: string) => {
    out.push({ check, what: `${el.tagName.toLowerCase()} "${text(el)}"`, detail });
  };
  const shown = (el: Element) => {
    const box = el.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && el.checkVisibility();
  };
  const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
  // The five steps, and the two an amount is typed at (US-UX-11).
  const SCALE = [0.75, 0.875, 1, 1.125, 1.75, 1.5, 2.25];
  // Tab labels, dense tables and the like, where 12 pixels is meant.
  const SMALL_PRINT = 'nav[aria-label="Main"], table, [data-small-print]';

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set<Element>();
  while (walker.nextNode()) {
    const el = walker.currentNode.parentElement;
    if (!el || seen.has(el) || !walker.currentNode.textContent?.trim()) continue;
    seen.add(el);
    if (el.closest('script, style, svg, option') || !shown(el)) continue;
    const size = inRem(el);
    if (!SCALE.some((step) => near(size, step))) add('off the type scale', el, `${size}rem`);
    const mono = getComputedStyle(el).fontFamily.includes('Mono');
    if (near(size, 0.75) && !mono && !el.closest(SMALL_PRINT)) add('small print to read', el);
    if (mono && /^[-−]?[$€£¥]\s?[\d,.]+$/.test(text(el))) add('an amount in monospace', el);
  }
  for (const el of document.querySelectorAll('h1, h2, h3, legend, dt, th, p, span')) {
    if (shown(el) && getComputedStyle(el).textTransform === 'uppercase') add('in capitals', el);
  }
  for (const el of document.querySelectorAll('h2')) {
    if (!shown(el) || el.closest('dialog')) continue;
    const style = getComputedStyle(el);
    if (!near(inRem(el), 1) || style.fontWeight !== '600' || style.textTransform !== 'none') {
      add('a section heading of its own look', el, `${style.fontSize} ${style.fontWeight}`);
    }
  }
  for (const el of document.querySelectorAll('button, a[href], label:has(> input[type=file])')) {
    if (!shown(el)) continue;
    const style = getComputedStyle(el);
    const filled = style.backgroundColor !== 'rgba(0, 0, 0, 0)';
    if (!filled && parseFloat(style.borderTopWidth) === 0) continue;
    const height = el.getBoundingClientRect().height;
    if (height < 44 - 0.5) add('a button too short for a thumb', el, `${Math.round(height)}px`);
  }
  for (const el of document.querySelectorAll('input, select, textarea')) {
    if (!shown(el) || el.matches('[type=checkbox], [type=radio], [type=file]')) continue;
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (size < 16) {
      add('a field an iPhone zooms in on', el, `${el.getAttribute('name') ?? ''} ${size}px`);
    }
  }
  return out;
}

export function typeProblems(page: Page): Promise<LayoutProblem[]> {
  return page.evaluate(findTypeProblems);
}

/**
 * Waits until no sheet is still moving. It looks on a timer, not on the browser's frames, which
 * Playwright does by default: iPhone WebKit in CI has stopped drawing them partway through a
 * sheet's rise, and then the wait itself could never end.
 */
export const still = (page: Page) =>
  page.waitForFunction(() => !document.querySelector('[data-moving]'), undefined, { polling: 50 });

/**
 * Puts the bars in the page's flow while `check` runs. The tab bar and the header cover whatever
 * is scrolled under them until the person scrolls on; that is not a target too small to tap.
 * Focus never stops behind one (scroll-padding in globals.css).
 */
export async function withBarsInPlace<T>(page: Page, check: () => Promise<T>): Promise<T> {
  const style = await page.addStyleTag({
    content:
      'div:has(> nav[aria-label="Main"]), [data-screen-header], [data-action-bar] { position: static !important; }',
  });
  const result = await check();
  await style.evaluate((el) => (el as Element).remove());
  return result;
}
