/**
 * How a status reads: all's well, needs a look, went wrong, under way, or nothing to say either
 * way. Its colour comes from the shared parts (app/ui), so a status never carries a class of its
 * own (#117).
 */
export type Tone = 'ok' | 'warn' | 'bad' | 'active' | 'none';
