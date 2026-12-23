/**
 * The bench API for the signed-in end-to-end checks (#54). The real API (`createHttpApp`) on a
 * database of its own, seeded through the API itself and the real reading workflow with
 * scripted model answers, so every screen can be opened in each state it can be in:
 *
 *   DATABASE_URL=postgres://… pnpm exec tsx e2e/bench/server.ts
 *
 * DATABASE_URL is a Postgres superuser connection, as for the integration tests. The bench
 * signs a request in as whoever its bearer token names and calls no AI provider. Receipt
 * images are drawn here, never taken from real receipts. Playwright starts it.
 */
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { deflateSync } from 'node:zlib';
import {
  createHttpApp,
  dbApprovalStore,
  createSecretBox,
  dbAuditStore,
  dbCardStore,
  dbCategoryStore,
  dbCompanyPaidStore,
  dbCorrectionStore,
  dbRefundStore,
  dbExpenseStore,
  dbReceiptStore,
  dbHomeStore,
  dbItemizedStore,
  dbOrganizationStore,
  dbMileageRateStore,
  dbMileageStore,
  dbModelSettingsStore,
  dbNotificationStore,
  dbReimbursementStore,
  dbPeopleStore,
  dbReportStore,
  dbRouteKeyStore,
  dbRouteMileageStore,
  dbTripStore,
  dbUnfiledEmailStore,
  dbWorkspaceStore,
  ORG_FEATURE_KEYS,
  vapidKeys,
} from '@expensewise/api';
import {
  createDatabase,
  findMemberships,
  recordInboundEmail,
  ROUTE_MEASURE_REQUESTED,
  runReportSchedule,
  setRolePasswords,
  withOrg,
} from '@expensewise/db';
import { derivedId, IRS_BUSINESS_RATES_THROUGH } from '@expensewise/domain';
import { runMigrations } from '@expensewise/db/migrate';
import {
  COMPARISON_MODELS,
  FALLBACK_MODEL,
  type ModelId,
  type StatementReader,
} from '@expensewise/extraction';
import {
  asReading,
  cardStatementReadingPorts,
  conversionPorts,
  convertOrganization,
  readStatement,
  measureRoute,
  placeSuggester,
  readWith,
  receiptReadingPorts,
  routeMeasuringPorts,
  settleReading,
} from '@expensewise/workflows';
import { BENCH_PORT, benchDay, E2E_USER, type MainPathWalker, type Seeded } from './config';

const baseUrl = process.env.DATABASE_URL;
if (!baseUrl) {
  console.error('The bench needs DATABASE_URL, a Postgres superuser connection (pnpm db:up).');
  process.exit(1);
}
const withDatabase = (url: string, database: string, user?: string, password?: string) => {
  const u = new URL(url);
  u.pathname = `/${database}`;
  if (user && password) {
    u.username = user;
    u.password = password;
  }
  return u.toString();
};

// One bench database at a time: earlier runs' are dropped first.
const database = `e2e_bench_${randomBytes(4).toString('hex')}`;
const admin = createDatabase(baseUrl);
const stale = await admin.pool.query<{ datname: string }>(
  `select datname from pg_database where datname like 'e2e_bench_%'`,
);
for (const { datname } of stale.rows) {
  await admin.pool.query(`DROP DATABASE IF EXISTS ${datname} WITH (FORCE)`);
}
await admin.pool.query(`CREATE DATABASE ${database}`);
await admin.pool.end();

const ownerUrl = withDatabase(baseUrl, database);
await runMigrations(ownerUrl);
// The integration tests' passwords: roles are shared by every database on the server.
const APP_PASSWORD = 'expensewise-app-test-password';
const owner = createDatabase(ownerUrl);
const client = await owner.pool.connect();
try {
  await setRolePasswords(client, {
    expensewise_app: APP_PASSWORD,
    expensewise_relay: 'expensewise-relay-test-password',
  });
} finally {
  client.release();
  await owner.pool.end();
}
const { db } = createDatabase(withDatabase(baseUrl, database, 'expensewise_app', APP_PASSWORD));

/** A grey receipt-shaped PNG with dark rows for lines of text, distinct per seed. */
function receiptImage(seed: string, width = 320, height = 640): Uint8Array {
  const row = (y: number) => {
    const line = y > 40 && y % 28 < 9 && y < height - 60;
    const ink = line && (y * 7 + seed.length * 13) % 5 !== 0;
    return Buffer.concat([
      Buffer.from([0]),
      Buffer.alloc(width, ink ? 70 : 248)
        .fill(248, 0, 24)
        .fill(248, width - 24),
    ]);
  };
  const raw = Buffer.concat(Array.from({ length: height }, (_, y) => row(y)));
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    return Buffer.concat([length, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 0, 0, 0, 0], 8); // 8-bit greyscale
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0)),
      // After the image ends: makes each seeded receipt's file, and its hash, its own.
      Buffer.from(seed),
    ]),
  );
}

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const files = new Map<string, Uint8Array>();
const store = {
  signedUpload: (path: string) => Promise.resolve({ path, token: 'bench' }),
  signedDownloadUrl: (path: string) =>
    Promise.resolve(`http://127.0.0.1:${BENCH_PORT}/files/${encodeURIComponent(path)}`),
  download: (path: string) => Promise.resolve(files.get(path) ?? null),
  save: (path: string, bytes: Uint8Array) => {
    files.set(path, bytes);
    return Promise.resolve();
  },
  remove: (path: string) => {
    files.delete(path);
    return Promise.resolve();
  },
};

/** What each model answers for a receipt: a reading, or nothing usable. */
type Script = Partial<Record<string, Record<string, unknown> | 'refuse'>>;
const scripts = new Map<string, Script>();
/**
 * Receipts read under the organization's AI model settings (FR-INT-16), in this order: the
 * primary, then each back-up only while the ones before it read nothing. Empty: every model off.
 */
const orders = new Map<string, ModelId[]>();
/** What the next receipt captured in the app reads as, by organization, for the main path's walk. */
const nextReading = new Map<string, Script>();

const reading = (
  merchant: string,
  date: string,
  currency: string,
  total: string,
  more: Record<string, unknown> = {},
) => ({
  documentType: 'receipt',
  merchant: { name: merchant, confidence: 'high' },
  date: { value: date, confidence: 'high' },
  currency: { code: currency, confidence: 'high' },
  total: { value: total, confidence: 'high' },
  subtotal: null,
  fees: [],
  taxes: [],
  tip: null,
  cardLastFour: null,
  time: null,
  address: null,
  lineItems: [],
  ...more,
});
const both = (r: Record<string, unknown>): Script => ({
  [COMPARISON_MODELS[0]]: r,
  [COMPARISON_MODELS[1]]: r,
});

/**
 * OpenRouteService as the bench answers it (ADR-0039): the addresses it knows, and each leg's
 * distance by the stops it joins. The bench never calls the real service.
 */
const ROUTE_PLACES: Record<string, [number, number, string]> = {
  '1520 Harney St, Omaha, NE': [-95.936117, 41.257163, '1520 Harney Street, Omaha, NE, USA'],
  'Acme HQ, 1200 Dodge St, Omaha, NE': [-95.932468, 41.261511, '1200 Dodge Street, Omaha, NE, USA'],
  'Eppley Airfield, Omaha, NE': [-95.894069, 41.303166, 'Eppley Airfield, Omaha, NE, USA'],
};
const ROUTE_LEGS = [9400.4, 52399.5, 60000];
const openRouteServiceFake = (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const json = (body: unknown) => Promise.resolve(Response.json(body, { status: 200 }));
  if (url.pathname === '/geocode/autocomplete') {
    // Suggestions for a stop (ADR-0052): Eppley Airfield for "epp…", and nothing else.
    const typed = (url.searchParams.get('text') ?? '').toLowerCase();
    return json({
      type: 'FeatureCollection',
      features: typed.startsWith('epp')
        ? [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [-95.894069, 41.303166] },
              properties: {
                layer: 'venue',
                name: 'Eppley Airfield',
                housenumber: '4501',
                street: 'Abbott Drive',
                label: 'Eppley Airfield, Omaha, NE, USA',
              },
            },
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [-95.888412, 41.300301] },
              properties: {
                layer: 'venue',
                name: 'Eppley Airfield Parking',
                street: 'Abbott Drive',
                label: 'Eppley Airfield Parking, Omaha, NE, USA',
              },
            },
          ]
        : [],
    });
  }
  if (url.pathname === '/geocode/search') {
    const found = ROUTE_PLACES[url.searchParams.get('text') ?? ''];
    return json({
      type: 'FeatureCollection',
      features: found
        ? [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [found[0], found[1]] },
              properties: { label: found[2] },
            },
          ]
        : [],
    });
  }
  const { coordinates = [] } = JSON.parse(typeof init?.body === 'string' ? init.body : '{}') as {
    coordinates?: unknown[];
  };
  return json({
    routes: [
      { segments: coordinates.slice(1).map((_, i) => ({ distance: ROUTE_LEGS[i] ?? 5000 })) },
    ],
  });
};
const measuring = routeMeasuringPorts({
  db,
  routeKey: () => Promise.resolve({ key: 'ors-bench-key-0000-wxyz' }),
  service: { fetch: openRouteServiceFake },
});

/** The real reading and route-measuring workflows, with each answer scripted. */
async function dispatch(
  events: readonly { orgId: string; outboxId: string; topic?: string; payload: unknown }[],
): Promise<void> {
  for (const event of events) {
    if (event.topic === ROUTE_MEASURE_REQUESTED) {
      const { expenseId } = event.payload as { expenseId: string };
      const request = { orgId: event.orgId, expenseId, requestId: event.outboxId };
      const outcome = await measureRoute(measuring, request);
      if (outcome !== 'stale') await measuring.settle(request, outcome);
      continue;
    }
    const { receiptId } = event.payload as { receiptId: string };
    const upNext = nextReading.get(event.orgId);
    if (upNext) {
      nextReading.delete(event.orgId);
      scripts.set(receiptId, upNext);
      orders.set(receiptId, [COMPARISON_MODELS[0]]);
    }
    const script = scripts.get(receiptId);
    if (!script) continue; // left reading
    const ports = {
      ...receiptReadingPorts({ db, files: store, providerKey: () => Promise.resolve('no_key') }),
      extractor: (_orgId: string, model: string) =>
        Promise.resolve({
          model,
          extract: () => {
            const answer = script[model];
            const usable = answer && answer !== 'refuse';
            return Promise.resolve({
              outcome: usable ? 'extracted' : 'refused',
              extraction: usable ? answer : null,
              model,
              promptVersion: 'bench',
              latencyMs: model === COMPARISON_MODELS[0] ? 2100 : 5400,
              usage: {
                inputTokens: 1800,
                outputTokens: 320,
                cacheReadTokens: 0,
                cacheWriteTokens: 0,
              },
              costNanoUsd: 2_600_000n,
            });
          },
        }),
    } as unknown as Parameters<typeof readWith>[0];
    const request = { orgId: event.orgId, receiptId, requestId: event.outboxId };
    const order = orders.get(receiptId);
    if (order) {
      for (const [i, model] of order.entries()) {
        const role = i === 0 ? 'primary' : 'backup';
        const outcome = await readWith(ports, request, model, 'image/png', { role });
        if (outcome === 'confident' || outcome === 'unsure') break;
      }
      await settleReading(ports, request, undefined, { mode: 'primary', order });
      continue;
    }
    const outcomes = [];
    for (const model of COMPARISON_MODELS) {
      outcomes.push(await readWith(ports, request, model, 'image/png'));
    }
    if (outcomes.every((o) => o === 'failed') && script[FALLBACK_MODEL]) {
      await readWith(ports, request, FALLBACK_MODEL, 'image/png');
    }
    await settleReading(ports, request);
  }
}

const app = createHttpApp({
  version: 'bench',
  verifyToken: (token) =>
    Promise.resolve({
      userId: token,
      email: `${token}@example.com`,
      // Past the second factor, as the owner who switched it on must be (F-11): every feature
      // is switched on below, the second factor too, and admin changes then need it.
      assuranceLevel: 'aal2',
      sessionId: 'bench',
      issuedAt: new Date(),
    }),
  workspace: dbWorkspaceStore(db),
  organization: dbOrganizationStore(db),
  receipts: dbReceiptStore(db),
  expenses: dbExpenseStore(db),
  trips: dbTripStore(db),
  mileage: dbMileageStore(db),
  mileageRates: dbMileageRateStore(db),
  routeMileage: dbRouteMileageStore(db),
  routeKeys: dbRouteKeyStore(db),
  home: dbHomeStore(db),
  people: dbPeopleStore(db),
  reports: dbReportStore(db),
  approvals: dbApprovalStore(db),
  audit: dbAuditStore(db),
  categories: dbCategoryStore(db),
  itemized: dbItemizedStore(db),
  cards: dbCardStore(db),
  companyPaid: dbCompanyPaidStore(db),
  refunds: dbRefundStore(db),
  corrections: dbCorrectionStore(db),
  modelSettings: dbModelSettingsStore(db),
  reimbursement: dbReimbursementStore(db),
  emails: dbUnfiledEmailStore(db),
  // A device is allowed for real; nothing is sent from the bench, which runs no sweep.
  notifications: dbNotificationStore(db),
  pushPublicKey: vapidKeys('bench-only-secret-0123456789').publicKey,
  files: store,
  dispatch,
  secrets: createSecretBox('bench-only-secret-0123456789'),
  verifyProviderKey: () => Promise.resolve({ ok: true, authScheme: 'api_key' }),
  verifyRouteKey: () => Promise.resolve({ ok: true }),
  // The stand-in OpenRouteService takes any key: the one saved below isn't read again here.
  suggestPlaces: placeSuggester({
    routeKey: () => Promise.resolve({ key: 'bench' }),
    service: { fetch: openRouteServiceFake },
  }),
});

/** Calls the API as `user`, whom the bench signs in by name. */
async function callAs<T>(user: string, method: string, path: string, body?: unknown): Promise<T> {
  const res = await app.request(`/api${path}`, {
    method,
    headers: {
      authorization: `Bearer ${user}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (res.status >= 400) throw new Error(`${method} ${path} answered ${res.status}: ${text}`);
  return (text ? JSON.parse(text) : undefined) as T;
}
const call = <T>(method: string, path: string, body?: unknown) =>
  callAs<T>(E2E_USER, method, path, body);

// Every date counts from today, the bench's day 0 (benchDay). As the dates were first written,
// on Oct 9, 2026, the Omaha trip ran from 10 to 8 days before it and Frankfurt was a month off.
const today = new Date().toISOString().slice(0, 10);
const day = (offset: number) => benchDay(today, offset);
/** The day as a receipt or a card's transaction list prints it: MM/DD/YYYY, or MM/DD/YY. */
const printed = (offset: number, year: 'full' | 'short' = 'full') => {
  const [y, m, d] = day(offset).split('-') as [string, string, string];
  return `${m}/${d}/${year === 'full' ? y : y.slice(2)}`;
};

// The organization, a key, trips, receipts in every state, and expenses changed by hand.
const { organization } = await call<{ organization: { id: string } }>(
  'POST',
  '/v1/me/organization',
);
await call('PUT', '/v1/settings/ai-providers/anthropic', { apiKey: 'sk-ant-bench-0000-wxyz' });
// Every feature is switched on, as the owner would after checking it (ADR-0032), so each
// flagged screen is checked here too.
for (const key of ORG_FEATURE_KEYS) {
  await call('PUT', `/v1/settings/features/${key}`, { enabled: true });
}

// People (#29): Sam joined by a link, and a link for Jordan not used yet. Another
// organization's owner sent Riley a link, which Riley's own work stops Riley joining, and
// revoked a second one.
type Made = { token: string; invite: { id: string } };
const sam = await call<Made>('POST', '/v1/settings/people/invites', {
  role: 'member',
  label: 'Sam',
});
await callAs('sam', 'POST', '/v1/invites/accept', { token: sam.token });
await call('POST', '/v1/settings/people/invites', { role: 'approver', label: 'Jordan' });
await callAs('morgan', 'POST', '/v1/me/organization');
await callAs('morgan', 'PUT', '/v1/settings/features/team.invites', { enabled: true });
const join = await callAs<Made>('morgan', 'POST', '/v1/settings/people/invites', {
  role: 'finance_admin',
});
const revoked = await callAs<Made>('morgan', 'POST', '/v1/settings/people/invites', {
  role: 'member',
});
await callAs('morgan', 'DELETE', `/v1/settings/people/invites/${revoked.invite.id}`);

const trip = (body: Record<string, string>) => call<{ id: string }>('POST', '/v1/trips', body);
const trips = {
  omaha: await trip({
    name: 'Q4 Architect Meeting',
    purpose: 'Quarterly architecture review',
    primaryCity: 'Omaha, NE',
    startDate: day(-10),
    endDate: day(-8),
  }),
  houston: await trip({
    name: 'Houston · Acme onsite',
    purpose: 'Client onsite',
    primaryCity: 'Houston',
    startDate: day(-17),
    endDate: day(-14),
  }),
  long: await trip({
    name: 'Northern California customer advisory board and partner summit week',
    purpose:
      'Customer advisory board, partner summit and two days of executive briefings with the regional leadership team',
    primaryCity: 'Half Moon Bay, California',
    startDate: day(11),
    endDate: day(14),
  }),
  empty: await trip({ name: 'Frankfurt', startDate: day(31), endDate: day(34) }),
  // Everything on it Ready: it is moved to a report of its own, and closed.
  chicago: await trip({
    name: 'Chicago · partner review',
    primaryCity: 'Chicago',
    startDate: day(-38),
    endDate: day(-36),
  }),
};

const receipts: Record<string, string> = {};
async function capture(
  name: string,
  source: 'camera' | 'upload',
  script?: Script,
  order?: ModelId[],
) {
  const bytes = receiptImage(name);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const described = { contentType: 'image/png', byteSize: bytes.length, sha256 };
  const ticket = await call<{ receiptId: string; path: string }>(
    'POST',
    '/v1/receipts/uploads',
    described,
  );
  files.set(ticket.path, bytes);
  if (script) scripts.set(ticket.receiptId, script);
  if (order) orders.set(ticket.receiptId, order);
  await call('POST', '/v1/receipts', { id: ticket.receiptId, source, ...described });
  receipts[name] = ticket.receiptId;
}
const [haiku, sonnet] = COMPARISON_MODELS;
/** The line of the receipt each field was read from, as a model asked for them answers (GAP-14). */
const linesOf = (lines: Partial<Record<string, string>>) => ({
  sources: {
    merchant: null,
    date: null,
    time: null,
    address: null,
    currency: null,
    total: null,
    subtotal: null,
    taxes: null,
    tip: null,
    fees: null,
    cardLastFour: null,
    ...lines,
  },
});
await capture(
  'coffee',
  'camera',
  both(
    reading(
      'Blue Bottle Coffee',
      day(-9),
      'USD',
      '6.50',
      linesOf({
        merchant: 'BLUE BOTTLE COFFEE',
        date: `${printed(-9)} 08:12 AM`,
        currency: 'USD $',
        total: 'TOTAL .................. $6.50',
      }),
    ),
  ),
);
await capture('folio', 'upload', {
  [haiku]: reading('The Ritz-Carlton, Half Moon Bay', day(-8), 'USD', '1284.37', {
    documentType: 'hotel_folio',
  }),
  [sonnet]: reading('The Ritz-Carlton Half Moon Bay — Folio 88213-A', day(-8), 'USD', '1248.37', {
    documentType: 'hotel_folio',
    taxes: [{ label: 'Occupancy tax', value: '147.00', confidence: 'high' }],
  }),
});
// When and where a ride was bought, as its receipt prints them (FR-INT-17).
const eppley = {
  time: { value: '18:42', confidence: 'high' },
  address: {
    printed: 'Eppley Airfield, 4501 Abbott Dr, Omaha, NE 68110',
    city: 'Omaha',
    region: 'NE',
    country: 'US',
    confidence: 'high',
  },
};
// A ride: its booking fee and airport surcharge are neither tax nor tip, and still add up.
await capture(
  'uber',
  'camera',
  both(
    reading('Uber', day(-9), 'USD', '31.45', {
      ...eppley,
      documentType: 'ride_receipt',
      subtotal: { value: '25.20', confidence: 'high' },
      fees: [
        { label: 'Booking Fee', value: '2.75', confidence: 'high' },
        { label: 'Airport Surcharge', value: '1.50', confidence: 'high' },
      ],
      tip: { value: '2.00', confidence: 'high' },
    }),
  ),
);
// The same ride sent again: read alike, at the same time and place, so it is held as an
// exact copy (FR-INT-18, ADR-0031).
await capture(
  'uberAgain',
  'upload',
  both(
    reading('Uber Technologies Inc.', day(-9), 'USD', '31.45', {
      ...eppley,
      documentType: 'ride_receipt',
      subtotal: { value: '25.20', confidence: 'high' },
      fees: [
        { label: 'Booking Fee', value: '2.75', confidence: 'high' },
        { label: 'Airport Surcharge', value: '1.50', confidence: 'high' },
      ],
      tip: { value: '2.00', confidence: 'high' },
    }),
  ),
);
// A dinner's itemized bill, then the card slip with the tip five minutes on: held as a
// possible duplicate, its total different (ADR-0031).
const juniper = (time: string) => ({
  time: { value: time, confidence: 'high' },
  address: {
    printed: '1520 Harney St, Omaha, NE 68102',
    city: 'Omaha',
    region: 'NE',
    country: 'US',
    confidence: 'high',
  },
});
await capture(
  'dinner',
  'camera',
  both(reading('Juniper & Rye', day(-10), 'USD', '84.50', juniper('19:58'))),
);
await capture(
  'dinnerSlip',
  'camera',
  both(
    reading('Juniper & Rye', day(-10), 'USD', '101.40', {
      ...juniper('20:03'),
      tip: { value: '16.90', confidence: 'high' },
    }),
  ),
);
await capture('steak', 'camera', {
  [haiku]: reading('Pappas Bros. Steakhouse', day(-16), 'USD', '93.10', {
    tip: { value: '0', confidence: 'low' },
  }),
  [sonnet]: reading('Pappas Bros. Steakhouse', day(-16), 'USD', '98.10'),
});
await capture(
  'lufthansa',
  'upload',
  both(reading('Lufthansa', day(-11), 'EUR', '412.80', { documentType: 'airline_ticket' })),
);
await capture('fallback', 'upload', {
  [haiku]: 'refuse',
  [sonnet]: 'refuse',
  [FALLBACK_MODEL]: reading('Verve Coffee Roasters', day(-7), 'USD', '12.25'),
});
await capture('failed', 'camera', { [haiku]: 'refuse', [sonnet]: 'refuse' });
// Read alike and with confidence, but the parts miss the tip, and a date a week from now.
await capture(
  'sums',
  'camera',
  both(
    reading('Bayside Grill', day(-15), 'USD', '58.43', {
      subtotal: { value: '45.50', confidence: 'high' },
      taxes: [{ label: 'Sales tax', value: '4.43', confidence: 'high' }],
    }),
  ),
);
await capture('future', 'upload', both(reading('Hyatt Regency Omaha', day(7), 'USD', '212.40')));
// An order confirmation: read with confidence, and still a summary, so it waits (Q10).
await capture(
  'summary',
  'upload',
  both(reading('Amazon.com', day(-10), 'USD', '86.97', { documentType: 'purchase_summary' })),
);
await capture('processing', 'upload');
// Read under the AI model settings (FR-INT-16): Ready on one confident reading by the primary;
// a back-up's unsure reading when the primary couldn't; and nothing read, every model off.
await capture(
  'primaryRead',
  'camera',
  { [sonnet]: reading('Verve Coffee Roasters', day(-9), 'USD', '9.75') },
  [sonnet, haiku],
);
await capture(
  'backupRead',
  'camera',
  {
    [sonnet]: 'refuse',
    [haiku]: reading('Upstream Brewing Company', day(-9), 'USD', '41.20', {
      total: { value: '41.20', confidence: 'low' },
    }),
  },
  [sonnet, haiku],
);
await capture('notRead', 'upload', {}, []);
// A ride in Chicago, and a lunch on no trip: a local expense, Ready, given a reason below.
await capture('chicago', 'camera', both(reading('Lyft', day(-37), 'USD', '24.60')));
// A garage ticket read alike and Ready, its merchant then corrected with a tap (GAP-14).
await capture(
  'parking',
  'camera',
  both(
    reading(
      'SP+ Parking',
      day(-10),
      'USD',
      '18.00',
      linesOf({
        merchant: 'SP+ PARKING / GARAGE 114',
        date: `ENTRY ${printed(-10, 'short')} 07:58 / EXIT ${printed(-10, 'short')} 17:41`,
        total: 'AMOUNT PAID $18.00',
      }),
    ),
  ),
);
await capture('lunch', 'camera', both(reading('Zuni Café', day(-12), 'USD', '48.20')));
// Journeys and stays (FR-INT-20, FR-INT-21), read as a model asked for them answers: a ride
// with its pickup and drop-off, a flight with its airports, a folio with its stay, and a
// folio whose dates can't be right, which needs a look rather than a wrong count of nights.
const end = (value: string) => ({ value, confidence: 'high' });
await capture(
  'ride',
  'camera',
  both(
    reading('Lyft', day(-9), 'USD', '18.40', {
      documentType: 'ride_receipt',
      journey: { from: end('Hilton Omaha, 1001 Cass St'), to: end('1520 Harney St') },
      stay: null,
    }),
  ),
);
await capture(
  'flight',
  'upload',
  both(
    reading('United Airlines', day(-10), 'USD', '389.20', {
      documentType: 'airline_ticket',
      // The day it departs (FR-EXP-19, #94): the expense files to its trip by it.
      journey: { from: end('SFO'), to: end('OMA'), departs: end(day(-10)) },
      stay: null,
    }),
  ),
);
await capture(
  'stay',
  'upload',
  both(
    reading('Hilton Omaha', day(-8), 'USD', '412.60', {
      documentType: 'hotel_folio',
      journey: null,
      stay: { checkIn: end(day(-10)), checkOut: end(day(-8)) },
    }),
  ),
);
await capture(
  'stayUnsure',
  'upload',
  both(
    reading('Embassy Suites Omaha Downtown', day(-9), 'USD', '236.80', {
      documentType: 'hotel_folio',
      journey: null,
      stay: { checkIn: end(day(-8)), checkOut: end(day(-9)) },
    }),
  ),
);
// A hotel folio read line by line (FR-INT-22), on the Omaha trip; and a bistro bill whose lines
// miss its subtotal, so they can't be left out or split by line (ADR-0041).
await capture(
  'folioLines',
  'upload',
  both(
    reading('Hotel Indigo Omaha', day(-8), 'USD', '1129.10', {
      documentType: 'hotel_folio',
      subtotal: { value: '985.50', confidence: 'high' },
      taxes: [{ label: 'Occupancy tax', value: '128.12', confidence: 'high' }],
      fees: [{ label: 'Resort fee', value: '15.48', confidence: 'high' }],
      lineItems: [
        { description: 'Room, 2 nights', quantity: '2', amount: '898.00' },
        { description: 'Minibar', quantity: null, amount: '18.50' },
        { description: 'Room service', quantity: null, amount: '46.00' },
        { description: 'Valet parking', quantity: null, amount: '23.00' },
      ],
    }),
  ),
);
await capture(
  'linesShort',
  'camera',
  both(
    reading('Harney Street Bistro', day(-9), 'USD', '58.43', {
      subtotal: { value: '45.50', confidence: 'high' },
      taxes: [{ label: 'Sales tax', value: '4.43', confidence: 'high' }],
      tip: { value: '8.50', confidence: 'high' },
      lineItems: [
        { description: 'Steak frites', quantity: '1', amount: '29.00' },
        { description: 'Caesar salad', quantity: '1', amount: '13.50' },
      ],
    }),
  ),
);
// A folio on the Omaha trip read as printed (#92): each night's room and taxes, and two nights'
// parking with the one credit that reversed them, a line of its own that can't be left out.
const nightsTaxes = [
  { label: 'State occupancy tax', value: '13.23', confidence: 'high' },
  { label: 'City tax', value: '10.40', confidence: 'high' },
];
await capture(
  'folioCredit',
  'upload',
  both(
    reading('Hilton Garden Inn Omaha Downtown', day(-8), 'USD', '425.26', {
      documentType: 'hotel_folio',
      taxes: [...nightsTaxes, ...nightsTaxes],
      lineItems: [
        { description: 'Guest room', quantity: null, amount: '189.00' },
        { description: 'Overnight parking', quantity: null, amount: '34.00' },
        { description: 'Guest room', quantity: null, amount: '189.00' },
        { description: 'Overnight parking', quantity: null, amount: '34.00' },
        { description: 'Parking credit', quantity: null, amount: '-68.00' },
      ],
    }),
  ),
);

// An airline receipt of two purchases (FR-INT-23, #96): the ticket, and a seat upgrade bought
// later on a personal card, each with its own taxes and fees; the expense takes the ticket's
// date, and the upgrade can be left out whole.
const purchase = (n: number, label: string, value: string) => ({
  label,
  value,
  confidence: 'high',
  purchase: n,
});
await capture(
  'seatUpgrade',
  'upload',
  both(
    reading('Delta Air Lines', day(-12), 'USD', '487.13', {
      documentType: 'airline_ticket',
      journey: { from: end('OMA'), to: end('SFO'), departs: end(day(-8)) },
      stay: null,
      taxes: [
        purchase(1, 'US transportation tax', '27.00'),
        purchase(2, 'US transportation tax', '5.93'),
      ],
      fees: [
        purchase(1, 'September 11 security fee', '5.60'),
        purchase(1, 'Passenger facility charge', '9.60'),
      ],
      lineItems: [
        { description: 'Airfare', quantity: null, amount: '360.00', purchase: 1 },
        { description: 'Comfort+, seat 14C', quantity: null, amount: '79.00', purchase: 2 },
      ],
      purchases: [
        {
          description: 'Ticket',
          date: end(day(-27)),
          cardLastFour: end('4417'),
          total: end('402.20'),
        },
        {
          description: 'Seat upgrade',
          date: end(day(-12)),
          cardLastFour: end('9921'),
          total: end('84.93'),
        },
      ],
    }),
  ),
);

// A confirmed correction, an expense edited away from its receipt, one put on a trip by hand.
await call('POST', `/v1/receipts/${receipts.steak}/confirm`, {
  model: sonnet,
  corrections: { tip: '15.00', total: '108.10' },
});
await call('POST', `/v1/receipts/${receipts.parking}/corrections`, {
  corrections: { merchant: 'SP+ Parking — Omaha Civic Center Garage' },
});
const expenseOf = async (name: string) =>
  (await call<{ expenseId: string }>('GET', `/v1/receipts/${receipts[name]}`)).expenseId;
// It claims less than its receipt, saying why, as approval requires (FR-EXP-10).
await call('PATCH', `/v1/expenses/${await expenseOf('coffee')}`, {
  amount: '4.25',
  merchant: 'Blue Bottle Coffee — Oxbow Public Market',
});
await call('PUT', `/v1/expenses/${await expenseOf('coffee')}/claim-reason`, {
  reason: 'A pastry for a friend was on the same receipt.',
});
await call('PUT', `/v1/expenses/${await expenseOf('lufthansa')}/trip`, { tripId: trips.omaha.id });
// Categories and types (FR-EXP-11): the hotel folio's chosen by hand; the rest show a
// suggestion, or that they have none, such as the dinner at Juniper & Rye.
const catalog = await call<{
  categories: { id: string; name: string }[];
  types: { id: string; name: string }[];
}>('GET', '/v1/categories');
await call('PUT', `/v1/expenses/${await expenseOf('folio')}/category`, {
  categoryId: catalog.categories.find((c) => c.name === 'Travel')!.id,
  typeId: catalog.types.find((t) => t.name === 'Lodging')!.id,
});
// The folio read line by line: lodging, its room service split off to Meals (FR-EXP-15) and
// its minibar left out as personal (FR-EXP-16).
const folioLines = await expenseOf('folioLines');
await call('PUT', `/v1/expenses/${folioLines}/category`, {
  categoryId: catalog.categories.find((c) => c.name === 'Travel')!.id,
  typeId: catalog.types.find((t) => t.name === 'Lodging')!.id,
});
await call('PUT', `/v1/expenses/${folioLines}/split`, {
  basis: 'lines',
  lines: [
    {
      position: 3,
      categoryId: catalog.categories.find((c) => c.name === 'Meals')!.id,
      typeId: catalog.types.find((t) => t.name === 'Business meal')!.id,
    },
  ],
});
await call('PUT', `/v1/expenses/${folioLines}/lines/2/exclusion`, { reason: 'personal' });
// Paid by the company (#95): the United flight to Omaha is Airfare, which the organization's
// policy says the company pays directly, so it stays on the trip and its report, off the claim.
const airfare = catalog.types.find((t) => t.name === 'Airfare')!.id;
await call('PUT', `/v1/expenses/${await expenseOf('flight')}/category`, {
  categoryId: catalog.categories.find((c) => c.name === 'Travel')!.id,
  typeId: airfare,
});
await call('PUT', `/v1/settings/expense-types/${airfare}/company-pays`, { companyPays: true });

const expenses: Record<string, string> = {};
for (const name of Object.keys(receipts)) expenses[name] = await expenseOf(name);
// The drives are paid at the IRS rate, which the API refuses past the last day it is known for,
// as it does in production: the bench stops here until the next year's rate is added (#76).
if (day(-8) > IRS_BUSINESS_RATES_THROUGH) {
  throw new Error(
    `The bench's drives run to ${day(-8)}, past ${IRS_BUSINESS_RATES_THROUGH}, the last day the ` +
      'IRS business rate is known for. Add the next year’s rate in packages/domain/src/mileage.ts.',
  );
}
// A drive to the airport on the Omaha trip's first day (FR-CAP-03): it files to the trip.
expenses.mileage = (
  await call<{ id: string }>('POST', '/v1/mileage', {
    date: day(-10),
    destination: 'Eppley Airfield, Omaha',
    purpose: 'Drive to the airport for the Q4 architect meeting',
    miles: '38.4',
  })
).id;
// And the drive home on its last day, so Home shows that month's business miles (#73).
await call('POST', '/v1/mileage', {
  date: day(-8),
  destination: '12 Elm St, Omaha',
  purpose: 'Drive home from the airport after the Q4 architect meeting',
  miles: '36.15',
});
// The organization's own rate a mile from 23 days on, and the IRS rate again from 143 days on
// (Q28, #77), set after the drive, which keeps the IRS rate it was logged at.
await call('PUT', `/v1/settings/mileage-rates/${day(23)}`, { perMile: '0.65' });
await call('PUT', `/v1/settings/mileage-rates/${day(143)}`, { perMile: null });
// Route mileage (FR-CAP-04): the organization's OpenRouteService key, Riley's saved places,
// a round trip measured and claimed at more miles with a reason (Q33), and a drive with a stop
// that can't be found, which needs a look.
await call('PUT', '/v1/settings/mileage/route-key', { apiKey: 'ors-bench-key-0000-wxyz' });
await call('POST', '/v1/me/places', { name: 'Office', address: '1520 Harney St, Omaha, NE' });
await call('POST', '/v1/me/places', {
  name: 'Acme HQ',
  address: 'Acme HQ, 1200 Dodge St, Omaha, NE',
});
// A route Riley drives often, to log a drive from (FR-CAP-16).
await call('POST', '/v1/me/routes', {
  name: 'Office → Acme HQ',
  stops: ['1520 Harney St, Omaha, NE', 'Acme HQ, 1200 Dodge St, Omaha, NE'],
  roundTrip: true,
});
// Its end was picked from the suggestions (FR-CAP-14), so it is measured from exactly there.
const [airport] = (
  await call<{ places: { address: string; pick: string }[] }>(
    'POST',
    '/v1/mileage/place-suggestions',
    { text: 'eppley' },
  )
).places;
if (!airport) throw new Error('The bench suggested no place for the airport');
expenses.routeMeasured = (
  await call<{ id: string }>('POST', '/v1/mileage/routes', {
    date: day(-9),
    purpose: 'Client visit at Acme, then the airport',
    name: 'Acme visit and the airport',
    stops: [
      '1520 Harney St, Omaha, NE',
      'Acme HQ, 1200 Dodge St, Omaha, NE',
      { address: airport.address, pick: airport.pick },
    ],
    roundTrip: true,
  })
).id;
await call('PUT', `/v1/mileage/${expenses.routeMeasured}/route/miles`, {
  miles: '78',
  reason: 'Abbott Drive was closed, so I took the detour by the river',
});
expenses.routeNotFound = (
  await call<{ id: string }>('POST', '/v1/mileage/routes', {
    date: day(-9),
    purpose: 'Site visit for the Q4 architect meeting',
    stops: ['1520 Harney St, Omaha, NE', '9 Nowhere Lane, Omaha, NE'],
  })
).id;

// Reports (#23): the hourly schedule puts the trips that have ended, and the local expenses,
// on one open report; Chicago then moves to a report of its own, which closes.
await call('PUT', `/v1/expenses/${expenses.lunch}/justification`, {
  justification: 'Lunch with the Acme architecture team',
});
await runReportSchedule(db, organization.id, new Date());
const { reportId: closed } = await call<{ reportId: string }>(
  'PUT',
  `/v1/trips/${trips.chicago.id}/report`,
  { newReport: true },
);
await call('POST', `/v1/reports/${closed}/close`);
const open = (
  await call<{ trips: { id: string; reportId: string | null }[] }>('GET', '/v1/trips')
).trips.find((t) => t.id === trips.omaha.id)?.reportId;
if (!open) throw new Error('The schedule put no trip on a report');
// Approval (#24): Sam's drive goes on a report of its own, submitted to Riley, the only one
// who can approve it then. Casey then joins as an approver, Riley's own drive is submitted to
// Casey, and Casey returns it with the drive rejected.
const drive = (who: string, date: string, destination: string, purpose: string) =>
  callAs<{ id: string }>(who, 'POST', '/v1/mileage', { date, destination, purpose, miles: '14' });
const submitted = async (who: string, expenseId: string) => {
  const { reportId } = await callAs<{ reportId: string }>(
    who,
    'PUT',
    `/v1/expenses/${expenseId}/report`,
    { newReport: true },
  );
  await callAs(who, 'POST', `/v1/reports/${reportId}/close`);
  await callAs(who, 'POST', `/v1/reports/${reportId}/submit`);
  return reportId;
};
const samDrive = await drive('sam', day(-24), 'Acme HQ', 'Client visit at Acme');
const toApprove = await submitted('sam', samDrive.id);
const casey = await call<Made>('POST', '/v1/settings/people/invites', {
  role: 'approver',
  label: 'Casey',
});
await callAs('casey', 'POST', '/v1/invites/accept', { token: casey.token });
const officeDrive = await drive('riley', day(-23), 'The office', 'Drive to the office');
const returned = await submitted(E2E_USER, officeDrive.id);
await callAs('casey', 'POST', `/v1/reports/${returned}/return`, {
  comment: 'Claim client visits only: the office isn’t one',
  rejections: [{ expenseId: officeDrive.id, reason: 'A drive to your own office is commuting' }],
});
// Who approves whose reports (#86): Riley chooses Casey for Sam, after Sam's report went to
// Riley, where it stays. Riley chose Sam for Riley's own while Sam was an approver; Sam is a
// member again, so Riley's go to Casey, as Automatic finds, and People says so.
const { people: listed } = await call<{ people: { id: string; name: string; you: boolean }[] }>(
  'GET',
  '/v1/settings/people',
);
const personId = (found: { id: string } | undefined) => {
  if (!found) throw new Error('The bench is missing someone in People');
  return found.id;
};
const samId = personId(listed.find((p) => p.name === 'sam'));
const caseyId = personId(listed.find((p) => p.name === 'casey'));
const rileyId = personId(listed.find((p) => p.you));
await call('PUT', `/v1/settings/people/${samId}/approver`, { approverId: caseyId });
await call('PATCH', `/v1/settings/people/${samId}`, { role: 'approver' });
await call('PUT', `/v1/settings/people/${rileyId}/approver`, { approverId: samId });
await call('PATCH', `/v1/settings/people/${samId}`, { role: 'member' });

// The organization's details and its duplicate window (#63, #64), set after the reports so
// they open as they always have.
await call('PATCH', '/v1/settings/organization', {
  name: 'Acme Field Services',
  country: 'US',
  locale: 'en-US',
  timeZone: 'America/Chicago',
  address: '1520 Harney St, Suite 400\nOmaha, NE 68102',
  industry: 'Professional services',
  size: '2_10',
});
await call('PUT', '/v1/settings/duplicate-window', { minutes: 45 });

// The open report's flight in euros is converted to dollars (#62), with the ECB's rates for
// the days before it faked here: the bench never calls the real source.
const ecb = (url: string) => {
  const days = /startPeriod=(\d{4}-\d{2}-\d{2})&endPeriod=(\d{4}-\d{2}-\d{2})/.exec(url);
  const rows = days ? [`EXR.D.USD.EUR.SP00.A,D,USD,EUR,SP00,A,${days[2]},1.1723,A`] : [];
  const csv = [
    'KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE,OBS_STATUS',
    ...rows,
  ];
  return Promise.resolve(new Response(csv.join('\n'), { status: 200 }));
};
await convertOrganization(conversionPorts({ db, fetch: ecb as typeof fetch }), organization.id);
// Two emails from Riley's own address that filed nothing (#59), kept as the email workflow keeps
// them: one a mail system changed after it was signed, so nothing proved it was Riley's, and
// one with nothing in it to read.
const [riley] = await findMemberships(db, E2E_USER);
if (!riley) throw new Error('The bench has no membership for its user');
for (const [n, subject, status, senderProblem] of [
  [1, 'Fwd: Your Tuesday evening trip with Uber', 'unverified', 'signature_failed'],
  [2, 'Receipt', 'no_attachments', null],
] as const) {
  await withOrg(db, organization.id, (tx) =>
    recordInboundEmail(
      tx,
      organization.id,
      {
        id: derivedId(`bench-email:${n}`),
        memberId: riley.memberId,
        provider: 'bird',
        providerMessageId: `rem_bench_${n}`,
        fromAddress: `${E2E_USER}@example.com`,
        subject,
        sentAt: new Date(),
        status,
        senderProblem,
        bodyText: null,
      },
      [],
      E2E_USER,
    ),
  );
}

// Riley's corporate card (FR-CAP-10, FR-INT-24, #97). The Omaha trip's transaction list, as Access
// Online downloads it: the stay matches its expense on its own, and the ride, charged as its fare
// and its tip apart, matches its one receipt on its own with both (ADR-0051); the flight has no
// expense, a coffee is set aside as personal, a credit needs no receipt and the payment to the
// card is left out. The Lufthansa fare, in euros, is matched by hand to its dollar charge.
await call('POST', '/v1/card-statements/lists', {
  text: [
    'Transaction Date,Posting Date,Merchant Name,Amount,Card Number',
    `${printed(-11)},${printed(-10)},DELTA AIR 0062345678901 ATLANTA GA,402.20,XXXXXXXXXXXX4417`,
    `${printed(-11)},${printed(-9)},LUFTHANSA 2201234567890 FRANKFURT,483.94,XXXXXXXXXXXX4417`,
    `${printed(-10)},${printed(-9)},STARBUCKS STORE 2291 OMAHA NE,6.45,XXXXXXXXXXXX4417`,
    `${printed(-9)},${printed(-8)},LYFT *RIDE WED 6PM,15.40,XXXXXXXXXXXX4417`,
    `${printed(-9)},${printed(-8)},LYFT *RIDE WED 6PM,3.00,XXXXXXXXXXXX4417`,
    `${printed(-9)},${printed(-8)},HILTON OMAHA CREDIT,-20.00,XXXXXXXXXXXX4417`,
    `${printed(-8)},${printed(-7)},HILTON OMAHA,412.60,XXXXXXXXXXXX4417`,
    `${printed(-14)},${printed(-14)},PAYMENT - THANK YOU,-1000.00,XXXXXXXXXXXX4417`,
  ].join('\n'),
});
type CardView = { transactions: { id: string; merchant: string }[] };
const charges = (await call<CardView>('GET', '/v1/card-statements')).transactions;
const chargeOf = (merchant: string) => charges.find((t) => t.merchant.startsWith(merchant))!.id;
await call('PUT', `/v1/card-transactions/${chargeOf('STARBUCKS')}/set-aside`, {
  reason: 'personal',
});
await call('PUT', `/v1/card-transactions/${chargeOf('LUFTHANSA')}/expense`, {
  expenseId: expenses.lufthansa,
});
// The next month's statement as a PDF, read by the real statement workflow with a scripted answer
// whose lines miss the total it prints, so it waits for a look (US-CAP-07 AC5).
const statementPdf = new TextEncoder().encode('%PDF-1.7\nbench card statement\n');
const pdfDescribed = {
  byteSize: statementPdf.byteLength,
  sha256: createHash('sha256').update(statementPdf).digest('hex'),
};
const pdfTicket = await call<{ statementId: string; path: string }>(
  'POST',
  '/v1/card-statements/uploads',
  pdfDescribed,
);
files.set(pdfTicket.path, statementPdf);
await call('POST', '/v1/card-statements', { id: pdfTicket.statementId, ...pdfDescribed });
// The bench's statements are read by an OpenAI model, as an organization whose primary is one
// reads them (FR-INT-16, ADR-0050).
const statementModel: ModelId = FALLBACK_MODEL;
const statementPorts = {
  ...cardStatementReadingPorts({ db, files: store, providerKey: () => Promise.resolve('no_key') }),
  reader: () =>
    Promise.resolve({
      model: statementModel,
      read: () =>
        Promise.resolve({
          outcome: 'extracted' as const,
          statement: {
            cardStatement: true,
            issuer: 'U.S. Bank',
            cardLastFour: '4417',
            periodStart: day(-10),
            periodEnd: day(19),
            currency: 'USD',
            charges: '901.30',
            credits: null,
            transactions: [
              [day(-4), 'MARRIOTT HOUSTON MEDICAL CTR', '289.00'],
              [day(-3), 'UNITED 0162345678901 HOUSTON TX', '512.30'],
            ].map(([transactionDate, description, amount]) => ({
              transactionDate: transactionDate!,
              postedDate: null,
              description: description!,
              amount: amount!,
              reference: null,
              cardLastFour: null,
            })),
          },
          model: statementModel,
          version: 'statement-v1',
          latencyMs: 9000,
          usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
          costNanoUsd: 0n,
        }),
    } as unknown as StatementReader),
};
const statementRead = await readStatement(
  statementPorts,
  organization.id,
  pdfTicket.statementId,
  statementModel,
);
if (!statementRead || !('status' in statementRead) || statementRead.status !== 'needs_look')
  throw new Error('The bench statement should need a look');
await statementPorts.settle(organization.id, pdfTicket.statementId, asReading(statementRead));

// Each receipt reached the state it was scripted for, and each trip stands where it should
// against today: one that has ended on a report, one to come on none. Any drift, such as a
// reading too old for its upload, stops the bench here rather than leaving a screen checked in
// a state nobody meant.
const SCRIPTED: Record<string, string> = {
  coffee: 'extracted',
  folio: 'needs_review',
  uber: 'extracted',
  uberAgain: 'needs_review',
  dinner: 'extracted',
  dinnerSlip: 'needs_review',
  steak: 'extracted',
  lufthansa: 'extracted',
  fallback: 'needs_review',
  failed: 'failed',
  sums: 'needs_review',
  future: 'needs_review',
  summary: 'needs_review',
  processing: 'processing',
  primaryRead: 'extracted',
  backupRead: 'needs_review',
  notRead: 'needs_review',
  chicago: 'extracted',
  parking: 'extracted',
  lunch: 'extracted',
  ride: 'extracted',
  flight: 'extracted',
  stay: 'extracted',
  stayUnsure: 'needs_review',
  folioLines: 'extracted',
  linesShort: 'extracted',
  folioCredit: 'extracted',
  seatUpgrade: 'extracted',
};
const drift: string[] = [];
for (const [name, id] of Object.entries(receipts)) {
  const { status } = await call<{ status: string }>('GET', `/v1/receipts/${id}`);
  if (status !== SCRIPTED[name]) {
    drift.push(`receipt ${name} is ${status}, scripted as ${SCRIPTED[name] ?? 'nothing'}`);
  }
}
const onReports = new Map(
  (await call<{ trips: { id: string; reportId: string | null }[] }>('GET', '/v1/trips')).trips.map(
    (t) => [t.id, t.reportId !== null],
  ),
);
for (const [name, ended] of [
  ['omaha', true],
  ['houston', true],
  ['chicago', true],
  ['long', false],
  ['empty', false],
] as const) {
  if (onReports.get(trips[name].id) !== ended) {
    drift.push(`trip ${name} is ${ended ? 'on no report' : 'on a report'} on ${today}`);
  }
}
if (drift.length > 0) throw new Error(`The bench drifted from its script: ${drift.join('; ')}.`);

const seeded: Seeded = {
  today,
  trips: {
    omaha: trips.omaha.id,
    houston: trips.houston.id,
    long: trips.long.id,
    empty: trips.empty.id,
  },
  receipts,
  expenses,
  reports: { open, closed, toApprove, returned },
  invites: { join: join.token, revoked: revoked.token },
  charges: { delta: chargeOf('DELTA AIR') },
};

/**
 * A person of their own for one walk of the main path (US-UX-13): alone in their organization,
 * with every feature on, back from a trip whose report is open with its hotel already Ready.
 * What they capture next reads as `kind` says: a taxi read with confidence, or a dinner whose
 * total was read without the tip written on it. Each walk gets its own, so none meets another's.
 */
let walkers = 0;
async function mainPathWalker(kind: 'clean' | 'corrected'): Promise<MainPathWalker> {
  const user = `alex-${kind}-${++walkers}`;
  const as = <T>(method: string, path: string, body?: unknown) =>
    callAs<T>(user, method, path, body);
  const org = await as<{ organization: { id: string } }>('POST', '/v1/me/organization');
  for (const key of ORG_FEATURE_KEYS) {
    await as('PUT', `/v1/settings/features/${key}`, { enabled: true });
  }
  await as('PUT', '/v1/settings/ai-providers/anthropic', { apiKey: 'sk-ant-bench-0000-wxyz' });
  await as('POST', '/v1/trips', {
    name: 'Omaha · architecture review',
    purpose: 'Quarterly architecture review',
    primaryCity: 'Omaha, NE',
    startDate: day(-10),
    endDate: day(-8),
  });
  const bytes = receiptImage(user);
  const described = {
    contentType: 'image/png',
    byteSize: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
  };
  const ticket = await as<{ receiptId: string; path: string }>(
    'POST',
    '/v1/receipts/uploads',
    described,
  );
  files.set(ticket.path, bytes);
  nextReading.set(
    org.organization.id,
    both(reading('Hilton Omaha', day(-8), 'USD', '412.60', { documentType: 'hotel_folio' })),
  );
  await as('POST', '/v1/receipts', { id: ticket.receiptId, source: 'upload', ...described });
  const hotel = await as<{ status: string; expenseId: string }>(
    'GET',
    `/v1/receipts/${ticket.receiptId}`,
  );
  if (hotel.status !== 'extracted') throw new Error(`The walker's hotel is ${hotel.status}`);
  const catalog = await as<{
    categories: { id: string; name: string }[];
    types: { id: string; name: string }[];
  }>('GET', '/v1/categories');
  await as('PUT', `/v1/expenses/${hotel.expenseId}/category`, {
    categoryId: catalog.categories.find((c) => c.name === 'Travel')!.id,
    typeId: catalog.types.find((t) => t.name === 'Lodging')!.id,
  });
  await runReportSchedule(db, org.organization.id, new Date());
  nextReading.set(
    org.organization.id,
    both(
      kind === 'clean'
        ? reading('Yellow Cab Omaha', day(-9), 'USD', '24.00', { documentType: 'ride_receipt' })
        : reading('Juniper Grill', day(-9), 'USD', '84.50', {
            total: { value: '84.50', confidence: 'low' },
          }),
    ),
  );
  return { user };
}

/**
 * A person alone in their organization whose one drive is on a report they approved themselves,
 * to correct it (US-MILE-16). Mileage and approval are on.
 */
async function approvedDriver(): Promise<MainPathWalker> {
  const user = `jo-driver-${++walkers}`;
  const as = <T>(method: string, path: string, body?: unknown) =>
    callAs<T>(user, method, path, body);
  await as('POST', '/v1/me/organization');
  for (const key of ORG_FEATURE_KEYS) {
    await as('PUT', `/v1/settings/features/${key}`, { enabled: true });
  }
  const made = await as<{ id: string }>('POST', '/v1/mileage', {
    date: day(-9),
    destination: 'Acme HQ',
    purpose: 'Client visit at Acme',
    miles: '100',
  });
  await as('POST', `/v1/reports/${await submitted(user, made.id)}/approve`);
  return { user };
}

const server = createServer((req, res) => {
  void (async () => {
    const url = req.url ?? '/';
    if (url === '/__bench/seeded') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(seeded));
      return;
    }
    if (url.startsWith('/__bench/main-path/') && req.method === 'POST') {
      const kind = url.endsWith('/corrected') ? 'corrected' : 'clean';
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(await mainPathWalker(kind)));
      return;
    }
    if (url === '/__bench/approved-drive' && req.method === 'POST') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(await approvedDriver()));
      return;
    }
    // Where the app's uploads land, in place of the storage bucket.
    if (url.startsWith('/files/') && req.method === 'PUT') {
      const sent: Buffer[] = [];
      for await (const chunk of req) sent.push(chunk as Buffer);
      files.set(decodeURIComponent(url.slice('/files/'.length)), Buffer.concat(sent));
      res.writeHead(204).end();
      return;
    }
    if (url.startsWith('/files/')) {
      const bytes = files.get(decodeURIComponent(url.slice('/files/'.length)));
      res.writeHead(bytes ? 200 : 404, { 'content-type': 'image/png' });
      res.end(bytes ? Buffer.from(bytes) : undefined);
      return;
    }
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const response = await app.fetch(
      new Request(`http://127.0.0.1:${BENCH_PORT}${url}`, {
        method: req.method,
        headers: req.headers as Record<string, string>,
        body: chunks.length && req.method !== 'GET' ? Buffer.concat(chunks) : undefined,
      }),
    );
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  })().catch((error: unknown) => {
    console.error(error);
    res.writeHead(500);
    res.end();
  });
});
server.listen(BENCH_PORT, '127.0.0.1', () => {
  console.log(`Bench API on ${BENCH_PORT}, database ${database}.`);
});
