'use client';

import { showDate } from '@expensewise/domain';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, ApiProblem } from '../../../lib/api';
import type { ExpenseDetail, RefundLink } from '../../../lib/expenses';
import { formatMoney } from '../../../lib/receipts';
import { Button, Card } from '../../ui';

const line = (link: RefundLink) =>
  [
    link.merchant ?? 'An expense',
    link.date ? showDate(link.date) : null,
    link.amount && formatMoney(link.amount),
  ]
    .filter(Boolean)
    .join(' · ');

function To({ link }: { link: RefundLink }) {
  return (
    <Link href={`/expenses/${link.id}`} className="font-semibold text-carbon underline">
      {line(link)}
    </Link>
  );
}

/**
 * How an approved drive is corrected (FR-EXP-03, ADR-0056). What was approved never changes: on
 * an approved drive, one tap makes its reversal and a new version on the open report, and opens
 * the new version. On each of the three it says what the others are.
 */
export function Correction({ expense }: { expense: ExpenseDetail }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const correction = expense.correction;
  const approved = expense.status === 'approved' || expense.status === 'settled';
  const offered =
    approved && expense.source === 'mileage' && !correction?.reverses && !correction?.replacement;
  if (!correction && !offered) return null;

  async function correct() {
    setBusy(true);
    setError(null);
    try {
      const next = await api<ExpenseDetail>(`/v1/mileage/${expense.id}/correction`, {
        method: 'POST',
      });
      router.push(`/expenses/${next.id}`);
    } catch (e) {
      setError(
        e instanceof ApiProblem
          ? [e.message, e.detail].filter(Boolean).join('. ')
          : 'Something went wrong. Try again.',
      );
      setBusy(false);
    }
  }

  return (
    <Card variant="compact" aria-labelledby="correction-title">
      <h2 id="correction-title" className="text-base font-semibold">
        {correction?.reverses ? 'Reversal' : 'Correction'}
      </h2>
      {correction?.reverses ? (
        <>
          <p>
            Cancels <To link={correction.reverses} />
          </p>
          <p className="text-xs text-ink-2">
            It was approved, so it stays as it was. This takes it off to the cent, beside its new
            version, and can’t be changed.
          </p>
        </>
      ) : null}
      {correction?.replaces ? (
        <>
          <p>
            Replaces <To link={correction.replaces} />
          </p>
          <p className="text-xs text-ink-2">
            Its reversal is on the same report, so the report claims only the difference.
          </p>
        </>
      ) : null}
      {correction?.replacement ? (
        <>
          <p>
            Corrected by <To link={correction.replacement} />
          </p>
          <p className="text-xs text-ink-2">
            This stays as it was approved. Its reversal and the new version are claimed together.
          </p>
        </>
      ) : null}
      {offered ? (
        <>
          <p className="text-xs text-ink-2">
            It’s approved, so it can’t change. Correcting it puts two entries on your open report:
            one that cancels it, and a new version for you to change.
          </p>
          <Button onClick={() => void correct()} disabled={busy} className="self-start">
            {busy ? 'Correcting…' : 'Correct this drive'}
          </Button>
        </>
      ) : null}
      {error ? (
        <p role="alert" className="text-warn">
          {error}
        </p>
      ) : null}
    </Card>
  );
}
