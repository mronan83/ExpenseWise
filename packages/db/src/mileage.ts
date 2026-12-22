import {
  applyMileageInput,
  initialExpenseStatus,
  IRS_BUSINESS_RATES,
  IRS_BUSINESS_SOURCE,
  isExpenseEditable,
  mileageRate,
  newerIrsRate,
  newId,
  plainMiles,
  reimburse,
  type DistanceUnit,
  type ExpenseStatus,
  type IsoDate,
  type MileageChange,
  type MileageInput,
  type MileageProblem,
  type MileageRate,
  type MileageRates,
  type MileageRateTable,
  type MileageReimbursement,
  type MileageValues,
} from '@expensewise/domain';
import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { appendAuditEvent, lockOrgWrites } from './audit.ts';
import type { Database, Transaction } from './client.ts';
import { mileagePolicy } from './mileage-rates.ts';
import { reopenChangedReports, reportsOfExpenses } from './report-touch.ts';
import { expenses, mileageLogs } from './schema.ts';
import { fileExpenseToTrip } from './trips.ts';

/**
 * A mileage entry (FR-CAP-03): the drive, the rate copied onto it, and the expense that claims
 * it. The expense's amount is miles × that rate; its merchant is the destination and its
 * justification the business purpose, so it lists, files to trips and joins reports as any
 * expense does (ADR-0038).
 */
export interface MileageRecord extends MileageValues {
  readonly expenseId: string;
  readonly memberId: string;
  readonly status: ExpenseStatus;
  readonly method: 'manual' | 'route' | 'gps';
  readonly unit: DistanceUnit;
  /** Copied on when it was logged, and again whenever its date or miles changed (NFR-DAT-04). */
  readonly rate: MileageRate;
  /** What its expense claims, in integer minor units of the rate's currency. */
  readonly amountMinor: number | null;
}

export const mileageColumns = {
  expenseId: mileageLogs.expenseId,
  memberId: expenses.memberId,
  status: expenses.status,
  amountMinor: expenses.amountMinor,
  method: mileageLogs.method,
  date: mileageLogs.travelDate,
  destination: mileageLogs.destination,
  purpose: mileageLogs.purpose,
  miles: mileageLogs.distance,
  unit: mileageLogs.unit,
  rateCurrency: mileageLogs.rateCurrency,
  ratePerUnit: mileageLogs.ratePerUnit,
  rateEffectiveFrom: mileageLogs.rateEffectiveFrom,
  rateSource: mileageLogs.rateSource,
};

/** A member's own mileage entry, with its expense. */
const mine = (tx: Transaction, memberId: string, expenseId: string) =>
  tx
    .select(mileageColumns)
    .from(mileageLogs)
    .innerJoin(
      expenses,
      and(eq(expenses.orgId, mileageLogs.orgId), eq(expenses.id, mileageLogs.expenseId)),
    )
    .where(and(eq(mileageLogs.expenseId, expenseId), eq(expenses.memberId, memberId)));

type MileageRow = Awaited<ReturnType<typeof mine>>[number];

export const recordOf = (row: MileageRow): MileageRecord => ({
  expenseId: row.expenseId,
  memberId: row.memberId,
  status: row.status,
  amountMinor: row.amountMinor,
  method: row.method,
  date: row.date,
  destination: row.destination ?? '',
  purpose: row.purpose,
  miles: plainMiles(row.miles),
  unit: row.unit,
  rate: mileageRate({
    currency: row.rateCurrency,
    perUnit: row.ratePerUnit,
    unit: row.unit,
    effectiveFrom: row.rateEffectiveFrom,
    source: row.rateSource,
  }),
});

/**
 * One of the member's mileage entries, by its expense, or undefined: another member's is not
 * found. Call inside withOrg().
 */
export async function getMileage(
  tx: Transaction,
  memberId: string,
  expenseId: string,
): Promise<MileageRecord | undefined> {
  const [row] = await mine(tx, memberId, expenseId);
  return row && recordOf(row);
}

export const rateColumns = (rate: MileageRate) => ({
  rateCurrency: rate.currency,
  ratePerUnit: rate.perUnit,
  rateEffectiveFrom: rate.effectiveFrom,
  rateSource: rate.source,
});

/** What the audit trail keeps of what a drive pays. */
export const claimPayload = (claim: MileageReimbursement) => ({
  rate: {
    perUnit: claim.rate.perUnit,
    currency: claim.rate.currency,
    unit: claim.rate.unit,
    effectiveFrom: claim.rate.effectiveFrom,
    source: claim.rate.source,
  },
  amountMinor: claim.amount.amountMinor,
  currency: claim.amount.currency,
});

/** A drive whose claim can still change: not submitted, and with an amount. */
const stillPriced = and(
  eq(mileageLogs.rateSource, IRS_BUSINESS_SOURCE),
  inArray(expenses.status, ['needs_review', 'ready']),
  isNotNull(expenses.amountMinor),
);

/**
 * Prices again each drive not yet submitted that was logged at an IRS rate a newer one had
 * already replaced on its date (GAP-65, Q66): miles × the rate then in force, copied on, with
 * an audit event that keeps the rate and amount before. A closed report it is on reopens. A
 * submitted or approved drive is left alone, and so is one at the organization's own rate.
 * Safe to repeat: a drive put right is found no more. Call inside withOrg().
 */
export async function repriceOutdatedDrives(
  tx: Transaction,
  orgId: string,
  now: Date,
  table: MileageRateTable = IRS_BUSINESS_RATES,
): Promise<number> {
  await lockOrgWrites(tx, orgId);
  const rows = await tx
    .select(mileageColumns)
    .from(mileageLogs)
    .innerJoin(
      expenses,
      and(eq(expenses.orgId, mileageLogs.orgId), eq(expenses.id, mileageLogs.expenseId)),
    )
    .where(stillPriced)
    .orderBy(expenses.id)
    .for('update');
  const actor = { type: 'system', id: 'mileage-rates' } as const;
  const repriced: string[] = [];
  for (const row of rows) {
    const drive = recordOf(row);
    const rate = newerIrsRate(drive, table);
    if (!rate) continue;
    const claim = reimburse(drive.miles, drive.unit, rate);
    await tx
      .update(mileageLogs)
      .set(rateColumns(rate))
      .where(eq(mileageLogs.expenseId, drive.expenseId));
    await tx
      .update(expenses)
      .set({
        amountMinor: claim.amount.amountMinor,
        currency: claim.amount.currency,
        updatedAt: now,
      })
      .where(eq(expenses.id, drive.expenseId));
    await appendAuditEvent(tx, orgId, {
      actor,
      entityType: 'expense',
      entityId: drive.expenseId,
      action: 'expense.repriced',
      payload: {
        source: 'mileage',
        reason: 'the IRS rate in force on its date was added after it was logged',
        miles: drive.miles,
        ...claimPayload(claim),
        previousAmountMinor: drive.amountMinor,
        previousPerUnit: drive.rate.perUnit,
      },
    });
    repriced.push(drive.expenseId);
  }
  await reopenChangedReports(
    tx,
    orgId,
    await reportsOfExpenses(tx, repriced),
    actor,
    'a drive on it was priced again at the IRS rate for its date',
    now,
  );
  return repriced.length;
}

/**
 * The organizations with a drive repriceOutdatedDrives() would price again, or
 * correctOutdatedDrives() correct, asked outside any
 * organization: the database answers with ids and nothing else (outdated_drives_due()).
 */
export async function outdatedDrivesDue(
  db: Database,
  table: MileageRateTable = IRS_BUSINESS_RATES,
): Promise<string[]> {
  const from = `{${table.rates.map((r) => r.effectiveFrom).join(',')}}`;
  const { rows } = await db.execute<{ org_id: string }>(
    sql`select outdated_drives_due as org_id
          from outdated_drives_due(${from}::date[], ${table.through}::date)`,
  );
  return rows.map((r) => r.org_id);
}

export type LogMileageResult =
  | { readonly status: 'logged'; readonly expenseId: string }
  | { readonly status: 'invalid'; readonly problem: MileageProblem };

/**
 * Logs a drive for a member (FR-CAP-03): an expense of miles × the rate in force on its date,
 * Ready at once, with the drive and that rate copied onto its mileage log, and its audit event.
 * It files to the member's trip its date falls in, as any expense does. The rate is the
 * organization's (Q28), read in this transaction, unless a test passes `rates` to price it
 * at instead. Call inside withOrg().
 */
export async function logMileage(
  tx: Transaction,
  orgId: string,
  memberId: string,
  input: MileageInput,
  actorUserId: string,
  today: IsoDate,
  rates?: MileageRates,
): Promise<LogMileageResult> {
  const applied = applyMileageInput(null, input, today, rates ?? (await mileagePolicy(tx)));
  if (!applied.ok) return { status: 'invalid', problem: applied.error };
  const { values, claim } = applied.value;
  if (!claim) throw new Error('A new mileage entry was not priced');
  const actor = { type: 'user', id: actorUserId } as const;
  const status = initialExpenseStatus('mileage');
  // Before any expense is locked, so filing it to a trip sees every trip settled (ADR-0023).
  await lockOrgWrites(tx, orgId);
  const id = newId();
  await tx.insert(expenses).values({
    id,
    orgId,
    memberId,
    status,
    source: 'mileage',
    merchant: values.destination,
    transactionDate: values.date,
    amountMinor: claim.amount.amountMinor,
    currency: claim.amount.currency,
    justification: values.purpose,
  });
  await tx.insert(mileageLogs).values({
    orgId,
    expenseId: id,
    method: 'manual',
    travelDate: values.date,
    destination: values.destination,
    purpose: values.purpose,
    distance: values.miles,
    unit: claim.unit,
    ...rateColumns(claim.rate),
  });
  await appendAuditEvent(tx, orgId, {
    actor,
    entityType: 'expense',
    entityId: id,
    action: 'expense.created',
    payload: {
      source: 'mileage',
      status,
      date: values.date,
      miles: values.miles,
      unit: claim.unit,
      ...claimPayload(claim),
    },
  });
  await fileExpenseToTrip(tx, orgId, id, actor);
  return { status: 'logged', expenseId: id };
}

export type EditMileageResult =
  | {
      readonly status: 'edited';
      readonly changes: readonly MileageChange[];
      /** The date or miles changed, so it was priced again at the rate then in force. */
      readonly repriced: boolean;
    }
  /** The values were already those. Nothing changed and nothing was recorded. */
  | { readonly status: 'unchanged' }
  | { readonly status: 'invalid'; readonly problem: MileageProblem }
  /** No such entry of this member's. */
  | { readonly status: 'missing' }
  /** Submitted or later: an approved entry is corrected by a reversal. */
  | { readonly status: 'not_editable'; readonly current: ExpenseStatus }
  /** A route drive: it is changed by its stops, and its miles with a reason (ADR-0039). */
  | { readonly status: 'route' };

/**
 * A member corrects one of their mileage entries before it is submitted, with its audit event.
 * A new date or new miles price it again at the rate in force on its date, copied on afresh;
 * a new destination or purpose leaves the rate and amount alone. A closed report it is on
 * reopens, and a new date files it again by date. The rate is the organization's (Q28), read
 * in this transaction, unless a test passes `rates`. Call inside withOrg().
 */
export async function editMileage(
  tx: Transaction,
  orgId: string,
  memberId: string,
  expenseId: string,
  input: MileageInput,
  actorUserId: string,
  today: IsoDate,
  rates?: MileageRates,
): Promise<EditMileageResult> {
  await lockOrgWrites(tx, orgId);
  const [row] = await mine(tx, memberId, expenseId).for('update');
  if (!row) return { status: 'missing' };
  if (!isExpenseEditable(row.status)) return { status: 'not_editable', current: row.status };
  if (row.method === 'route') return { status: 'route' };
  const current = recordOf(row);
  const applied = applyMileageInput(current, input, today, rates ?? (await mileagePolicy(tx)));
  if (!applied.ok) return { status: 'invalid', problem: applied.error };
  const { values, changes, claim } = applied.value;
  if (changes.length === 0) return { status: 'unchanged' };

  const actor = { type: 'user', id: actorUserId } as const;
  const now = new Date();
  await tx
    .update(mileageLogs)
    .set({
      travelDate: values.date,
      destination: values.destination,
      purpose: values.purpose,
      distance: values.miles,
      ...(claim ? rateColumns(claim.rate) : {}),
    })
    .where(eq(mileageLogs.expenseId, expenseId));
  await tx
    .update(expenses)
    .set({
      status: 'ready',
      merchant: values.destination,
      transactionDate: values.date,
      justification: values.purpose,
      ...(claim ? { amountMinor: claim.amount.amountMinor, currency: claim.amount.currency } : {}),
      editedAt: now,
      updatedAt: now,
    })
    .where(eq(expenses.id, expenseId));
  await appendAuditEvent(tx, orgId, {
    actor,
    entityType: 'expense',
    entityId: expenseId,
    action: 'expense.edited',
    payload: {
      source: 'mileage',
      changes,
      ...(claim ? { ...claimPayload(claim), previousAmountMinor: current.amountMinor } : {}),
    },
  });
  await reopenChangedReports(
    tx,
    orgId,
    await reportsOfExpenses(tx, [expenseId]),
    actor,
    'an expense on it was edited',
  );
  if (changes.some((c) => c.field === 'date')) {
    await fileExpenseToTrip(tx, orgId, expenseId, actor);
  }
  return { status: 'edited', changes, repriced: claim !== null };
}
