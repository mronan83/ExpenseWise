import type { ComponentPropsWithoutRef } from 'react';
import { cx } from './classes';

const ROW = {
  /** A row of a list card, clear of its edges. */
  inset: 'flex flex-col gap-1 px-4 py-3',
  /** A row of a list ruled apart on the screen itself. */
  plain: 'flex flex-col gap-2 py-3',
} as const;

/** One item of a list, its lines stacked (#117). Phase 3 lets a row be swiped (#121). */
export function ListRow({
  variant,
  className,
  ...props
}: ComponentPropsWithoutRef<'li'> & { variant: keyof typeof ROW }) {
  return <li className={cx(ROW[variant], className)} {...props} />;
}
