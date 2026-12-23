import { describe, expect, it } from 'vitest';
import {
  AMOUNT_DIGITS_MAX,
  amountEntry,
  entryDecimal,
  eraseDigit,
  typeDigits,
  type AmountEntry,
} from './amount-entry.ts';

const EMPTY: AmountEntry = { digits: '', negative: false };
const type = (keys: string[], from = EMPTY) => keys.reduce(typeDigits, from);

describe('typing an amount on the keypad', () => {
  it('fills in from the right, with no decimal point to type', () => {
    expect(entryDecimal(type(['1', '0', '1', '4', '0']), 'USD')).toBe('101.40');
    expect(entryDecimal(type(['5']), 'USD')).toBe('0.05');
    expect(entryDecimal(type(['2', '4', '00']), 'USD')).toBe('24.00');
    expect(entryDecimal(EMPTY, 'USD')).toBe('0.00');
  });

  it('follows the currency: none for yen, three places for dinars, two when it isn’t known', () => {
    const typed = type(['1', '2', '3', '4']);
    expect(entryDecimal(typed, 'JPY')).toBe('1234');
    expect(entryDecimal(typed, 'KWD')).toBe('1.234');
    expect(entryDecimal(typed, '')).toBe('12.34');
  });

  it('starts from what was read and takes figures off the end', () => {
    const read = amountEntry('84.50', 'USD');
    expect(read).toEqual({ digits: '8450', negative: false });
    expect(entryDecimal(eraseDigit(read), 'USD')).toBe('8.45');
    expect(entryDecimal(eraseDigit(EMPTY), 'USD')).toBe('0.00');
    expect(amountEntry('84.5', 'USD').digits).toBe('8450');
  });

  it('keeps a refund below zero', () => {
    const refund = amountEntry('-12.00', 'USD');
    expect(entryDecimal(type(['1', '5', '00'], { ...refund, digits: '' }), 'USD')).toBe('-15.00');
  });

  it('starts empty from nothing read, a value that isn’t an amount, or too many places', () => {
    expect(amountEntry('', 'USD')).toEqual(EMPTY);
    expect(amountEntry('about 12', 'USD')).toEqual(EMPTY);
    expect(amountEntry('1.234', 'USD')).toEqual(EMPTY);
    expect(amountEntry('0.00', 'USD')).toEqual(EMPTY);
  });

  it('ignores zeros in front, anything that isn’t a figure, and more figures than it can take', () => {
    expect(type(['0', '00', '7']).digits).toBe('7');
    expect(typeDigits(EMPTY, '.')).toBe(EMPTY);
    const full = type(Array<string>(AMOUNT_DIGITS_MAX).fill('9'));
    expect(typeDigits(full, '9')).toBe(full);
    expect(entryDecimal(full, 'USD')).toBe('999999999.99');
  });
});
