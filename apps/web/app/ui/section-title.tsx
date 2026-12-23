import type { ComponentPropsWithoutRef } from 'react';
import { cx } from './classes';

/**
 * The heading of a section or a card (#122): body-sized and SemiBold, the one look every section
 * has (docs/brand.md). A sheet's own title is a step larger.
 */
export function SectionTitle({ className, ...props }: ComponentPropsWithoutRef<'h2'>) {
  return <h2 className={cx('text-base font-semibold', className)} {...props} />;
}
