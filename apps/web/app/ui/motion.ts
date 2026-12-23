/**
 * How things move (#118, R-SPRING, ADR-0055). A sheet or surface settles on a spring that
 * starts from where it is and carries the finger's speed, described as Apple describes its
 * own: a damping ratio, where 1 settles without bouncing, and a response, roughly how long it
 * takes to get there. Phase 2 (#119) moves the Capture sheet with them.
 */

/** No bounce: a sheet or surface simply arrives. */
export const SPRING_DAMPING = 1;

/** About how long, in seconds, a spring takes to settle. */
export const SPRING_RESPONSE = 0.35;

/** A little bounce, only when a flick threw the thing there. */
export const FLICK_DAMPING = 0.8;

/**
 * How quickly a flick slows, per millisecond, when working out where it would come to rest:
 * the rate a scrolled page slows at on iOS.
 */
export const DECELERATION = 0.998;

/** Where a flick at `velocity` pixels a second would come to rest, from where it is now. */
export function projectedRest(position: number, velocity: number): number {
  return position + ((velocity / 1000) * DECELERATION) / (1 - DECELERATION);
}

/**
 * Whether the person has asked for less motion. Movement then becomes a short fade, never a
 * slide or a bounce (NFR-UX-09).
 */
export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * How far something follows a finger past where it can go: less and less the further it is
 * pulled, so an edge gives rather than stops dead. Apple's own curve, `dimension` being the
 * size of the space it moves in.
 */
export function rubberband(overshoot: number, dimension: number, constant = 0.55): number {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

/** How long, in milliseconds, a spring waits for the browser's next frame before it just arrives. */
const NO_FRAME_MS = 500;

/** A spring in motion: where it is now, and a way to stop it there. */
export interface Spring {
  /** Stops it where it is and says where that is, for a finger to take hold from. */
  stop(): number;
  readonly value: number;
  readonly velocity: number;
}

/**
 * Moves a value from where it is to `to` on a spring (R-SPRING), starting at `velocity` in units
 * a second, so motion a finger started carries on at the finger's speed. It can be stopped at
 * any moment, and starting another from the stopped value never jumps. If the browser stops
 * drawing frames, as Safari's engine has been seen to, it goes straight to `to` rather than leave
 * a sheet stuck half open.
 */
export function springTo({
  from,
  to,
  velocity = 0,
  damping = SPRING_DAMPING,
  response = SPRING_RESPONSE,
  onUpdate,
  onRest,
}: {
  from: number;
  to: number;
  velocity?: number;
  damping?: number;
  response?: number;
  onUpdate: (value: number) => void;
  onRest?: () => void;
}): Spring {
  const stiffness = ((2 * Math.PI) / response) ** 2;
  const friction = (4 * Math.PI * damping) / response;
  let value = from;
  let speed = velocity;
  let last: number | null = null;
  let frame = 0;
  let stopped = false;
  let late: ReturnType<typeof setTimeout>;
  const arrive = () => {
    value = to;
    speed = 0;
    onUpdate(value);
    onRest?.();
  };
  const nextFrame = () => {
    frame = requestAnimationFrame(tick);
    late = setTimeout(() => {
      cancelAnimationFrame(frame);
      arrive();
    }, NO_FRAME_MS);
  };
  const tick = (now: number) => {
    clearTimeout(late);
    // A frame that comes late, as when the tab was hidden, moves no more than a thirtieth.
    const elapsed = last === null ? 1 / 60 : Math.min((now - last) / 1000, 1 / 30);
    last = now;
    const steps = 4;
    const step = elapsed / steps;
    for (let i = 0; i < steps; i++) {
      speed += (-stiffness * (value - to) - friction * speed) * step;
      value += speed * step;
    }
    if (Math.abs(value - to) < 0.5 && Math.abs(speed) < 10) {
      arrive();
      return;
    }
    onUpdate(value);
    nextFrame();
  };
  nextFrame();
  return {
    stop() {
      if (!stopped) {
        cancelAnimationFrame(frame);
        clearTimeout(late);
      }
      stopped = true;
      return value;
    },
    get value() {
      return value;
    },
    get velocity() {
      return speed;
    },
  };
}
