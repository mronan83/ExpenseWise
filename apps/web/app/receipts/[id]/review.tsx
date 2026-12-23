'use client';

import { isIsoDate, showDate } from '@expensewise/domain';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { api, ApiProblem } from '../../../lib/api';
import { categoryText } from '../../../lib/categories';
import type { ExpenseDetail } from '../../../lib/expenses';
import {
  FIELD_LABELS,
  formatMoney,
  type CorrectableField,
  type Reading,
  type ReceiptDetail,
} from '../../../lib/receipts';
import { showNotice } from '../../notice';
import { Button, Card, Sheet, SheetFrame, Title } from '../../ui';
import { AmountSheet, CategorySheet, DateSheet, TextSheet } from './sheets';

const describeError = (error: unknown) =>
  error instanceof ApiProblem
    ? [error.message, error.detail].filter(Boolean).join('. ')
    : 'Something went wrong. Try again.';

type Draft = Partial<Record<CorrectableField, string>>;
type Editing = CorrectableField | 'category' | 'photo';

const REQUIRED: readonly CorrectableField[] = ['merchant', 'date', 'currency', 'total'];
const AMOUNTS: readonly CorrectableField[] = ['total', 'taxTotal', 'tip'];
const isAmount = (field: CorrectableField) => AMOUNTS.includes(field);

/** The values a person can confirm or correct, as text, from one reading. */
function valuesOf(reading: Reading | undefined): Record<CorrectableField, string> {
  const f = reading?.fields;
  return {
    merchant: f?.merchant?.value ?? '',
    date: f?.date?.value ?? '',
    currency: f?.currency?.value ?? f?.total?.currency ?? '',
    total: f?.total?.decimal ?? '',
    taxTotal: f?.taxTotal?.decimal ?? '',
    tip: f?.tip?.decimal ?? '',
  };
}

/*
 * Corrections made before a receipt is filed are kept in this browser until it is, so leaving
 * the screen part-way loses nothing. A private window that keeps nothing still works.
 */
const draftKey = (receiptId: string) => `receipt-draft:${receiptId}`;
function keptDraft(receiptId: string): { model: string; draft: Draft } | null {
  try {
    const kept = sessionStorage.getItem(draftKey(receiptId));
    return kept ? (JSON.parse(kept) as { model: string; draft: Draft }) : null;
  } catch {
    return null;
  }
}
function keepDraft(receiptId: string, kept: { model: string; draft: Draft } | null) {
  try {
    if (kept && Object.keys(kept.draft).length > 0) {
      sessionStorage.setItem(draftKey(receiptId), JSON.stringify(kept));
    } else sessionStorage.removeItem(draftKey(receiptId));
  } catch {
    // Nothing is kept; the corrections still stand while the screen is open.
  }
}

/** The top of the receipt, the evidence for what is under it; a tap shows all of it. */
export function ReceiptPhoto({ receipt, onOpen }: { receipt: ReceiptDetail; onOpen?: () => void }) {
  // Its link lasts five minutes; past that, or with the file gone, the fields still show.
  const [failed, setFailed] = useState<string | null>(null);
  if (!receipt.imageUrl || failed === receipt.imageUrl || receipt.contentType === 'application/pdf')
    return null;
  const photo = (
    // A short-lived signed link to a private file; next/image can't cache it usefully.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={receipt.imageUrl}
      alt=""
      onError={() => setFailed(receipt.imageUrl)}
      className="mx-auto h-full w-3/5 rounded-t-md object-cover object-top shadow-sm"
    />
  );
  const frame =
    'relative block h-[clamp(5rem,20svh,12rem)] w-full shrink-0 overflow-hidden rounded-xl border border-rule bg-carbon-wash px-4 pt-3';
  if (!onOpen) return <div className={frame}>{photo}</div>;
  return (
    <button type="button" onClick={onOpen} aria-label="See the whole receipt" className={frame}>
      {photo}
      <span
        aria-hidden="true"
        className="absolute right-2 bottom-2 rounded-md bg-ink px-2 py-1 text-sm font-semibold text-paper"
      >
        See it all
      </span>
    </button>
  );
}

/** While it is read: the receipt, and the shape of what is coming. */
export function BeingRead({ receipt }: { receipt: ReceiptDetail }) {
  return (
    <>
      <ReceiptPhoto receipt={receipt} />
      <Title className="text-lg font-semibold">Reading it…</Title>
      <Card variant="roomy" as="div" aria-hidden="true">
        {['h-8 w-2/5', 'h-4 w-3/4', 'h-4 w-3/5', 'h-4 w-2/3'].map((size) => (
          <span key={size} className={`rounded-md bg-rule motion-safe:animate-pulse ${size}`} />
        ))}
      </Card>
    </>
  );
}

function Row({
  label,
  note,
  tone = 'quiet',
  value,
  under,
  large = false,
  onOpen,
}: {
  label: string;
  /** After the label: suggested, or what it was corrected from. */
  note?: string | null;
  tone?: 'quiet' | 'warn';
  value: string;
  under?: ReactNode;
  large?: boolean;
  onOpen?: (() => void) | undefined;
}) {
  const inside = (
    <>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={`text-sm ${tone === 'warn' ? 'font-semibold text-warn' : 'text-ink-2'}`}>
          {label}
          {note ? `, ${note}` : ''}
        </span>
        <span
          className={
            large
              ? 'text-title font-semibold tabular-nums'
              : 'text-base font-medium break-words tabular-nums'
          }
        >
          {value}
        </span>
        {under}
      </span>
      {onOpen ? (
        <svg
          viewBox="0 0 8 14"
          aria-hidden="true"
          className="h-3.5 w-2 shrink-0 text-ink-3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M1 1l6 6-6 6" />
        </svg>
      ) : null}
    </>
  );
  const row = `flex w-full items-center gap-3 px-4 text-left ${large ? 'min-h-16 py-2' : 'min-h-13 py-1.5'}`;
  return onOpen ? (
    <button type="button" onClick={onOpen} className={row}>
      {inside}
    </button>
  ) : (
    <div className={row}>{inside}</div>
  );
}

/**
 * The receipt review (US-UX-11, #121; FR-INT-15, FR-EXP-11): the receipt, and under it the
 * amount, date, category and merchant it is filed with, each opening a sheet that corrects it.
 * One Looks right covers all of them: it files a reading that needed a look, with what the
 * person corrected, and confirms the category shown.
 *
 * A receipt read with confidence is filed already, so a correction to it saves at once (GAP-14),
 * and Looks right only confirms its category. Once nothing is left to confirm, the same rows say
 * what it is filed as, still open to correct until its expense is submitted.
 */
export function ReceiptReview({
  receipt,
  expense,
  sources,
  verdict,
  onReceipt,
  onExpense,
}: {
  receipt: ReceiptDetail;
  /** The expense it proves; null when it couldn't be read. */
  expense: ExpenseDetail | null;
  /** Where each field was read, and correcting a receipt already filed (GAP-14). */
  sources: boolean;
  /** Why it is Ready or needs a look, said under what it is about. */
  verdict: ReactNode;
  onReceipt: (receipt: ReceiptDetail) => void;
  onExpense: (expense: ExpenseDetail) => void;
}) {
  const router = useRouter();
  const sheetTitle = useId();
  const { confirmation } = receipt;
  const waiting = receipt.status === 'needs_review' || receipt.status === 'failed';
  const choices = receipt.readings.filter((r) => r.fields);
  // Start from the reading the headline shows: the one confirmed, else the most capable
  // compared model, else whichever could read it.
  const preferred =
    choices.find((r) => r.model === confirmation?.model) ??
    [...choices].reverse().find((r) => r.role === 'compared') ??
    choices[0];
  const [kept] = useState(() => (waiting ? keptDraft(receipt.id) : null));
  const usable = kept && choices.some((r) => r.model === kept.model) ? kept : null;
  const [model, setModel] = useState(usable?.model ?? preferred?.model ?? '');
  const [draft, setDraft] = useState<Draft>(usable?.draft ?? {});
  // Put right on this visit, so Looks right stays to finish with, though nothing is left to file.
  const [touched, setTouched] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reading = choices.find((r) => r.model === model);
  const read: Record<CorrectableField, string> =
    !waiting && confirmation
      ? {
          merchant: confirmation.values.merchant,
          date: confirmation.values.date,
          currency: confirmation.values.currency,
          total: confirmation.values.total?.decimal ?? '',
          taxTotal: confirmation.values.taxTotal?.decimal ?? '',
          tip: confirmation.values.tip?.decimal ?? '',
        }
      : valuesOf(reading);
  const values = { ...read, ...draft };
  const missing = REQUIRED.filter((f) => values[f] === '');
  const category = expense?.category;
  const locked = expense?.editable === false;
  const correctable = waiting || (sources && expense?.editable === true);
  const reviewing =
    !locked && (waiting || touched || (category !== undefined && category.state !== 'confirmed'));

  useEffect(() => {
    if (waiting) keepDraft(receipt.id, { model, draft });
  }, [waiting, receipt.id, model, draft]);

  const shown = (field: CorrectableField, value = values[field]) => {
    if (value === '') return '–';
    if (field === 'date') return isIsoDate(value) ? showDate(value) : value;
    return isAmount(field) ? formatMoney({ decimal: value, currency: values.currency }) : value;
  };
  /** What a corrected field was read as, or null for one as read. */
  const readAs = (field: CorrectableField): string | null => {
    if (draft[field] !== undefined) {
      return read[field] === '' ? 'entered by hand' : `corrected from ${shown(field, read[field])}`;
    }
    const fix = confirmation?.corrections.find((c) => c.field === field);
    if (!fix) return null;
    return fix.read === null ? 'entered by hand' : `corrected from ${shown(field, fix.read)}`;
  };
  /** Why a field is worth a look before it is filed, or null. */
  const doubt = (field: CorrectableField): string | null => {
    if (!waiting || draft[field] !== undefined) return null;
    if (read[field] === '') return REQUIRED.includes(field) ? 'not read: add it' : null;
    if (receipt.differences.includes(field)) return 'read differently: check the receipt';
    const confidence = reading?.fields?.[field]?.confidence;
    return confidence && confidence !== 'high' ? 'not sure of it: check the receipt' : null;
  };
  const lineOf = (field: CorrectableField) =>
    sources ? (reading?.sources?.[field] ?? null) : null;

  const close = () => setEditing(null);

  /** Keeps a correction: at once on a receipt already filed, else until Looks right. */
  async function correct(field: CorrectableField, value: string) {
    setError(null);
    if (value === values[field]) {
      close();
      return;
    }
    if (waiting) {
      setDraft((d) => {
        const { [field]: _, ...rest } = d;
        return value === read[field] ? rest : { ...rest, [field]: value };
      });
      close();
      return;
    }
    setBusy(true);
    try {
      onReceipt(
        await api<ReceiptDetail>(`/v1/receipts/${receipt.id}/corrections`, {
          method: 'POST',
          body: JSON.stringify({ corrections: { [field]: value } }),
        }),
      );
      setTouched(true);
      close();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const choose = (choice: { categoryId: string; typeId: string }) =>
    api<ExpenseDetail>(`/v1/expenses/${receipt.expenseId}/category`, {
      method: 'PUT',
      body: JSON.stringify(choice),
    });

  async function pickCategory(choice: { categoryId: string; typeId: string }) {
    setBusy(true);
    setError(null);
    try {
      onExpense(await choose(choice));
      setTouched(true);
      close();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  /**
   * Files it as shown, then confirms the category shown. Were the second to fail, the receipt is
   * filed and the same button, still there, confirms the category alone.
   */
  async function looksRight() {
    setBusy(true);
    setError(null);
    // Added for a card charge (US-CAP-07 AC17): it stays, to be matched to that charge.
    const forCharge = new URLSearchParams(window.location.search).has('charge');
    try {
      let filed = receipt;
      if (waiting) {
        filed = await api<ReceiptDetail>(`/v1/receipts/${receipt.id}/confirm`, {
          method: 'POST',
          body: JSON.stringify({ model, corrections: draft }),
        });
        keepDraft(receipt.id, null);
        setDraft({});
      }
      if (category?.state === 'suggested' && category.category && category.type) {
        const next = await choose({
          categoryId: category.category.id,
          typeId: category.type.id,
        });
        if (forCharge) onExpense(next);
      }
      // Corrected, it may turn out to be a copy of another: that is decided here first.
      if (forCharge || filed.duplicates.some((d) => d.held)) {
        onReceipt(filed);
        setTouched(false);
        setBusy(false);
        return;
      }
      showNotice({
        text: `Filed: ${values.merchant}, ${shown('total')}`,
        action: { label: 'Change', href: `/receipts/${receipt.id}` },
      });
      router.push('/');
    } catch (e) {
      setError(describeError(e));
      setBusy(false);
      if (waiting) {
        // Filed but its category wasn't, or filed elsewhere meanwhile: show how it stands.
        void api<ReceiptDetail>(`/v1/receipts/${receipt.id}`)
          .then((now) => now.status !== receipt.status && onReceipt(now))
          .catch(() => undefined);
      }
    }
  }

  const row = (field: CorrectableField, large = false) => {
    const why = doubt(field);
    const line = reviewing ? null : lineOf(field);
    return (
      <li key={field}>
        <Row
          label={FIELD_LABELS[field]}
          note={why ?? readAs(field)}
          tone={why ? 'warn' : 'quiet'}
          value={shown(field)}
          large={large}
          under={
            line ? (
              <span className="font-mono text-sm break-words text-ink-2">
                <span className="sr-only">Read from the line </span>“{line}”
              </span>
            ) : null
          }
          onOpen={correctable ? () => setEditing(field) : undefined}
        />
      </li>
    );
  };
  const uncertain = doubt('total') !== null;
  const rest = (['currency', 'taxTotal', 'tip'] as const).filter(
    (field) => correctable || values[field] !== '',
  );
  const restDoubt = rest.some((field) => doubt(field) !== null);

  let sheet: ReactNode = null;
  if (editing === 'photo') {
    sheet = receipt.imageUrl ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={receipt.imageUrl}
        alt={`The original receipt${receipt.merchant ? ` from ${receipt.merchant}` : ''}`}
        className="w-full rounded-xl border border-rule"
      />
    ) : null;
  } else if (editing === 'category') {
    sheet = category ? (
      <CategorySheet shown={category} busy={busy} onPick={(c) => void pickCategory(c)} />
    ) : null;
  } else if (editing) {
    const common = {
      value: values[editing],
      line: lineOf(editing),
      busy,
      onSave: (value: string) => void correct(editing, value),
    };
    sheet = isAmount(editing) ? (
      <AmountSheet
        label={FIELD_LABELS[editing]}
        currency={values.currency}
        imageUrl={receipt.contentType === 'application/pdf' ? null : receipt.imageUrl}
        zero={editing !== 'total'}
        {...common}
      />
    ) : editing === 'date' ? (
      <DateSheet tripId={expense?.trip?.id ?? null} {...common} />
    ) : (
      <TextSheet
        label={FIELD_LABELS[editing]}
        hint={
          editing === 'currency'
            ? 'Its three-letter code, such as USD or EUR.'
            : 'As it should show on the claim.'
        }
        currency={editing === 'currency'}
        {...common}
      />
    );
  }
  const sheetName =
    editing === 'photo'
      ? 'The receipt'
      : editing === 'category'
        ? 'Category and type'
        : editing
          ? FIELD_LABELS[editing]
          : '';

  return (
    <>
      <ReceiptPhoto receipt={receipt} onOpen={() => setEditing('photo')} />
      <div className="flex items-baseline justify-between gap-3">
        <Title className={reviewing ? 'text-lg font-semibold' : ''}>
          {reviewing ? 'Is this right?' : (receipt.merchant ?? 'Receipt')}
        </Title>
        {reviewing ? (
          <Link href="/" className="tap text-sm font-semibold text-carbon">
            Later
          </Link>
        ) : null}
      </div>
      <section aria-label="What it is filed as" className="flex flex-col gap-3">
        <Card variant="list" as="ul">
          {row('total', true)}
          {row('date')}
          {category ? (
            <li>
              <Row
                label="Category"
                note={
                  category.state === 'suggested'
                    ? 'suggested'
                    : category.state === 'missing'
                      ? 'none yet: choose one'
                      : null
                }
                tone={category.state === 'missing' ? 'warn' : 'quiet'}
                value={category.state === 'missing' ? '–' : categoryText(category)}
                onOpen={locked ? undefined : () => setEditing('category')}
              />
            </li>
          ) : null}
          {row('merchant')}
        </Card>
        {expense?.trip ? (
          <p className="text-sm text-ink-2">
            On your trip{' '}
            <Link href={`/trips/${expense.trip.id}`} className="font-semibold text-carbon">
              {expense.trip.name}
            </Link>
            .
          </p>
        ) : null}
        {locked ? (
          <p className="text-sm text-ink-2">
            Its expense is submitted, so these are locked. Correcting an approved one is a reversal,
            which isn’t built yet for an expense from a receipt.
          </p>
        ) : null}
        {waiting && choices.length > 1 ? (
          <fieldset className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <legend className="mb-1 text-sm text-ink-2">Use the reading from</legend>
            {choices.map((r) => (
              <label key={r.model} className="flex min-h-11 items-center gap-2">
                <input
                  type="radio"
                  name="reading"
                  value={r.model}
                  checked={r.model === model}
                  onChange={() => {
                    setModel(r.model);
                    setDraft({});
                    setError(null);
                  }}
                />
                {r.label}
              </label>
            ))}
          </fieldset>
        ) : null}
        {rest.length > 0 ? (
          <details open={restDoubt || undefined}>
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-carbon">
              Tax, tip and currency
            </summary>
            <Card variant="list" as="ul">
              {rest.map((field) => row(field))}
            </Card>
          </details>
        ) : null}
        {verdict}
      </section>
      {reviewing ? (
        <div
          data-action-bar=""
          className="action-bar -mx-4 flex flex-col gap-2 border-t border-rule bg-paper px-4 py-2.5"
        >
          {error && editing === null ? (
            <p role="alert" className="text-sm text-warn">
              {error}
            </p>
          ) : missing.length > 0 ? (
            <p className="text-sm text-warn">
              Add the {missing.map((f) => FIELD_LABELS[f].toLowerCase()).join(', ')} to file it.
            </p>
          ) : null}
          <Button
            type="button"
            variant={uncertain ? 'secondary' : 'primary'}
            onClick={() => void looksRight()}
            disabled={busy || missing.length > 0}
            className={`min-h-12 text-base ${uncertain ? 'bg-sheet' : ''}`}
          >
            {busy && editing === null ? 'Saving…' : 'Looks right'}
          </Button>
        </div>
      ) : null}
      <Sheet open={editing !== null} onClose={close} labelledBy={sheetTitle}>
        <SheetFrame id={sheetTitle} title={sheetName} onClose={close} reading={editing === 'photo'}>
          {sheet}
          {error && editing !== null ? (
            <p role="alert" className="text-sm text-warn">
              {error}
            </p>
          ) : null}
        </SheetFrame>
      </Sheet>
    </>
  );
}
