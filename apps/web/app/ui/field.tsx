import type { ComponentPropsWithoutRef } from 'react';
import { cx } from './classes';

/** A text field, date or number: the phone's own control, with the app's edge and colours. */
export const inputClass = 'rounded-lg border border-rule bg-paper px-3 py-2 text-base text-ink';

/** A select, as tall as a thumb needs. */
export const selectClass =
  'min-h-11 rounded-lg border border-rule bg-paper px-3 text-base text-ink';

const FIELD = {
  /** A field among several: its name small, above it. */
  small: 'flex min-w-0 flex-col gap-1 text-xs font-medium text-ink-2',
  /** A field that stands alone: its name as large as the text around it. */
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
