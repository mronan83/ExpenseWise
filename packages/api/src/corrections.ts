import {
  correctDrive,
  correctionLinksOf,
  type CorrectDriveResult,
  type CorrectionLinks,
  type Database,
} from '@expensewise/db';
import { asCaller } from './caller.ts';

/** Corrections of approved expenses (FR-EXP-03, ADR-0056). Tests may use an in-memory fake. */
export interface CorrectionStore {
  /** The expense's part in a correction: what it cancels or replaces, or what corrected it. */
  links(orgId: string, expenseId: string): Promise<CorrectionLinks>;
  /** Reverses one of the member's approved drives and makes its new version. */
  correctDrive(
    orgId: string,
    memberId: string,
    expenseId: string,
    actorUserId: string,
    now: Date,
  ): Promise<CorrectDriveResult>;
}

/** The correction store on Postgres, as expensewise_app, for the request's caller (ADR-0035). */
export function dbCorrectionStore(db: Database): CorrectionStore {
  const inOrg = asCaller(db);
  return {
    links: (orgId, expenseId) => inOrg(orgId, (tx) => correctionLinksOf(tx, expenseId)),
    correctDrive: (orgId, memberId, expenseId, actor, now) =>
      inOrg(orgId, (tx) =>
        correctDrive(tx, orgId, memberId, expenseId, { type: 'user', id: actor }, now),
      ),
  };
}
