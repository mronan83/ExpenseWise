'use client';

import { showDate } from '@expensewise/domain';
import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { api, ApiProblem } from '../lib/api';
import { checkLabel, type Approval, type ReviewedExpense } from '../lib/approval';
import { categoryText } from '../lib/categories';
import { formatMoney } from '../lib/receipts';
import { leftOut, reportName, reportTotal, type ReportDetail } from '../lib/reports';
import { showNotice } from './notice';
import { Button, Card, Money, Sheet, SheetFrame, toneClass } from './ui';

const describeError = (error: unknown) =>
  error instanceof ApiProblem
    ? [error.message, error.detail].filter(Boolean).join('. ')
    : 'Something went wrong. Try again.';

interface Claim {
  report: ReportDetail;
  approval: Approval;
}

/** What the person is shown of each expense: were any of it to change, they look again. */
const seen = ({ expenses }: Approval) =>
  JSON.stringify(
    expenses.map((e) => [e.id, e.merchant, e.date, e.amount, e.category, e.paidBy, e.check.state]),
  );

/** Why it can't be submitted as it stands, or null when it can. */
function holdUp({ report, approval }: Claim): string | null {
  if (!approval.mine) return `It is ${approval.member}’s report, so only they submit it.`;
  if (report.status !== 'open' && report.status !== 'closed') return 'It is submitted already.';
  if (report.status === 'open' && !report.canClose) {
    return 'Something on it still needs you first. Open the report to see what.';
  }
  const differing = approval.expenses.filter((e) => e.check.state === 'differs').length;
  if (differing > 0) {
    return `${differing === 1 ? 'An expense differs' : `${differing} expenses differ`} from its receipt. Open it to fix it, or to say why it claims less.`;
  }
  if (!approval.approver) {
    return 'No one else here can approve it. An owner can give someone the approver or finance admin role in Settings › People.';
  }
  return null;
}

/**
 * The whole claim on one sheet, and one tap to submit it (US-UX-11, #121), in place of Close the
 * report, Submit for approval and Submit it. Every expense shows its amount, date and category
 * above the button. An open report is closed first, which stops anything joining it; were what it
 * holds then no longer what was shown, it is shown again rather than submitted.
 */
export function ClaimSheet({
  reportId,
  open,
  onClose,
  onChanged,
}: {
  reportId: string;
  open: boolean;
  onClose: () => void;
  /** Submitted, or closed on the way there: whatever is behind the sheet reads itself again. */
  onChanged: () => void;
}) {
  const title = useId();
  const [claim, setClaim] = useState<Claim | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Closed but not submitted: what is behind reads itself again once the sheet has gone, so it
  // can't take the sheet, and what it says, away with it.
  const behind = useRef(false);

  const read = useCallback(async (): Promise<Claim> => {
    const [report, approval] = await Promise.all([
      api<ReportDetail>(`/v1/reports/${reportId}`),
      api<Approval>(`/v1/reports/${reportId}/approval`),
    ]);
    return { report, approval };
  }, [reportId]);

  useEffect(() => {
    if (!open) return;
    let live = true;
    read()
      .then((found) => {
        if (!live) return;
        setClaim(found);
        setError(null);
      })
      .catch((e: unknown) => live && setError(describeError(e)));
    return () => {
      live = false;
    };
  }, [open, read]);

  function leave() {
    onClose();
    if (behind.current) onChanged();
    behind.current = false;
  }

  async function submit() {
    if (!claim) return;
    setBusy(true);
    setError(null);
    let closed = false;
    try {
      if (claim.report.status === 'open') {
        await api(`/v1/reports/${reportId}/close`, { method: 'POST' });
        closed = true;
        behind.current = true;
      }
      const now = await read();
      if (seen(now.approval) !== seen(claim.approval)) {
        setClaim(now);
        setError('Something on it changed while you were looking. Check it again, then submit it.');
        return;
      }
      await api(`/v1/reports/${reportId}/submit`, { method: 'POST' });
      showNotice({
        text: `Submitted: ${reportName(claim.report)}, ${reportTotal(claim.report)}`,
        action: {
          label: claim.approval.selfAttests ? 'Approve it' : 'See it',
          href: `/reports/${reportId}`,
        },
      });
      behind.current = true;
      leave();
    } catch (e) {
      setError(describeError(e));
      if (closed) {
        // Closed but not submitted: the next tap submits it, without closing it again.
        void read()
          .then(setClaim)
          .catch(() => undefined);
      }
    } finally {
      setBusy(false);
    }
  }

  const claimed = claim?.approval.expenses.filter((e) => e.paidBy !== 'company') ?? [];
  const company = claim?.approval.expenses.filter((e) => e.paidBy === 'company') ?? [];
  const aside = claim?.report.reimbursement ? leftOut(claim.report.reimbursement) : null;
  const why = claim ? holdUp(claim) : null;

  return (
    <Sheet open={open} onClose={leave} labelledBy={title}>
      <SheetFrame id={title} title="Your claim" onClose={leave}>
        {claim ? (
          <>
            <p className="text-sm break-words text-ink-2">{reportName(claim.report)}</p>
            <Card variant="list" as="ul" className="shrink-0">
              {claimed.map((e) => (
                <ClaimedExpense key={e.id} expense={e} onOpen={onClose} />
              ))}
              <li className="flex flex-wrap items-baseline justify-between gap-x-3 px-4 py-3 font-semibold">
                <span>Total</span>
                <span className="font-mono">{reportTotal(claim.report)}</span>
                {aside ? (
                  <span className="w-full text-right text-sm font-normal text-ink-2">{aside}</span>
                ) : null}
              </li>
            </Card>
            {company.length > 0 ? (
              <section aria-labelledby={`${title}-company`} className="flex flex-col gap-1">
                <h3 id={`${title}-company`} className="text-sm font-semibold text-ink-2">
                  Paid by the company, not claimed
                </h3>
                <Card variant="list" as="ul">
                  {company.map((e) => (
                    <ClaimedExpense key={e.id} expense={e} onOpen={onClose} />
                  ))}
                </Card>
              </section>
            ) : null}
            {why ? (
              <p className="text-sm text-warn">{why}</p>
            ) : (
              <p className="text-sm text-ink-2">
                Its expenses can’t change once it’s submitted.{' '}
                {claim.approval.selfAttests
                  ? 'You’re the only one here, so you approve it yourself next.'
                  : `It goes to ${claim.approval.approver?.name ?? 'its approver'} for approval.`}
              </p>
            )}
            {error ? (
              <p role="alert" className="text-sm text-warn">
                {error}
              </p>
            ) : null}
            {why === null ? (
              <Button
                type="button"
                onClick={() => void submit()}
                disabled={busy}
                className="min-h-12 shrink-0 text-base"
              >
                {busy ? 'Submitting…' : 'Submit the claim'}
              </Button>
            ) : null}
          </>
        ) : error ? (
          <p role="alert" className="text-sm text-warn">
            {error}
          </p>
        ) : (
          <p className="min-h-48 text-sm text-ink-2">Loading…</p>
        )}
      </SheetFrame>
    </Sheet>
  );
}

/** One expense as it is claimed: who, when, what for and how much, and anything off about it. */
function ClaimedExpense({ expense: e, onOpen }: { expense: ReviewedExpense; onOpen: () => void }) {
  const label = checkLabel(e.check);
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 px-4 py-2.5">
      <Link
        href={`/expenses/${e.id}`}
        onClick={onOpen}
        className="tap min-w-0 text-base font-semibold break-words"
      >
        {e.merchant ?? 'An expense'}
      </Link>
      <span className="text-right font-mono text-base whitespace-nowrap">
        {e.amount ? <Money value={e.amount} /> : '–'}
      </span>
      <span className="col-span-2 text-sm break-words text-ink-2">
        <span className="whitespace-nowrap">{e.date ? showDate(e.date) : 'No date'}</span>
        {e.category ? (
          e.category.state === 'missing' ? (
            <span className="text-warn"> · No category</span>
          ) : (
            ` · ${categoryText(e.category)}${e.category.state === 'suggested' ? ', suggested' : ''}`
          )
        ) : null}
      </span>
      {e.check.state === 'differs' || e.check.state === 'explained' ? (
        <span className={`col-span-2 text-sm ${toneClass(label.tone)}`}>
          {label.text}
          {e.receipt?.amount ? ` · receipt ${formatMoney(e.receipt.amount)}` : ''}
        </span>
      ) : null}
    </li>
  );
}

/** Opens the claim where the person is, to check and submit it. */
export function CheckAndSubmit({
  reportId,
  name,
  onChanged,
  className,
}: {
  reportId: string;
  /** Named for a screen reader where several are listed. */
  name?: string;
  onChanged: () => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className={className}
        {...(name ? { 'aria-label': `Check and submit: ${name}` } : {})}
      >
        Check and submit
      </Button>
      <ClaimSheet
        reportId={reportId}
        open={open}
        onClose={() => setOpen(false)}
        onChanged={onChanged}
      />
    </>
  );
}
