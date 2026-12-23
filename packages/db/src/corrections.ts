import {
  IRS_BUSINESS_RATES,
  IRS_BUSINESS_SOURCE,
  isExpenseLocked,
  isTripMovable,
  JUSTIFICATION_MAX,
  newerIrsRate,
  newId,
  reimburse,
  type ExpenseStatus,
  type MileageRateTable,
} from '@expensewise/domain';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { appendAuditEvent, lockOrgWrites, type AuditEntry } from './audit.ts';
import type { Transaction } from './client.ts';
import { claimPayload, mileageColumns, rateColumns, recordOf } from './mileage.ts';
import { reopenChangedReports } from './report-touch.ts';
import { openReportOf } from './reports.ts';
import { expenses, mileageLogs, mileageRoutes, mileageRouteStops } from './schema.ts';

/*
 * Corrections (FR-EXP-03, ADR-0056): an approved expense never changes. Correcting one adds two
 * to its member's open report: a reversal, which cancels it to the cent, and a new version for
 * its member to correct and submit. The report claims the difference. Built for drives; the
 * database holds every writer to it (check_correction(), lock_approved_expenses()).
 */

/** An expense as a correction shows it. */
export interface CorrectionLink {
  readonly id: string;
  readonly merchant: string | null;
  readonly transactionDate: string | null;
  readonly currency: string | null;
  readonly amountMinor: number | null;
  readonly status: ExpenseStatus;
}

/** How an expense is part of a correction (FR-EXP-03); all null for one that isn't. */
export interface CorrectionLinks {
  /** For a reversal: the approved expense it cancels. */
  readonly reverses: CorrectionLink | null;
  /** For a new version: the approved expense it replaces. */
  readonly replaces: CorrectionLink | null;
  /** For an approved expense that was corrected: its reversal, and its new version. */
  readonly reversal: CorrectionLink | null;
  readonly replacement: CorrectionLink | null;
}

const linkColumns = {
  id: expenses.id,
  merchant: expenses.merchant,
  transactionDate: expenses.transactionDate,
  currency: expenses.currency,
  amountMinor: expenses.amountMinor,
  status: expenses.status,
};

/** An expense's part in a correction. Call inside withOrg(). */
export async function correctionLinksOf(
  tx: Transaction,
  expenseId: string,
): Promise<CorrectionLinks> {
  const [own] = await tx
    .select({ reversalOfId: expenses.reversalOfId, replacesId: expenses.replacesId })
    .from(expenses)
    .where(eq(expenses.id, expenseId));
  const one = async (where: ReturnType<typeof eq>) =>
    (await tx.select(linkColumns).from(expenses).where(where))[0] ?? null;
  return {
    reverses: own?.reversalOfId ? await one(eq(expenses.id, own.reversalOfId)) : null,
    replaces: own?.replacesId ? await one(eq(expenses.id, own.replacesId)) : null,
    reversal: await one(eq(expenses.reversalOfId, expenseId)),
    replacement: await one(eq(expenses.replacesId, expenseId)),
  };
}

export type CorrectDriveResult =
  | {
      readonly status: 'corrected';
      /** The new version, Ready on the open report for its member to change and submit. */
      readonly expenseId: string;
      readonly reversalId: string;
      readonly reportId: string;
    }
  /** No such drive of this member's, or a reversal, which is never corrected itself. */
  | { readonly status: 'missing' }
  /** Not approved yet: it is changed as it is, or once its report comes back. */
  | { readonly status: 'not_approved'; readonly current: ExpenseStatus }
  /** Corrected already: its new version is what to change, or to correct in turn. */
  | { readonly status: 'already'; readonly expenseId: string };

/**
 * Corrects an approved drive (FR-EXP-03): its reversal and its new version, both on the
 * member's open report, with an audit event on each of the three. The new version is the drive
 * as approved, at the rate copied onto it, unless a newer IRS rate was in force on its date
 * (GAP-65), which it then takes. Its member changes the rest as any drive not yet submitted.
 * `memberId` is whose drive it must be; null, as the schedule asks, for anyone's. Call inside
 * withOrg().
 */
export async function correctDrive(
  tx: Transaction,
  orgId: string,
  memberId: string | null,
  expenseId: string,
  actor: AuditEntry['actor'],
  now: Date,
  table: MileageRateTable = IRS_BUSINESS_RATES,
): Promise<CorrectDriveResult> {
  await lockOrgWrites(tx, orgId);
  const [was] = await tx.select().from(expenses).where(eq(expenses.id, expenseId)).for('update');
  if (!was || (memberId !== null && was.memberId !== memberId)) return { status: 'missing' };
  const [log] = await tx.select().from(mileageLogs).where(eq(mileageLogs.expenseId, expenseId));
  if (!log || was.reversalOfId) return { status: 'missing' };
  if (!isExpenseLocked(was.status)) return { status: 'not_approved', current: was.status };
  const [next] = await tx
    .select({ id: expenses.id })
    .from(expenses)
    .where(eq(expenses.replacesId, expenseId));
  if (next) return { status: 'already', expenseId: next.id };
  const [row] = await tx
    .select(mileageColumns)
    .from(mileageLogs)
    .innerJoin(
      expenses,
      and(eq(expenses.orgId, mileageLogs.orgId), eq(expenses.id, mileageLogs.expenseId)),
    )
    .where(eq(mileageLogs.expenseId, expenseId));
  if (!row || was.amountMinor === null || was.currency === null) {
    throw new Error('An approved drive has no amount');
  }
  const drive = recordOf(row);
  const newer = newerIrsRate(drive, table);
  const claim = reimburse(drive.miles, drive.unit, newer ?? drive.rate);

  const report = await openReportOf(
    tx,
    orgId,
    was.memberId,
    now,
    actor,
    'an approved drive was corrected',
  );
  const shared = {
    orgId,
    memberId: was.memberId,
    reportId: report.id,
    // It is claimed beside its reversal, so filing by date never moves it to a trip.
    tripPinned: true,
    status: 'ready',
    source: was.source,
    transactionDate: was.transactionDate,
    categoryId: was.categoryId,
    typeId: was.typeId,
    classifiedAt: was.classifiedAt,
  } as const;
  const reversalId = newId();
  const newVersionId = newId();
  await tx.insert(expenses).values({
    ...shared,
    id: reversalId,
    reversalOfId: was.id,
    merchant: `Reversal: ${was.merchant ?? 'drive'}`,
    amountMinor: -was.amountMinor,
    currency: was.currency,
    justification: `Cancels this drive as it was approved: ${log.purpose}`.slice(
      0,
      JUSTIFICATION_MAX,
    ),
  });
  await tx.insert(expenses).values({
    ...shared,
    id: newVersionId,
    version: was.version + 1,
    replacesId: was.id,
    merchant: was.merchant,
    amountMinor: claim.amount.amountMinor,
    currency: claim.amount.currency,
    justification: log.purpose,
    notes: was.notes,
  });
  await tx.insert(mileageLogs).values({
    orgId,
    expenseId: newVersionId,
    method: log.method,
    travelDate: log.travelDate,
    purpose: log.purpose,
    origin: log.origin,
    destination: log.destination,
    waypoints: log.waypoints,
    distance: log.distance,
    unit: log.unit,
    ...rateColumns(claim.rate),
  });
  await copyRoute(tx, expenseId, newVersionId);

  const files = { reportId: report.id, reversalId, newVersionId };
  await appendAuditEvent(tx, orgId, {
    actor,
    entityType: 'expense',
    entityId: was.id,
    action: 'expense.corrected',
    payload: {
      ...files,
      reason: newer
        ? 'the IRS rate in force on its date was added after it was logged'
        : 'a person corrected it',
    },
  });
  await appendAuditEvent(tx, orgId, {
    actor,
    entityType: 'expense',
    entityId: reversalId,
    action: 'expense.created',
    payload: {
      source: 'reversal',
      reversalOfId: was.id,
      amountMinor: -was.amountMinor,
      currency: was.currency,
      reportId: report.id,
    },
  });
  await appendAuditEvent(tx, orgId, {
    actor,
    entityType: 'expense',
    entityId: newVersionId,
    action: 'expense.created',
    payload: {
      source: 'mileage',
      replacesId: was.id,
      version: was.version + 1,
      date: drive.date,
      miles: drive.miles,
      unit: drive.unit,
      ...claimPayload(claim),
      previousAmountMinor: was.amountMinor,
      reportId: report.id,
    },
  });
  // It is open, so nothing reopens; an amount in another currency is asked to be converted.
  await reopenChangedReports(tx, orgId, [report.id], actor, 'a drive on it was corrected', now);
  return { status: 'corrected', expenseId: newVersionId, reversalId, reportId: report.id };
}

/** A route drive's route and stops, with how it was measured, copied to its new version. */
async function copyRoute(tx: Transaction, from: string, to: string) {
  const [route] = await tx.select().from(mileageRoutes).where(eq(mileageRoutes.expenseId, from));
  if (!route) return;
  const stops = await tx
    .select()
    .from(mileageRouteStops)
    .where(eq(mileageRouteStops.expenseId, from))
    .orderBy(asc(mileageRouteStops.position));
  await tx.insert(mileageRoutes).values({ ...route, id: newId(), expenseId: to });
  if (stops.length > 0) {
    await tx
      .insert(mileageRouteStops)
      .values(stops.map((stop) => ({ ...stop, id: newId(), expenseId: to })));
  }
}

/**
 * Corrects each approved drive logged at an IRS rate a newer one had already replaced on its
 * date (GAP-65, Q66, option C). One still submitted waits for its decision: approved, it is
 * corrected here; returned, it is priced again as it is. Safe to repeat: a drive is corrected
 * once. Call inside withOrg().
 */
export async function correctOutdatedDrives(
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
    .where(
      and(
        eq(mileageLogs.rateSource, IRS_BUSINESS_SOURCE),
        inArray(expenses.status, ['approved', 'settled']),
        sql`not exists (select 1 from expenses r where r.org_id = ${expenses.orgId} and r.reversal_of_id = ${expenses.id})`,
      ),
    )
    .orderBy(mileageLogs.travelDate, expenses.id);
  const actor = { type: 'system', id: 'mileage-rates' } as const;
  let corrected = 0;
  for (const row of rows) {
    if (!newerIrsRate(recordOf(row), table)) continue;
    const result = await correctDrive(tx, orgId, null, row.expenseId, actor, now, table);
    if (result.status === 'corrected') corrected++;
  }
  return corrected;
}

/**
 * Brings a new version's reversal along after it moved to another report, so the two are always
 * claimed together. Call inside withOrg(), after lockOrgWrites().
 */
export async function followCorrections(
  tx: Transaction,
  orgId: string,
  movedIds: readonly string[],
  to: string,
  actor: AuditEntry['actor'],
): Promise<void> {
  if (movedIds.length === 0) return;
  const reversals = await tx
    .select({ id: expenses.id, status: expenses.status, reportId: expenses.reportId })
    .from(expenses)
    .where(
      sql`${expenses.reversalOfId} in (select n.replaces_id from expenses n where n.org_id = ${expenses.orgId} and ${inArray(sql`n.id`, [...movedIds])})`,
    )
    .orderBy(asc(expenses.id))
    .for('update');
  for (const reversal of reversals) {
    if (reversal.reportId === to || !isTripMovable(reversal.status)) continue;
    await tx
      .update(expenses)
      .set({ reportId: to, updatedAt: new Date() })
      .where(eq(expenses.id, reversal.id));
    await appendAuditEvent(tx, orgId, {
      actor,
      entityType: 'report',
      entityId: to,
      action: 'report.item_moved',
      payload: { expenseId: reversal.id, from: reversal.reportId, to, reason: 'its new version' },
    });
  }
}
