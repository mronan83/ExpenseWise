import type { ComponentPropsWithoutRef } from 'react';
import { cx } from './classes';

/**
 * A text field, date or number: the phone's own control, with the app's edge and colours. Its
 * text is never smaller than 16 pixels, or an iPhone zooms the screen in on a tap (#122).
 */
export const inputClass = 'rounded-lg border border-rule bg-paper px-3 py-2 text-base text-ink';

/** A select, as tall as a thumb needs. */
export const selectClass =
  'min-h-11 rounded-lg border border-rule bg-paper px-3 text-base text-ink';

const FIELD = {
  /** A field among several: its name quieter, above it. */
  small: 'flex min-w-0 flex-col gap-1 text-sm font-medium text-ink-2',
  /** A field that stands alone: its name in ink, like the text around it. */
  regular: 'flex min-w-0 flex-col gap-1 text-sm font-medium',
} as const;

type FieldProps = ComponentPropsWithoutRef<'label'> & { size?: keyof typeof FIELD };

/**
 * A field's name with its control inside, so a tap on the name reaches the control and a screen
 * reader reads them together (#117). It shrinks to the column it is in, so two side by side
 * still fit at the phone's largest text size (R-LARGEST-TEXT).
 */
export function Field({ size = 'small', className, ...props }: FieldProps) {
  return <label className={cx(FIELD[size], className)} {...props} />;
}

/**
 * Fields side by side, each column at least as wide as a date needs at any text size. When
 * the text is large enough that two no longer fit, they stack (R-LARGEST-TEXT). A lone field
 * keeps its column, as it did in a row of two.
 */
export function FieldRow({ className, ...props }: ComponentPropsWithoutRef<'div'>) {
  return (
    <div
      className={cx(
        'grid grid-cols-[repeat(auto-fill,minmax(min(100%,8.5rem),1fr))] gap-3',
        className,
      )}
      {...props}
    />
  );
}
