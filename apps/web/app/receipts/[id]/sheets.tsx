'use client';

import {
  amountEntry,
  entryDecimal,
  eraseDigit,
  isIsoDate,
  showDate,
  typeDigits,
  type AmountEntry,
} from '@expensewise/domain';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { api } from '../../../lib/api';
import type { Catalog, ExpenseCategory } from '../../../lib/categories';
import { formatMoney } from '../../../lib/receipts';
import { Button, Field, inputClass } from '../../ui';

/*
 * What each correction opens (US-UX-11, #121): a sheet over the receipt, holding the one field and
 * the evidence for it, so putting it right never leaves where the person is.
 */

/** A row to choose in a sheet, a tap each. */
const pick =
  'flex min-h-12 w-full items-center rounded-lg px-3 py-2 text-left text-base font-medium hover:bg-carbon-wash aria-pressed:bg-carbon-wash aria-pressed:font-semibold aria-pressed:text-carbon';

/** The line a field was read from, as the model copied it. */
function ReadFrom({ line }: { line: string | null }) {
  if (!line) return null;
  return (
    <p className="text-center text-sm break-words text-ink-2">
      Read from the line <span className="font-mono">“{line}”</span>
    </p>
  );
}

/** The lower part of the receipt, where its total is; the rest of it scrolls into view. */
function ReceiptFoot({ imageUrl }: { imageUrl: string }) {
  const box = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={box}
      tabIndex={0}
      role="group"
      aria-label="The receipt, at its total"
      className="h-[clamp(3.5rem,12svh,7rem)] shrink-0 overflow-y-auto overscroll-contain rounded-xl border border-rule bg-paper"
    >
      {/* A short-lived signed link to a private file; next/image can't cache it usefully. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imageUrl}
        alt=""
        className="w-full"
        onLoad={() => {
          const el = box.current;
          if (el) el.scrollTop = (el.scrollHeight - el.clientHeight) * 0.85;
        }}
      />
    </div>
  );
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0'] as const;

/**
 * An amount, on a keypad of the sheet's own, so the phone's keyboard never covers the receipt.
 * The first figure replaces what was read. A keyboard types into it as well.
 */
export function AmountSheet({
  label,
  value,
  currency,
  line,
  imageUrl,
  zero,
  busy,
  onSave,
}: {
  label: string;
  value: string;
  currency: string;
  line: string | null;
  imageUrl: string | null;
  /** Whether nothing at all is an answer, as for a tax or a tip. */
  zero: boolean;
  busy: boolean;
  onSave: (decimal: string) => void;
}) {
  const [entry, setEntry] = useState<AmountEntry>(() => amountEntry(value, currency));
  const [fresh, setFresh] = useState(value !== '');
  const field = useRef<HTMLInputElement>(null);
  const decimal = entryDecimal(entry, currency);
  const usable = zero || entry.digits !== '';

  useEffect(() => field.current?.focus({ preventScroll: true }), []);

  const type = (typed: string) => {
    setEntry((e) => typeDigits(fresh ? { ...e, digits: '' } : e, typed));
    setFresh(false);
  };
  const erase = () => {
    setEntry((e) => (fresh ? { ...e, digits: '' } : eraseDigit(e)));
    setFresh(false);
  };

  function onKeyDown(event: KeyboardEvent) {
    if (/^\d$/.test(event.key)) type(event.key);
    else if (event.key === 'Backspace') erase();
    else return;
    event.preventDefault();
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (usable) onSave(decimal);
      }}
      className="flex flex-col gap-3"
    >
      {imageUrl ? <ReceiptFoot imageUrl={imageUrl} /> : null}
      <input
        ref={field}
        aria-label={label}
        // The keypad below types, so the phone's own keyboard stays down.
        inputMode="none"
        autoComplete="off"
        value={formatMoney({ decimal, currency })}
        onChange={(event) => {
          // Pasted or dictated: its figures, as typed one by one.
          const typed = event.target.value.replace(/\D/g, '');
          setEntry((e) => typeDigits({ ...e, digits: '' }, typed));
          setFresh(false);
        }}
        onKeyDown={onKeyDown}
        className={`w-full rounded-lg py-1 text-center text-4xl font-semibold tracking-tight tabular-nums ${fresh ? 'bg-carbon-wash text-carbon' : 'bg-transparent'}`}
      />
      <ReadFrom line={line} />
      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Keypad">
        {KEYS.map((key) => (
          <button
            key={key}
            type="button"
            data-key={key}
            onClick={() => type(key)}
            className="min-h-12 rounded-lg bg-paper text-2xl font-medium"
          >
            {key}
          </button>
        ))}
        <button
          type="button"
          data-key="delete"
          aria-label="Delete the last figure"
          onClick={erase}
          className="min-h-12 rounded-lg bg-paper text-2xl font-medium"
        >
          ⌫
        </button>
      </div>
      <Button type="submit" disabled={busy || !usable} className="min-h-12 text-base">
        {busy ? 'Saving…' : 'Save'}
      </Button>
    </form>
  );
}

/** The days a trip covers, first to last, when there are few enough to list. */
const TRIP_DAYS_LISTED = 14;
function daysOf(from: string, to: string): string[] {
  const days: string[] = [];
  for (let at = new Date(`${from}T00:00:00Z`); days.length <= TRIP_DAYS_LISTED;) {
    const day = at.toISOString().slice(0, 10);
    if (day > to) return days;
    days.push(day);
    at = new Date(at.getTime() + 86_400_000);
  }
  return [];
}

/** A date: one tap on a day of the trip it is on, or any other day. */
export function DateSheet({
  value,
  line,
  tripId,
  busy,
  onSave,
}: {
  value: string;
  line: string | null;
  tripId: string | null;
  busy: boolean;
  onSave: (date: string) => void;
}) {
  const [days, setDays] = useState<string[]>([]);
  const [other, setOther] = useState(isIsoDate(value) ? value : '');

  useEffect(() => {
    if (!tripId) return;
    let live = true;
    void api<{ startDate: string; endDate: string }>(`/v1/trips/${tripId}`)
      .then((trip) => live && setDays(daysOf(trip.startDate, trip.endDate)))
      // Without its days, the date is still chosen below.
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [tripId]);

  return (
    <div className="flex flex-col gap-3">
      <ReadFrom line={line} />
      {days.length > 0 ? (
        <div role="group" aria-label="The days of its trip" className="flex flex-col">
          {days.map((day) => (
            <button
              key={day}
              type="button"
              aria-pressed={day === value}
              disabled={busy}
              onClick={() => onSave(day)}
              className={pick}
            >
              {showDate(day)}
            </button>
          ))}
        </div>
      ) : null}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSave(other);
        }}
        className="flex flex-col gap-3"
      >
        <Field size="regular">
          {days.length > 0 ? 'Another day' : 'The day it was bought'}
          <input
            type="date"
            name="date"
            required
            value={other}
            onChange={(event) => setOther(event.target.value)}
            className={inputClass}
          />
        </Field>
        <Button type="submit" disabled={busy || other === ''} className="min-h-12 text-base">
          {busy ? 'Saving…' : 'Save'}
        </Button>
      </form>
    </div>
  );
}

/** A name or a currency, typed. */
export function TextSheet({
  label,
  hint,
  value,
  line,
  currency = false,
  busy,
  onSave,
}: {
  label: string;
  hint: string;
  value: string;
  line: string | null;
  currency?: boolean;
  busy: boolean;
  onSave: (text: string) => void;
}) {
  const [text, setText] = useState(value);
  function save(event: FormEvent) {
    event.preventDefault();
    onSave(currency ? text.trim().toUpperCase() : text.trim());
  }
  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <ReadFrom line={line} />
      <Field size="regular">
        {label}
        <input
          name="value"
          required
          autoComplete="off"
          maxLength={currency ? 3 : 200}
          autoCapitalize={currency ? 'characters' : undefined}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className={inputClass}
        />
        <span className="text-sm font-normal text-ink-2">{hint}</span>
      </Field>
      <Button type="submit" disabled={busy || text.trim() === ''} className="min-h-12 text-base">
        {busy ? 'Saving…' : 'Save'}
      </Button>
    </form>
  );
}

/** Its category and type, chosen together with one tap. */
export function CategorySheet({
  shown,
  busy,
  onPick,
}: {
  shown: ExpenseCategory;
  busy: boolean;
  onPick: (choice: { categoryId: string; typeId: string }) => void;
}) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    void api<Catalog>('/v1/categories')
      .then((list) => live && setCatalog(list))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  if (failed) {
    return (
      <p role="alert" className="text-sm text-warn">
        The categories can’t be read just now. Close this and try again.
      </p>
    );
  }
  if (!catalog) return <p className="min-h-64 text-sm text-ink-2">Loading…</p>;
  const groups = catalog.categories
    .filter((c) => c.active)
    .map((category) => ({
      category,
      types: catalog.types.filter((t) => t.active && category.typeIds.includes(t.id)),
    }))
    .filter((g) => g.types.length > 0);
  if (groups.length === 0) {
    return <p className="text-sm text-ink-2">There are no categories to choose from yet.</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      {groups.map(({ category, types }) => (
        <section key={category.id} aria-labelledby={`pick-${category.id}`}>
          <h3 id={`pick-${category.id}`} className="px-3 text-sm font-semibold text-ink-2">
            {category.name}
          </h3>
          {types.map((type) => (
            <button
              key={type.id}
              type="button"
              aria-pressed={shown.category?.id === category.id && shown.type?.id === type.id}
              disabled={busy}
              onClick={() => onPick({ categoryId: category.id, typeId: type.id })}
              className={pick}
            >
              {type.name}
            </button>
          ))}
        </section>
      ))}
    </div>
  );
}
