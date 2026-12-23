import type { ComponentPropsWithoutRef } from 'react';
import { cx } from './classes';

/**
 * How each kind of button looks (#117). A link or a file picker that acts as a button takes the
 * same classes from `buttonClass`, so every button changes together. Danger starts something
 * that can't be undone, and destructive is the tap that does it. Quiet is one among others that
 * matters less, such as Clear beside Search.
 */
const BUTTON = {
  primary: 'bg-carbon text-carbon-ink',
  secondary: 'border border-rule',
  danger: 'border border-rule text-bad',
  destructive: 'bg-bad text-paper',
  quiet: 'text-carbon',
} as const;

/** Every button is 44 points tall, iOS's minimum for a thumb (#122); small is only narrower. */
const SHAPE =
  'inline-flex min-h-11 items-center justify-center rounded-lg py-2 text-sm font-semibold disabled:opacity-60';

/**
 * Pressed, a button also gives a little under the finger (#119, US-UX-12), unless the phone
 * asks for less motion; every link and button dims as well (globals.css).
 */
const PRESS = 'motion-safe:not-disabled:active:scale-[0.97]';

export type ButtonVariant = keyof typeof BUTTON;

/** A button's classes, for a link or a label that looks like one. Small is narrower. */
export function buttonClass(variant: ButtonVariant = 'primary', size: 'md' | 'sm' = 'md'): string {
  return `${SHAPE} ${size === 'sm' ? 'px-3' : 'px-4'} ${BUTTON[variant]} ${PRESS}`;
}

type ButtonProps = ComponentPropsWithoutRef<'button'> & {
  variant?: ButtonVariant;
  size?: 'md' | 'sm';
};

/** A button. Its type is as given, so one in a form still submits it unless told otherwise. */
export function Button({ variant = 'primary', size = 'md', className, ...props }: ButtonProps) {
  return <button className={cx(buttonClass(variant, size), className)} {...props} />;
}
