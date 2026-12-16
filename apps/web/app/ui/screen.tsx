import Link from 'next/link';
import type { ComponentPropsWithoutRef } from 'react';
import { cx } from './classes';

/**
 * The frame of every screen (#117): a column as wide as a phone, clear of the notch, with the
 * header above the screen's own content. Phase 2 makes the header glass (#119).
 */
export function Screen({ className, ...props }: ComponentPropsWithoutRef<'div'>) {
  return (
    <div
      className={cx(
        'mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-[max(1rem,env(safe-area-inset-top))]',
        className,
      )}
      {...props}
    />
  );
}

/**
 * The row above a screen's title: where it leads back to on the left, its actions on the right.
 * At a large text size the actions move under it rather than off the screen.
 */
export function ScreenHeader({ className, ...props }: ComponentPropsWithoutRef<'header'>) {
  return (
    <header
      className={cx('flex flex-wrap items-baseline justify-between gap-x-3 py-3', className)}
      {...props}
    />
  );
}

/** A screen's own content, under its header. */
export function ScreenMain({ className, ...props }: ComponentPropsWithoutRef<'main'>) {
  return <main className={cx('flex flex-1 flex-col gap-4 pb-8', className)} {...props} />;
}

/** A screen's title, the one level-1 heading on it: the largest step of the type scale. */
export function Title({ className, ...props }: ComponentPropsWithoutRef<'h1'>) {
  return <h1 className={cx('text-title font-bold', className)} {...props} />;
}

type ActionLinkProps = ComponentPropsWithoutRef<typeof Link> & { size?: 'xs' | 'sm' };

/** A link that does something rather than reads on: a header's actions, or a section's More. */
export function ActionLink({ size = 'xs', className, ...props }: ActionLinkProps) {
  return (
    <Link
      className={cx(
        size === 'sm'
          ? 'tap text-sm font-semibold text-carbon'
          : 'tap text-xs font-semibold text-carbon',
        className,
      )}
      {...props}
    />
  );
}

/** Back to the screen this one belongs to, named for it. */
export function BackLink({ href, children }: { href: string; children: string }) {
  return (
    <ActionLink href={href} size="sm">
      {`← ${children}`}
    </ActionLink>
  );
}
