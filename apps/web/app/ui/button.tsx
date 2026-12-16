import type { ComponentPropsWithoutRef } from 'react';
import { cx } from './classes';

/**
 * How each kind of button looks (#117). A link or a file picker that acts as a button takes the
 * same classes from `buttonClass`, so every button changes together.
 */
const BUTTON = {
  primary:
    'rounded-lg bg-carbon px-4 py-2 text-sm font-semibold text-carbon-ink disabled:opacity-60',
  secondary: 'rounded-lg border border-rule px-4 py-2 text-sm font-semibold disabled:opacity-60',
  danger:
    'rounded-lg border border-rule px-4 py-2 text-sm font-semibold text-bad disabled:opacity-60',
} as const;

export type ButtonVariant = keyof typeof BUTTON;

/** A button's classes, for a link or a label that looks like one. Small is narrower. */
export function buttonClass(variant: ButtonVariant = 'primary', size: 'md' | 'sm' = 'md'): string {
  return size === 'sm' ? BUTTON[variant].replace('px-4', 'px-3') : BUTTON[variant];
}

type ButtonProps = ComponentPropsWithoutRef<'button'> & {
  variant?: ButtonVariant;
  size?: 'md' | 'sm';
};

/** A button. Its type is as given, so one in a form still submits it unless told otherwise. */
export function Button({ variant = 'primary', size = 'md', className, ...props }: ButtonProps) {
  return <button className={cx(buttonClass(variant, size), className)} {...props} />;
}
