import type { ComponentPropsWithoutRef, ElementType } from 'react';
import { cx } from './classes';

/**
 * The sheet-coloured surfaces screens are built from (#117): roomy for a section of its own,
 * compact for one of several, and a list whose rows are ruled apart.
 */
const CARD = {
  roomy: 'flex flex-col gap-3 rounded-xl border border-rule bg-sheet p-5',
  compact: 'flex flex-col gap-3 rounded-xl border border-rule bg-sheet p-4 text-sm',
  list: 'flex flex-col divide-y divide-rule rounded-xl border border-rule bg-sheet',
} as const;

export type CardVariant = keyof typeof CARD;

/** A card's classes, for an element that needs them on its own. */
export const cardClass = (variant: CardVariant): string => CARD[variant];

type CardProps<T extends ElementType> = {
  as?: T;
  variant: CardVariant;
  className?: string;
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'className'>;

/** A card, as the element given: a section unless it is a form, a list or one of its items. */
export function Card<T extends ElementType = 'section'>({
  as,
  variant,
  className,
  ...props
}: CardProps<T>) {
  const Element: ElementType = as ?? 'section';
  return <Element className={cx(CARD[variant], className)} {...props} />;
}
