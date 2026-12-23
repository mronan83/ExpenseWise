# ADR-0056: An approved expense is corrected by a reversal and a new version

What was approved never changes. Correcting it adds two expenses to its member's open report:

- **A reversal**, which cancels the approved amount to the cent.
- **A new version**, which the member can change and submit like any other expense.

The report then claims only the difference. This is built for drives. Expenses from a receipt follow in #126.

- **Status:**
  - A reversal plus a new version: accepted, from the blueprint (ADR-0008, FR-EXP-03).
  - Correcting every drive approved at the old IRS rate: accepted, decided by the product owner on Dec 22 (Q66, option C).
  - Putting both on the open report, correcting drives first, making the outdated ones on the hour without asking, and no undo: recommended, with no objection yet.
- **Date:** 2026-12-22
- **Deciders:** Product owner; Claude (principal architect), for the design
- **Decision register:** D-58
- **Amends:** [ADR-0043](0043-single-step-approval.md), whose item 5 left corrections unbuilt

## Context

An approved expense has been locked since PR #60, in the app and in the database. Nothing could correct one, so an approved mistake stayed as approved (GAP-34).

On Dec 22 we found that the IRS had raised its 2026 business rate from 72.5 to 76 cents a mile from July 1, and the app had not (GAP-65). Drives not yet submitted could simply be priced again (#125). Approved ones could not, and the product owner chose to put those right too.

## Decision

1. **The approved expense is never touched.** Its amount, rate, report and approval stay as they were. The audit trail gains an `expense.corrected` event that names the other two.
2. **The reversal cancels it exactly.** It has the same currency and date and the amount below zero, points at what it cancels (`reversal_of_id`), and carries no mileage. Nobody edits it, and it is never paired as a refund.
3. **The new version starts as a copy.** It points at what it replaces (`replaces_id`) and is one version on. It copies the drive, its rate and any measured route, and takes a newer IRS rate when one was in force on its date. The member changes it as any drive. Once approved, it can be corrected in turn.
4. **Both go on the member's open report and stay together.** The new version can move to another report, and its reversal goes with it. Neither files to a trip.
5. **A person corrects their own approved drive with one tap**, on the drive's page. A second tap opens the new version it already has.
6. **Outdated IRS rates are corrected on the hour**, by the same schedule that prices unsubmitted drives again. A submitted drive waits for its decision: returned, it is priced again; approved, it is corrected. The member still submits the result, and it is approved like any other claim.
7. **The database holds every writer to this**, not only the code that knows about corrections:
   - `check_correction()` allows a correction only of an approved expense, a reversal only to the cent, and a new version only one on.
   - Unique keys allow one reversal and one new version of an expense.
   - `lock_approved_expenses()` also keeps a reversal as it was made.
   - Foreign keys that name the member keep all three with one person.

## Alternatives considered

| Option | Why not chosen |
| --- | --- |
| Unlock the approved expense and edit it | It loses what was approved, and an exported or reimbursed report would no longer match its record |
| One adjustment line for the difference | Shorter, but it hides which drive changed and how. A second correction would have to be worked out from a chain of differences |
| Reopen the approved report | It asks for approval again of everything on it, and it may already have been paid |
| Ask before correcting each outdated drive | The rate is a fact, not a choice, and the member still sees and submits the result |

## Consequences

### Positive

- **The trail shows both claims in full:** what was approved, and what it should have been.
- **Totals need no special case.** Reports, conversions and exports add up expenses, and the two net to the difference.
- **Any IRS rate added late is handled the same way.**

### Negative

- **A one-cent correction still adds two lines to a report.**
- **There is no undo.** A new version left unchanged nets to zero against its reversal, so a mistaken tap costs nothing but the two lines.
- **Expenses from a receipt still can't be corrected once approved** (GAP-34, #126). They need a decision on which receipt proves the new version.

### Follow-up

- #126: the same for expenses from a receipt.

## Exit path / reversibility

Stop offering the button and remove the step from the hourly schedule. Corrections already made are ordinary expenses and still add up. The two columns can stay, unused.
