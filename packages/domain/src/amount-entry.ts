import { isCurrencyCode, minorUnits } from './currency.ts';
import { formatUnits, parseDecimal, toScale } from './decimal.ts';

/*
 * Typing an amount on a keypad (US-UX-11): figures fill in from the right, as on a card
 * terminal, so 1, 0, 1, 4, 0 is 101.40 and there is no decimal point to type. What is typed is
 * kept as minor units in a string of digits, never a float.
 */

/** The most digits an amount can take: 999,999,999.99 in a currency with cents. */
export const AMOUNT_DIGITS_MAX = 11;

const scaleOf = (currency: string) => (isCurrencyCode(currency) ? minorUnits(currency) : 2);

/** An amount as the keypad holds it: its digits, and whether it is below zero, as a refund is. */
export interface AmountEntry {
  readonly digits: string;
  readonly negative: boolean;
}

/** Starts from an amount read, such as "84.50"; one missing or unreadable starts empty. */
export function amountEntry(decimal: string, currency: string): AmountEntry {
  try {
    const units = toScale(parseDecimal(decimal), scaleOf(currency), 'exact');
    const size = units < 0n ? -units : units;
    return { digits: size === 0n ? '' : size.toString(), negative: units < 0n };
  } catch {
    return { digits: '', negative: false };
  }
}

/** Adds what a key types, "0" to "9" or "00". Past the most it can take, nothing changes. */
export function typeDigits(entry: AmountEntry, typed: string): AmountEntry {
  if (!/^\d+$/.test(typed)) return entry;
  const digits = `${entry.digits}${typed}`.replace(/^0+/, '');
  return digits.length > AMOUNT_DIGITS_MAX ? entry : { ...entry, digits };
}

/** Takes the last figure off. */
export const eraseDigit = (entry: AmountEntry): AmountEntry => ({
  ...entry,
  digits: entry.digits.slice(0, -1),
});

/** The amount typed as a plain decimal, such as "101.40"; "0.00" while nothing is. */
export function entryDecimal(entry: AmountEntry, currency: string): string {
  const units = BigInt(entry.digits || '0');
  return formatUnits(entry.negative ? -units : units, scaleOf(currency));
}
