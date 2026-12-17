'use client';

import { useEffect, useState } from 'react';
import { RefreshIcon } from './icons';
import { rubberband, springTo, type Spring } from './ui';

/** How far a pull travels, after its resistance, before letting go refreshes the screen. */
const PULL_TO_REFRESH = 64;

/** Loads the screen again, as Safari's reload would: its data, and any new release. */
const reload = () => window.location.reload();

/**
 * Refreshes the screen (#111): the Home Screen app has no Safari bar to reload it from. A
 * button, so the screen can be refreshed without dragging (WCAG 2.5.1), beside pull to refresh.
 */
export function RefreshButton() {
  return (
    <button
      type="button"
      onClick={reload}
      aria-label="Refresh"
      title="Refresh"
      className="tap inline-flex size-6 items-center justify-center self-center text-carbon"
    >
      <RefreshIcon />
    </button>
  );
}

/**
 * Pull down from the top of any screen and let go to refresh it (#111), as Safari does outside
 * the Home Screen app. Only with one finger, from the very top, never inside an open dialog or
 * a field; the circle turns as the pull grows and says when letting go will refresh.
 */
export function PullToRefresh() {
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let from: number | null = null;
    let distance = 0;
    let back: Spring | null = null;
    const start = (event: TouchEvent) => {
      // A pull easing back is caught where it is (US-UX-07 AC5).
      if (back) distance = back.stop();
      back = null;
      const target = event.target instanceof Element ? event.target : null;
      if (
        event.touches.length !== 1 ||
        window.scrollY > 0 ||
        target?.closest('dialog[open], input, textarea, select, [data-no-pull]')
      ) {
        from = null;
        return;
      }
      // Caught while easing back, the pull carries on from where it was: the finger is placed as
      // far above as that pull needs, undoing its resistance.
      const height = window.innerHeight;
      const already = distance > 0 ? (distance * height) / (0.55 * (height - distance)) : 0;
      from = event.touches[0]!.clientY - already;
    };
    const move = (event: TouchEvent) => {
      if (from === null) return;
      if (event.touches.length !== 1 || window.scrollY > 0) {
        from = null;
        setPull(0);
        return;
      }
      // It gives less the further it is pulled, as iOS's own pull does (#119).
      distance = rubberband(Math.max(0, event.touches[0]!.clientY - from), window.innerHeight);
      setPull(distance);
    };
    const end = () => {
      if (from === null) return;
      from = null;
      if (distance >= PULL_TO_REFRESH) {
        setRefreshing(true);
        reload();
      } else {
        // Short of refreshing, it eases back on a spring rather than vanishing.
        back = springTo({
          from: distance,
          to: 0,
          onUpdate: (value) => {
            distance = value;
            setPull(value);
          },
          onRest: () => {
            back = null;
          },
        });
      }
    };
    window.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('touchend', end);
    window.addEventListener('touchcancel', end);
    return () => {
      window.removeEventListener('touchstart', start);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', end);
      window.removeEventListener('touchcancel', end);
    };
  }, []);

  const ready = pull >= PULL_TO_REFRESH;
  const shown = refreshing || pull > 0;
  return (
    <div
      aria-hidden={!refreshing}
      className="pointer-events-none fixed inset-x-0 top-[max(0.5rem,env(safe-area-inset-top))] z-40 flex justify-center"
      style={{
        opacity: shown ? Math.min(1, pull / PULL_TO_REFRESH) || 1 : 0,
        // It comes down with the pull, half as far, and goes back up as it eases away.
        transform: `translateY(${Math.min(pull, PULL_TO_REFRESH * 1.5) / 2}px)`,
      }}
    >
      {shown ? (
        <span
          role="status"
          className={`flex items-center gap-2 rounded-full border border-rule bg-sheet px-3 py-1.5 text-xs font-semibold shadow-sm ${
            ready || refreshing ? 'text-carbon' : 'text-ink-2'
          }`}
        >
          <span
            className={refreshing ? 'animate-spin motion-reduce:animate-none' : ''}
            style={
              refreshing ? undefined : { transform: `rotate(${(pull / PULL_TO_REFRESH) * 270}deg)` }
            }
          >
            <RefreshIcon />
          </span>
          {refreshing ? 'Refreshing…' : ready ? 'Let go to refresh' : 'Pull to refresh'}
        </span>
      ) : null}
    </div>
  );
}
