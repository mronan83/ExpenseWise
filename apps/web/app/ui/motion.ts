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
