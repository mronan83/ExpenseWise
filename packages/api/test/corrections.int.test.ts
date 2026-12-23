/**
 * Correcting an approved drive by API, on a real database as expensewise_app (FR-EXP-03,
 * ADR-0056): its owner approves their own report, corrects a drive on it, and claims the
 * difference on the next. A bearer token signs in as the person it names. Run with
 * `pnpm test:integration`.
 */
import { randomBytes } from 'node:crypto';
import { createDatabase } from '@expensewise/db';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { dbApprovalStore } from '../src/approval.ts';
import { createApi } from '../src/app.ts';
import { dbCorrectionStore } from '../src/corrections.ts';
import { dbExpenseStore } from '../src/expenses.ts';
import { dbMileageStore } from '../src/mileage.ts';
import { dbReceiptStore } from '../src/receipts.ts';
import { dbRefundStore } from '../src/refunds.ts';
import { dbReportStore } from '../src/reports.ts';
import { dbWorkspaceStore } from '../src/workspace.ts';

const { db, pool } = createDatabase(inject('appUrl'));
afterAll(async () => {
  await pool.end();
});

const files = {
  signedUpload: (path: string) => Promise.resolve({ path, token: 'test' }),
  signedDownloadUrl: (path: string) => Promise.resolve(`https://files.test/${path}`),
  download: () => Promise.resolve(null),
  save: () => Promise.resolve(),
  remove: () => Promise.resolve(),
};

const api = createApi({
  version: 'int',
  verifyToken: (token) =>
    Promise.resolve({
      userId: token,
      email: `${token}@example.com`,
      assuranceLevel: 'aal1',
      sessionId: 's',
      issuedAt: new Date(),
    }),
  workspace: dbWorkspaceStore(db),
  receipts: dbReceiptStore(db),
  expenses: dbExpenseStore(db),
  mileage: dbMileageStore(db),
  reports: dbReportStore(db),
  approvals: dbApprovalStore(db),
  refunds: dbRefundStore(db),
  corrections: dbCorrectionStore(db),
  files,
  flagOverrides: 'expenses.mileage=on,reports.approval=on',
});

const run = randomBytes(3).toString('hex');
const riley = `riley-${run}`;
const stranger = `stranger-${run}`;

interface Link {
  readonly id: string;
  readonly amount: { readonly decimal: string } | null;
}
/** The parts of the answers these checks read. */
interface Body {
  readonly id: string;
  readonly code?: string;
  readonly status: string;
  readonly reportId: string;
  readonly editable: boolean;
  readonly merchant: string;
  readonly amount: { readonly decimal: string } | null;
  readonly refund?: unknown;
  readonly correction?: {
    readonly reverses: Link | null;
    readonly replaces: Link | null;
    readonly reversal: Link | null;
    readonly replacement: Link | null;
  };
}

async function call(method: string, path: string, body?: unknown, who = riley) {
  const res = await api.request(path, {
    method,
    headers: {
      authorization: `Bearer ${who}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as Body };
}

/** A drive on a report of its own, closed and submitted, and approved unless told not to. */
async function claimed(approve = true) {
  const drive = await call('POST', '/v1/mileage', {
    date: '2026-09-22',
    destination: 'Acme HQ',
    purpose: 'Client visit',
    miles: '100',
  });
  expect(drive.status).toBe(201);
  const { id } = drive.body;
  const moved = await call('PUT', `/v1/expenses/${id}/report`, { newReport: true });
  expect(moved.status).toBe(200);
  const { reportId } = (await call('GET', `/v1/expenses/${id}`)).body;
  expect((await call('POST', `/v1/reports/${reportId}/close`)).status).toBe(200);
  expect((await call('POST', `/v1/reports/${reportId}/submit`)).status).toBe(200);
  if (approve) {
    expect((await call('POST', `/v1/reports/${reportId}/approve`)).status).toBe(200);
  }
  return { id, reportId };
}

beforeAll(async () => {
  for (const who of [riley, stranger]) {
    expect((await call('POST', '/v1/me/organization', undefined, who)).status).toBeLessThan(300);
  }
});

describe('correcting an approved drive by API (FR-EXP-03)', () => {
  it('makes its reversal and new version on the open report, and shows each what the others are', async () => {
    const { id, reportId } = await claimed();
    const made = await call('POST', `/v1/mileage/${id}/correction`);
    expect(made.status).toBe(201);
    const next = (await call('GET', `/v1/expenses/${made.body.id}`)).body;
    expect(next).toMatchObject({
      status: 'ready',
      editable: true,
      merchant: 'Acme HQ',
      amount: { decimal: '76.00' },
      correction: { replaces: { id }, reverses: null },
    });
    expect(next.reportId).not.toBe(reportId);

    const was = (await call('GET', `/v1/expenses/${id}`)).body;
    expect(was).toMatchObject({
      status: 'approved',
      editable: false,
      amount: { decimal: '76.00' },
      correction: { replacement: { id: made.body.id } },
    });
    const reversal = await call('GET', `/v1/expenses/${was.correction!.reversal!.id}`);
    expect(reversal.body).toMatchObject({
      status: 'ready',
      editable: false,
      merchant: 'Reversal: Acme HQ',
      amount: { decimal: '-76.00' },
      reportId: next.reportId,
      correction: { reverses: { id } },
    });
    // Below zero, but no refund waiting for a purchase.
    expect(reversal.body.refund).toBeUndefined();

    // Asked again, as by a double tap, it answers with the same new version.
    const again = await call('POST', `/v1/mileage/${id}/correction`);
    expect(again.status).toBe(200);
    expect(again.body.id).toBe(made.body.id);
  });

  it('refuses a drive not approved, someone else’s, and moving a reversal or a correction off its report', async () => {
    const waiting = await claimed(false);
    const early = await call('POST', `/v1/mileage/${waiting.id}/correction`);
    expect(early).toMatchObject({ status: 409, body: { code: 'not_approved' } });

    const { id } = await claimed();
    const theirs = await call('POST', `/v1/mileage/${id}/correction`, undefined, stranger);
    expect(theirs.status).toBe(404);
    const made = await call('POST', `/v1/mileage/${id}/correction`);
    const was = (await call('GET', `/v1/expenses/${id}`)).body;
    const reversalId = was.correction!.reversal!.id;
    const alone = await call('PUT', `/v1/expenses/${reversalId}/report`, { newReport: true });
    expect(alone).toMatchObject({ status: 422, body: { code: 'reversal' } });
    const trip = await call('PUT', `/v1/expenses/${made.body.id}/trip`, { tripId: null });
    expect(trip).toMatchObject({ status: 409, body: { code: 'correction' } });
    const edit = await call('PATCH', `/v1/mileage/${reversalId}`, { miles: '1' });
    expect(edit.status).toBe(404);
  });
});
