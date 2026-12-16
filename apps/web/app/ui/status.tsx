import type { ComponentPropsWithoutRef } from 'react';
import type { Tone } from '../../lib/tone';
import { cx } from './classes';

export type { Tone };

const TONE: Record<Tone, string> = {
  ok: 'text-ok',
  warn: 'text-warn',
  bad: 'text-bad',
  active: 'text-carbon',
  none: 'text-ink-2',
};

/** The colour of a tone, for text that carries one without being a status of its own. */
export const toneClass = (tone: Tone): string => TONE[tone];

/**
 * A status in words, coloured by its tone (#117). The words always say it, so the colour is
 * never all there is to go on (NFR-UX-03).
 */
export function StatusText({
  tone,
  className,
  ...props
}: ComponentPropsWithoutRef<'span'> & { tone: Tone }) {
  return <span className={cx(TONE[tone], className)} {...props} />;
}
