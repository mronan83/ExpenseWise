import { formatMoney } from '../../lib/receipts';
import type { MoneyField } from '../../lib/receipts';

/**
 * An amount with its currency, as the person's own locale writes it (#117, NFR-UX-03). The
 * decimal string goes to Intl exactly, never through a float.
 */
export function Money({ value }: { value: Pick<MoneyField, 'decimal' | 'currency'> }) {
  return formatMoney(value);
}
