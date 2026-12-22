import {
  IRS_BUSINESS_RATES,
  mileageRate,
  newId,
  type MileageRateTable,
  type RouteDriveInput,
} from '@expensewise/domain';
import { and, asc, eq } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import { withMember, withOrg } from '../src/client.ts';
import { getExpense } from '../src/expenses.ts';
import { editMileage, repriceOutdatedDrives } from '../src/mileage.ts';
import { setMileageRate } from '../src/mileage-rates.ts';
import {
  changeRouteDrive,
  claimMilesForRoute,
  getRouteDrive,
  logRouteMileage,
  recentPlaces,
  recordRouteMeasurement,
  ROUTE_MEASURE_REQUESTED,
  routeToMeasure,
  type RouteOutcome,
} from '../src/mileage-routes.ts';
import { deleteRouteKey, getRouteKey, saveRouteKey } from '../src/route-keys.ts';
import { listSavedPlaces, removePlace, savePlace } from '../src/saved-places.ts';
import { listSavedRoutes, removeRoute, saveRoute } from '../src/saved-routes.ts';
import {
  auditEvents,
  expenses,
  members,
  mileageRoutes,
  mileageRouteStops,
  organizations,
  outboxEvents,
  routeServiceKeys,
  savedPlaces,
  savedRoutes,
  savedRouteStops,
} from '../src/schema.ts';
import { createTrip } from '../src/trips.ts';
import { connectAs, expectDbError, seedOrg } from './helpers.ts';

const app = connectAs('app');
afterAll(async () => {
  await app.pool.end();
});

const TODAY = '2026-10-04';
const NOW = new Date('2026-10-04T15:00:00Z');
const toClient: RouteDriveInput = {
  date: '2026-09-29',
  purpose: 'Client visit at Acme',
  stops: ['12 Elm St, Omaha, NE', 'Acme HQ, 1520 Harney St, Omaha', 'Eppley Airfield, Omaha'],
};

/** Where OpenRouteService would have found `toClient`'s three stops. */
const PLACES = [
  { label: '12 Elm Street, Omaha, NE, USA', longitude: '-95.934502', latitude: '41.256537' },
  { label: '1520 Harney Street, Omaha, NE, USA', longitude: '-95.936117', latitude: '41.257163' },
  { label: 'Eppley Airfield, Omaha, NE, USA', longitude: '-95.894069', latitude: '41.303166' },
];

/** What OpenRouteService would have answered for `toClient`: three places, two legs. */
const measured = (
  legs: number[] = [9_400, 52_400],
  places: { label: string; longitude: string; latitude: string }[] = PLACES,
): RouteOutcome => ({
  kind: 'measured',
  provider: 'openrouteservice',
  profile: 'driving-car',
  places,
  legs,
  measuredAt: NOW,
});

/** Who a store's transaction acts for. */
interface Who {
  readonly memberId: string;
  readonly role: 'owner' | 'member';
}

async function workspace(name: string) {
  const org = await seedOrg(app.db, name);
  const owner: Who = { memberId: org.memberId, role: 'owner' };
  /** As the system, as the measuring workflow is. */
  const inOrg = <T>(work: Parameters<typeof withOrg<T>>[2]) => withOrg(app.db, org.orgId, work);
  /** As a member, as the API's stores are (ADR-0035). */
  const as = <T>(who: Who, work: Parameters<typeof withOrg<T>>[2]) =>
    withMember(app.db, { orgId: org.orgId, ...who }, work);
  const log = async (input: Partial<RouteDriveInput> = {}, who = owner) => {
    const logged = await as(who, (tx) =>
      logRouteMileage(tx, org.orgId, who.memberId, { ...toClient, ...input }, org.userId, TODAY),
    );
    if (logged.status !== 'logged') throw new Error(`expected a drive, got ${logged.status}`);
    return logged;
  };
  const record = (id: string, requestId: string, outcome: RouteOutcome, rates?: MileageRateTable) =>
    inOrg((tx) => recordRouteMeasurement(tx, org.orgId, id, requestId, outcome, NOW, rates));
  const change = (id: string, input: RouteDriveInput, who = owner) =>
    as(who, (tx) => changeRouteDrive(tx, org.orgId, who.memberId, id, input, org.userId, TODAY));
  const claim = (id: string, input: { miles: string; reason?: string | null }, who = owner) =>
    as(who, (tx) => claimMilesForRoute(tx, org.orgId, who.memberId, id, input, org.userId, TODAY));
  const drive = (id: string, who = owner) => as(who, (tx) => getRouteDrive(tx, who.memberId, id));
  const expense = (id: string) => inOrg((tx) => getExpense(tx, id));
  const audit = (entityId: string) =>
    inOrg((tx) =>
      tx
        .select({ action: auditEvents.action, payload: auditEvents.payload })
        .from(auditEvents)
        .where(eq(auditEvents.entityId, entityId))
        .orderBy(asc(auditEvents.sequence)),
    );
  const colleague = async () => {
    const id = newId();
    await inOrg((tx) =>
      tx.insert(members).values({
        id,
        orgId: org.orgId,
        userId: `user_${id}`,
        email: `${id}@example.com`,
        displayName: 'Jordan',
        role: 'member',
      }),
    );
    const jordan: Who = { memberId: id, role: 'member' };
    return jordan;
  };
  return { org, owner, inOrg, as, log, record, change, claim, drive, expense, audit, colleague };
}

describe('a route drive measured before its IRS rate was added (GAP-65, Q66)', () => {
  it('prices the miles claimed again and never measures it again, and leaves one still being measured', async () => {
    const w = await workspace('route-outdated');
    const before: MileageRateTable = {
      ...IRS_BUSINESS_RATES,
      rates: IRS_BUSINESS_RATES.rates.filter((r) => r.effectiveFrom !== '2026-07-01'),
    };
    const { expenseId: id, event } = await w.log();
    await w.record(id, event.outboxId, measured(), before);
    const { expenseId: measuring } = await w.log();
    const was = (await w.drive(id))!;
    // 38.4 mi × $0.725
    expect(was.mileage).toMatchObject({ miles: '38.4', amountMinor: 2784 });

    expect(await w.inOrg((tx) => repriceOutdatedDrives(tx, w.org.orgId, NOW))).toBe(1);
    const now = (await w.drive(id))!;
    // 38.4 mi × $0.76
    expect(now.mileage).toMatchObject({ miles: '38.4', amountMinor: 2918, method: 'route' });
    expect(now.route).toEqual(was.route);
    expect(await w.expense(measuring)).toMatchObject({ status: 'processing', amountMinor: null });
  });
});

describe('logging a route drive (FR-CAP-04, ADR-0039)', () => {
  it('logs a route drive as processing, with its stops as typed, the rate copied on and a request to measure it', async () => {
    const w = await workspace('route-log');
    const trip = await w.as(w.owner, (tx) =>
      createTrip(
        tx,
        w.org.orgId,
        w.org.memberId,
        { name: 'Omaha', startDate: '2026-09-29', endDate: '2026-10-01' },
        w.org.userId,
      ),
    );
    const { expenseId: id, event } = await w.log();

    expect(await w.expense(id)).toMatchObject({
      status: 'processing',
      source: 'mileage',
      // Without a name of its own, a drive goes by its start and end (FR-CAP-15).
      merchant: '12 Elm St → Eppley Airfield',
      transactionDate: '2026-09-29',
      amountMinor: null,
      justification: 'Client visit at Acme',
      tripId: trip.status === 'saved' ? trip.tripId : 'no trip',
    });
    const found = await w.drive(id);
    expect(found?.mileage).toMatchObject({
      method: 'route',
      destination: 'Eppley Airfield, Omaha',
      miles: '0',
      rate: { perUnit: '0.7600', effectiveFrom: '2026-07-01', source: 'irs-business' },
    });
    expect(found?.route).toMatchObject({
      status: 'measuring',
      roundTrip: false,
      requestId: event.outboxId,
      measuredMiles: null,
      stops: toClient.stops!.map((address, position) => ({
        position,
        address,
        label: null,
        legMetres: null,
      })),
    });
    const [queued] = await w.inOrg((tx) =>
      tx.select().from(outboxEvents).where(eq(outboxEvents.id, event.outboxId)),
    );
    expect(queued).toMatchObject({ topic: ROUTE_MEASURE_REQUESTED, payload: { expenseId: id } });
    expect((await w.audit(id))[0]).toMatchObject({
      action: 'expense.created',
      payload: { method: 'route', status: 'processing', stops: toClient.stops, roundTrip: false },
    });
  });

  it('refuses a route drive that is not valid, and records nothing', async () => {
    const w = await workspace('route-invalid');
    const result = await w.as(w.owner, (tx) =>
      logRouteMileage(
        tx,
        w.org.orgId,
        w.org.memberId,
        { ...toClient, stops: ['Home'] },
        w.org.userId,
        TODAY,
      ),
    );
    expect(result).toMatchObject({ status: 'invalid', problem: { field: 'stops' } });
    expect(await w.inOrg((tx) => tx.select().from(mileageRoutes))).toEqual([]);
    expect(await w.inOrg((tx) => tx.select().from(expenses))).toEqual([]);
  });
});

describe('recording a measurement', () => {
  it('records each stop’s place and leg, the metres, the miles and the source, and claims those miles at the rate on the day', async () => {
    const w = await workspace('route-measured');
    const { expenseId: id, event } = await w.log();
    const stops = await w.inOrg((tx) => routeToMeasure(tx, id, event.outboxId));
    expect(stops).toEqual({ stops: toClient.stops, roundTrip: false, country: null });

    // 9,400 m + 52,400 m = 61,800 m, 38.4 mi
    expect(await w.record(id, event.outboxId, measured())).toEqual({
      status: 'measured',
      miles: '38.4',
    });
    const { route, mileage } = (await w.drive(id))!;
    expect(route).toMatchObject({
      status: 'measured',
      provider: 'openrouteservice',
      profile: 'driving-car',
      measuredAt: NOW,
      distanceMetres: 61_800,
      returnMetres: null,
      measuredMiles: '38.4',
      milesReason: null,
      problem: null,
    });
    expect(route.stops.map((s) => [s.label, s.longitude, s.legMetres])).toEqual([
      ['12 Elm Street, Omaha, NE, USA', '-95.934502', null],
      ['1520 Harney Street, Omaha, NE, USA', '-95.936117', 9_400],
      ['Eppley Airfield, Omaha, NE, USA', '-95.894069', 52_400],
    ]);
    expect(mileage.miles).toBe('38.4');
    // 38.4 mi × $0.76
    expect(await w.expense(id)).toMatchObject({ status: 'ready', amountMinor: 2918 });
    expect((await w.audit(id)).at(-1)).toMatchObject({
      action: 'expense.route_measured',
      payload: { provider: 'openrouteservice', distanceMetres: 61_800, miles: '38.4' },
    });
    // Measured once: the request is spent.
    expect(await w.inOrg((tx) => routeToMeasure(tx, id, event.outboxId))).toBeUndefined();
    expect(await w.record(id, event.outboxId, measured())).toEqual({ status: 'stale' });
  });

  it('claims a measured drive at the organization’s own rate a mile, when it has one (#77)', async () => {
    const w = await workspace('route-own-rate');
    await w.inOrg((tx) =>
      setMileageRate(
        tx,
        w.org.orgId,
        { effectiveFrom: '2026-09-01', perMile: '0.65' },
        { userId: w.org.userId, memberId: w.org.memberId },
      ),
    );
    const { expenseId: id, event } = await w.log();
    expect(await w.record(id, event.outboxId, measured())).toEqual({
      status: 'measured',
      miles: '38.4',
    });
    expect((await w.drive(id))?.mileage?.rate).toMatchObject({
      perUnit: '0.6500',
      source: 'organization',
    });
    // 38.4 mi × $0.65
    expect(await w.expense(id)).toMatchObject({ amountMinor: 2496, currency: 'USD' });
  });

  it('measures a round trip back to its start, and looks addresses up in the organization’s country', async () => {
    const w = await workspace('route-round');
    await w.inOrg((tx) => tx.update(organizations).set({ country: 'US' }));
    const { expenseId: id, event } = await w.log({ roundTrip: true });
    expect(await w.inOrg((tx) => routeToMeasure(tx, id, event.outboxId))).toMatchObject({
      roundTrip: true,
      country: 'US',
    });
    expect(await w.record(id, event.outboxId, measured([9_400, 52_400, 60_000]))).toEqual({
      status: 'measured',
      // 121,800 m is 75.68 mi
      miles: '75.68',
    });
    expect((await w.drive(id))?.route).toMatchObject({
      distanceMetres: 121_800,
      returnMetres: 60_000,
    });
  });

  it('keeps the distance it was measured at and its source when the rates change later, and never measures it again on its own', async () => {
    const w = await workspace('route-snapshot');
    const { expenseId: id, event } = await w.log();
    await w.record(id, event.outboxId, measured());
    const later: MileageRateTable = {
      rates: [
        mileageRate({
          currency: 'USD',
          perUnit: '0.90',
          unit: 'mi',
          effectiveFrom: '2026-01-01',
          source: 'org-policy',
        }),
      ],
      through: '2026-12-31',
    };
    expect(await w.record(id, event.outboxId, measured([1, 1]), later)).toEqual({
      status: 'stale',
    });
    expect(await w.change(id, { purpose: 'Acme onsite' })).toMatchObject({
      status: 'changed',
      remeasured: false,
      event: null,
    });
    expect(await w.change(id, { stops: [...toClient.stops!] })).toEqual({ status: 'unchanged' });
    const { route } = (await w.drive(id))!;
    expect(route).toMatchObject({ status: 'measured', distanceMetres: 61_800, measuredAt: NOW });
    expect((await w.expense(id))?.amountMinor).toBe(2918);
  });

  it('asks for a look, with the reason, when a stop can’t be found, the route is too long or measures nothing', async () => {
    const w = await workspace('route-failed');
    const { expenseId: id, event } = await w.log();
    const problem = 'We couldn’t find “Acme HQ, 1520 Harney St, Omaha” on the map.';
    expect(await w.record(id, event.outboxId, { kind: 'failed', problem })).toEqual({
      status: 'failed',
      problem,
    });
    expect((await w.drive(id))?.route).toMatchObject({ status: 'failed', problem });
    expect(await w.expense(id)).toMatchObject({ status: 'needs_review', amountMinor: null });
    expect((await w.audit(id)).at(-1)).toMatchObject({
      action: 'expense.route_not_measured',
      payload: { problem },
    });

    const far = await w.log();
    const tooFar = await w.record(far.expenseId, far.event.outboxId, measured([9_400, 1_700_000]));
    expect(tooFar.status).toBe('failed');
    expect(tooFar.status === 'failed' && tooFar.problem).toMatch(
      /^The route measures 1062\.17 miles\. One entry claims at most 1000/,
    );
    const nowhere = await w.log();
    const same = await w.record(nowhere.expenseId, nowhere.event.outboxId, measured([0, 0]));
    expect(same.status === 'failed' && same.problem).toMatch(/same place/);
    expect((await w.drive(nowhere.expenseId))?.route.stops[1]?.label).toBe(
      '1520 Harney Street, Omaha, NE, USA',
    );
  });
});

describe('changing a route drive before it is submitted', () => {
  it('measures it again when its stops change, and never records the measurement asked for before', async () => {
    const w = await workspace('route-remeasure');
    const { expenseId: id, event: first } = await w.log();
    await w.record(id, first.outboxId, measured());
    const changed = await w.change(id, {
      stops: ['12 Elm St, Omaha, NE', 'Eppley Airfield, Omaha'],
    });
    expect(changed).toMatchObject({ status: 'changed', remeasured: true });
    if (changed.status !== 'changed' || !changed.event) throw new Error('not measured again');
    expect(await w.expense(id)).toMatchObject({ status: 'processing', amountMinor: null });
    expect((await w.drive(id))?.route).toMatchObject({
      status: 'measuring',
      requestId: changed.event.outboxId,
      distanceMetres: null,
      stops: [{ address: '12 Elm St, Omaha, NE' }, { address: 'Eppley Airfield, Omaha' }],
    });
    expect(await w.record(id, first.outboxId, measured())).toEqual({ status: 'stale' });
  });

  it('prices the miles claimed again at the rate on its new date, and measures a drive that couldn’t be measured again on request', async () => {
    const w = await workspace('route-date');
    const { expenseId: id, event } = await w.log();
    await w.record(id, event.outboxId, measured());
    expect(await w.change(id, { date: '2025-12-30' })).toMatchObject({ remeasured: false });
    // 38.4 mi × $0.70
    expect((await w.expense(id))?.amountMinor).toBe(2688);
    expect((await w.drive(id))?.mileage.rate.perUnit).toBe('0.7000');

    const failed = await w.log();
    await w.record(failed.expenseId, failed.event.outboxId, { kind: 'failed', problem: 'No key.' });
    const again = await w.change(failed.expenseId, { stops: [...toClient.stops!] });
    expect(again).toMatchObject({ status: 'changed', remeasured: true });
    expect((await w.drive(failed.expenseId))?.route).toMatchObject({
      status: 'measuring',
      problem: null,
    });
  });

  it('claims other miles only with a reason, keeps the miles measured, and claims those again with none', async () => {
    const w = await workspace('route-claim');
    const { expenseId: id, event } = await w.log();
    expect(await w.claim(id, { miles: '40', reason: 'detour' })).toEqual({ status: 'measuring' });
    await w.record(id, event.outboxId, measured());

    expect(await w.claim(id, { miles: '41' })).toMatchObject({
      status: 'invalid',
      problem: { field: 'reason' },
    });
    expect(await w.claim(id, { miles: '41', reason: 'Road closed at the bridge' })).toEqual({
      status: 'claimed',
      miles: '41',
      reason: 'Road closed at the bridge',
    });
    // 41 mi × $0.76 = $31.16
    expect(await w.expense(id)).toMatchObject({ status: 'ready', amountMinor: 3116 });
    expect((await w.drive(id))?.route).toMatchObject({
      measuredMiles: '38.4',
      distanceMetres: 61_800,
      milesReason: 'Road closed at the bridge',
    });
    expect((await w.audit(id)).at(-1)).toMatchObject({
      action: 'expense.edited',
      payload: {
        method: 'route',
        changes: [{ field: 'miles', from: '38.4', to: '41' }],
        reason: 'Road closed at the bridge',
        measuredMiles: '38.4',
        amountMinor: 3116,
        previousAmountMinor: 2918,
      },
    });
    expect(await w.claim(id, { miles: '38.4' })).toEqual({
      status: 'claimed',
      miles: '38.4',
      reason: null,
    });
    expect(await w.claim(id, { miles: '38.40' })).toEqual({ status: 'unchanged' });
  });

  it('takes miles entered by hand, with a reason, for a drive that couldn’t be measured', async () => {
    const w = await workspace('route-by-hand');
    const { expenseId: id, event } = await w.log();
    await w.record(id, event.outboxId, { kind: 'failed', problem: 'A stop can’t be found.' });
    expect(await w.claim(id, { miles: '12.5' })).toMatchObject({ status: 'invalid' });
    expect(await w.claim(id, { miles: '12.5', reason: 'From the odometer' })).toMatchObject({
      status: 'claimed',
    });
    expect(await w.expense(id)).toMatchObject({ status: 'ready', amountMinor: 950 });
    expect((await w.drive(id))?.route).toMatchObject({
      status: 'failed',
      milesReason: 'From the odometer',
    });
  });

  it('refuses a change once it is submitted, and a change as a drive logged by hand', async () => {
    const w = await workspace('route-locked');
    const { expenseId: id, event } = await w.log();
    await w.record(id, event.outboxId, measured());
    expect(
      await w.inOrg((tx) =>
        editMileage(tx, w.org.orgId, w.org.memberId, id, { miles: '50' }, w.org.userId, TODAY),
      ),
    ).toEqual({ status: 'route' });
    for (const status of ['submitted', 'approved'] as const) {
      await w.inOrg((tx) => tx.update(expenses).set({ status }).where(eq(expenses.id, id)));
      expect(await w.change(id, { stops: ['A', 'B'] })).toEqual({
        status: 'not_editable',
        current: status,
      });
      expect(await w.claim(id, { miles: '50', reason: 'x' })).toEqual({
        status: 'not_editable',
        current: status,
      });
    }
    expect((await w.expense(id))?.amountMinor).toBe(2918);
  });
});

describe('the route tables’ own rules', () => {
  it('holds a measurement whole, a failure to its reason, and each stop’s place and leg together', async () => {
    const w = await workspace('route-constraints');
    const { expenseId: id } = await w.log();
    await expectDbError(
      w.inOrg((tx) =>
        tx.update(mileageRoutes).set({ status: 'measured' }).where(eq(mileageRoutes.expenseId, id)),
      ),
      /mileage_routes_measured_whole/,
    );
    await expectDbError(
      w.inOrg((tx) =>
        tx.update(mileageRoutes).set({ status: 'failed' }).where(eq(mileageRoutes.expenseId, id)),
      ),
      /mileage_routes_problem_when_failed/,
    );
    await expectDbError(
      w.inOrg((tx) =>
        tx
          .update(mileageRouteStops)
          .set({ label: 'Somewhere' })
          .where(eq(mileageRouteStops.expenseId, id)),
      ),
      /mileage_route_stops_place_whole/,
    );
    await expectDbError(
      w.inOrg((tx) =>
        tx
          .update(mileageRouteStops)
          .set({ legMetres: 10 })
          .where(and(eq(mileageRouteStops.expenseId, id), eq(mileageRouteStops.position, 0))),
      ),
      /mileage_route_stops_leg/,
    );
    await expectDbError(
      w.inOrg((tx) =>
        tx.insert(mileageRouteStops).values({
          orgId: w.org.orgId,
          expenseId: id,
          position: 25,
          address: 'One too many',
        }),
      ),
      /mileage_route_stops_position_range/,
    );
    await expectDbError(
      w.inOrg((tx) =>
        tx
          .update(mileageRouteStops)
          .set({ pinned: true })
          .where(eq(mileageRouteStops.expenseId, id)),
      ),
      /mileage_route_stops_pin_whole/,
    );
  });
});

describe('a drive’s name (FR-CAP-15, Q55)', () => {
  it('lists a drive by its name, or its start and end with saved places by name, and renames it without measuring it again', async () => {
    const w = await workspace('route-names');
    await w.as(w.owner, (tx) =>
      savePlace(
        tx,
        w.org.orgId,
        w.owner.memberId,
        null,
        {
          name: 'Home',
          address: '12 Elm St, Omaha, NE',
        },
        w.org.userId,
      ),
    );
    const unnamed = await w.log();
    expect((await w.expense(unnamed.expenseId))?.merchant).toBe('Home → Eppley Airfield');

    const named = await w.log({ name: 'Acme visit and the airport' });
    expect((await w.expense(named.expenseId))?.merchant).toBe('Acme visit and the airport');
    expect((await w.drive(named.expenseId))?.route.name).toBe('Acme visit and the airport');
    const [created] = await w.audit(named.expenseId);
    expect(created?.payload).toMatchObject({ name: 'Acme visit and the airport' });

    const renamed = await w.change(named.expenseId, { name: 'Acme, then the airport' });
    expect(renamed).toMatchObject({
      status: 'changed',
      remeasured: false,
      changes: [
        { field: 'name', from: 'Acme visit and the airport', to: 'Acme, then the airport' },
      ],
    });
    expect((await w.expense(named.expenseId))?.merchant).toBe('Acme, then the airport');
    // Cleared, it goes by its start and end again.
    await w.change(named.expenseId, { name: null });
    expect((await w.expense(named.expenseId))?.merchant).toBe('Home → Eppley Airfield');
    expect((await w.drive(named.expenseId))?.route.name).toBeNull();
    await expectDbError(
      w.inOrg((tx) =>
        tx
          .update(mileageRoutes)
          .set({ name: '' })
          .where(eq(mileageRoutes.expenseId, named.expenseId)),
      ),
      /mileage_routes_name_length/,
    );
  });
});

describe('a stop picked from the suggestions (FR-CAP-14, Q53)', () => {
  const eppley = {
    label: 'Eppley Airfield, Omaha, NE, USA',
    longitude: '-95.894069',
    latitude: '41.303166',
  };
  const picked = {
    address: 'Eppley Airfield, 4501 Abbott Drive, Omaha, NE, USA',
    pin: eppley,
  };

  it('keeps the place it was picked at from the start, hands it to the workflow, and records it in the trail', async () => {
    const w = await workspace('route-picked');
    const logged = await w.log({ stops: ['12 Elm St, Omaha, NE', picked] });
    const shown = await w.drive(logged.expenseId);
    expect(shown?.route.stops).toMatchObject([
      { address: '12 Elm St, Omaha, NE', pinned: false, label: null },
      { address: picked.address, pinned: true, ...eppley },
    ]);
    expect(
      await w.inOrg((tx) => routeToMeasure(tx, logged.expenseId, logged.event.outboxId)),
    ).toMatchObject({ stops: ['12 Elm St, Omaha, NE', picked.address], pins: [null, eppley] });
    const [created] = await w.audit(logged.expenseId);
    expect(created?.payload).toMatchObject({ picked: [{ stop: 1, ...eppley }] });

    // Measured, the picked stop keeps its place; sent back unchanged, it isn't measured again.
    await w.record(
      logged.expenseId,
      logged.event.outboxId,
      measured([61_800], [PLACES[0]!, eppley]),
    );
    expect(await w.change(logged.expenseId, { stops: ['12 Elm St, Omaha, NE', picked] })).toEqual({
      status: 'unchanged',
    });
    // Typed over at the same address, it is a stop like any other, searched when measured.
    const typed = await w.change(logged.expenseId, {
      stops: ['12 Elm St, Omaha, NE', picked.address],
    });
    expect(typed).toMatchObject({ status: 'changed', remeasured: true });
    expect((await w.drive(logged.expenseId))?.route.stops[1]).toMatchObject({
      pinned: false,
      label: null,
    });
  });

  it('offers the places a member’s own drives went to, newest first, once each, never a colleague’s', async () => {
    const w = await workspace('route-recent');
    const jordan = await w.colleague();
    const older = await w.log({ date: '2026-09-20', stops: ['12 Elm St, Omaha, NE', picked] });
    await w.record(older.expenseId, older.event.outboxId, measured([61_800], [PLACES[0]!, eppley]));
    const newer = await w.log({ date: '2026-09-29' });
    await w.record(newer.expenseId, newer.event.outboxId, measured());
    // Not measured yet: nowhere found, so nothing to offer.
    await w.log({ date: '2026-10-01', stops: ['1 Unmeasured Way', '2 Unmeasured Way'] });
    const theirs = await w.log({ stops: ['Jordan’s house', 'Jordan’s office'] }, jordan);
    await w.record(theirs.expenseId, theirs.event.outboxId, measured([5_000], PLACES.slice(0, 2)));

    const recent = await w.as(w.owner, (tx) => recentPlaces(tx, w.owner.memberId, 20));
    expect(recent.map((p) => [p.address, p.lastDriven])).toEqual([
      ['12 Elm St, Omaha, NE', '2026-09-29'],
      ['Acme HQ, 1520 Harney St, Omaha', '2026-09-29'],
      ['Eppley Airfield, Omaha', '2026-09-29'],
      [picked.address, '2026-09-20'],
    ]);
    expect(recent[3]).toMatchObject(eppley);
    expect(await w.as(w.owner, (tx) => recentPlaces(tx, w.owner.memberId, 2))).toHaveLength(2);
    expect(
      (await w.as(jordan, (tx) => recentPlaces(tx, jordan.memberId, 20))).map((p) => p.address),
    ).toEqual(['Jordan’s house', 'Jordan’s office']);
  });
});

describe('a member’s route drives and places are their own', () => {
  it('shows a member only their own route drives and stops, and refuses a change to anyone else’s', async () => {
    const w = await workspace('route-members');
    const jordan = await w.colleague();
    const theirs = await w.log({}, jordan);
    const mine = await w.log();

    const seen = await w.as(jordan, (tx) => tx.select().from(mileageRoutes));
    expect(seen.map((r) => r.expenseId)).toEqual([theirs.expenseId]);
    expect(
      (await w.as(jordan, (tx) => tx.select().from(mileageRouteStops))).every(
        (s) => s.expenseId === theirs.expenseId,
      ),
    ).toBe(true);
    expect(await w.drive(mine.expenseId, jordan)).toBeUndefined();
    // The owner sees Jordan's, but changes only their own (ADR-0035).
    expect(await w.drive(theirs.expenseId)).toBeUndefined();
    expect(await w.as(w.owner, (tx) => tx.select().from(mileageRoutes))).toHaveLength(2);
    await expectDbError(
      w.as(w.owner, (tx) =>
        tx
          .update(mileageRoutes)
          .set({ roundTrip: true })
          .where(eq(mileageRoutes.expenseId, theirs.expenseId)),
      ),
      /own_records/,
    );
    await expectDbError(
      w.as(w.owner, (tx) =>
        tx.delete(mileageRouteStops).where(eq(mileageRouteStops.expenseId, theirs.expenseId)),
      ),
      /own_records/,
    );
  });

  it('keeps each member’s saved places to them, by name once, and the trail without their addresses', async () => {
    const w = await workspace('route-places');
    const jordan = await w.colleague();
    const save = (who: Who, id: string | null, input: { name?: string; address?: string }) =>
      w.as(who, (tx) => savePlace(tx, w.org.orgId, who.memberId, id, input, w.org.userId));

    const home = await save(w.owner, null, { name: 'Home', address: '12 Elm St, Omaha, NE' });
    if (home.status !== 'saved') throw new Error('not saved');
    expect(await save(w.owner, null, { name: 'home', address: 'Elsewhere' })).toEqual({
      status: 'taken',
    });
    await save(w.owner, null, { name: 'Office', address: '1520 Harney St, Omaha' });
    await save(jordan, null, { name: 'Home', address: '9 Pine Rd, Lincoln, NE' });
    expect(
      (await w.as(w.owner, (tx) => listSavedPlaces(tx, w.org.memberId))).map((p) => p.name),
    ).toEqual(['Home', 'Office']);
    expect(await w.as(jordan, (tx) => tx.select().from(savedPlaces))).toHaveLength(1);
    expect(await save(jordan, home.place.id, { address: 'Mine now' })).toEqual({
      status: 'missing',
    });
    await expectDbError(
      w.as(jordan, (tx) =>
        tx.insert(savedPlaces).values({
          orgId: w.org.orgId,
          memberId: w.org.memberId,
          name: 'Planted',
          address: 'x',
        }),
      ),
      /own_records/,
    );

    expect(await save(w.owner, home.place.id, { address: '14 Oak Ave, Omaha' })).toMatchObject({
      status: 'saved',
      place: { name: 'Home', address: '14 Oak Ave, Omaha' },
    });
    expect(
      await w.as(w.owner, (tx) =>
        removePlace(tx, w.org.orgId, w.org.memberId, home.place.id, w.org.userId),
      ),
    ).toBe(true);
    const trail = await w.audit(home.place.id);
    expect(trail.map((e) => e.action)).toEqual([
      'saved_place.added',
      'saved_place.changed',
      'saved_place.removed',
    ]);
    expect(JSON.stringify(trail)).not.toMatch(/Elm|Oak/);
  });

  it('keeps route drives, places and keys inside their organization', async () => {
    const w = await workspace('route-tenant-a');
    const other = await workspace('route-tenant-b');
    await w.log();
    await w.as(w.owner, (tx) =>
      savePlace(tx, w.org.orgId, w.org.memberId, null, { name: 'Home', address: 'x' }, 'u'),
    );
    await w.inOrg((tx) =>
      saveRouteKey(
        tx,
        w.org.orgId,
        {
          provider: 'openrouteservice',
          ciphertext: 'v1.sealed',
          keyHint: 'wxyz',
          verifiedAt: NOW,
          memberId: w.org.memberId,
        },
        w.org.userId,
      ),
    );
    for (const table of [mileageRoutes, mileageRouteStops, savedPlaces, routeServiceKeys]) {
      expect(await other.inOrg((tx) => tx.select().from(table))).toEqual([]);
    }
  });
});

describe('the organization’s route key (Q31)', () => {
  it('keeps one key per provider as ciphertext and its last four characters, replaced or removed with its audit event', async () => {
    const w = await workspace('route-key');
    const write = (keyHint: string) =>
      w.inOrg((tx) =>
        saveRouteKey(
          tx,
          w.org.orgId,
          {
            provider: 'openrouteservice',
            ciphertext: `v1.sealed-${keyHint}`,
            keyHint,
            verifiedAt: NOW,
            memberId: w.org.memberId,
          },
          w.org.userId,
        ),
      );
    await write('abcd');
    expect(await write('wxyz')).toMatchObject({ keyHint: 'wxyz', ciphertext: 'v1.sealed-wxyz' });
    expect(await w.inOrg((tx) => tx.select().from(routeServiceKeys))).toHaveLength(1);
    expect(await w.inOrg((tx) => getRouteKey(tx, 'openrouteservice'))).toMatchObject({
      keyHint: 'wxyz',
      verifiedAt: NOW,
    });
    await expectDbError(
      w.inOrg((tx) => tx.update(routeServiceKeys).set({ keyHint: 'toolong' })),
      /route_service_keys_hint_short/,
    );
    expect(
      await w.inOrg((tx) => deleteRouteKey(tx, w.org.orgId, 'openrouteservice', w.org.userId)),
    ).toBe(true);
    expect(
      await w.inOrg((tx) => deleteRouteKey(tx, w.org.orgId, 'openrouteservice', w.org.userId)),
    ).toBe(false);
    const trail = await w.audit('openrouteservice');
    expect(trail.map((e) => e.action)).toEqual([
      'route_service_key.saved',
      'route_service_key.saved',
      'route_service_key.removed',
    ]);
    expect(JSON.stringify(trail)).not.toMatch(/sealed/);
  });
});

describe('saved routes (FR-CAP-16, Q55)', () => {
  const acme = { label: 'Acme HQ, Omaha, NE, USA', longitude: '-95.932468', latitude: '41.261511' };

  it('keeps a member’s routes, each name once, with their stops and picked places, the trail without addresses', async () => {
    const w = await workspace('saved-routes');
    const as = <T>(work: Parameters<typeof withOrg<T>>[2]) => w.as(w.owner, work);
    const saved = await as((tx) =>
      saveRoute(
        tx,
        w.org.orgId,
        w.owner.memberId,
        null,
        {
          name: 'Office → Acme',
          stops: ['1520 Harney St, Omaha, NE', { address: 'Acme HQ, 1200 Dodge St', pin: acme }],
          roundTrip: true,
        },
        w.org.userId,
      ),
    );
    if (saved.status !== 'saved') throw new Error(saved.status);
    expect(await as((tx) => listSavedRoutes(tx, w.owner.memberId))).toEqual([
      {
        id: saved.route.id,
        name: 'Office → Acme',
        roundTrip: true,
        stops: [
          { address: '1520 Harney St, Omaha, NE', pin: null },
          { address: 'Acme HQ, 1200 Dodge St', pin: acme },
        ],
      },
    ]);
    const save = (routeId: string | null, input: Parameters<typeof saveRoute>[4]) =>
      as((tx) => saveRoute(tx, w.org.orgId, w.owner.memberId, routeId, input, w.org.userId));
    expect(await save(null, { name: 'office → ACME', stops: ['A', 'B'] })).toEqual({
      status: 'taken',
    });
    expect(await save(saved.route.id, { name: 'Office → Acme' })).toMatchObject({
      status: 'unchanged',
    });
    const changed = await save(saved.route.id, {
      name: 'Acme loop',
      stops: ['1520 Harney St, Omaha, NE', 'Acme HQ, 1200 Dodge St', 'Eppley Airfield'],
    });
    expect(changed).toMatchObject({ status: 'saved', route: { name: 'Acme loop' } });
    expect((await as((tx) => listSavedRoutes(tx, w.owner.memberId)))[0]?.stops).toHaveLength(3);

    expect(
      await as((tx) =>
        removeRoute(tx, w.org.orgId, w.owner.memberId, saved.route.id, w.org.userId),
      ),
    ).toBe(true);
    // Its stops go with it.
    expect(await w.inOrg((tx) => tx.select().from(savedRouteStops))).toEqual([]);
    const trail = await w.audit(saved.route.id);
    expect(trail.map((e) => e.action)).toEqual([
      'saved_route.added',
      'saved_route.changed',
      'saved_route.removed',
    ]);
    expect(trail[1]?.payload).toMatchObject({
      name: { from: 'Office → Acme', to: 'Acme loop' },
      stops: 3,
      stopsChanged: true,
    });
    expect(JSON.stringify(trail)).not.toMatch(/Harney|Dodge/);
  });

  it('shows and changes only a member’s own routes, and keeps a route’s rules in the database', async () => {
    const w = await workspace('saved-routes-own');
    const jordan = await w.colleague();
    const theirs = await w.as(jordan, (tx) =>
      saveRoute(
        tx,
        w.org.orgId,
        jordan.memberId,
        null,
        { name: 'Mine', stops: ['A', 'B'] },
        w.org.userId,
      ),
    );
    if (theirs.status !== 'saved') throw new Error(theirs.status);
    expect(await w.as(w.owner, (tx) => listSavedRoutes(tx, w.owner.memberId))).toEqual([]);
    expect(
      await w.as(w.owner, (tx) =>
        saveRoute(
          tx,
          w.org.orgId,
          w.owner.memberId,
          theirs.route.id,
          { name: 'Taken' },
          w.org.userId,
        ),
      ),
    ).toEqual({ status: 'missing' });
    expect(
      await w.as(w.owner, (tx) =>
        removeRoute(tx, w.org.orgId, w.owner.memberId, theirs.route.id, w.org.userId),
      ),
    ).toBe(false);
    await expectDbError(
      w.as(w.owner, (tx) =>
        tx.update(savedRoutes).set({ name: 'Taken' }).where(eq(savedRoutes.id, theirs.route.id)),
      ),
      /own_records/,
    );
    await expectDbError(
      w.inOrg((tx) =>
        tx.update(savedRoutes).set({ name: '' }).where(eq(savedRoutes.id, theirs.route.id)),
      ),
      /saved_routes_name_length/,
    );
    await expectDbError(
      w.inOrg((tx) =>
        tx
          .update(savedRouteStops)
          .set({ label: 'Somewhere' })
          .where(eq(savedRouteStops.routeId, theirs.route.id)),
      ),
      /saved_route_stops_place_whole/,
    );
  });
});
