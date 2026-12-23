/**
 * Settings, through the API on a real database, as expensewise_app (#128, US-UX-15): what each
 * role is offered, that each screen offered opens and each one left out refuses, and how each
 * setting stands. Run with `pnpm test:integration`.
 */
import { randomBytes } from 'node:crypto';
import { createDatabase } from '@expensewise/db';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { createApi } from '../src/app.ts';
import { dbAuditStore } from '../src/audit.ts';
import { dbCategoryStore } from '../src/categories.ts';
import { dbMileageRateStore } from '../src/mileage-rates.ts';
import { dbModelSettingsStore } from '../src/model-settings.ts';
import { dbNotificationStore } from '../src/notifications.ts';
import { dbOrganizationStore } from '../src/organization.ts';
import { dbPeopleStore } from '../src/people.ts';
import { dbReceiptStore } from '../src/receipts.ts';
import { dbReimbursementStore } from '../src/reimbursement.ts';
import { dbWorkspaceStore } from '../src/workspace.ts';

const { db, pool } = createDatabase(inject('appUrl'));
afterAll(async () => {
  await pool.end();
});

const EVERYTHING = [
  'team.invites',
  'reports.approval',
  'notifications.push',
  'reports.currency-conversion',
  'settings.organization',
  'expenses.categories',
  'expenses.mileage',
  'receipts.model-settings',
  'governance.audit-trail',
];
const apiWith = (flags: readonly string[], over: Partial<Parameters<typeof createApi>[0]> = {}) =>
  createApi({
    version: 'int',
    // Signs a request in as whoever its bearer token names.
    verifyToken: (token) =>
      Promise.resolve({
        userId: token,
        email: `${token}@example.com`,
        assuranceLevel: 'aal1',
        sessionId: 's',
        issuedAt: new Date(),
      }),
    workspace: dbWorkspaceStore(db),
    organization: dbOrganizationStore(db),
    people: dbPeopleStore(db),
    categories: dbCategoryStore(db),
    mileageRates: dbMileageRateStore(db),
    modelSettings: dbModelSettingsStore(db),
    receipts: dbReceiptStore(db),
    notifications: dbNotificationStore(db),
    reimbursement: dbReimbursementStore(db),
    audit: dbAuditStore(db),
    flagOverrides: flags.map((f) => `${f}=on`).join(','),
    now: () => new Date('2026-12-23T18:00:00Z'),
    ...over,
  });
const api = apiWith(EVERYTHING);

interface Row {
  readonly key: string;
  readonly label: string;
  readonly line: string | null;
  readonly attention: boolean;
}
interface Body {
  readonly token: string;
  readonly groups: { readonly name: string; readonly settings: Row[] }[];
}
async function call(on: typeof api, who: string, method: string, path: string, body?: unknown) {
  const res = await on.request(path, {
    method,
    headers: {
      authorization: `Bearer ${who}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: (await res.json()) as Body };
}
const rowsFor = async (who: string, on = api) => {
  const { status, body } = await call(on, who, 'GET', '/v1/settings');
  expect(status).toBe(200);
  return body.groups.flatMap((g) => g.settings);
};

/** What each screen reads first, so what is offered can be held to what is allowed. */
const OPENS: Record<string, string> = {
  'sign-ins': '/v1/me/sign-ins',
  notifications: '/v1/me/notifications',
  currency: '/v1/me/reimbursement-currency',
  organization: '/v1/settings/organization',
  people: '/v1/settings/people',
  categories: '/v1/categories',
  mileage: '/v1/mileage-rates',
  'ai-models': '/v1/settings/ai-models',
  ai: '/v1/settings/ai-providers',
  audit: '/v1/audit/events',
  features: '/v1/features',
};

describe('Settings, by API (#128)', () => {
  const run = randomBytes(3).toString('hex');
  const riley = `riley-${run}`;
  const others = ['finance_admin', 'approver', 'auditor', 'member'] as const;
  const user = (role: string) => (role === 'owner' ? riley : `${role}-${run}`);

  beforeAll(async () => {
    expect((await call(api, riley, 'POST', '/v1/me/organization')).status).toBe(201);
    for (const role of others) {
      const made = await call(api, riley, 'POST', '/v1/settings/people/invites', { role });
      expect(made.status).toBe(201);
      const joined = await call(api, user(role), 'POST', '/v1/invites/accept', {
        token: made.body.token,
      });
      expect(joined.status).toBe(200);
    }
  });

  it.each(['owner', ...others])(
    'offers a %s every screen that opens for them, and none that refuses',
    async (role) => {
      const offered = (await rowsFor(user(role))).map((r) => r.key);
      const opened: string[] = [];
      for (const [key, path] of Object.entries(OPENS)) {
        const { status } = await call(api, user(role), 'GET', path);
        expect([200, 403], `${key} answers ${status}`).toContain(status);
        if (status === 200) opened.push(key);
      }
      expect([...offered].sort()).toEqual(opened.sort());
    },
  );

  it('says how each setting stands, grouped by whose it is', async () => {
    const { body } = await call(api, riley, 'GET', '/v1/settings');
    expect(body.groups.map((g) => [g.name, g.settings.map((s) => s.key)])).toEqual([
      ['You', ['sign-ins', 'notifications', 'currency']],
      ['Your organization', ['organization', 'people', 'categories', 'mileage']],
      ['Reading receipts', ['ai-models', 'ai']],
      ['Records and features', ['audit', 'features']],
    ]);
    const says = Object.fromEntries(
      body.groups.flatMap((g) => g.settings).map((s) => [s.key, s.line]),
    );
    expect(says).toMatchObject({
      'sign-ins': `${riley}@example.com`,
      notifications: 'On none of your devices',
      currency: 'USD, your organization’s',
      people: '5 people',
      mileage: '$0.76 a mile, the IRS rate',
      'ai-models': 'None on: you fill receipts in',
      ai: 'No key yet: receipts can’t be read',
      audit: 'Every change, newest first',
    });
    expect(says.organization).toMatch(/, USD$/);
    expect(says.categories).toMatch(/ and \d+ more$/);
    expect(says.features).toMatch(/^\d+ of \d+ on$/);
  });

  it('leaves a setting’s line out when it can’t be read, and still lists the rest', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const reportError = vi.fn();
    const broken = apiWith(EVERYTHING, {
      reportError,
      categories: { ...dbCategoryStore(db), catalog: () => Promise.reject(new Error('down')) },
    });
    const rows = await rowsFor(riley, broken);
    expect(rows.find((r) => r.key === 'categories')).toMatchObject({ line: null });
    expect(rows).toHaveLength(Object.keys(OPENS).length);
    expect(reportError).toHaveBeenCalledOnce();
    quiet.mockRestore();
  });

  it('lists only what is switched on, and nothing to someone in no organization', async () => {
    const rows = await rowsFor(riley, apiWith([]));
    expect(rows.map((r) => r.key)).toEqual(['sign-ins', 'ai', 'features']);
    expect((await call(api, `nobody-${run}`, 'GET', '/v1/settings')).status).toBe(403);
  });
});
