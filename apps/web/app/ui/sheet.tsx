'use client';

import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import {
  FLICK_DAMPING,
  prefersReducedMotion,
  projectedRest,
  rubberband,
  SPRING_DAMPING,
  springTo,
  type Spring,
} from './motion';

/** How far a finger moves before a press on the sheet becomes a drag. */
const DRAG_FROM = 10;
/** A finger leaving faster than this, in pixels a second, threw the sheet: it may bounce back. */
const FLICK_SPEED = 300;
/** Only the finger's last moments count towards its speed. */
const SPEED_WINDOW_MS = 100;
/** How long a fade takes when the phone asks for less motion. */
const FADE_MS = 200;
/** A press on any of these is a tap on what it is, never a drag of the sheet. */
const CONTROLS = 'a, button, input, select, textarea, label, [role="button"]';
/** Where a finger can take hold of the sheet: its handle and its title row. */
const GRIPS = '[data-sheet-handle], [data-sheet-grip]';

interface Drag {
  pointer: number;
  /** Where the finger started, and where the sheet was then. */
  fromY: number;
  sheetY: number;
  dragging: boolean;
  /** The finger's recent positions, for its speed when it lets go. */
  samples: { y: number; t: number }[];
}

/**
 * A sheet that rises from the bottom over the screen, such as Capture (#117, #119, US-UX-08).
 *
 * It is modal while open: the browser keeps focus inside it, Escape closes it and focus goes
 * back to whatever opened it. A tap on the dimmed screen outside it closes it too. Its contents
 * exist only while it is shown, so no screen carries a hidden copy.
 *
 * It moves on a spring (R-SPRING). A finger takes hold of it by its handle, or by a row the screen
 * marks `data-sheet-grip` such as its title, and it follows from wherever the finger took hold;
 * the rest of it scrolls and taps as usual. It resists being pulled up past its top, and can be
 * caught while it moves. Let go quickly, or
 * past halfway, and it carries on at the finger's speed and closes; let go slowly, and it
 * springs back. Close, Escape and a tap outside close it the same way, so nothing needs a drag
 * (WCAG 2.5.7). When the phone asks for less motion, it fades instead.
 */
export function Sheet({
  open,
  onClose,
  labelledBy,
  children,
}: {
  open: boolean;
  onClose: () => void;
  /** The id of the heading that names it. */
  labelledBy: string;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [shown, setShown] = useState(false);
  const state = useRef({
    y: 0,
    height: 0,
    spring: null as Spring | null,
    drag: null as Drag | null,
    /** What the screen asked for last: shown or not. */
    wanted: false,
    /** A drag just ended: the click the browser sends after it is not a tap outside. */
    dragged: false,
  });

  /** Puts the sheet `y` pixels below where it rests, and dims the screen to match. */
  const place = (y: number) => {
    const el = dialog.current;
    if (!el) return;
    const s = state.current;
    s.y = y;
    el.style.transform = `translateY(${y}px)`;
    const shownPart = s.height > 0 ? 1 - y / s.height : 1;
    el.style.setProperty('--sheet-shown', String(Math.min(1, Math.max(0, shownPart))));
  };

  const moving = (on: boolean) => {
    if (on) dialog.current?.setAttribute('data-moving', '');
    else dialog.current?.removeAttribute('data-moving');
  };

  const stopSpring = () => {
    const s = state.current;
    if (s.spring) s.y = s.spring.stop();
    s.spring = null;
    moving(false);
  };

  /** Ends the sheet: the dialog closes, which tells the screen through onClose. */
  const finish = () => {
    const el = dialog.current;
    moving(false);
    if (el?.open) el.close();
    setShown(false);
  };

  const settleOpen = (velocity = 0, damping = SPRING_DAMPING) => {
    const s = state.current;
    stopSpring();
    if (prefersReducedMotion()) {
      place(0);
      return;
    }
    moving(true);
    s.spring = springTo({
      from: s.y,
      to: 0,
      velocity,
      damping,
      onUpdate: place,
      onRest: () => {
        s.spring = null;
        moving(false);
      },
    });
  };

  const settleClosed = (velocity = 0) => {
    const el = dialog.current;
    const s = state.current;
    stopSpring();
    if (!el) return;
    // What it holds may have arrived since it opened, such as a claim being read.
    s.height = el.offsetHeight;
    if (prefersReducedMotion()) {
      moving(true);
      el.style.transition = `opacity ${FADE_MS}ms ease-out`;
      el.style.opacity = '0';
      window.setTimeout(finish, FADE_MS);
      return;
    }
    moving(true);
    s.spring = springTo({
      from: s.y,
      // A little past its own height, so its shadow leaves with it.
      to: s.height + 24,
      velocity: Math.max(velocity, 0),
      onUpdate: place,
      onRest: () => {
        s.spring = null;
        finish();
      },
    });
  };

  // Opening and closing follow what the screen asks. The motion lives in refs, so only a
  // change in what is asked runs this. Opening shows the dialog below the screen; it starts to
  // rise once its contents are in and its height is known (below).
  useEffect(() => {
    const el = dialog.current;
    const s = state.current;
    s.wanted = open;
    if (!el) return;
    if (open && !el.open) {
      el.style.transition = '';
      el.style.opacity = prefersReducedMotion() ? '0' : '';
      el.style.transform = prefersReducedMotion() ? 'none' : 'translateY(100%)';
      el.style.setProperty('--sheet-shown', prefersReducedMotion() ? '1' : '0');
      el.showModal();
      setShown(true);
    } else if (!open && el.open && !s.drag) {
      settleClosed();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // With its contents in, the sheet knows its height and rises from just below the screen.
  useEffect(() => {
    const el = dialog.current;
    const s = state.current;
    if (!shown || !el || !s.wanted) return;
    s.height = el.getBoundingClientRect().height;
    if (prefersReducedMotion()) {
      requestAnimationFrame(() => {
        el.style.transition = `opacity ${FADE_MS}ms ease-out`;
        el.style.opacity = '1';
      });
      return;
    }
    place(s.height);
    settleOpen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  const down = (event: PointerEvent<HTMLDialogElement>) => {
    const el = dialog.current;
    if (!el || event.target === el) return;
    const target = event.target as Element;
    if (target.closest(CONTROLS) || !target.closest(GRIPS)) return;
    if (prefersReducedMotion()) return;
    // Catching it while it moves stops it under the finger (US-UX-08 AC4).
    stopSpring();
    const s = state.current;
    s.height = el.offsetHeight;
    s.drag = {
      pointer: event.pointerId,
      fromY: event.clientY,
      sheetY: s.y,
      dragging: false,
      samples: [{ y: event.clientY, t: event.timeStamp }],
    };
    try {
      // Kept on the sheet even when the finger moves off it.
      el.setPointerCapture(event.pointerId);
    } catch {
      // A pointer the browser no longer tracks can't be captured; the drag still follows it.
    }
  };

  const move = (event: PointerEvent<HTMLDialogElement>) => {
    const s = state.current;
    const drag = s.drag;
    if (!drag || event.pointerId !== drag.pointer) return;
    const moved = event.clientY - drag.fromY;
    if (!drag.dragging && Math.abs(moved) < DRAG_FROM) return;
    drag.dragging = true;
    const y = drag.sheetY + moved;
    // Pulled up past its top, it gives less the further it goes.
    place(y < 0 ? -rubberband(-y, s.height) : y);
    drag.samples.push({ y: event.clientY, t: event.timeStamp });
    while (drag.samples.length > 2 && event.timeStamp - drag.samples[0]!.t > SPEED_WINDOW_MS) {
      drag.samples.shift();
    }
  };

  const up = (event: PointerEvent<HTMLDialogElement>) => {
    const s = state.current;
    const drag = s.drag;
    if (!drag || event.pointerId !== drag.pointer) return;
    s.drag = null;
    s.dragged = drag.dragging;
    const first = drag.samples[0]!;
    const last = drag.samples.at(-1)!;
    const recent = event.timeStamp - last.t < SPEED_WINDOW_MS && last.t > first.t;
    const velocity = recent ? ((last.y - first.y) / (last.t - first.t)) * 1000 : 0;
    // Where a throw would carry it decides, not where the finger happened to stop.
    if (!s.wanted || projectedRest(s.y, velocity) > s.height / 2) {
      // Closing ends with the dialog's close event, which tells the screen.
      settleClosed(velocity);
    } else {
      settleOpen(velocity, Math.abs(velocity) > FLICK_SPEED ? FLICK_DAMPING : SPRING_DAMPING);
    }
  };

  return (
    <dialog
      ref={dialog}
      data-sheet=""
      aria-labelledby={labelledBy}
      onClose={() => {
        // The browser closed it, such as on Escape when it couldn't be held; follow along.
        stopSpring();
        setShown(false);
        onClose();
      }}
      onCancel={(event) => {
        // Escape closes it as a flick would, moving away rather than vanishing.
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        // The click that ends a drag lands on the sheet itself; it isn't a tap outside.
        if (state.current.dragged) {
          state.current.dragged = false;
          return;
        }
        // A tap on the backdrop, outside the sheet, closes it.
        if (event.target === event.currentTarget) onClose();
      }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      className="mx-auto mt-auto mb-0 w-full max-w-md rounded-t-2xl border border-rule bg-sheet p-0 text-ink shadow-[0_-8px_32px_-12px_rgb(20_23_41/0.35)] backdrop:bg-ink/40 backdrop:opacity-(--sheet-shown)"
    >
      {shown ? (
        <>
          <div
            data-sheet-handle=""
            className="flex h-5 cursor-grab touch-none items-end justify-center"
            aria-hidden
          >
            <span className="h-1.5 w-10 rounded-full bg-rule" />
          </div>
          {children}
        </>
      ) : null}
    </dialog>
  );
}
