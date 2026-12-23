'use client';

import Link from 'next/link';
import { useEffect, useSyncExternalStore } from 'react';

/** What just happened, and one thing to do about it, such as changing what was filed. */
export interface Notice {
  text: string;
  action?: { label: string; href: string };
}

/** How long it stays. What it offers is always somewhere else on the screen or its lists too. */
const SHOWN_MS = 8000;

let current: Notice | null = null;
const listeners = new Set<() => void>();
const set = (next: Notice | null) => {
  current = next;
  for (const tell of listeners) tell();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Says what just happened, over whichever screen comes next (#121). */
export const showNotice = (notice: Notice) => set(notice);

/**
 * The bar above the tab bar that says so (US-UX-11): read out by a screen reader, it leaves by
 * itself or when its action is taken, and never takes focus.
 */
export function NoticeBar() {
  const notice = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => set(null), SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return (
    <div
      role="status"
      data-notice=""
      className="pointer-events-none fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 mx-auto w-full max-w-md px-4"
    >
      {notice ? (
        <div className="pointer-events-auto flex min-h-12 items-center justify-between gap-3 rounded-xl bg-ink py-1 pr-2 pl-4 text-sm text-paper shadow-[0_8px_24px_-12px_rgb(20_23_41/0.6)]">
          <span className="min-w-0 py-1 break-words">{notice.text}</span>
          {notice.action ? (
            <Link
              href={notice.action.href}
              onClick={() => set(null)}
              className="inline-flex min-h-11 shrink-0 items-center px-2 font-semibold underline underline-offset-3"
            >
              {notice.action.label}
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
