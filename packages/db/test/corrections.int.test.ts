import { IRS_BUSINESS_RATES, type MileageRateTable } from '@expensewise/domain';
import { and, asc, eq } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { decideReport, setClaimReason, submitReport, type ReceiptJudge } from '../src/approval.ts';
import { classifyExpense, seedStarterCatalog } from '../src/categories.ts';
import { withMember, withOrg } from '../src/client.ts';
import { correctDrive, correctionLinksOf } from '../src/corrections.ts';
import { getExpense, listUncodedExpenses, listUnpairedRefunds } from '../src/expenses.ts';
import { homeSnapshot } from '../src/home.ts';
import { editMileage, getMileage, logMileage, outdatedDrivesDue } from '../src/mileage.ts';
import { getRouteDrive, logRouteMileage, recordRouteMeasurement } from '../src/mileage-routes.ts';
import { pairRefund } from '../src/refunds.ts';
import {
  closeReport,
  getReport,
  joinDueItems,
  justifyExpense,
  moveToReport,
  runReportSchedule,
} from '../src/reports.ts';
import { auditEvents, categories, expenses, expenseTypes } from '../src/schema.ts';
import { setExpenseTrip } from '../src/trips.ts';
import { connectAs, expectDbError, seedOrg } from './helpers.ts';

const app = connectAs('app');
afterAll(async () => {
  await app.pool.end();
});

const TODAY = '2026-10-04';
const NOW = new Date('2026-12-22T18:07:00Z');
const noReceipts: ReceiptJudge = (_tx, list) =>
  Promise.resolve(new Map(list.map((e) => [e.id, { state: 'no_receipt' as const }])));
/** The IRS table as it stood before 2026's July rate was in it. */
const before: MileageRateTable = {
  ...IRS_BUSINESS_RATES,
  rates: IRS_BUSINESS_RATES.rates.filter((r) => r.effectiveFrom !== '2026-07-01'),
};
const toAcme = {
  date: '2026-09-22',
  destination: 'Acme HQ',
  purpose: 'Client visit',
  miles: '100',
};

async function workspace(name: string) {
  const org = await seedOrg(app.db, name);
  const me = { memberId: org.memberId, userId: org.userId };
  const inOrg = <T>(work: Parameters<typeof withOrg<T>>[2]) => withOrg(app.db, org.orgId, work);
  const log = async (input: Partial<typeof toAcme> = {}, rates?: MileageRateTable) => {
    const logged = await inOrg((tx) =>
      logMileage(
        tx,
        org.orgId,
        org.memberId,
        { ...toAcme, ...input },
        org.userId,
        TODAY,
        rates ?? before,
      ),
    );
    if (logged.status !== 'logged') throw new Error(`expected a drive, got ${logged.status}`);
    return logged.expenseId;
  };
  /** Puts what is due on a report, closes it and submits it. */
  const submit = async (expenseId: string) => {
    await inOrg((tx) => joinDueItems(tx, org.orgId, NOW));
    const reportId = (await inOrg((tx) => getExpense(tx, expenseId)))!.reportId!;
    await inOrg((tx) => closeReport(tx, org.orgId, reportId, org.userId));
    const sent = await inOrg((tx) => submitReport(tx, org.orgId, reportId, me, noReceipts, NOW));
    if (sent.status !== 'submitted') throw new Error(`expected it submitted, got ${sent.status}`);
    return reportId;
  };
  const decide = (reportId: string, decision: Parameters<typeof decideReport>[4]) =>
    inOrg((tx) =>
      decideReport(
        tx,
        org.orgId,
        reportId,
        { memberId: org.memberId, userId: org.userId, role: 'owner', secondFactor: true },
        decision,
        noReceipts,
        NOW,
      ),
    );
  const approve = async (expenseId: string) => {
    const reportId = await submit(expenseId);
    expect(await decide(reportId, { kind: 'approve' })).toMatchObject({ status: 'approved' });
    return reportId;
  };
  // As the member, as the API does it, so row-level security holds it to their own.
  const correct = (expenseId: string, memberId = org.memberId) =>
    withMember(app.db, { orgId: org.orgId, memberId: org.memberId, role: 'owner' }, (tx) =>
      correctDrive(tx, org.orgId, memberId, expenseId, { type: 'user', id: org.userId }, NOW),
    );
  const corrected = async (expenseId: string) => {
    const result = await correct(expenseId);
    if (result.status !== 'corrected') throw new Error(`expected it, got ${result.status}`);
    return result;
  };
  const expense = (id: string) => inOrg((tx) => getExpense(tx, id));
  const row = async (id: string) =>
    (await inOrg((tx) => tx.select().from(expenses).where(eq(expenses.id, id))))[0]!;
  const actions = async (id: string) =>
    (
      await inOrg((tx) =>
        tx
          .select({ action: auditEvents.action })
          .from(auditEvents)
          .where(and(eq(auditEvents.entityId, id), eq(auditEvents.entityType, 'expense')))
          .orderBy(asc(auditEvents.sequence)),
      )
    ).map((e) => e.action);
  const schedule = () => runReportSchedule(app.db, org.orgId, NOW);
  return {
    org,
    inOrg,
    log,
    submit,
    decide,
    approve,
    correct,
    corrected,
    expense,
    row,
    actions,
    schedule,
  };
}

describe('correcting an approved drive (FR-EXP-03, ADR-0056)', () => {
  it('leaves what was approved as it was, and adds its reversal and a new version to the open report', async () => {
    const w = await workspace('correct-drive');
    const id = await w.log();
    const claimed = await w.approve(id);
    const was = await w.row(id);

    const { expenseId, reversalId, reportId } = await w.corrected(id);
    expect(await w.row(id)).toEqual(was);
    expect(reportId).not.toBe(claimed);
    // 100 mi × $0.725 cancelled, and 100 mi × $0.76 claimed.
    expect(await w.row(reversalId)).toMatchObject({
      status: 'ready',
      amountMinor: -7250,
      reversalOfId: id,
      reportId,
      transactionDate: '2026-09-22',
      merchant: 'Reversal: Acme HQ',
    });
    expect(await w.row(expenseId)).toMatchObject({
      status: 'ready',
      amountMinor: 7600,
      replacesId: id,
      version: 2,
      reportId,
      merchant: 'Acme HQ',
      justification: 'Client visit',
    });
    const report = (await w.inOrg((tx) => getReport(tx, reportId)))!;
    expect(report.locals.reduce((n, e) => n + e.amountMinor!, 0)).toBe(350);

    expect((await w.actions(id)).at(-1)).toBe('expense.corrected');
    expect(await w.actions(reversalId)).toEqual(['expense.created']);
    expect(await w.actions(expenseId)).toEqual(['expense.created']);
    expect(await w.inOrg((tx) => correctionLinksOf(tx, id))).toMatchObject({
      reverses: null,
      replaces: null,
      reversal: { id: reversalId },
      replacement: { id: expenseId },
    });
    expect(await w.inOrg((tx) => correctionLinksOf(tx, reversalId))).toMatchObject({
      reverses: { id },
      reversal: null,
    });
    expect(await w.correct(id)).toEqual({ status: 'already', expenseId });
  });

  it('lets the member change the new version, claims the two together, and corrects it in turn', async () => {
    const w = await workspace('correct-drive-again');
    const id = await w.log();
    await w.approve(id);
    const first = await w.corrected(id);
    const edited = await w.inOrg((tx) =>
      editMileage(
        tx,
        w.org.orgId,
        w.org.memberId,
        first.expenseId,
        { miles: '80' },
        w.org.userId,
        TODAY,
      ),
    );
    expect(edited).toMatchObject({ status: 'edited' });
    // 80 mi × $0.76
    expect((await w.expense(first.expenseId))?.amountMinor).toBe(6080);

    expect(await w.approve(first.expenseId)).toBe(first.reportId);
    expect((await w.row(first.reversalId)).status).toBe('approved');
    expect((await w.row(first.expenseId)).status).toBe('approved');

    const second = await w.corrected(first.expenseId);
    expect(await w.row(second.expenseId)).toMatchObject({ version: 3, amountMinor: 6080 });
    expect(await w.row(second.reversalId)).toMatchObject({ amountMinor: -6080 });
  });

  it('corrects only a member’s own approved drive, never a reversal', async () => {
    const w = await workspace('correct-drive-not');
    const id = await w.log();
    expect(await w.correct(id)).toEqual({ status: 'not_approved', current: 'ready' });
    const reportId = await w.submit(id);
    expect(await w.correct(id)).toEqual({ status: 'not_approved', current: 'submitted' });
    await w.decide(reportId, { kind: 'approve' });
    const other = await workspace('correct-drive-other');
    expect(await w.correct(id, other.org.memberId)).toEqual({ status: 'missing' });
    expect(await other.correct(id)).toEqual({ status: 'missing' });
    const { reversalId } = await w.corrected(id);
    expect(await w.correct(reversalId)).toEqual({ status: 'missing' });
  });

  it('copies a route drive’s stops and how it was measured to its new version', async () => {
    const w = await workspace('correct-route');
    const logged = await w.inOrg((tx) =>
      logRouteMileage(
        tx,
        w.org.orgId,
        w.org.memberId,
        { date: '2026-09-22', purpose: 'Client visit', stops: ['12 Elm St', 'Acme HQ'] },
        w.org.userId,
        TODAY,
      ),
    );
    if (logged.status !== 'logged') throw new Error(logged.status);
    const place = (label: string) => ({ label, longitude: '-95.934502', latitude: '41.256537' });
    await w.inOrg((tx) =>
      recordRouteMeasurement(
        tx,
        w.org.orgId,
        logged.expenseId,
        logged.event.outboxId,
        {
          kind: 'measured',
          provider: 'openrouteservice',
          profile: 'driving-car',
          places: [place('12 Elm Street'), place('Acme')],
          legs: [61_800],
          measuredAt: NOW,
        },
        NOW,
      ),
    );
    await w.approve(logged.expenseId);
    const drive = (id: string) => w.inOrg((tx) => getRouteDrive(tx, w.org.memberId, id));
    const was = (await drive(logged.expenseId))!;
    const { expenseId } = await w.corrected(logged.expenseId);
    const now = (await drive(expenseId))!;
    expect(now.route).toEqual(was.route);
    expect(now.mileage).toMatchObject({ miles: was.mileage.miles, method: 'route' });
  });
});

describe('a reversal stays with its new version, as it was made', () => {
  it('goes with the new version to another report, and never on its own or on a trip', async () => {
    const w = await workspace('correct-move');
    const id = await w.log();
    await w.approve(id);
    const { expenseId, reversalId } = await w.corrected(id);
    const move = (item: string) =>
      w.inOrg((tx) =>
        moveToReport(tx, w.org.orgId, { expenseId: item }, { newReport: true }, w.org.userId, NOW),
      );
    expect(await move(reversalId)).toEqual({ status: 'reversal' });
    const moved = await move(expenseId);
    if (moved.status !== 'moved') throw new Error(moved.status);
    expect((await w.row(expenseId)).reportId).toBe(moved.reportId);
    expect((await w.row(reversalId)).reportId).toBe(moved.reportId);
    for (const one of [expenseId, reversalId]) {
      expect(
        await w.inOrg((tx) => setExpenseTrip(tx, w.org.orgId, one, { tripId: null }, w.org.userId)),
      ).toEqual({ status: 'correction' });
    }
  });

  it('can’t be changed, coded, justified or paired, and asks for nothing in Needs you', async () => {
    const w = await workspace('correct-locked');
    await w.inOrg((tx) => seedStarterCatalog(tx, w.org.orgId));
    const id = await w.log();
    await w.approve(id);
    const { expenseId, reversalId } = await w.corrected(id);
    const [travel] = await w.inOrg((tx) =>
      tx.select().from(categories).where(eq(categories.starterKey, 'travel')),
    );
    const [mileage] = await w.inOrg((tx) =>
      tx.select().from(expenseTypes).where(eq(expenseTypes.starterKey, 'mileage')),
    );
    const refused = { status: 'not_editable' };
    const { orgId, userId, memberId } = w.org;
    expect(
      await w.inOrg((tx) => justifyExpense(tx, orgId, reversalId, 'Another reason', userId)),
    ).toEqual(refused);
    expect(
      await w.inOrg((tx) => setClaimReason(tx, orgId, reversalId, 'Another reason', userId)),
    ).toEqual(refused);
    const code = (one: string) =>
      w.inOrg((tx) =>
        classifyExpense(tx, orgId, one, { categoryId: travel!.id, typeId: mileage!.id }, userId),
      );
    expect(await code(reversalId)).toMatchObject(refused);
    expect(await code(expenseId)).toEqual({ status: 'classified' });
    expect(
      await w.inOrg((tx) =>
        editMileage(tx, orgId, memberId, reversalId, { miles: '1' }, userId, TODAY),
      ),
    ).toEqual({ status: 'missing' });
    expect(await w.inOrg((tx) => pairRefund(tx, orgId, reversalId, expenseId, userId))).toEqual({
      status: 'missing',
    });
    expect(await w.inOrg((tx) => listUnpairedRefunds(tx, memberId, 10))).toEqual([]);
    expect(await w.inOrg((tx) => listUncodedExpenses(tx, memberId, 10))).toEqual([]);
  });

  it('is held by the database: to the cent, once, of an approved expense, and unchanged', async () => {
    const w = await workspace('correct-database');
    const id = await w.log();
    const { orgId, memberId } = w.org;
    const reversal = (amountMinor: number, of = id) =>
      w.inOrg((tx) =>
        tx.insert(expenses).values({
          orgId,
          memberId,
          status: 'ready',
          source: 'mileage',
          transactionDate: '2026-09-22',
          currency: 'USD',
          amountMinor,
          reversalOfId: of,
        }),
      );
    await expectDbError(reversal(-7250), /only an approved expense is corrected/);
    await w.approve(id);
    await expectDbError(reversal(-7249), /to the cent/);
    const { reversalId, expenseId } = await w.corrected(id);
    await expectDbError(reversal(-7250), /expenses_reversal_of_key/);
    const set = (one: string, values: Partial<typeof expenses.$inferInsert>) =>
      w.inOrg((tx) => tx.update(expenses).set(values).where(eq(expenses.id, one)));
    await expectDbError(set(reversalId, { amountMinor: -1 }), /is a reversal/);
    await expectDbError(set(expenseId, { replacesId: null, version: 1 }), /set when it is made/);
    await expectDbError(set(expenseId, { version: 7 }), /set when it is made/);
  });
});

describe('approved drives at an outdated IRS rate (GAP-65, Q66)', () => {
  it('corrects each once it is approved, on the hour, once', async () => {
    const w = await workspace('correct-outdated');
    const id = await w.log();
    const june = await w.log({ date: '2026-06-30' });
    const reportId = await w.submit(id);
    // Waiting for its decision: nothing to do yet.
    expect(await outdatedDrivesDue(app.db)).not.toContain(w.org.orgId);
    expect(await w.schedule()).toMatchObject({ repriced: 0, corrected: 0 });
    await w.decide(reportId, { kind: 'approve' });
    expect(await outdatedDrivesDue(app.db)).toContain(w.org.orgId);

    expect(await w.schedule()).toMatchObject({ repriced: 0, corrected: 1 });
    const links = await w.inOrg((tx) => correctionLinksOf(tx, id));
    expect(links.reversal?.amountMinor).toBe(-7250);
    expect(links.replacement?.amountMinor).toBe(7600);
    const mileage = await w.inOrg((tx) => getMileage(tx, w.org.memberId, links.replacement!.id));
    expect(mileage?.rate).toMatchObject({ perUnit: '0.7600', effectiveFrom: '2026-07-01' });
    expect((await w.inOrg((tx) => correctionLinksOf(tx, june))).replacement).toBeNull();

    expect(await outdatedDrivesDue(app.db)).not.toContain(w.org.orgId);
    expect(await w.schedule()).toMatchObject({ repriced: 0, corrected: 0 });
  });

  it('counts a corrected drive’s miles once on Home, and its money as the difference', async () => {
    const w = await workspace('correct-home');
    const id = await w.log();
    await w.approve(id);
    await w.schedule();
    const home = await w.inOrg((tx) => homeSnapshot(tx, w.org.memberId, '2026-09-30'));
    expect(home.monthDrives).toEqual(['100.00']);
    const total = home.monthExpenses.reduce((n, r) => n + (r.amountMinor ?? 0), 0);
    expect(total).toBe(7600);
  });
});
