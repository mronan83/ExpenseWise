import type { ExpenseRecord, Membership, RefundLink } from '@expensewise/db';
import {
  REFUND_PROBLEMS,
  amountMatches,
  applyExpenseEdit,
  type DetailField,
  type TravelEdit,
} from '@expensewise/domain';
import { timeZoneFor } from '@expensewise/extraction/place';
import type { OpenAPIHono } from '@hono/zod-openapi';
import { requireIdentity, type AuthVariables, type TokenVerifier } from './auth.ts';
import type { CategoryStore } from './categories.ts';
import { categorize, detailWithCategory } from './category-views.ts';
import { receiptCheckOf } from './approval.ts';
import { checkView } from './approval-views.ts';
import { paidByView, readPaidBy, showCompanyPaid, type CompanyPaidStore } from './company-paid.ts';
import { expenseSummaries, proofOf } from './expense-views.ts';
import { amountView } from './receipt-views.ts';
import type { RefundStore } from './refunds.ts';
import type { CorrectionStore } from './corrections.ts';
import type { ExpenseStore } from './expenses.ts';
import { featureGate, type FeatureGate } from './features.ts';
import type { ItemizedStore } from './itemized.ts';
import { itemizedSections } from './itemized-routes.ts';
import { cardChargeSection } from './card-statement-views.ts';
import type { CardStore } from './card-statements.ts';
import { ProblemError } from './problem.ts';
import { setPaidByRoute } from './routes/company-paid.ts';
import { withTravel } from './travel-views.ts';
import {
  editExpenseRoute,
  getExpenseRoute,
  listExpensesRoute,
  listRefundCandidatesRoute,
  setExpenseTripRoute,
  setRefundOfRoute,
} from './routes/expenses.ts';
import type { WorkspaceStore } from './workspace.ts';

export interface ExpenseRouteOptions {
  readonly verifyToken?: TokenVerifier;
  readonly workspace?: WorkspaceStore;
  readonly expenses?: ExpenseStore;
  /** Categories and types; while they are switched on, each expense shows its own. */
  readonly categories?: CategoryStore;
  /** Lines and splits; while they are switched on, each expense shows its own. */
  readonly itemized?: ItemizedStore;
  /** Who paid each expense; while Paid by the company is on, each shows it (FR-EXP-17). */
  readonly companyPaid?: CompanyPaidStore;
  /** Card transactions; while card statements are on, an expense shows the charge that paid it. */
  readonly cards?: CardStore;
  /** Refunds: what each is paired with, and the refunds paired with a purchase (FR-EXP-21). */
  readonly refunds?: RefundStore;
  /** Corrections: what an expense cancels or replaces, or what corrected it (FR-EXP-03). */
  readonly corrections?: CorrectionStore;
  /** Which features are on. Built from `workspace` when not given. */
  readonly features?: FeatureGate;
}

const LIST_LIMIT = 100;

/** A refund's purchase, or one of a purchase's refunds, as an expense's page shows it. */
const refundLink = (link: RefundLink) => ({
  id: link.id,
  merchant: link.merchant,
  date: link.transactionDate,
  amount: amountView(link.amountMinor, link.currency),
  status: link.status,
});

export function registerExpenseRoutes(
  app: OpenAPIHono<{ Variables: AuthVariables }>,
  options: ExpenseRouteOptions,
) {
  const features = options.features ?? featureGate({ workspace: options.workspace });
  /** The category store while categories are on for the organization (FR-EXP-11). */
  const categoriesOn = async (orgId: string) =>
    options.categories && (await features.isOn(orgId, 'expenses.categories'))
      ? options.categories
      : undefined;
  const auth = requireIdentity(options.verifyToken);
  const paths = new Set(
    [
      listExpensesRoute,
      getExpenseRoute,
      editExpenseRoute,
      setExpenseTripRoute,
      setPaidByRoute,
      listRefundCandidatesRoute,
      setRefundOfRoute,
    ].map((r) => r.getRoutingPath()),
  );
  for (const path of paths) app.use(path, auth);

  const stores = () => {
    if (!options.workspace || !options.expenses) {
      throw new ProblemError(
        503,
        'database-not-configured',
        'The database is not configured on this server',
        {
          code: 'database_not_configured',
        },
      );
    }
    return { workspace: options.workspace, expenses: options.expenses };
  };
  const member = async (userId: string): Promise<Membership> => {
    const membership = await stores().workspace.findMembership(userId);
    if (!membership) {
      throw new ProblemError(
        403,
        'no-organization',
        'You are not a member of an organization yet',
        {
          code: 'no_organization',
          detail: 'Call POST /v1/me/organization after signing in.',
        },
      );
    }
    return membership;
  };
  const notFound = () =>
    new ProblemError(404, 'not-found', 'No such expense', { code: 'not_found' });

  app.openapi(listExpensesRoute, async (c) => {
    const who = await member(c.var.identity.userId);
    const { amount, onTrip, ...search } = c.req.valid('query');
    // The schema admits only plain decimals, which always read in some currency.
    const amounts = amount === undefined ? undefined : (amountMatches(amount) ?? []);
    // A person's Expenses are their own, whatever else their role lets them open (ADR-0035).
    const found = await stores().expenses.list(who.orgId, LIST_LIMIT, {
      ...search,
      amounts,
      onTrip: onTrip === undefined ? undefined : onTrip === 'yes',
      memberId: who.memberId,
    });
    const paid = await showCompanyPaid(features, who.orgId, readPaidBy(found.expenses));
    // Who paid each, while Paid by the company is on (FR-EXP-17).
    const summaries = expenseSummaries(found).map((summary, i) =>
      paid && found.expenses[i] ? { ...summary, ...paidByView(found.expenses[i]) } : summary,
    );
    const categories = await categoriesOn(who.orgId);
    if (!categories) return c.json({ expenses: summaries }, 200);
    const shown = await categorize(
      categories,
      who.orgId,
      found.expenses.map((expense) => {
        const receipt = found.receipts.find((r) => r.id === expense.receiptId);
        return { expense, proof: receipt ? { ...found, receipt } : null };
      }),
    );
    return c.json({ expenses: summaries.map((s) => ({ ...s, category: shown.get(s.id) })) }, 200);
  });

  const sections = itemizedSections(options.itemized, features);
  /** A refund's purchase, or a purchase's refunds (FR-EXP-21); nothing for any other expense. */
  const refundSection = async (orgId: string, expense: ExpenseRecord) => {
    // A reversal is below zero too, and refunds nothing (FR-EXP-03).
    if (!options.refunds || expense.reversalOfId) return {};
    const links = await options.refunds.links(orgId, expense.id);
    const refund = expense.amountMinor !== null && expense.amountMinor < 0;
    if (!refund && links.refunds.length === 0) return {};
    return {
      refund: { of: links.of && refundLink(links.of), refunds: links.refunds.map(refundLink) },
    };
  };
  /** What an expense corrects, or what corrected it (FR-EXP-03); nothing for any other. */
  const correctionSection = async (orgId: string, expenseId: string) => {
    if (!options.corrections) return {};
    const links = await options.corrections.links(orgId, expenseId);
    if (!Object.values(links).some(Boolean)) return {};
    return {
      correction: {
        reverses: links.reverses && refundLink(links.reverses),
        replaces: links.replaces && refundLink(links.replaces),
        reversal: links.reversal && refundLink(links.reversal),
        replacement: links.replacement && refundLink(links.replacement),
      },
    };
  };
  const refundStore = () => {
    if (!options.refunds) {
      throw new ProblemError(
        503,
        'database-not-configured',
        'The database is not configured on this server',
        { code: 'database_not_configured' },
      );
    }
    return options.refunds;
  };
  const cardCharge = cardChargeSection(options.cards, features);
  /**
   * One expense as its page shows it: its category and type, lines and split included while
   * each is on, its journey and stay while Journeys and stays is (FR-INT-20, FR-INT-21), who
   * paid it while Paid by the company is (FR-EXP-17), and the card charge that paid it while
   * card statements are (FR-INT-24).
   */
  const detail = async (
    orgId: string,
    found: NonNullable<Awaited<ReturnType<ExpenseStore['get']>>>,
  ) => {
    const shown = {
      ...(await detailWithCategory(await categoriesOn(orgId), orgId, found)),
      ...(await sections(orgId, found)),
      // How it holds up against its receipt, while approval is on (FR-EXP-10, FR-GOV-13).
      ...((await features.isOn(orgId, 'reports.approval'))
        ? {
            claim: {
              reason: found.expense.claimReason ?? null,
              check: checkView(receiptCheckOf(found.expense, found.proof)),
            },
          }
        : {}),
      // Who paid it, while Paid by the company is on (FR-EXP-17).
      ...((await showCompanyPaid(features, orgId, readPaidBy([found.expense])))
        ? paidByView(found.expense)
        : {}),
      ...(await cardCharge(orgId, found.expense.id)),
      ...(await refundSection(orgId, found.expense)),
      ...(await correctionSection(orgId, found.expense.id)),
    };
    return (await features.isOn(orgId, 'receipts.journeys')) ? withTravel(shown, found) : shown;
  };

  /**
   * While approval is on, an expense never claims more than its receipt (FR-EXP-10, Q6): an
   * edit to an amount above the receipt's total, in its currency, is refused.
   */
  const refuseOverReceipt = async (
    orgId: string,
    expenseId: string,
    values: { merchant?: string; date?: string; currency?: string; amount?: string },
  ) => {
    if (values.amount === undefined && values.currency === undefined) return;
    if (!(await features.isOn(orgId, 'reports.approval'))) return;
    const found = await stores().expenses.get(orgId, expenseId);
    if (!found?.proof) return;
    const receipt = proofOf(found.proof).values;
    const applied = applyExpenseEdit(found.expense, values);
    if (!applied.ok || receipt.amountMinor === null) return;
    const { amountMinor, currency } = applied.value.values;
    if (
      currency === receipt.currency &&
      amountMinor !== null &&
      amountMinor > receipt.amountMinor
    ) {
      throw new ProblemError(422, 'over-receipt', 'An expense never claims more than its receipt', {
        code: 'over_receipt',
        detail:
          'Claim its receipt’s total or less. Claiming less, say why on the expense (FR-EXP-10).',
        field: 'amount',
      });
    }
  };

  app.openapi(getExpenseRoute, async (c) => {
    const who = await member(c.var.identity.userId);
    const { expenseId } = c.req.valid('param');
    const found = await stores().expenses.get(who.orgId, expenseId);
    if (!found) throw notFound();
    return c.json(await detail(who.orgId, found), 200);
  });

  app.openapi(editExpenseRoute, async (c) => {
    const caller = c.var.identity;
    const who = await member(caller.userId);
    const { expenseId } = c.req.valid('param');
    const { expenses } = stores();
    const {
      time,
      timeZone,
      address,
      city,
      region,
      country,
      journeyFrom,
      journeyTo,
      departsOn,
      checkIn,
      checkOut,
      ...values
    } = c.req.valid('json');
    const sent = (given: Record<string, string | undefined>) =>
      Object.fromEntries(
        Object.entries(given).filter((entry): entry is [string, string] => entry[1] !== undefined),
      );
    const given = { time, timeZone, address, city, region, country };
    const details: Partial<Record<DetailField, string>> = sent(given);
    // A journey or a stay is corrected only while Journeys and stays is on.
    const travel: TravelEdit = sent({ journeyFrom, journeyTo, departsOn, checkIn, checkOut });
    if (Object.keys(travel).length > 0) await features.require(who.orgId, 'receipts.journeys');
    // A new place means a new time zone, worked out again unless the person set one; a blank
    // time zone asks for it to be worked out from the place.
    const fromPlace =
      timeZone === undefined ? (city ?? region ?? country) !== undefined : timeZone.trim() === '';
    if (fromPlace) {
      const found = await expenses.get(who.orgId, expenseId);
      if (!found) throw notFound();
      const place = (now: string | undefined, was: string | null) =>
        now === undefined ? was : now.trim() || null;
      const zone = timeZoneFor({
        city: place(city, found.expense.city),
        region: place(region, found.expense.region),
        country: place(country, found.expense.country)?.toUpperCase() ?? null,
      });
      details.timeZone = zone ?? '';
    }
    await refuseOverReceipt(who.orgId, expenseId, values);
    const result = await expenses.edit(
      who.orgId,
      expenseId,
      {
        ...values,
        ...(Object.keys(details).length > 0 ? { details } : {}),
        ...(Object.keys(travel).length > 0 ? { travel } : {}),
      },
      caller.userId,
    );
    if (result.status === 'missing') throw notFound();
    if (result.status === 'not_editable') {
      const reading = result.current === 'processing';
      throw new ProblemError(409, 'not-editable', 'This expense can’t be edited now', {
        code: reading ? 'being_read' : 'locked',
        detail: reading
          ? 'Its receipt is being read. Try again in a few seconds.'
          : 'It is submitted or approved. An approved expense is corrected by a reversal.',
      });
    }
    if (result.status === 'mileage') {
      throw new ProblemError(409, 'not-editable', 'This expense can’t be edited here', {
        code: 'mileage',
        detail: `It is a drive, paid at miles × its rate: change it with PATCH /v1/mileage/${expenseId}.`,
      });
    }
    if (result.status === 'itemized') {
      throw new ProblemError(409, 'not-editable', 'Its amount is made of its lines', {
        code: 'itemized',
        detail:
          'A line is left out of it, or it is split: include the lines again, or take the ' +
          'split away, to change its amount or currency.',
      });
    }
    if (result.status === 'invalid') {
      throw new ProblemError(422, 'invalid-value', 'A value is not valid', {
        code: 'invalid_value',
        detail: result.problem.message,
        field: result.problem.field,
      });
    }
    const found = await expenses.get(who.orgId, expenseId);
    if (!found) throw notFound();
    return c.json(await detail(who.orgId, found), 200);
  });

  /**
   * A person says who paid one of their expenses, or hands it back to the policy for its type
   * (FR-EXP-17, Q46). Not a drive, and not once it is submitted.
   */
  app.openapi(setPaidByRoute, async (c) => {
    const caller = c.var.identity;
    const who = await member(caller.userId);
    await features.require(who.orgId, 'expenses.company-paid');
    if (!options.companyPaid) {
      throw new ProblemError(
        503,
        'database-not-configured',
        'The database is not configured on this server',
        { code: 'database_not_configured' },
      );
    }
    const { expenseId } = c.req.valid('param');
    const result = await options.companyPaid.setPaidBy(
      who.orgId,
      expenseId,
      c.req.valid('json'),
      caller.userId,
    );
    if (result.status === 'missing') throw notFound();
    if (result.status === 'not_changeable') {
      throw result.problem === 'mileage'
        ? new ProblemError(409, 'not-editable', 'A drive is never paid by the company', {
            code: 'mileage',
            detail: 'It is paid at miles × its rate to whoever drove.',
          })
        : result.problem === 'refund'
          ? new ProblemError(409, 'not-editable', 'A refund goes with its purchase', {
              code: 'refund',
              detail: 'It is the company’s when the purchase it refunds is: set it there.',
            })
          : new ProblemError(409, 'not-editable', 'Who paid this expense can’t change now', {
              code: 'locked',
              detail: 'It is submitted or later, so it stays as it went in.',
            });
    }
    const found = await stores().expenses.get(who.orgId, expenseId);
    if (!found) throw notFound();
    return c.json(await detail(who.orgId, found), 200);
  });

  app.openapi(listRefundCandidatesRoute, async (c) => {
    const who = await member(c.var.identity.userId);
    const { expenseId } = c.req.valid('param');
    const found = await refundStore().candidates(who.orgId, expenseId);
    if (!found) throw notFound();
    return c.json(
      {
        candidates: found.map((p) => ({
          ...refundLink(p),
          left: amountView((p.amountMinor ?? 0) + p.refundedMinor, p.currency),
        })),
      },
      200,
    );
  });

  app.openapi(setRefundOfRoute, async (c) => {
    const caller = c.var.identity;
    const who = await member(caller.userId);
    const { expenseId } = c.req.valid('param');
    const { purchaseId } = c.req.valid('json');
    const refunds = refundStore();
    const result =
      purchaseId === null
        ? await refunds.unpair(who.orgId, expenseId, caller.userId)
        : await refunds.pair(who.orgId, expenseId, purchaseId, caller.userId);
    if (result.status === 'missing') throw notFound();
    if (result.status === 'not_editable') {
      throw new ProblemError(409, 'not-editable', 'This refund’s pairing can’t change now', {
        code: result.current === 'processing' ? 'being_read' : 'locked',
        detail:
          result.current === 'processing'
            ? 'Its receipt is being read. Try again in a few seconds.'
            : 'It is submitted or later, so it stays as it went in.',
      });
    }
    if (result.status === 'invalid') {
      throw new ProblemError(422, 'invalid-refund', 'That purchase can’t take this refund', {
        code: result.problem,
        detail: REFUND_PROBLEMS[result.problem],
        field: 'purchaseId',
      });
    }
    const found = await stores().expenses.get(who.orgId, expenseId);
    if (!found) throw notFound();
    return c.json(await detail(who.orgId, found), 200);
  });

  app.openapi(setExpenseTripRoute, async (c) => {
    const caller = c.var.identity;
    const who = await member(caller.userId);
    const { expenseId } = c.req.valid('param');
    const { expenses } = stores();
    const result = await expenses.setTrip(who.orgId, expenseId, c.req.valid('json'), caller.userId);
    if (result.status === 'missing') throw notFound();
    if (result.status === 'not_movable') {
      throw new ProblemError(409, 'not-movable', 'This expense can’t move to another trip now', {
        code: 'locked',
        detail: 'It is submitted or later, so it stays with its report.',
      });
    }
    if (result.status === 'refund') {
      throw new ProblemError(409, 'not-movable', 'A refund goes with its purchase', {
        code: 'refund',
        detail: 'Pair it with the purchase it refunds, and it goes on that purchase’s trip.',
      });
    }
    if (result.status === 'correction') {
      throw new ProblemError(409, 'not-movable', 'A correction goes on a report, not a trip', {
        code: 'correction',
        detail: 'It is claimed beside the reversal of what it corrects.',
      });
    }
    if (result.status === 'trip_submitted') {
      throw new ProblemError(409, 'trip-submitted', 'That trip takes no more expenses', {
        code: 'trip_submitted',
        detail: 'Its report is submitted. The expense goes on your next report as local.',
      });
    }
    if (result.status === 'no_such_trip' || result.status === 'other_member') {
      const missing = result.status === 'no_such_trip';
      throw new ProblemError(422, 'invalid-trip', 'That trip can’t take this expense', {
        code: missing ? 'no_such_trip' : 'other_members_trip',
        detail: missing
          ? 'There is no such trip in this organization.'
          : 'The trip is another member’s. An expense goes on its owner’s trips.',
        field: 'tripId',
      });
    }
    const found = await expenses.get(who.orgId, expenseId);
    if (!found) throw notFound();
    return c.json(await detail(who.orgId, found), 200);
  });
}
