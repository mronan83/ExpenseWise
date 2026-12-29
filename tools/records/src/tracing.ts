import type { ChangeLogEntry, Gap, Question } from './model.ts';

/**
 * Where the code falls short of a requirement, found while tracing. Each gap has a backlog
 * item that closes it; an open gap has an open item and a closed gap a done one.
 */
export const GAPS: readonly Gap[] = [
  {
    id: 'GAP-27',
    title: 'Renaming a category or type changes the name on old claims.',
    affects: ['NFR-DAT-04', 'FR-EXP-11', 'F-43'],
    severity: 'Low',
    evidence:
      'Found merging PR #58: an expense points at its category and type (ADR-0036) and copies neither name, so renaming one shows the new name on every claim that used it, submitted or exported ones included. One in use can be retired but never deleted, so nothing is lost, but an old claim no longer reads as it did.',
    fix: 'Copy the category and type names onto an expense when its report is submitted, as the mileage and FX rates are copied, and show those on submitted claims and exports (#70).',
    backlog: 70,
    closed: {
      date: '2026-10-05',
      note: 'PR #60, with approval (#24): submitting a report copies each expense’s category and type names onto it, and its parts’, and its export and totals by category read those once it is submitted (#70).',
    },
  },
  {
    id: 'GAP-28',
    title: 'No rule hangs off a type yet.',
    affects: ['FR-EXP-11', 'F-43'],
    severity: 'Low',
    evidence:
      'Built in PR #58 behind `expenses.categories`: an expense without a category and type says so on its page and in the list, and since PR #59 in Needs you too (#71); by your answer to Q27 it holds nothing up, so nothing refuses one. Types carry no rules yet, because attendees and a receipt needed above a limit are not built as rules; the mileage rate is the organization’s, by your answer to Q28.',
    fix: 'Attach each rule to the type as it is built (#78).',
    backlog: 78,
  },
  {
    id: 'GAP-29',
    title: 'Nothing asks to re-confirm the AI model after about 100 real receipts.',
    affects: ['NFR-AI-04'],
    severity: 'Low',
    evidence:
      'Found building AI model settings (#52). NFR-AI-04 asks for the model tier to be re-confirmed after about 100 real receipts. The primary is now your choice in Settings › AI models, with each model’s record beside it, but nothing counts the receipts read since the choice or asks you to look again.',
    fix: 'Count the receipts read since the primary was last chosen, and at about 100 ask in Needs you to keep it or change it (#72).',
    backlog: 72,
    closed: {
      date: '2026-10-05',
      note: 'Withdrawn at your word (Oct 5): no reminder to re-confirm the model. Each model’s record stays beside it in Settings › AI models for whenever you look (#72).',
    },
  },
  {
    id: 'GAP-30',
    title: 'Home doesn’t show business miles, though mileage exists.',
    affects: ['FR-INS-01', 'F-22'],
    severity: 'Low',
    evidence:
      'FR-INS-01 asks Home for business miles once mileage exists, and manual mileage was built in PR #58 (#17). Home’s request has no flag check of its own yet, so the figure was left out of that change rather than shown while mileage is switched off. A drive does count in Home’s spend for the month, as any expense does.',
    fix: 'Sum the person’s drives dated this month and show the figure on Home behind the expenses.mileage flag (#73).',
    backlog: 73,
    closed: {
      date: '2026-10-05',
      note: 'Home’s month shows Business miles while mileage is on: the person’s own drives dated this month, by hand and by route once measured, added up exactly, opening the month’s expenses (#73). What awaits reimbursement is #89.',
    },
  },
  {
    id: 'GAP-31',
    title:
      'Inside an organization, the audit trail and the outbox are kept to the organization, not to each member.',
    affects: ['FR-GOV-01'],
    severity: 'Low',
    evidence:
      'Found building #50 (ADR-0035). Members see only their own receipts, expenses, trips and reports, but every member’s transaction can read the organization’s whole audit trail, which it reads to chain the next event, and its outbox. No screen or API operation shows either to a member, so nothing reaches one through the app; a screen that read them would show colleagues’ merchants and amounts.',
    fix: 'Hold reading the trail to owners, finance admins and auditors, with the chain’s last link read by an owner-run function, and the outbox to the system (#74).',
    backlog: 74,
  },
  {
    id: 'GAP-32',
    title: 'The eval harness has never been run against a model.',
    affects: ['NFR-AI-01', 'NFR-AI-04'],
    severity: 'Low',
    evidence:
      'Found closing #39 and #72 on Oct 5. The harness scores public and synthetic receipts, but no model key has reached the build environment, so it has never read one: accuracy by layer is unmeasured, and the tier is chosen from your own receipts compared on the page instead (ADR-0017).',
    fix: 'Run the eval set against the models with your approval of the spend, estimated before it starts, and report accuracy by layer (#84).',
    backlog: 84,
  },
  {
    id: 'GAP-33',
    title:
      'A session that skipped the second factor can still use the API, short of admin actions.',
    affects: ['FR-PLT-03', 'F-11'],
    severity: 'Medium',
    evidence:
      'Found building #8 on Oct 5. The app asks for the code before anything else, but the API refuses aal1 only for admin actions and approving (FR-GOV-04), because a token doesn’t say whether its person has an authenticator. A stolen password, used against the API directly, still reads that person’s records (all of them, for an owner or finance admin), changes their own, and can link another sign-in that has no authenticator.',
    fix: 'Refuse aal1 on every request of someone with a verified authenticator while the organization has the second factor on, and require aal2 to link a sign-in (#85, Q41).',
    backlog: 85,
    closed: {
      date: '2026-10-05',
      note: 'ADR-0044: while the second factor is on, a session of someone whose sign-in has a verified authenticator gets nothing from the API until it passes the code, but who they are and the organization’s switches, checked once as each request finds its caller; linking a sign-in needs the code from anyone with an authenticator, whatever the switch. The API reads Supabase Auth’s own record of factors through one function, so removing one takes effect at once. A person’s other email with no authenticator of its own is GAP-35.',
    },
  },
  {
    id: 'GAP-34',
    title: 'An approved expense from a receipt can’t be corrected.',
    affects: ['FR-EXP-03', 'F-18'],
    severity: 'Medium',
    evidence:
      'Found building approval (#24) in PR #60. An approved expense is locked, in the app and in the database, as FR-EXP-03 asks, but nothing made the reversal and new version that correct one. Since #87 an approved drive can be corrected (ADR-0056); one from a receipt still can’t.',
    fix: 'Correct one the way a drive is, with a reversal and a new version on the open report, once it is settled which receipt proves the new version (#126).',
    backlog: 126,
  },
  {
    id: 'GAP-35',
    title: 'A person’s other email with no authenticator of its own still opens on its password.',
    affects: ['FR-PLT-03', 'FR-PLT-04', 'F-11'],
    severity: 'Low',
    evidence:
      'Found building #85 on Oct 5. Each email a person signs in with is its own Supabase Auth user with its own authenticators, and the second factor holds each sign-in by its own (ADR-0044), as the code screen does. Linking one now needs the code from someone with an authenticator, but the email linked, or linked before, has none until its person adds one, and opens everything on its password alone.',
    fix: 'Once a person has an authenticator on any of their sign-ins, hold every other sign-in of theirs that has none until it adds one and passes it, with the app saying which email needs one (#88, Q43).',
    backlog: 88,
    closed: {
      date: '2026-10-05',
      note: 'ADR-0044, at your answer to Q43: while the second factor is on, a session of an email with no authenticator of its own, of a person with one on another of their emails, gets nothing from the API but who they are and the switches, whatever its session says: 403 `authenticator_required`, naming the email, until it adds its own and enters its code. The app says which email needs one, never asks it for a code, and sends it to Settings › Sign-ins, where adding one works. The API asks `person_has_authenticator`, one owner-run function over the person’s sign-ins that reads Supabase Auth only through `sign_in_has_authenticator`, so removing a person’s only authenticator frees their other emails at once. Whoever has a held email’s password can still add an authenticator to it: GAP-36.',
    },
  },
  {
    id: 'GAP-36',
    title:
      'Whoever has the password of a person’s held email can add an authenticator to it and get in.',
    affects: ['FR-PLT-03', 'FR-PLT-04', 'F-11'],
    severity: 'Low',
    evidence:
      'Found building #88 on Oct 5. A person’s other email with no authenticator of its own is held until it adds one and enters its code (Q43). Supabase Auth lets an email with no verified factor add one on its password alone, so whoever has that password, the person or someone who stole it, can add an authenticator of their own in Settings › Sign-ins, enter its code, and open everything. The hold stops a password used as it is; it can’t tell the person adding one from someone else.',
    fix: 'By your answer to Q44: once a person has an authenticator, only an email they have let in signs in; their other emails still forward receipts, and one is let in only from an email that passed its code, then adds its own authenticator (#90).',
    backlog: 90,
    closed: {
      date: '2026-10-05',
      note: 'PR #60, at your answer to Q44 (ADR-0044, A person’s emails let in): while the second factor is on and a person has an authenticator, only an email they let in opens the app. The first of their emails to pass its code is let in then; another is refused, with 403 `sign_in_not_let_in` naming it, whatever its session says, its own authenticator included, and the app says it isn’t let in, that its receipts are still filed and how to let it in, never asking for a code. From an email let in that passed its code, Settings › Sign-ins lets another in, for 24 hours, in which it adds its own authenticator and passes its code; then it is let in for good, until withdrawn. Kept in `let_in_sign_ins`, each change audited, and only the person, from a session that passed the code, changes it, in the database too. Email-in files receipts from every address, let in or not. Before the first email passes its code, whoever holds another’s password could be let in first: GAP-37.',
    },
  },
  {
    id: 'GAP-37',
    title:
      'Before any of a person’s emails is let in, whoever has the password of one can add an authenticator to it and be let in first.',
    affects: ['FR-PLT-03', 'FR-PLT-04', 'F-11'],
    severity: 'Low',
    evidence:
      'Found building #90 on Oct 5. By your answer to Q44, the first of a person’s emails to pass its code is let in. Supabase Auth lets an email with no authenticator add one on its password alone, so until the person’s own email passes its code, for instance before they ever add an authenticator, whoever holds the password of another email linked to them can add theirs to it, pass its code and be let in first. The person’s own email is then refused and says it isn’t let in, which tells them; the owner removes that authenticator in Supabase and resets who is let in (the runbook).',
    fix: 'If your answer to Q45 asks for it: let in automatically only the email the person first signed in with, which until then may add its own authenticator, and refuse any other until it is let in from it (#91).',
    backlog: 91,
    closed: {
      date: '2026-10-05',
      note: 'PR #61, at your answer to Q45 (ADR-0044, Which email is let in first): while the second factor is on and none of a person’s emails is let in, only the one they first signed in with is let in on its own, once it passes its code; with no authenticator of its own while another of theirs has one, it is asked to add its own, never refused. Any other is refused with 403 `sign_in_not_let_in`, its own authenticator and code included, nothing recorded, and waits to be let in from the first; the app says so. The first is the sign-in the person’s membership was made with, on their first sign-in or by accepting their invite (`members.user_id`): never one linked later, and no other when it is unlinked, until the owner names another (the runbook). The app never changes it, in the database too, and switching the second factor on from an email it would refuse is refused. Emails let in before this release stay let in.',
    },
  },
  {
    id: 'GAP-38',
    title: 'A hotel folio’s credits and per-night taxes are read wrongly, and nothing says so.',
    affects: ['FR-INT-22', 'FR-INT-04', 'F-55'],
    severity: 'Medium',
    evidence:
      'Your report of Oct 5, from a Hilton folio: two overnight parking charges of $34 were reversed by one credit of $68, and the reading didn’t show it as the credit it was; the folio charges its taxes per night, and the itemized tax lines held only one night’s, half the tax total. The reading’s instructions say nothing of credits, reversals or a line printed once a night, and the check that a reading adds up runs only when a subtotal is printed, which a folio rarely prints, so the reading wasn’t held for a look.',
    fix: 'Read a credit, refund or reversal as its own negative line, and each line every time it is printed, never merged; check the lines against the total when no subtotal is printed (#92).',
    backlog: 92,
    closed: {
      date: '2026-10-05',
      note: 'PR #61 (#92), for every organization: each reading is asked for every line each time it is printed, a credit as a negative line of its own, never netted into what it reverses, and a folio’s total as what was charged after credits (`extract-v5`, `receipt-v5`). A reading whose item lines, with its taxes, fees and tip, don’t make its total within a cent a line is held for a look even with no subtotal printed. A credit can’t be left out of a claim. A receipt read before keeps its reading and status; Read again reads it the new way.',
    },
  },
  {
    id: 'GAP-39',
    title:
      'Bird’s webhook starts as slowly as the whole API, so a delivery can miss the time Bird waits.',
    affects: ['FR-CAP-02', 'F-16'],
    severity: 'Medium',
    evidence:
      'Bird emailed on Oct 5 that deliveries to the webhook were failing and marked it degraded; a receipt forwarded that evening was filed. The webhook ran in the same function as the whole API, 518 files and 9.9 MB: a cold start, measured in production on Oct 6 after half an hour idle, took 2.4 seconds before any work, half the 5 seconds Bird waits, and grows with every feature. Email arrives rarely, so nearly every delivery starts cold, three at once for each email. Vercel keeps logs for an hour and error tracking has no DSN (GAP-07), so the failed deliveries can no longer be seen here; Bird’s attempts page keeps them.',
    fix: 'Serve the webhook from a function of its own that loads only the signature check and the hand-off (#93).',
    backlog: 93,
    closed: {
      date: '2026-10-06',
      note: 'PR #62 (#93), at your word of Oct 6: Bird’s webhook is a function of its own, 154 files and 2.2 MB, that loads only the signature check and the hand-off to the workflow runner, in half the time the API took; the server loads error tracking only once it has a DSN, which takes a quarter of a second off every function’s cold start while it is off. A signed event email-in doesn’t read is acknowledged whatever else it carries. A lint rule and a test keep the function small, and an end-to-end check proves it is the one that answers. Same address, same secret: nothing changes in Bird.',
    },
  },
  {
    id: 'GAP-40',
    title: 'A fare files to its trip by the day it was bought, not the day it flies.',
    affects: ['FR-EXP-04', 'FR-EXP-19', 'F-54', 'F-12'],
    severity: 'Medium',
    evidence:
      'Found answering your question of Oct 6, how best to get airfare into ExpenseWise. An expense files to the trip whose dates include its date (ADR-0023), and a fare’s date is the day it was charged, usually weeks before it flies, so nearly every fare is on no trip until it is put on one by hand. ADR-0023 foresaw this for flights and hotels and left it to a person’s choice; a hotel folio is dated its check-out, so it files, but a fare doesn’t. The reading finds a ticket’s from and to, not when it departs.',
    fix: 'Read a ticket’s first departure date and file it to the trip by that day, keeping the day it was charged as its date (#94).',
    backlog: 94,
    closed: {
      date: '2026-10-06',
      note: 'PR #64 (#94): while Journeys and stays is on, an airline or rail ticket reads the day its first leg departs (`journeys-v2`), kept as `expenses.departs_on`, and files to the trip that covers that day; its date stays the day it was charged. A fare with no trip yet waits for a report until it departs. The expense and the export say “departs Oct 20, 2026”, and a person can correct it. A ticket read before needs Read again.',
    },
  },
  {
    id: 'GAP-42',
    title:
      'The card feed planned in ADR-0007 can’t reach a commercial-card portal, so a corporate card’s transactions never arrive.',
    affects: ['FR-CAP-06', 'FR-INT-12', 'FR-CAP-10', 'FR-INT-24'],
    severity: 'Medium',
    evidence:
      'Your request of Oct 7 to connect your corporate card and match its transactions: it is a U.S. Bank commercial card, seen in Access Online (Q50). Plaid, SimpleFIN and Teller reach U.S. Bank’s own site, usbank.com, not Access Online; U.S. Bank’s daily commercial-card file goes to an expense system only when the employer’s card program administrator enrolls it. ADR-0007 planned Plaid alone, so nothing would bring this card’s charges in.',
    fix: 'Bring in the card’s monthly statement, or a downloaded transaction list, and match each transaction to an expense (#97); a live feed becomes a second source where a card’s site allows one.',
    backlog: 97,
    closed: {
      date: '2026-10-07',
      note: 'PR #68 (#97), behind Card statements (`expenses.card-statements`): your statement comes in as a PDF, uploaded on the Card page or forwarded with “statement” in the subject, read once by Claude Sonnet on your Anthropic key, or as a transaction list downloaded as CSV with no model. Each transaction is kept once and matched to an expense by amount, currency, day and merchant, a tie left for you; one with no expense is a missing receipt in Needs you, until you add its receipt, match it by hand or set it aside with a reason. A statement whose lines miss its printed totals waits for your look.',
    },
  },
  {
    id: 'GAP-43',
    title:
      'A card charge matched to an expense doesn’t mark it paid by the company, so on a company-billed card it would be claimed as well.',
    affects: ['FR-INT-24', 'FR-EXP-17', 'F-65'],
    severity: 'Medium',
    evidence:
      'Building #97: matching a charge links it to its expense and changes nothing else. Where the employer pays U.S. Bank directly (corporate billing), that expense is already paid, and claiming it on a report would pay it twice; where you pay the bill yourself (individual billing), it must stay claimed. Which applies to your card isn’t known (Q52). Until then, Paid by the company (FR-EXP-17) marks such an expense by hand, or by its type’s policy.',
    fix: 'By your answer to Q52, a charge matched to an expense marks it paid by the company, unless a person set who paid by hand, so it stays on its report, documented, and is never claimed (FR-INT-25, #98).',
    backlog: 98,
    closed: {
      date: '2026-10-07',
      note: 'PR #70 (#98): a charge matched to an expense makes it Paid by the company whatever its type, unless you set who paid by hand, and letting the charge go, or deleting its statement, hands it back to its type’s policy. A claim already submitted keeps what it claimed (GAP-45).',
    },
  },
  {
    id: 'GAP-44',
    title:
      'A card charge matched to an expense with no receipt is no longer flagged, so a charge can pass as documented without its receipt.',
    affects: ['FR-INT-26', 'FR-INT-24', 'F-65'],
    severity: 'Medium',
    evidence:
      'Your answer to Q52: every charge must have its receipt and expense. Since #97, a charge is a missing receipt only while it has no expense; matched to an expense typed in by hand, which has no receipt, it leaves Needs you.',
    fix: 'Flag a charge whose expense has no receipt as missing its receipt, until one is attached or the charge is set aside with a reason (FR-INT-26, #98).',
    backlog: 98,
    closed: {
      date: '2026-10-07',
      note: 'PR #70 (#98): a charge is matched, on its own or by hand, only to an expense with its receipt, so one whose only expense has none, such as a drive, stays a missing receipt; deleting a matched expense’s receipt deletes the expense and flags the charge again.',
    },
  },
  {
    id: 'GAP-47',
    title: 'The brand font never loaded, and the app had no icon a phone can install.',
    affects: ['NFR-UX-07', 'F-68'],
    severity: 'Low',
    evidence:
      'Found building your brand on Oct 9: the styles named IBM Plex Sans but nothing shipped it, so each device showed its own font and its own figures; only an SVG icon existed, which iOS ignores for Add to Home Screen and Android won’t install from.',
    fix: 'Serve IBM Plex with the app and draw PNG icons for iOS and Android from the mark (#101).',
    backlog: 101,
    closed: {
      date: '2026-10-09',
      note: 'PR #81 (#101): IBM Plex is served from @fontsource and checked loaded by e2e/shell; the iPhone, Android and maskable icons are drawn from the mark and checked served.',
    },
  },
  {
    id: 'GAP-48',
    title: 'A form field’s border is too faint to find the field by: 1.3:1, where WCAG asks 3:1.',
    affects: ['NFR-UX-01'],
    severity: 'Low',
    evidence:
      'Found checking the Carbon colors on Oct 9: a field is drawn by its `rule` border alone, `#dcdee7` on paper and sheet in light and `#272b3c` in dark, about 1.3:1. WCAG 2.2 AA (1.4.11) asks 3:1 for what shows where a control is. The colors before Carbon were the same. axe doesn’t check borders, so nothing caught it; each field has its label, which is why it reads at all.',
    fix: 'A darker border for fields only, a `field` token at 3:1 or more on paper and sheet in both themes, leaving `rule` for dividers, and `e2e/shell` checking it (#102).',
    backlog: 102,
  },
  {
    id: 'GAP-49',
    title:
      'A card statement was read by Claude Sonnet alone, whatever the organization’s primary AI model.',
    affects: ['FR-INT-16', 'FR-CAP-10', 'F-65'],
    severity: 'High',
    evidence:
      'Your report of Oct 10: your Cardholder Activity PDF failed to read. Production’s logs show four tries, each answered by Anthropic “Your credit balance is too low”. Building #97, ADR-0046 had the statement read by Claude Sonnet on the Anthropic key, Claude’s recommendation, never yours, though these records said since Oct 4 that you chose not to buy Anthropic credit. Your rule of Oct 10: the app’s features use the primary model you set.',
    fix: 'Read a statement with the organization’s primary, then each back-up that is on, as a receipt is (FR-INT-16), with an OpenAI reader beside Claude’s, and fail a test when a workflow names a model of its own (#103, ADR-0050).',
    backlog: 103,
    closed: {
      date: '2026-10-10',
      note: 'PR #83 (#103): the statement is read by your primary, of either provider, and a back-up reads it only when the ones before couldn’t; `workflows/reading-plan` fails when a workflow names a model itself.',
    },
  },
  {
    id: 'GAP-50',
    title:
      'A provider that turned a statement down for good, such as for no credit, was asked four times, and the person was told only to try again.',
    affects: ['FR-INT-16', 'F-65'],
    severity: 'Medium',
    evidence:
      'Your report of Oct 10: the statement said “It couldn’t be read. Try again, or bring in a downloaded list.” Receipts tell an error retrying can’t fix apart (`permanentFailure`); the statement workflow didn’t, so each of its three retries asked again, and only the run’s failure settled it, with no cause.',
    fix: 'Tell an error retrying can’t fix apart, as receipts do, hand the statement to the next back-up, and, when no model can read it, say what each one’s provider answered (#103).',
    backlog: 103,
    closed: {
      date: '2026-10-10',
      note: 'PR #83 (#103): a model turned down for good is asked once and the next one reads; when none can, the statement names each model and what its provider said, such as Anthropic’s “credit balance is too low”, and offers the downloaded list.',
    },
  },
  {
    id: 'GAP-51',
    title:
      'U.S. Bank’s Cardholder Activity report prints its purchases net of its credits, so a faithful reading of it would wait for a look.',
    affects: ['FR-CAP-10', 'F-65'],
    severity: 'Medium',
    evidence:
      'Found in your PDF of Oct 10: its Activity Totals print Purchases $703.57, which is $771.57 of charges less a $68.00 Hilton credit, and no credits apart. The totals check took printed purchases as charges alone, so it would have said “Its charges come to $771.57, but it prints $703.57.”',
    fix: 'Let charges less credits make the printed purchases when the statement prints no credits apart (US-CAP-07 AC11, #103).',
    backlog: 103,
    closed: {
      date: '2026-10-10',
      note: 'PR #83 (#103): a statement whose charges less its credits make its printed purchases adds up, where it prints no credits of its own; a missed line still holds it for a look.',
    },
  },
  {
    id: 'GAP-52',
    title:
      'A statement that needs a look doesn’t say what to check, isn’t in Needs you, and is approved by a button at the foot of the Card page.',
    affects: ['FR-CAP-10', 'F-65'],
    severity: 'Medium',
    evidence:
      'Your report of Oct 10, with screenshots: your statement said “Its charges come to $771.57, but it prints $703.57.” under Needs a look, and you couldn’t tell where to look or how to approve it. The approval is “It’s right: match it” on the statement, at the foot of the Card page; Needs you lists charges with no receipt but not a statement waiting; and the statement’s PDF can’t be opened in the app to check against.',
    fix: 'Say what to check and how: the difference, the lines that could explain it, such as a credit, and what “It’s right: match it” does; open the statement’s PDF from it; list a statement waiting for a look in Needs you (#105).',
    backlog: 105,
    closed: {
      date: '2026-10-10',
      note: 'PR #85 (#105): a statement needing a look says what to check and what It’s right does, opens its PDF, and waits in Needs you until you look.',
    },
  },
  {
    id: 'GAP-53',
    title:
      'A card charge doesn’t lead back to the statement it came from, and a statement’s PDF can’t be opened.',
    affects: ['FR-CAP-10', 'FR-INT-24', 'F-65'],
    severity: 'Medium',
    evidence:
      'Your question of Oct 10: once matched, a charge links to its expense, and the expense to its charge (“See it on your card”) and its receipt, but the chain stops at the charge. No charge names the statement that brought it in, and no statement opens its file. Before a statement is matched, a charge links to nothing; “Add its receipt” opens Receipts without the charge, leaving the match to happen later on its own.',
    fix: 'Name on each charge the statement that brought it in, with its PDF opened by a short-lived link, as a receipt’s image is; carry the charge into “Add its receipt”, so the receipt is matched to it as soon as it is read (#105).',
    backlog: 105,
    closed: {
      date: '2026-10-10',
      note: 'PR #85 (#105): each charge names the statement or list it came from and leads to it, the statement opens its PDF, and a receipt added from a charge offers to match it once read. With an expense’s charges (#106) and its receipt, the chain runs from the PDF to the receipt and back.',
    },
  },
  {
    id: 'GAP-65',
    title: 'Drives since July were paid at 72.5 cents a mile, where the IRS rate was 76.',
    affects: ['FR-CAP-03', 'F-13'],
    severity: 'Medium',
    evidence:
      'Found looking for the 2027 rate (#76). The IRS raised 2026’s business rate to 76 cents for drives on or after Jul 1 (Announcement 2026-11), and the app’s table held 72.5 cents for the whole year, with nothing to notice the change. A drive falls 3.5 cents a mile short: $3.50 in 100 miles. Drives at an organization’s own rate are right.',
    fix: 'PR #115 pays drives logged or corrected from then on at 76 cents. Those already logged are put right as you chose on Dec 22 (Q66): those not yet submitted are priced again on the hour after PR #116 is released (#125), and a submitted one if its report is returned; approved ones are corrected with a reversal and a new version (#87).',
    backlog: 87,
    closed: {
      date: '2026-12-22',
      note: 'Every drive at the old rate is put right on the first hour after PR #117 is released: priced again if it isn’t submitted, corrected if it is approved, and once decided if it is submitted.',
    },
  },
  {
    id: 'GAP-64',
    title: 'Close the report moves just as you go to tap it.',
    affects: ['NFR-UX-02'],
    severity: 'Low',
    evidence:
      'Found counting the taps of the main path (#120): about 1 walk in 15 missed the button. A report’s approval and its breakdown by category are read after the report itself and show nothing until they arrive, then push the buttons below them down by 118 to 163 px. The tap lands on the breakdown and does nothing, so nothing is harmed but the tap is lost.',
    fix: 'The report’s buttons stay where they first appear (#124).',
    backlog: 124,
    closed: {
      date: '2026-12-23',
      note: 'PR #118: a report’s buttons sit under its totals, above everything read later, and a check holds the later parts back to see that they don’t move.',
    },
  },
  {
    id: 'GAP-63',
    title:
      'A receipt still takes 9 taps to reach a submitted claim, and 12 when its total was misread.',
    affects: ['NFR-UX-12'],
    severity: 'Medium',
    evidence:
      'Counted in the app on Dec 22 (#120). Of a well-read receipt’s 9, two only confirm its category, on a page of its own; three of the 5 that submit the claim follow one another on the report. A misread total adds 3 taps and 11 keys.',
    fix: 'The main path rebuilt, once you have tried its prototype, which takes 5 and 7 (#121).',
    backlog: 121,
    closed: {
      date: '2026-12-23',
      note: 'PR #118: 5 taps and 7, as the prototype. One Looks right files the receipt and confirms its category, and one look at the claim replaces Close, Submit for approval and Submit it.',
    },
  },
  {
    id: 'GAP-62',
    title: 'The screens share no parts, so each change to how the app looks is made 25 times.',
    affects: ['NFR-UX-05', 'NFR-UX-09', 'NFR-UX-10', 'NFR-UX-11'],
    severity: 'Medium',
    evidence:
      'Found sizing your design overhaul of Dec 16. The 25 screens style themselves inline, 1,687 times: the primary button’s styling is written out about 44 times and a card’s 78. The app design doc says (§5.4) its components are shadcn/ui on Radix; neither is installed.',
    fix: 'Shared parts, Button, Card, Field, Sheet, ListRow, Header, Money and StatusPill, with every screen moved onto them and nothing visible changed, and §5.4 corrected (#117).',
    backlog: 117,
    closed: {
      date: '2026-12-16',
      note: 'PR #108: the screens are built from shared parts in apps/web/app/ui: Button, Card, Field, Sheet, ListRow, Money, StatusText, and Screen with its header, title and links. Each draws what the screens drew before, so all 136 signed-in screen states outline the same, element for element and class for class, in light and dark. §5.4 now says what the app is built with.',
    },
  },
  {
    id: 'GAP-61',
    title:
      'An OpenAI account with no credit was read as busy: each receipt was tried four times, then said OpenAI “didn’t answer”, and the key test said the key works.',
    affects: ['NFR-ARC-02', 'F-06', 'FR-INT-16'],
    severity: 'High',
    evidence:
      'Your report of Nov 9: GPT-5.6 Luna read no receipts though the key tested fine. OpenAI answered 429 “You have no credits remaining” with a new code, `credit_balance_exhausted`; only `insufficient_quota` was known as no credit, so it was retried as a rate limit (US-READ-15 AC4). The key test lists models, which costs nothing, so it passes with no credit.',
    fix: 'Both codes are no credit: stored at once with OpenAI’s own words, never retried; the key test says it checks the key, not its credit (#116).',
    backlog: 116,
    closed: {
      date: '2026-11-09',
      note: 'PR #99: a reading OpenAI refuses for no credit says so, in OpenAI’s words, and isn’t retried.',
    },
  },
  {
    id: 'GAP-60',
    title:
      'A card’s credit is matched to nothing, so a refund to a company card has no statement line as its evidence.',
    affects: ['FR-EXP-21', 'FR-INT-24', 'F-76'],
    severity: 'Low',
    evidence:
      'Found building your refund design of Oct 27 (Q60). Matching takes only charges above zero, by the rule and by hand. The money is right already: a refund of a company-card purchase is the company’s, so it is kept out of the claim.',
    fix: 'Match a credit to a refund as a charge is matched to a purchase (#115).',
    backlog: 115,
  },
  {
    id: 'GAP-59',
    title:
      'A refund couldn’t be confirmed, and one read with confidence took itself off a claim with no purchase behind it.',
    affects: ['FR-EXP-21', 'F-76'],
    severity: 'High',
    evidence:
      'Your report of Oct 27: Looks right on a refund receipt said “Enter an amount of zero or more”, and the database refused a confirmed amount below zero too. Nothing checked a reading’s sign, so a confident refund was Ready, filed to a trip or report, and every total took it off.',
    fix: 'Refunds as FR-EXP-21 sets out: confirmed and edited below zero, held out of every claim until paired with their purchase (#114).',
    backlog: 114,
    closed: {
      date: '2026-10-27',
      note: 'PR #94: a refund is confirmed, held out of every claim on its own, by a database check too, and counts once paired with its purchase (ADR-0054).',
    },
  },
  {
    id: 'GAP-58',
    title:
      'Nobody is told when the organization’s AI or OpenRouteService key stops working, so receipts and drives can wait unread with no one knowing why.',
    affects: ['FR-PLT-12', 'F-75'],
    severity: 'Low',
    evidence:
      'Recommended with your notifications requirement of Oct 19. A refused or used-up key leaves a receipt needing a look, or a drive not measured, each saying why, and the person is told of those; but the owner who keeps the key isn’t told the key is the cause.',
    fix: 'A push to owners and finance admins when a key is refused or used up, once until it works again (US-INBOX-04, #113).',
    backlog: 113,
  },
  {
    id: 'GAP-57',
    title:
      'The app on the iPhone’s Home Screen couldn’t be refreshed: it has no Safari bar to reload from.',
    affects: ['NFR-UX-08', 'F-74'],
    severity: 'Medium',
    evidence:
      'Your requirement of Oct 19. The app is installed standalone (its manifest), so Safari’s reload and pull to refresh aren’t there; a screen showed what it had loaded until the app was closed and opened again, and a new release wasn’t picked up.',
    fix: 'Pull down from the top of any screen to refresh it, or tap the refresh button in its header (#111).',
    backlog: 111,
    closed: {
      date: '2026-10-19',
      note: 'PR #90: every screen refreshes by pulling down from the top, or by its header’s refresh button.',
    },
  },
  {
    id: 'GAP-56',
    title:
      'A stop could only be typed in full, and was measured to whichever place OpenRouteService ranked first for it, so a landmark or a chain could be routed to the wrong place.',
    affects: ['FR-CAP-14', 'FR-CAP-04', 'F-14'],
    severity: 'Medium',
    evidence:
      'Your requirement of Oct 19, to type landmarks and destinations and have the app suggest them and fill in the address. ADR-0039 named the weakness: the workflow searched each stop for its best match, so “the airport” or a coffee chain went to the first match, and the drive’s page could only show where it landed. There was no choosing among matches.',
    fix: 'Suggest places as a stop is typed, the person’s own first, and measure a place picked from exactly where it is (FR-CAP-14, ADR-0052, #108).',
    backlog: 108,
    closed: {
      date: '2026-10-19',
      note: 'PR #89: each stop suggests your saved places, the places you drove to and OpenRouteService’s landmarks, businesses and addresses; a place picked is pinned and measured from exactly there.',
    },
  },
  {
    id: 'GAP-55',
    title:
      'A line the reading got wrong can’t be corrected, removed or added on its own: the only fix is deleting the whole statement.',
    affects: ['FR-CAP-13', 'FR-CAP-10', 'F-65'],
    severity: 'Medium',
    evidence:
      'Your question of Oct 10, what to do if one line is wrong. Confirming a statement takes every line as read, so a misread amount stays wrong: it doesn’t match its expense, and a later statement listing it correctly adds it again as a second charge, since a charge is kept once by a key that includes its amount. The only fix is deleting the statement and bringing it in again, or the downloaded list.',
    fix: 'Reconcile a statement line by line before it is matched: correct, remove or add a line beside its PDF, each change kept with what was read and who made it, matched once its lines make its totals (FR-CAP-13, #107).',
    backlog: 107,
  },
  {
    id: 'GAP-54',
    title:
      'An expense could be paid by one card charge at most, so a receipt the card billed in parts, such as a ride and its tip, couldn’t be matched.',
    affects: ['FR-INT-24', 'F-65'],
    severity: 'Medium',
    evidence:
      'Your report of Oct 10: an Uber receipt of $24.11, charged to your card as $21.11 and $3.00. Neither charge is $24.11, so neither matched on its own, and by hand the second was refused: a database index held each expense to one charge (ADR-0046), and the app offered only expenses no charge paid for. Uber charges a trip’s tip apart, so it recurs on every ride with one; a hotel’s deposit and balance do the same.',
    fix: 'Let an expense be paid by several charges: matched by hand to one already paid for, shown with what its charges come to; and on their own when two alike charges within three days make up its amount exactly and are the only two that do (#106, ADR-0051).',
    backlog: 106,
    closed: {
      date: '2026-10-10',
      note: 'PR #84 (#106): an expense shows each charge that paid for it and what they come to; your $21.11 and $3.00 Uber charges match your $24.11 receipt on their own, and any charge can be added to an expense by hand.',
    },
  },
  {
    id: 'GAP-46',
    title: 'A receipt filed by mistake can’t be deleted: only a duplicate can.',
    affects: ['FR-CAP-11', 'F-67'],
    severity: 'Medium',
    evidence:
      'Your report of Oct 7: a flight confirmation you forwarded, with no amounts, was filed as a receipt, with an expense that needs a look, and nothing removes it. `delete_receipt()` (ADR-0028) is reached only from the choice on a possible duplicate.',
    fix: 'Delete on a receipt’s page, for its own member, through `delete_receipt()`, until its expense is submitted, its file removed once the deletion commits (#100).',
    backlog: 100,
    closed: {
      date: '2026-10-07',
      note: 'PR #77 (#100): Delete this receipt on a receipt’s page, behind `receipts.delete`, for its own member until its expense is submitted; its readings, expense and file go, and the audit trail keeps what it was.',
    },
  },
  {
    id: 'GAP-45',
    title:
      'A card charge matched after its expense’s report was submitted leaves that claim as submitted, so it may already have been claimed.',
    affects: ['FR-INT-25', 'F-66'],
    severity: 'Medium',
    evidence:
      'Building #98: who paid an expense never changes once it is submitted (Q48, ADR-0045), and a statement arrives monthly, often after the trip’s report went in. The charge still matches and documents the expense, but its claim stays as submitted.',
    fix: 'Know the card at the receipt: a receipt the reading shows paid with a card already brought in, by its last four digits, is Paid by the company as soon as it is read, before its report is submitted (#99).',
    backlog: 99,
  },
  {
    id: 'GAP-41',
    title: 'A receipt that holds several purchases is read as one, mixing their taxes and fees.',
    affects: ['FR-INT-22', 'FR-INT-23', 'FR-INT-04', 'F-55'],
    severity: 'Medium',
    evidence:
      'Your report of Oct 6: two flight receipts you forwarded each listed the ticket, its fare and taxes bought on one day on one card, and a seat upgrade bought later on your personal card with its own taxes and fees, which isn’t to be expensed. The reading took the upgrade’s taxes and fees with the ticket. Its instructions treat a document as one purchase: they say a payment is never a line, and nothing of a document charged on different days to different cards, so a later purchase’s charges merge into one reading.',
    fix: 'Read each purchase on a receipt as its own group of lines, with its own taxes, fees, date and card, and let a whole purchase be left out of the claim with a reason (#96).',
    backlog: 96,
    closed: {
      date: '2026-10-07',
      note: 'PR #66 (#96), at your word of Oct 7, behind Several purchases on one receipt (`receipts.purchases`): a reading asks for each separate purchase a document holds and the purchase each line, tax and fee belongs to, and the expense takes the first purchase’s date. Each purchase’s taxes and fees are spread over only its own items, and with itemized lines on, a whole purchase can be left out with a reason, taking off it and its own taxes and fees. A reading whose purchases don’t add up is held for a look. Your two fares need Read again with the switch on, or an Edit by hand.',
    },
  },
  {
    id: 'GAP-25',
    title: 'Photos emailed in are stored with their location.',
    affects: ['NFR-PRV-03'],
    severity: 'Medium',
    evidence:
      'Found writing the user stories (US-PRV-01). The browser redraws a photo before upload, dropping its metadata; email-in stores an attachment’s bytes as they arrived, and an image the browser can’t decode is uploaded unchanged.',
    fix: 'Strip image metadata on the server before storing, for every source, with a test (#68).',
    backlog: 68,
  },
  {
    id: 'GAP-26',
    title: 'Some requirements say more than the build does.',
    affects: ['FR-CAP-02', 'FR-INT-03', 'FR-EXP-05', 'NFR-DAT-05', 'NFR-DEL-05', 'NFR-SEC-08'],
    severity: 'Medium',
    evidence:
      'Writing a Given/When/Then criterion for every requirement checked each against the code. Nineteen requirements promise something the build does only in part, such as a personal receipts address (FR-CAP-02) or a flag for every capability (NFR-DEL-05). The criteria claim only what is built; the requirements still say more.',
    fix: 'Bring each requirement’s wording to what is built, or build the rest, item by item as you choose (#69).',
    backlog: 69,
  },
  {
    id: 'GAP-24',
    title: 'Detailed requirements are scattered, with no acceptance criteria you can sign off.',
    affects: ['NFR-DEL-09', 'F-53'],
    severity: 'Medium',
    evidence:
      'Your review of Oct 4. Your detailed requirements, such as those for duplicates and expense reports, are recorded, but across requirement texts and their notes, your answers to questions, decision records and the change log; the rules a test proves are written only as test names. No page lists, per requirement, the criteria it is accepted on, who decided each one, and which test proves it.',
    fix: 'User stories with Given/When/Then acceptance criteria in these records, each criterion traced to a test or shown as untested, a register of the rules’ numbers, and a page for them (#65, Q26).',
    backlog: 65,
    closed: {
      date: '2026-10-04',
      note: 'PR #57: 108 user stories with 588 acceptance criteria cover every built requirement and feature and every planned requirement from your words. Each criterion says who decided it and which test proves it; the 82 built criteria no test proves yet are listed against #66. The register holds 18 rules, each held to the code.',
    },
  },
  {
    id: 'GAP-23',
    title: 'Duplicates are matched on the total, which a tip or an amended receipt changes.',
    affects: ['FR-INT-18', 'F-48'],
    severity: 'Medium',
    evidence:
      'Your review of Oct 4: the same purchase with a tip added, or an amended receipt, has another total, so it isn’t flagged. Since PR #49 a match needs the same vendor and total, dated a day apart at most; time and place aren’t read from receipts yet.',
    fix: 'Match on vendor, date, time and location, the total free to differ, and tell a duplicate (everything the same) from a possible one that may need a merge or a replacement (#61, after #53).',
    backlog: 61,
    closed: {
      date: '2026-10-04',
      note: 'PR #54 (ADR-0031): with a time and a place on both receipts, a similar merchant at the same place on the same day, at most 30 minutes apart, is one purchase, whatever the total; exact when the minute and the total match too. Without them, the total still decides (Q18).',
    },
  },
  {
    id: 'GAP-01',
    title:
      'Real receipts are stored in production, and nothing backs them up. Supabase’s Free plan keeps no backups of its own.',
    affects: ['NFR-REL-01', 'NFR-REL-02', 'NFR-REL-03', 'NFR-REL-05', 'BO-4'],
    severity: 'High',
    evidence:
      'ADR-0014 and the roadmap make the nightly backup a precondition of real use; real receipts have been captured since Oct 2. The backup was built in PR #23 (#1) and needed its storage and secrets (#2).',
    fix: 'Set up its storage and secrets and run it once (#2), then restore it (#10).',
    backlog: 2,
    closed: {
      date: '2026-10-03',
      note: 'The backup ran for real on Oct 3: 51 tables and the one receipt image, encrypted in Backblaze B2, and the uploaded copy decrypted back to the same dump. It runs every night. Restoring it is #10.',
    },
  },
  {
    id: 'GAP-18',
    title: 'The backup’s own key can delete the backups once their 30-day Object Lock has passed.',
    affects: ['NFR-REL-01', 'F-37'],
    severity: 'Medium',
    evidence:
      'Runbook section 5 creates a Read and Write Backblaze key, which includes deleting. Object Lock protects each file for its first 30 days only. After that, a leaked key could erase the monthly dumps and every older receipt image, which ADR-0014 says are never deleted from the copy.',
    fix: 'A key that can list, read and write but not delete (#48).',
    backlog: 48,
  },
  {
    id: 'GAP-21',
    title:
      'The automated screen checks see only signed-out screens, and their iPhone engine is not iOS Safari.',
    affects: ['NFR-UX-01', 'NFR-UX-02'],
    severity: 'Medium',
    evidence:
      'CI has no signed-in user, so its accessibility and layout checks load each screen’s sign-in prompt, never the forms and lists people use. Its iPhone run is WebKit on Linux, which has no native date picker. On Oct 3 you found From and To overlapping on Trips on your iPhone; a sweep of every signed-in screen then found the same in four more forms, and a colour-contrast failure on receipts whose readings differ.',
    fix: 'A signed-in run in CI: the real API on a test database with a test sign-in, every screen in each state, at phone and desktop widths, in light and dark, with the layout and accessibility checks (#54).',
    backlog: 54,
    closed: {
      date: '2026-10-03',
      note: 'Gate G5 now opens 26 signed-in screens and states, seeded through the real API and reading workflow, in desktop Chromium and iPhone WebKit at 375, 393 and 440 px, light and dark, checking layout and WCAG 2.2 AA (PR #38). Put back, the overlapping date fields and the contrast failure of Oct 3 both fail it. That the engine is not iOS Safari is GAP-22.',
    },
  },
  {
    id: 'GAP-22',
    title: 'No automated check runs on iOS Safari itself.',
    affects: ['NFR-UX-02'],
    severity: 'Low',
    evidence:
      'Gate G5’s iPhone run is WebKit on Linux, which draws form controls its own way. Since PR #38 it fails any date field still drawn natively, the cause of the Oct 3 overlap, but another iOS-only quirk would still reach a phone first.',
    fix: 'Check a changed screen on an iPhone in production right after its release, as the pull request template asks (ADR-0025, Q13), and decide whether a device cloud run is worth its cost (#57).',
    backlog: 57,
  },
  {
    id: 'GAP-20',
    title:
      'Within an organization, any member can see and change every member’s receipts, expenses and trips.',
    affects: ['FR-GOV-01'],
    severity: 'Medium',
    evidence:
      'Row-level security keeps organizations apart, but inside one the API checks only that the caller is a member. Found while building trips (#16), which follow the same rule as expenses. Harmless while every organization has one person; the first invite (#29) would show a new member their colleagues’ spending.',
    fix: 'A member sees and changes their own; an approver sees what they approve; finance admins see everything, and auditors read it. Enforced in the API, with a test for each role, before anyone is invited (#50).',
    backlog: 50,
    closed: {
      date: '2026-10-04',
      note: 'PR #58 (ADR-0035): enforced in the database, not only the API. Each request names its caller to Postgres; a member or approver sees only their own receipts, expenses, trips and reports and what hangs off them, owners, finance admins and auditors see everyone’s, everyone changes only their own, and an auditor nothing. Tested for each role by API and directly as the app’s database role. Approval isn’t built, so an approver sees only their own until #24.',
    },
  },
  {
    id: 'GAP-19',
    title:
      'The dependency audit lets one high advisory through: braces (GHSA-vfj7-8cjw-p6xm), which has no fixed version yet.',
    affects: ['NFR-SEC-12'],
    severity: 'Low',
    evidence:
      'Published on Oct 3 and failed G4 on every branch. braces reaches us only through lint tooling (eslint-config-next, a dev dependency), never the deployed app, and expands only globs written in this repository. No release of braces, micromatch or Next’s lint plugin avoids it yet.',
    fix: 'Ignored in pnpm-workspace.yaml at your direction on Oct 3. Advisory watch checks every Monday and fails once a fix exists; then update and remove the ignore (#49).',
    backlog: 49,
  },
  {
    id: 'GAP-02',
    title:
      'Preview builds hold production credentials: `DATABASE_URL` and `SUPABASE_SECRET_KEY` are set for Preview as well as Production.',
    affects: ['NFR-SEC-13', 'NFR-SEC-01'],
    severity: 'High',
    evidence:
      'Vercel environment variables, read Oct 2 (names and targets only). Every branch push builds unreviewed code that can read production data and every stored receipt.',
    fix: 'Untick Preview on both. Previews then have no database until staging exists (#30); CI tests against its own Postgres, so nothing is lost.',
    backlog: 3,
    closed: {
      date: '2026-10-03',
      note: 'You unticked Preview on both; Vercel now lists `DATABASE_URL` and `SUPABASE_SECRET_KEY` for Production only (read Oct 3, names and targets only). Previews now have no data, which Q13 is about.',
    },
  },
  {
    id: 'GAP-03',
    title:
      'Sign-in has no second factor. Increment 1 planned TOTP, and approvals need it for step-up.',
    affects: ['FR-PLT-03', 'FR-GOV-04'],
    severity: 'High',
    evidence:
      'The API reads the session’s assurance level (`aal1` or `aal2`), but nothing enrolls a factor or asks for one.',
    fix: 'TOTP enrollment and challenge on the sign-in page; require `aal2` where approvals and admin actions need it (#8).',
    backlog: 8,
    closed: {
      date: '2026-10-05',
      note: 'Behind `security.second-factor` (ADR-0042): authenticator apps are added in Settings › Sign-ins, and while the organization has it on, sign-in asks for the code and every admin action needs aal2; approving someone else’s spend calls the same check with #24. What a token from a password alone can still do through the API is GAP-33.',
    },
  },
  {
    id: 'GAP-04',
    title:
      'A reading can be Ready although its parts don’t add up to the total or its date is in the future.',
    affects: ['FR-INT-04'],
    severity: 'Medium',
    evidence:
      '`isAutoReady()` checks confidence and unreadable values only; normalization checks the date’s format, not its plausibility. Two agreeing models make a silent error less likely, not impossible.',
    fix: 'Add reconciliation (subtotal + taxes + tip against the total, with a tolerance for rounding) and a date window to the Ready rule (#7).',
    backlog: 7,
    closed: {
      date: '2026-10-03',
      note: 'A reading is Ready only if its subtotal, taxes and tip make the total, a minor unit allowed per tax or tip line, and its date is no more than a day after the upload and no more than a year before it. A reading that fails says which, on the receipt (PR #40).',
    },
  },
  {
    id: 'GAP-05',
    title:
      'The outbox relay isn’t running, so a receipt whose eager send fails waits until someone presses Read again.',
    affects: ['NFR-DAT-07', 'F-33'],
    severity: 'Medium',
    evidence:
      '`RELAY_DATABASE_URL` is not set in Vercel (read Oct 2), and the relay is registered only when it is (ADR-0017 §5).',
    fix: 'Add `RELAY_DATABASE_URL` for Production (#11).',
    backlog: 11,
  },
  {
    id: 'GAP-06',
    title:
      'Nothing finds a receipt stuck in Reading. The SLO promises every receipt reaches a status, checked hourly.',
    affects: ['NFR-DAT-07', 'F-33'],
    severity: 'Medium',
    evidence:
      'No reconciliation job among the workflow functions; the SLO table in delivery §7.7 names one.',
    fix: 'An hourly workflow that settles or re-reads receipts left in Reading too long, and reports them (#12).',
    backlog: 12,
  },
  {
    id: 'GAP-07',
    title: 'Errors go nowhere anyone looks: error tracking is built but has no destination.',
    affects: ['NFR-OPS-01', 'F-32'],
    severity: 'Medium',
    evidence:
      '`NEXT_PUBLIC_SENTRY_DSN` is not set in Vercel (read Oct 2), so Sentry stays off. Failures reach only Vercel’s short-lived logs.',
    fix: 'Create a Sentry project and add its DSN (#13).',
    backlog: 13,
  },
  {
    id: 'GAP-08',
    title: 'Nothing outside the app notices when production is down.',
    affects: ['NFR-REL-04'],
    severity: 'Medium',
    evidence:
      'The readiness endpoint exists and is tested, but no external check calls it, so availability is never measured.',
    fix: 'A scheduled GitHub Actions check of `/api/v1/health/ready` every 15 minutes; GitHub emails on failure, with no new account (#14).',
    backlog: 14,
  },
  {
    id: 'GAP-09',
    title:
      'The release script has no test, though it decides what goes live and refuses to roll production back.',
    affects: ['NFR-DEL-03', 'NFR-REL-07', 'F-36'],
    severity: 'Medium',
    evidence:
      '`.github/scripts/promote-production.mjs` was exercised by hand before PR #17; no test runs in CI.',
    fix: 'Commit its test harness with stand-in Vercel and GitHub answers, and run it in G2 (#15).',
    backlog: 15,
  },
  {
    id: 'GAP-10',
    title:
      'The app could hard-delete expenses, reports and receipts: only the audit log is protected.',
    affects: ['NFR-DAT-05'],
    severity: 'Medium',
    evidence:
      'Migration 0001 granted DELETE on every tenant table to `expensewise_app`; the append-only trigger covers `audit_events` alone. Since migration 0017 the app can’t delete receipts, readings, confirmations or expenses except through `delete_receipt()` (ADR-0028); it can still delete reports, approval steps and mileage logs.',
    fix: 'Revoke DELETE on financial tables (or add a trigger that refuses it), with a test (#33).',
    backlog: 33,
  },
  {
    id: 'GAP-11',
    title:
      'A breaking API change would pass CI: G3 checks that the contract matches the code, not that it stays compatible.',
    affects: ['NFR-ARC-04', 'NFR-DEL-01', 'F-35'],
    severity: 'Low',
    evidence:
      '`contract:check` compares `openapi.json` with the code. G3 as written also names a breaking-change diff and migrations on a copy.',
    fix: 'Diff the contract against `main` in G3 and fail on a breaking change without a new version (#34).',
    backlog: 34,
  },
  {
    id: 'GAP-12',
    title: 'Seven-year retention with legal hold, promised for Phase 0, has no design.',
    affects: ['NFR-PRV-01'],
    severity: 'Medium',
    evidence:
      'Vision C5 puts retention in Phase 0; no ADR, table or job implements it. Nothing is deleted today, so nothing is lost yet.',
    fix: 'Your answer to Q2, then an ADR and the retention fields (#35).',
    backlog: 35,
  },
  {
    id: 'GAP-13',
    title: 'Subprocessor agreements are unconfirmed.',
    affects: ['NFR-PRV-04'],
    severity: 'Medium',
    evidence:
      'ADR-0010 requires a data processing agreement with every subprocessor. Receipts reach Supabase, Vercel, Inngest and Anthropic, and OpenAI on the fallback path (ADR-0020).',
    fix: 'Your answer to Q3 (#36).',
    backlog: 36,
  },
  {
    id: 'GAP-14',
    title: 'A field doesn’t show the receipt text it came from, and can’t be corrected with a tap.',
    affects: ['FR-INT-11'],
    severity: 'Low',
    evidence:
      'The receipt page shows each model’s values with their confidence and the original image; the schema asks for no source text. Since #47 a reading that needs a look can be corrected, but a Ready one can’t.',
    fix: 'Ask the model for each field’s source line and highlight it, and correct any field with a tap, as a reversal once it is an expense (#37).',
    backlog: 37,
    closed: {
      date: '2026-10-04',
      note: 'PR #58, behind Where each field was read: each field shows the line of the receipt it was read from, as text (no highlight on the image: the models give no position), and a Ready receipt’s field is corrected with a tap through its expense, until the expense is submitted. Correcting an approved one is a reversal, which comes with approval (#24).',
    },
  },
  {
    id: 'GAP-17',
    title:
      'A receipt that needs a look is a dead end: the page offers no way to confirm or correct it.',
    affects: ['FR-INT-15', 'FR-INT-11'],
    severity: 'Medium',
    evidence:
      'Reported by the product owner on Oct 2. The receipt page’s only action is Read again; the receipt review design (design §5.3) has Looks right and Edit a field. Every fallback reading lands in Needs a look (ADR-0020).',
    fix: 'Build both actions; either makes the receipt Ready, with an audit event (#47).',
    backlog: 47,
    closed: {
      date: '2026-10-03',
      note: 'Looks right and Edit a field are on the receipt page (F-40, ADR-0021): either makes the receipt Ready, records who did it in the audit trail, and keeps each correction beside what the model read.',
    },
  },
  {
    id: 'GAP-15',
    title: 'Nothing proves the model is called without tools.',
    affects: ['NFR-SEC-07'],
    severity: 'Low',
    evidence: 'The Claude extractor passes no tools today, but no test fails if one is added.',
    fix: 'Assert in the extractor tests that no tools are sent (#38).',
    backlog: 38,
    closed: {
      date: '2026-10-05',
      note: 'A test builds every request a reader can send, to each Claude model and to OpenAI, with each addition on, off and left out, for a photo and a PDF, and fails if any carries a tool, a tool choice or a function, or a field beyond those it sends today (#38).',
    },
  },
  {
    id: 'GAP-16',
    title: 'Capture to Ready isn’t measured end to end.',
    affects: ['NFR-PERF-01'],
    severity: 'Low',
    evidence:
      'Each reading stores its own latency; nothing records the time from filing to settlement.',
    fix: 'Record it at settlement and show the p95 beside the comparison (#32).',
    backlog: 32,
    closed: {
      date: '2026-10-04',
      note: 'PR #58: each receipt keeps when its first reading settled, and the comparison shows the 95th percentile against 30 seconds, behind Capture-to-Ready time. Reading production’s figure is #75.',
    },
  },
];

/** Decisions only the product owner can make. Each confirms a requirement or closes a gap. */
export const QUESTIONS: readonly Question[] = [
  {
    id: 'Q1',
    title: 'Real receipts before backups',
    ask: 'Keep capturing real receipts while the backup is built, or pause until the first backup has been restored?',
    why: 'The roadmap made the backup a precondition of real use (D-14, ADR-0014), and real receipts are in production. Since Oct 3 a copy goes off-site every night (GAP-01 closed), but none has been restored yet (#10).',
    recommendation:
      'Keep capturing, and keep every original (paper or email) until #10 passes. The backup is about a day of work plus your 20-minute setup.',
    affects: ['GAP-01', 'NFR-REL-01'],
  },
  {
    id: 'Q2',
    title: 'Retention',
    ask: 'Is seven years the default, configurable per organization, with legal hold? And must it exist before the Phase 1 exit, or before a second organization?',
    why: 'Vision C5 promised retention in Phase 0. Nothing deletes data today, so the risk is keeping too much, not losing it.',
    recommendation:
      'Seven years, built before a second organization stores data. Until then, nothing is deleted.',
    affects: ['NFR-PRV-01', 'GAP-12'],
  },
  {
    id: 'Q3',
    title: 'Subprocessor terms',
    ask: 'ADR-0010 asks for a data processing agreement with every subprocessor. For Phase 1, do the standard terms of your own Supabase, Vercel, Inngest, Anthropic and OpenAI accounts satisfy it?',
    why: 'Receipts are personal data and tax evidence. Each of these vendors sees them.',
    recommendation:
      'Yes for Phase 1, while the only data is yours; sign each vendor’s DPA before a second person’s data arrives.',
    affects: ['NFR-PRV-04', 'GAP-13'],
  },
  {
    id: 'Q4',
    title: 'Outcome measures while you are the only user',
    ask: 'Touches per expense and minutes per trip apply to you now. Submit-to-reimbursed doesn’t, while you approve your own reports. Measure it from the first second member, or drop it until Phase 2?',
    why: 'BO-3’s measure needs a baseline in Phase 1, and a solo organization reimburses itself.',
    recommendation:
      'Measure the first two from increment 2; start BO-3’s baseline with the pilot team.',
    affects: ['BO-1', 'BO-2', 'BO-3'],
  },
  {
    id: 'Q5',
    title: 'Shipping without flags',
    ask: 'AP8 says every capability ships dark behind a flag. ADR-0017 shipped the receipt pages unflagged because you are the only user. Keep that exception until a second member joins?',
    why: 'Flags cost a little on every change; they matter once someone else would see an unfinished feature.',
    recommendation: 'Yes, and flag everything again from the first invite (#29).',
    affects: ['NFR-DEL-05'],
    answer: {
      date: '2026-10-04',
      text: 'Flag every feature from now on, each off by default; you switch each one on after checking it on your iPhone in production. The screens already released stay as they are. Each organization’s owner switches its own features in Settings › Features, at once and without a release, and the server’s override still beats that switch (ADR-0032).',
    },
  },
  {
    id: 'Q6',
    title: 'What counts as matching the receipt',
    ask: 'Checking an expense against its receipt (FR-GOV-10): must the amount equal the receipt’s total, or may a person claim less with a reason, such as a hotel bill with a personal minibar charge, or one receipt split across several expenses? And should a mismatch be caught while editing and before submission, or only at review?',
    why: 'An exact rule rejects honest partial claims; a loose one lets over-claims through. A rejection at review costs a full round trip, which catching it before submission avoids; the approval flow already checks receipts on submit (journeys §4.4).',
    recommendation:
      'Merchant (loosely), date and currency must match. The amount may be lower than the receipt’s only with a reason, never higher, and expenses split from one receipt may not add up to more than it. Show a mismatch as soon as the expense is edited, refuse to submit one without a reason, and let review return the whole report for any mismatch it finds.',
    affects: ['FR-GOV-10', 'FR-EXP-09', 'FR-EXP-10', 'FR-GOV-13'],
    answer: {
      date: '2026-10-03',
      text: '1B and 2B, as recommended. An expense may claim less than its receipt with a reason, never more (FR-EXP-10). A difference shows as soon as the expense is edited, and a report can’t be submitted while one has no reason (FR-GOV-13); review still returns the whole report for any mismatch.',
    },
  },
  {
    id: 'Q7',
    title: 'What a type is, beside a category',
    ask: 'Expenses need categories and types (FR-EXP-11). Which shape? A: one tree. A category such as Travel holds types such as Airfare, Lodging and Taxi; a person picks the type and its category follows. B: two separate choices on every expense, a type for what was bought and a category for where finance books it. C: something else.',
    why: 'It decides what a person picks on each expense, what the reader suggests (#18), what reports and the accountant’s year-end summary total by (FR-INS-03), and where rules attach: meals need attendees, mileage has a rate, some types need a receipt above a limit.',
    recommendation:
      'A. The type says what was bought and carries its rules; the category carries the GL and tax codes and is what summaries total. A person picks one thing, never two, and the reader suggests one thing. Each organization starts from a ready-made set that owners and finance admins can rename, add to or retire.',
    affects: ['FR-EXP-11', 'FR-INT-10', 'FR-INS-03'],
    answer: {
      date: '2026-10-03',
      text: 'Two trees: categories and types are separate lists, and a category filters the types available to choose from (FR-EXP-11).',
    },
  },
  {
    id: 'Q8',
    title: 'What turning an AI model off covers',
    ask: 'Turning AI models on and off (FR-INT-16). 1, who switches: A, each organization in Settings, by owners and finance admins; B, only you, for every organization at once; C, both. 2, with every model off: A, receipts are still filed but not read, and wait in Needs a look to be filled in by hand; B, the last model can’t be turned off. 3, the OpenAI fallback: A, a switch like the others; B, always on while its key is there.',
    why: 'Two Claude models read every receipt today, so each costs twice (ADR-0017). The switch is how the tier decision (#21) takes effect, and how spend stops during an outage or a bad model release without a deploy.',
    recommendation:
      '1C: each organization chooses in Settings, and you keep an operator switch per model, as a flag, for outages. 2A: every model may be off, since a receipt can always be filled in by hand (ADR-0022). 3A: the fallback is a switch like the others, on by default.',
    affects: ['FR-INT-16', 'FR-INT-08', 'FR-INT-09'],
    answer: {
      date: '2026-10-03',
      text: '1C and 2A: each organization switches models in Settings and you keep an operator switch; every model may be off. OpenAI is no longer a fallback but a model like the others, on or off, and any model can be set as primary (FR-INT-16). New Q11: what a model that is on but not primary does.',
    },
  },
  {
    id: 'Q9',
    title: 'Where a receipt’s time and address live',
    ask: 'Time and address from the receipt (FR-INT-17). 1, where: A, on the receipt’s reading and confirmation, the proof, and shown on its expense; B, also on the expense, editable like merchant and date. 2, the address: A, as printed, plus the city and country picked out of it; B, as printed only. 3, the time: A, the local time as printed, with no time zone, as dates are kept; B, a moment in UTC, which needs the time zone of where you were.',
    why: 'The time settles which trip a shared day’s expense belongs to and, later, which meal it was; the city can suggest the trip, and the country the currency. An editable copy on the expense adds a field that review must check against the receipt (FR-GOV-10).',
    recommendation:
      '1A: they are evidence, so they stay with the proof, and a wrong one is corrected on the receipt like any other field. 2A: the printed text keeps the evidence, and the city and country make it useful. 3A: a receipt prints local time and rarely a zone; guessing one would invent data.',
    affects: ['FR-INT-17', 'FR-INT-01'],
    answer: {
      date: '2026-10-03',
      text: 'On the receipt and on the expense; the address as printed, with its city and country (2A); the time as printed, with its time zone worked out from the address where possible, and set by the person where it can’t be, if they want (FR-INT-17).',
    },
  },
  {
    id: 'Q10',
    title: 'Whether an emailed receipt always waits for review',
    ask: 'Email-in (FR-CAP-02): you asked for an emailed receipt or purchase summary to arrive as a pending receipt for review. A: every emailed one waits for you, whatever the reading. B: the same rule as a photo, Ready when the models are sure and Needs a look otherwise. C: B for receipts, A for purchase summaries such as order confirmations.',
    why: 'Most emailed receipts are typed by a system, so they read cleanly; holding each for review adds a touch per receipt, against fewer than one (BO-1). A purchase summary is weaker proof: it shows what was ordered, not always what was charged.',
    recommendation:
      'C. A purchase summary always waits for review, marked as a summary rather than a receipt; a receipt follows the photo rule. Either way, only mail from an address you sign in with is read.',
    affects: ['FR-CAP-02', 'FR-INT-02'],
    answer: {
      date: '2026-10-03',
      text: 'C: a purchase summary always waits for review; a receipt follows the photo rule (FR-CAP-02).',
    },
  },
  {
    id: 'Q11',
    title: 'What a model that is on, but not primary, does',
    ask: 'AI model switches (FR-INT-16), after your answer to Q8: the primary reads every receipt. A model that is on but not primary: A, also reads every receipt, and a receipt is Ready only when it agrees with the primary, as the two Claude models do today; B, reads only when the primary can’t, in an order you set; C, does nothing until it is made primary.',
    why: 'A pays for a second reading of every receipt; B costs nothing until the primary fails, from an outage or no credit, and keeps receipts moving; C is simplest, but a primary outage leaves every receipt for you to fill in.',
    recommendation:
      'B, with A as a setting you turn on while choosing a primary (#21), so the comparison stays available without paying for it every day.',
    affects: ['FR-INT-16', 'FR-INT-02', 'FR-INT-08'],
    answer: {
      date: '2026-10-03',
      text: 'B: exactly one model is primary and reads every receipt; any other model that is on is a back-up, reading only when the primary can’t, in the order set (FR-INT-16). The optional side-by-side comparison suggested alongside B was not part of your answer, so it is not planned.',
    },
  },
  {
    id: 'Q12',
    title: 'How dates are shown',
    ask: 'Screens show dates three ways today: 2026-09-30 on receipts and expenses, 10/3/2026, 1:12 PM for when something was added or checked, and Sep 29 – Oct 1, 2026 on trips. Pick one for showing a date: A, Sep 30, 2026; B, 2026-09-30; C, the phone’s own format (09/30/2026 in the US).',
    why: 'One format reads faster and avoids 10/3 meaning October 3 to you and 10 March to a European colleague. Forms keep the phone’s date picker whatever is chosen, and a model’s reading table keeps the date exactly as read.',
    recommendation:
      'A everywhere a date is shown, with the time as 1:12 PM where one matters: unambiguous in any country, and already how trips read.',
    affects: ['NFR-UX-02', 'NFR-UX-06'],
    answer: {
      date: '2026-10-03',
      text: 'A, as recommended: Sep 30, 2026, with the time as 1:12 PM where one matters, everywhere a date is shown (NFR-UX-06, #55).',
    },
  },
  {
    id: 'Q13',
    title: 'Where to check a changed screen on your iPhone, now previews have no data',
    ask: 'Since #3, a preview build has no database, so a signed-in screen on a preview has nothing on it. The pull request template still asks for a changed screen to be checked on an iPhone through the preview before merging. A: check on production, right after each release. B: build staging next (#30, from P3 to P1): a second free Supabase project with made-up data that previews use. C: drop the iPhone check and rely on CI.',
    why: 'CI’s iPhone run is WebKit on Linux, not iOS Safari (GAP-22), so the iPhone check is what catches an iOS-only fault, as your Oct 3 screenshot did. A finds it after it reaches production; B finds it before. Staging also gives the delivery lifecycle the release candidate environment it describes (delivery §7.3). The Free plan allows two projects, so B costs nothing; it needs about 20 minutes of your setup, and the rest is mine.',
    recommendation: 'B, with A until staging is ready. C would leave GAP-22 with no defence.',
    affects: ['NFR-SEC-13', 'NFR-UX-02', 'GAP-22'],
    answer: {
      date: '2026-10-03',
      text: 'A: a changed screen is checked on an iPhone in production right after its release. No staging environment (ADR-0025).',
    },
  },
  {
    id: 'Q14',
    title: 'Whether an expense on no trip needs you',
    ask: 'The Home dashboard (#28) shows expenses that aren’t on a trip. A: as a figure (“Not on a trip: 3 · $41.75”) that opens them. B: each one goes in Needs you until you put it on a trip or mark it as everyday spend.',
    why: 'Expenses already file to the trip their date falls in (ADR-0023), so one left over is usually everyday spend, like a local lunch or software, that needs no trip. Asking about each would put routine items in the inbox, which DP2 keeps for what really needs you.',
    recommendation:
      'A. If a policy later needs every expense on a trip, that rule can make it B for those organizations.',
    affects: ['FR-INS-01', 'FR-EXP-02'],
    answer: {
      date: '2026-10-03',
      text: 'A: information only, a figure that opens those expenses.',
    },
  },
  {
    id: 'Q15',
    title: 'When incomplete reports join Home',
    ask: 'You asked for incomplete expense reports on Home, and reports don’t exist yet. A: they join when reports are built (#23, P3), and until then Recent trips shows whether each trip’s expenses are all Ready. B: move #23 up, so a trip becomes a draft report 48 hours after it ends and Home shows the ones to finish.',
    why: 'For one person the trip is the report, and a trip whose expenses are all Ready is ready to claim. Reports start to matter when someone else approves them (#24) or an accountant wants them as documents (#25).',
    recommendation: 'A, unless you are reimbursed from reports this quarter.',
    affects: ['FR-INS-01', 'FR-EXP-05'],
    answer: {
      date: '2026-10-03',
      text: 'B: #23 moves up, built third after #28 and #19, and brings reports to finish to Home as part of it.',
    },
  },
  {
    id: 'Q16',
    title: 'Which kind of Bird address you made',
    ask: 'Your address, jpdf7j4q5ukxcliugqji@inbox.ai, is on inbox.ai, not the us1.inbound.bird.com that Bird’s guide gives for a forwarding address. Bird also makes agent mailboxes on inbox.ai. In the Bird dashboard, was it made under Email → Domains → Forwarding, or under Mailboxes? And which event does the webhook listen for?',
    why: 'They arrive differently. A forwarding address raises `email.received` and is read through the inbound-messages API; a mailbox raises `email_mailbox.message_received` and is read through threads. The webhook has to listen for the one that fires, and email-in (#19) reads the matching API.',
    recommendation:
      'Keep whichever it is. If it is a mailbox, set its receive policy to allowlist your sign-in addresses, a second gate before ours, and point the webhook at email_mailbox.message_received.',
    affects: ['FR-CAP-02'],
    answer: {
      date: '2026-10-03',
      text: 'A mailbox, made under Mailboxes; there is no domain of ours, so the address stays on inbox.ai. Its receive policy is now allowlist. Email-in reads it through the mailbox API (ADR-0026).',
    },
  },
  {
    id: 'Q17',
    title: 'Which addresses may send receipts in',
    ask: 'Email-in reads mail only from an address you sign in with. A: keep it that way; an address you send receipts from is added as a sign-in (Settings → Sign-ins). B: each person also keeps a short list of forwarding addresses, each confirmed once with a code sent to it, which let mail in but can’t sign in.',
    why: 'Signing in with an employer’s address ties your ExpenseWise account to that job and its mail policies. A forwarding address only lets receipts in. Either way, each email is proved by its sender’s DKIM signature, and the Bird allowlist must include the address too.',
    recommendation: 'B.',
    affects: ['FR-CAP-02', 'F-16'],
    answer: {
      date: '2026-10-03',
      text: 'A: your work address is already a sign-in, so sign-in addresses stay the only senders; no forwarding list. I had guessed it wasn’t one without being able to see your sign-ins.',
    },
  },
  {
    id: 'Q18',
    title: 'How duplicates are matched until time and place are read',
    ask: 'You want duplicates matched on vendor, date, time and location, the total free to differ. The time and address on a receipt aren’t read yet; that is #53. Until it ships: A: keep matching on vendor, date and the same total, as now. B: match on vendor and date alone, whatever the total.',
    why: 'Without time and place, B flags every two rides with one company on one day: airport to hotel, then hotel to office. Many receipts print no time or address, so even after #53 some will have only vendor, date and total to go on.',
    recommendation:
      'A, then your rule once #53 reads time and place. A receipt that prints neither is still matched on vendor, date and total.',
    affects: ['FR-INT-18', 'GAP-23'],
    answer: {
      date: '2026-10-04',
      text: 'A, with #53 coming soon: it is built now, before #61.',
    },
  },
  {
    id: 'Q19',
    title: 'Whether an exact duplicate is deleted for you',
    ask: 'When vendor, date, time, location and total all match, it is a duplicate, not a possible one. A: it is shown as a duplicate and deleted with one tap, Delete the copy. B: it is deleted automatically, and the audit trail says so.',
    why: 'A deletion can’t be undone, by your answer of Oct 3. A forwarded email matches every time; two real purchases at the same place, minute and amount almost never do. The copy counts in no total while it waits.',
    recommendation: 'A for now; B once a month of use shows no exact match was a real purchase.',
    affects: ['FR-INT-18'],
    answer: {
      date: '2026-10-04',
      text: 'A, for delete and for replace: an exact duplicate is deleted with one tap, and a possible one can replace the earlier receipt.',
    },
  },
  {
    id: 'Q20',
    title: 'What happens on day 28 to a report that can’t close',
    ask: 'A report closes automatically 28 days after it opens, but can’t close while any of its trips has expenses needing review. When both apply: A: it stays open past day 28, marked overdue, and reimbursement of all its trips waits. B: on day 28 the trips still needing review move to the next report, and the rest closes on time.',
    why: 'A trip that ends a few days before day 28 joins the open report and can hold up every other trip in it. B pays the finished trips on time, using your rule that trips can move between reports. The warning of delayed reimbursement shows before day 28 either way.',
    recommendation: 'B.',
    affects: ['FR-EXP-12', 'FR-EXP-05'],
    answer: {
      date: '2026-10-04',
      text: 'B, and by hand too: a report not closing while expenses need review is as intended; a trip still needing review can be moved to another report, or moves to the next one on day 28.',
    },
  },
  {
    id: 'Q21',
    title: 'Where expenses on no trip are claimed',
    ask: 'A report holds trips, so an expense on no trip, such as a local lunch or a software subscription, has no report to go on. A: the open report also takes expenses on no trip, dated up to the day it closes. B: they aren’t claimed through reports.',
    why: 'Home shows them as Not on a trip (Q14). Under B they are never reimbursed.',
    recommendation: 'A.',
    affects: ['FR-EXP-05', 'FR-INS-01'],
    answer: {
      date: '2026-10-04',
      text: 'A, as local expenses: an expense on no trip is local, needs a justification, and can go on a report as local. A receipt from when no trip is under way becomes a local expense needing a justification (FR-EXP-14).',
    },
  },
  {
    id: 'Q22',
    title: 'Which exchange rate converts an amount',
    ask: 'Every amount is converted to your reimbursement currency. A: the rate on the purchase date, from the European Central Bank’s free daily reference rates, which you can replace with the rate on your card statement. B: the rate on the day the report closes.',
    why: 'The purchase date’s rate is the usual policy and doesn’t move while a report waits. The card’s own rate, fees included, is what you were really charged; card feeds (FR-CAP-06) could bring it in later. Each conversion keeps its rate, the rate’s date and its source (NFR-DAT-02).',
    recommendation: 'A.',
    affects: ['FR-EXP-13', 'NFR-DAT-02'],
    answer: {
      date: '2026-10-04',
      text: 'Most cards convert at the time of purchase, so a rate may only be needed when no conversion was done. Q23 follows up.',
    },
  },
  {
    id: 'Q23',
    title: 'What a receipt in another currency is reimbursed at',
    ask: 'A receipt in euros paid with a US card: the card converted it, and your statement shows the dollars charged, any foreign transaction fee included. The receipt shows only euros, so the app doesn’t know the dollars. A: you enter the amount charged from your statement; until you do, an estimate from the purchase date’s reference rate shows, marked as an estimate. B: it stays in euros, and the report totals each currency apart for whoever reimburses you. C: card feeds (FR-CAP-06) bring in the amount charged; until then, as B.',
    why: 'You’re right that the card’s conversion, fees and all, is what you paid, so it is what you should get back. But it reaches the app only from your statement or a card feed. Cash spent abroad, or a card charged in the local currency, has no conversion at all.',
    recommendation: 'A.',
    affects: ['FR-EXP-13', 'F-49'],
    answer: {
      date: '2026-10-04',
      text: 'In your preferred currency, as set in the app (FR-EXP-13). Where the converted amount comes from, a reference rate or your statement, is Q25.',
    },
  },
  {
    id: 'Q24',
    title: 'Who sets the duplicate time window',
    ask: 'You asked for the duplicate time window to be set in Settings (FR-INT-19). A: the organization’s owner sets it once, for everyone’s receipts. B: each person sets it for their own receipts.',
    why: 'Catching duplicates is a control: it stops one purchase being reimbursed twice. A person who can narrow the window on their own receipts can switch that control off for themselves, which an approver or auditor would not accept once there is a team. In a one-person organization the owner is you, so A changes nothing for you today.',
    recommendation: 'A.',
    affects: ['FR-INT-19', 'F-52'],
    answer: {
      date: '2026-10-04',
      text: 'A: the organization’s owner sets it, for everyone. Make sure both of your email addresses have the owner role. A role belongs to the person, not the address: your first sign-in made you the owner of your organization, and your work address was linked to you as a second sign-in (Q17), so both carry it. #64 shows your role in Settings so you can confirm it with each address.',
    },
  },
  {
    id: 'Q25',
    title: 'Where a converted amount comes from',
    ask: 'Your answer to Q23 settles the currency: your preferred one. It leaves where the converted figure comes from when a receipt is in another currency. A: the app converts at the purchase date’s reference rate, shown as converted at that rate, and you can replace it with the amount your card statement shows, fees included. B: the reference rate only, never replaced. C: you always enter the amount from your statement, and nothing is reimbursed until you do.',
    why: 'The reference rate needs no work from you and suits cash and local-currency charges, which have no conversion at all. But your card’s conversion, fees included, is what you actually paid (your answer to Q22), so A lets the statement win where you have it. Each conversion keeps its rate, the rate’s date and its source (NFR-DAT-02).',
    recommendation: 'A.',
    affects: ['FR-EXP-13', 'F-49', 'NFR-DAT-02'],
    answer: {
      date: '2026-10-04',
      text: 'The rate at the time of purchase: the purchase date’s reference rate. Replacing it with the amount on your statement was not asked for, so it isn’t planned.',
    },
  },
  {
    id: 'Q26',
    title: 'How detailed requirements are written down',
    ask: 'Your detailed requirements are recorded today across requirement texts, their notes, your answers to questions, decision records and test names, with no acceptance criteria you can read and sign off (GAP-24). Proposed: each requirement gets user stories (as a…, I want…, so that…) with numbered acceptance criteria in Given/When/Then form, each marked as decided by you or assumed by Claude, and each traced to the automated test that proves it, or shown as untested. The numbers they share, such as 28 days or 30 minutes, are named once in a register of rules. All of it lives in these records, so the checks refuse a delivered story whose criteria no test covers, and it is published as a fifth page after each release. A: as proposed. B: stories and criteria in a separate document, not checked against the code.',
    why: 'A separate document drifts from the code within weeks; these records already fail the build when they disagree with it, and the criteria would inherit that. Stories carry who and why; the Given/When/Then criteria carry the precision, and are what you would accept or reject.',
    recommendation: 'A.',
    affects: ['NFR-DEL-09', 'F-53', 'GAP-24'],
    answer: {
      date: '2026-10-04',
      text: 'A, the user story format as laid out. Go back through the entire build and capture every user story and its acceptance criteria. Asked where they live: in these records (tools/records/src/stories), beside the requirements, and published as a fifth page, User stories & acceptance criteria, after each release; the traceability page links each requirement to its stories.',
    },
  },
  {
    id: 'Q27',
    title: 'What an expense without a category and type holds up',
    ask: 'Every expense has a category and a type (FR-EXP-11). With categories switched on, one without them says so on its page and in the expense list, and holds nothing up. Should it also: A, stay as it is; B, appear in Needs you as well; C, stop its report from being submitted, once reports are submitted (#24); D, both B and C?',
    why: 'Switched on for the first time, every expense you already have lacks them, so B would fill Needs you at once; it is the list of what needs you now. Submission is where finance needs the coding, and where a missing one does harm. A suggestion is shown for most expenses, so confirming one is a tap.',
    recommendation:
      'C, with A until reports are submitted: the expense and the list say what is missing, and submitting needs it (#71).',
    affects: ['FR-EXP-11', 'F-43', 'GAP-28'],
    answer: {
      date: '2026-10-04',
      text: 'B: an expense without a category and type also appears in Needs you, and holds nothing up. Switched on for the first time, Needs you lists every expense you already have until each is coded; most carry a suggestion you confirm with a tap (#71).',
    },
  },
  {
    id: 'Q28',
    title: 'Which rate mileage pays',
    ask: 'Manual mileage (#17) pays each drive at a rate copied onto it from its date. Nothing in the app held a rate, so Claude chose the IRS standard mileage rate for business use: 72.5 cents a mile in 2026, 70 cents in 2025, back to 2022 (ADR-0038). A: keep the IRS business rate, added each December when the IRS announces the next year’s; until it is added, a drive dated in the new year is refused rather than paid at the old rate. B: your own rate a mile, set in Settings, with the IRS rate as its starting value. C: something else.',
    why: 'The rate decides every mileage claim, and it is copied onto each drive, so a later change never alters one already logged (NFR-DAT-04). The IRS rate is what a solo professional can deduct without keeping vehicle costs; an employer may pay less, or more as taxable pay. An organization outside the US would need its own rate and currency, which only B gives.',
    recommendation:
      'A, while you are the only organization; B before a second organization, or anyone outside the US, joins.',
    affects: ['FR-CAP-03', 'F-13', 'NFR-DAT-04'],
    answer: {
      date: '2026-10-04',
      text: 'The IRS business rate by default, and your own rate a mile in Settings whenever you want it (#77).',
    },
  },
  {
    id: 'Q29',
    title: 'Which reports can be exported once approval exists',
    ask: 'FR-SET-01 says approved reports are exported. You asked for export (#25) before approval (#24), so today a report can be exported once it closes, and at every state after that. Once approval exists: A: keep it so, and a closed report can still be exported before it is submitted or approved. B: only an approved report can be exported.',
    why: 'A copy of a closed report lets you check it, or send it to whoever reimburses you, before you submit; an approved report is what finance books, and the PDF says which it is. B would take away an export you have today. Posting to accounting (FR-SET-02) takes approved reports only either way.',
    recommendation: 'A.',
    affects: ['FR-SET-01', 'F-19', 'US-RPT-16', 'US-RPT-17'],
    answer: {
      date: '2026-10-04',
      text: 'Once approval exists, submitted and approved reports are exported. Until then there is nothing submitted, so a closed report exports as it does today (#24).',
    },
  },
  {
    id: 'Q30',
    title: 'What owners and finance admins may do with others’ records',
    ask: 'Since #50, owners, finance admins and auditors can open everyone’s receipts, expenses and trips, but each person changes only their own, and Receipts, Expenses and Trips list only your own. A: as built: see everyone’s, change only your own; a claim that needs fixing goes back to its person, through approval (#24). B: owners and finance admins can also change anyone’s records, each change audited. C: as A, plus a list of everyone’s records for owners and finance admins.',
    why: 'Who may change a colleague’s claim is a control: if a finance admin can edit an expense, what its claimant said they spent can change under them. A list of everyone’s is how an owner would actually look at the team’s spending; today they open a record only by its link.',
    recommendation: 'A for now; decide on C when the first team starts approving reports.',
    affects: ['FR-GOV-01', 'F-61', 'ADR-0035'],
    answer: {
      date: '2026-10-04',
      text: 'A, as recommended: owners and finance admins see everyone’s records and change only their own; a claim that needs fixing goes back to its person through approval (#24). A list of everyone’s waits until the first team approves reports.',
    },
  },
  {
    id: 'Q31',
    title: 'Where the route-mileage key lives',
    ask: 'Route-based mileage (#20) needs an OpenRouteService key. A: in the app, in Settings, like the AI provider keys: checked with a free call when saved, stored encrypted, only its last four characters shown. B: a Vercel environment variable you set, one for the whole app.',
    why: 'In the app it takes effect at once and is checked on screen, and each organization brings its own, which suits OpenRouteService’s terms that tie a free key to one person. A server variable is less code but needs a redeploy, shows no check, and lends your personal key to every organization.',
    recommendation: 'A.',
    affects: ['FR-CAP-04', 'F-14'],
    answer: {
      date: '2026-10-04',
      text: 'A: in the app, in Settings, checked on save and stored encrypted.',
    },
  },
  {
    id: 'Q32',
    title: 'What may be sent to OpenRouteService',
    ask: 'To measure a drive, each stop goes to OpenRouteService: an address to find it on the map, then the points in order for the driving distance. Its terms ask that no personal data is sent, and a home address arguably is. A: a saved place is looked up once and only its point is sent afterwards. B: each address is sent as typed, every time. C: only points dropped on a map.',
    why: 'Names, notes and purposes are never sent in any case. A sends your home address once; B on every drive from home; C never, but is slower on a phone.',
    recommendation: 'A.',
    affects: ['FR-CAP-04', 'F-14'],
    answer: {
      date: '2026-10-04',
      text: 'B: each address is sent as typed, every time a drive is measured; never a name, note or purpose.',
    },
  },
  {
    id: 'Q33',
    title: 'When the measured route and the odometer disagree',
    ask: 'OpenRouteService measures the shortest sensible route; a real drive may be longer. A: you may change the miles with a reason, and the claim shows both. B: you may change them freely. C: the measured distance is final; use manual miles for anything else.',
    why: 'The IRS expects the miles actually driven, and a reviewer expects a change explained. Either way the claim keeps the measured distance, its source and when it was measured, and is never measured again.',
    recommendation: 'A.',
    affects: ['FR-CAP-04', 'F-14', 'NFR-DAT-04'],
    answer: {
      date: '2026-10-04',
      text: 'A: you may change the miles with a reason; the claim and its export show the measured miles and yours.',
    },
  },
  {
    id: 'Q34',
    title: 'Which AI models Settings offers',
    ask: 'You approved Sonnet 5.5 and Haiku 4.5 (ADR-0017), and GPT-5.6 Luna reads for OpenAI. Settings › AI models (#52) also lists Opus 5.5 and Fable 5.1, switched off, with their list prices. A: offer only the approved ones. B: keep all five, those two off.',
    why: 'Offering them spends nothing until one is switched on, and they read hard receipts better at several times the cost; but a switch you can flip is a choice you are offered.',
    recommendation: 'A.',
    affects: ['FR-INT-16', 'F-45'],
    answer: {
      date: '2026-10-04',
      text: 'B: all five offered, Opus 5.5 and Fable 5.1 off until you switch one on.',
    },
  },
  {
    id: 'Q35',
    title: 'What a split expense is',
    ask: 'You asked to split an expense into categories and types for reporting. A: it stays one expense with one receipt, made of parts, each with a category, type and amount. B: it becomes several expenses on the same receipt, each reviewed and approved on its own.',
    why: 'One expense in parts keeps one claim for approval and one receipt as proof, while reports and exports total by category and type. Several expenses are simpler to store but multiply what is reviewed, and the receipt has to be checked against their sum.',
    recommendation: 'A.',
    affects: ['FR-EXP-15', 'F-55'],
    answer: { date: '2026-10-04', text: 'A: one expense, in parts.' },
  },
  {
    id: 'Q36',
    title: 'How the parts of a split are made',
    ask: 'A: from itemized lines where the receipt has them, each line given a category and type, or by amounts where it doesn’t. B: from lines only. C: by amounts only.',
    why: 'Folios and itemized bills split naturally by line; card slips and taxi receipts have no lines. Either way the parts add up to the claim.',
    recommendation: 'A.',
    affects: ['FR-EXP-15', 'F-55'],
    answer: { date: '2026-10-04', text: 'A: by line where itemized, by amount where not.' },
  },
  {
    id: 'Q37',
    title: 'The tax on a line split off or excluded',
    ask: 'A: lines as printed; tax and service charges are lines of their own, split or excluded like any other. B: each tax or service line is spread across the other lines in proportion.',
    why: 'As printed matches the receipt exactly. In proportion is closer to what finance would allocate, so excluding the minibar also takes off its share of the tax, but the amounts no longer match a printed line.',
    recommendation: 'A.',
    affects: ['FR-EXP-15', 'FR-EXP-16', 'F-55'],
    answer: {
      date: '2026-10-04',
      text: 'B: spread in proportion, in whole cents, the largest share taking any cent left over so the parts add up to the receipt exactly.',
    },
  },
  {
    id: 'Q38',
    title: 'The reason for an excluded line',
    ask: 'Claiming less than a receipt needs a reason (Q6). A: the excluded line is the reason, with an optional note. B: pick a reason: personal, paid by someone else, not reimbursable, other. C: a typed note for each.',
    why: 'A is one tap; B tells a reviewer why at a glance for one more tap; C is the most explicit and the slowest on a phone.',
    recommendation: 'A.',
    affects: ['FR-EXP-16', 'FR-EXP-10', 'F-55'],
    answer: {
      date: '2026-10-04',
      text: 'A reason picked from the list, and an optional note. Claude assumes other needs the note, since other alone says nothing; yours to overturn.',
    },
  },
  {
    id: 'Q39',
    title: 'Which transportation receipts read a from and to',
    ask: 'You asked for the from and to of a ride. A: rides, airline tickets and rail tickets each read their from and to. B: rides only.',
    why: 'The same reading reads either at a few output tokens more; one rule for every leg of a journey.',
    recommendation: 'A.',
    affects: ['FR-INT-20', 'F-54'],
    answer: { date: '2026-10-04', text: 'A: rides, flights and rail.' },
  },
  {
    id: 'Q40',
    title: 'Approval and the second factor',
    ask: 'Approval (#24) needs a second factor before anyone approves someone else’s spend, and none is built yet (#8). A: build the second factor in the same batch, behind its own switch. B: approval on a password alone for now. C: approval for a one-person organization only, until #8. D: leave #24 and #70 for later.',
    why: 'Approving someone else’s spend is the action most worth protecting, and the second factor is all that stands between #24 and its whole rule.',
    recommendation: 'A.',
    affects: ['FR-GOV-04', 'FR-PLT-03', 'F-11', 'F-18'],
    answer: {
      date: '2026-10-05',
      text: 'A: the second factor is built in the same batch as approval, behind its own switch.',
    },
  },
  {
    id: 'Q41',
    title: 'How far the second factor reaches',
    ask: 'With the second factor on, the app asks for the code at sign-in, and the API refuses admin actions and approving without it, as FR-GOV-04 says. A token from a password alone, used directly against the API, can still read that person’s records and change their own (GAP-33). A: refuse every request of someone with an authenticator until they enter the code, and need it to link a sign-in (#85). B: keep it to admin actions and approving, as built.',
    why: 'An owner or finance admin sees everyone’s records, so their password alone still reaches all of the organization’s spending.',
    recommendation: 'A, before a second person joins.',
    affects: ['FR-PLT-03', 'GAP-33', 'F-11'],
    answer: {
      date: '2026-10-05',
      text: 'A: refuse every request of someone with an authenticator until they enter the code, and need it to link a sign-in (#85).',
    },
  },
  {
    id: 'Q42',
    title: 'Who a team member’s report goes to',
    ask: 'Approval (#24) sends a report to one approver. As built: the member’s manager if one is set and can approve it, otherwise the longest-standing approver, then finance admin, then owner, never the member themselves; an owner or finance admin may also decide in that person’s place. A: keep that. B: as A, and let an owner choose each member’s approver in Settings › People (#86). C: something else.',
    why: 'In a small team there is usually one obvious approver, and routing by role finds them without a setting. Once two people approve, who gets which member’s report matters, and nothing sets a manager yet.',
    recommendation: 'A until a second approver joins, then B.',
    affects: ['FR-GOV-02', 'F-18'],
    answer: {
      date: '2026-10-05',
      text: 'B: keep the routing as built, and let an owner choose each member’s approver in Settings › People now (#86).',
    },
  },
  {
    id: 'Q43',
    title: 'A person’s other email, once they have an authenticator',
    ask: 'With the second factor on, a session of someone with an authenticator gets nothing until it passes the code (#85). Each email a person signs in with has its own authenticators, so the code is asked of the email that has one; another email of theirs with none still opens on its password, as linked before or since (GAP-35). A: hold that email until it adds its own authenticator and enters its code, the app saying which email needs one (#88). B: keep each email to its own authenticators, as built.',
    why: 'Linking a second email now needs the code, but the email linked starts with no authenticator, so a stolen password for it still opens the person’s receipts, and an owner’s everyone’s.',
    recommendation: 'A, before anyone links a second email with the second factor on.',
    affects: ['FR-PLT-03', 'FR-PLT-04', 'GAP-35', 'F-11'],
    answer: {
      date: '2026-10-05',
      text: 'A: hold a person’s other email until it adds its own authenticator and enters its code, the app saying which email needs one (#88).',
    },
  },
  {
    id: 'Q44',
    title: 'How one of a person’s other emails is let in',
    ask: 'By your answer to Q43, a person’s other email with no authenticator of its own is held until it adds one (#88), but Supabase Auth lets an email with none add one on its password alone, so whoever has that password could add their own and get in (GAP-36). A: a new authenticator on another email counts only once confirmed from an email that already passed its code. B: once a person has an authenticator, only an email with one signs in; their other emails still forward receipts but can’t open the app. C: keep it as built.',
    why: 'Each email a person links is its own sign-in with its own password, so each is its own way in; the hold stops a password used alone, not one used to add an authenticator.',
    recommendation: 'A.',
    affects: ['FR-PLT-03', 'FR-PLT-04', 'GAP-36', 'F-11'],
    answer: {
      date: '2026-10-05',
      text: 'B, with the choice to add an authenticator to another email: only an email with an authenticator signs in, the others still forward receipts, and the person may let another email in from one that has passed its code, after which it adds its own authenticator (#90).',
    },
  },
  {
    id: 'Q45',
    title: 'Which of a person’s emails is let in first',
    ask: 'By your answer to Q44, once a person has an authenticator only an email they let in signs in, and the first of their emails to pass its code is let in (#90). Until then, whoever holds the password of another email linked to them could add an authenticator to it and be let in first (GAP-37); the person would find their own email refused, and the owner would reset it as the runbook says. A: let in automatically only the email the person first signed in with, which until then may add its own authenticator; any other is refused until it is let in from it (#91). B: keep the first to pass its code, as built.',
    why: 'Linking an email needs the passwords of both and, from someone with an authenticator, the code, so the email a person first signed in with is their own; a later one may be the one whose password leaked.',
    recommendation: 'A, before a second person with two emails joins.',
    affects: ['FR-PLT-03', 'FR-PLT-04', 'GAP-37', 'F-11'],
    answer: {
      date: '2026-10-05',
      text: 'A, in the next pull request: let in automatically only the email the person first signed in with; any other waits to be let in from it (#91).',
    },
  },
  {
    id: 'Q46',
    title: 'How an expense the company paid is marked',
    ask: 'Your requirement of Oct 6: airfare your employer pays directly is tracked on the trip but kept off the claim, and that may change with a new employer or policy. A: a policy by type in Settings › Organization (Airfare today) marks each new expense of that type, and any one expense can be switched either way. B: you mark each expense yourself. C: the policy alone, with no switch on an expense.',
    why: 'The policy is your employer’s, and it changes as a whole; a single fare can still differ, such as a change fee you paid yourself.',
    recommendation: 'A.',
    affects: ['FR-EXP-17', 'FR-EXP-18', 'F-62'],
    answer: {
      date: '2026-10-06',
      text: 'A: a policy by type, and a switch on each expense (#95).',
    },
  },
  {
    id: 'Q47',
    title: 'What the report shows of an expense the company paid',
    ask: 'An expense the company paid directly is never claimed. On the report and its CSV and PDF, A: it is left off entirely, and the trip shows the full cost. B: it is listed apart, below the claim and outside its total, as paid by the company, not claimed.',
    why: 'A report is a claim; anything on it that isn’t claimed must be impossible to pay by mistake, and anything left off it is unseen by whoever reads it.',
    recommendation: 'A.',
    affects: ['FR-EXP-17', 'F-62', 'F-18'],
    answer: {
      date: '2026-10-06',
      text: 'B: listed apart, below the claim and outside its total, so the report shows the trip’s full cost (#95).',
    },
  },
  {
    id: 'Q48',
    title: 'What a change of the policy does to expenses already filed',
    ask: 'When the types the company pays change, A: every expense not yet on a submitted report follows the new policy, except one switched by hand; submitted and approved reports never change. B: only expenses filed after the change follow it.',
    why: 'A new employer or policy usually applies to trips not yet claimed; a submitted report is locked.',
    recommendation: 'A.',
    affects: ['FR-EXP-18', 'F-62'],
    answer: {
      date: '2026-10-06',
      text: 'A: every expense not yet on a submitted report follows it, except one switched by hand (#95).',
    },
  },
  {
    id: 'Q49',
    title: 'How a receipt holding several purchases is read',
    ask: 'Your report of Oct 6: a receipt held a ticket and a seat upgrade bought later on another card, and the reading mixed their taxes. A: the expense is the first purchase, with the later ones listed as not included, each addable as its own expense. B: each purchase becomes its own expense from the same receipt. C: one expense, each purchase its own group of lines, with its own taxes, that can be left out.',
    why: 'An airline receipt, and a folio with later charges, gather purchases made on different days to different cards; only some are the trip’s.',
    recommendation: 'A.',
    affects: ['FR-INT-23', 'FR-EXP-20', 'GAP-41', 'F-64'],
    answer: {
      date: '2026-10-06',
      text: 'C: one expense, each purchase its own group of lines that can be left out (#96).',
    },
  },
  {
    id: 'Q50',
    title: 'Who issues your corporate card',
    ask: 'Who issues your corporate card, and where do you sign in to see its transactions? A corporate card is reached either through your own sign-in, where an aggregator such as Plaid supports the issuer’s site, or through your employer’s card program.',
    why: 'Aggregators reach consumer and small-business sites, such as americanexpress.com or usbank.com, but generally not commercial-card portals such as CitiManager, PaymentNet or Access Online. The answer decides whether any live connection is possible.',
    affects: ['FR-CAP-06', 'FR-CAP-10', 'GAP-42'],
    answer: { date: '2026-10-07', text: 'U.S. Bank, in Access Online.' },
  },
  {
    id: 'Q51',
    title: 'How a corporate card’s transactions come in',
    ask: 'Your card is on U.S. Bank Access Online, which no live connection reaches. A: import its monthly statement, or a transaction list downloaded from Access Online, uploaded or forwarded, and match each transaction to an expense. B: ask your employer’s card administrator to send U.S. Bank’s daily commercial-card file to ExpenseWise. C: keep the Plaid plan of ADR-0007 and revisit later.',
    why: 'A is free, needs nobody else, works for any issuer, and keeps your card login with you; it is monthly unless you import sooner. B is fresher but needs your employer’s approval and a file-transfer setup. C leaves this card out of reach until the issuer or the rules change; the CFPB’s open-banking rule is on hold.',
    recommendation: 'A.',
    affects: ['FR-CAP-06', 'FR-CAP-10', 'FR-INT-24', 'FR-INT-12', 'GAP-42', 'F-65'],
    answer: {
      date: '2026-10-07',
      text: 'A: statement import and matching (#97); Plaid becomes a later, optional source.',
    },
  },
  {
    id: 'Q52',
    title: 'Who pays your card’s bill',
    ask: 'Is your U.S. Bank card billed to your employer, who pays U.S. Bank (corporate billing), or to you, who pay the bill and claim the expenses back (individual billing)? A: corporate billing: a charge matched to an expense marks it Paid by the company, so it is never claimed, unless you set who paid by hand. B: individual billing: matching changes nothing of who paid, and you claim as today. C: it differs by card: say so for each.',
    why: 'With corporate billing, an expense matched to the card and still claimed would be paid twice, once to U.S. Bank and once to you; with individual billing, marking it paid by the company would leave you out of pocket. Your card agreement, or your card program administrator, says which.',
    recommendation:
      'A if your employer pays U.S. Bank, as most corporate programs on Access Online do; B otherwise.',
    affects: [
      'FR-INT-24',
      'FR-EXP-17',
      'F-65',
      'GAP-43',
      'FR-INT-25',
      'FR-INT-26',
      'F-66',
      'GAP-44',
    ],
    answer: {
      date: '2026-10-07',
      text: 'A: the card is in your name and billed to your employer. You use it so every charge has its receipt and expense documented, and a charge without one must be flagged (FR-INT-25, FR-INT-26, #98).',
    },
  },
  {
    id: 'Q53',
    title: 'What a place picked for a stop is measured from',
    ask: 'When you pick a suggested place for a stop, what should the drive be measured from? A: its exact point: the place you picked is pinned and routed directly, with no second search, and a stop you type without picking is still searched as typed. B: its text searched again whenever the drive is measured, as Q32 decided for every address.',
    why: 'The top match for a name can be another place: “Starbucks” or “the airport” searched again may land elsewhere than the one you picked. A spends no search on a picked stop; B keeps Q32 as it stood.',
    recommendation: 'A: what you saw is what is measured.',
    affects: ['FR-CAP-14', 'FR-CAP-04', 'F-71', 'GAP-56', 'Q32'],
    answer: {
      date: '2026-10-19',
      text: 'A: a place picked is measured from its exact point. A stop typed without picking is searched as typed, as Q32 says (ADR-0052).',
    },
  },
  {
    id: 'Q54',
    title: 'Whether suggestions rank near where you are',
    ask: 'Should places be suggested near where you are right now? A: no: near the drive’s earlier stops and inside your organization’s country; nothing new leaves the phone. B: yes: ask the iPhone for your location while you type a stop, and send it to OpenRouteService to rank places near you.',
    why: 'B suggests a first stop away from home better, but sends where you are, a new kind of personal data, to OpenRouteService.',
    recommendation: 'A.',
    affects: ['FR-CAP-14', 'F-71'],
    answer: {
      date: '2026-10-19',
      text: 'A: near the drive’s stops and inside your country, never your location (ADR-0052).',
    },
  },
  {
    id: 'Q55',
    title: 'What a route’s display name is',
    ask: 'A: a name on each drive, shown in lists, on its report and in the export instead of its end address, going by its start and end without one. B: a saved route, its stops named once and reused for later drives. C: both.',
    why: 'A drive by its route went by its end address, such as “Eppley Airfield, 4501 Abbott Drive, Omaha, NE, USA”, everywhere it was listed.',
    recommendation: 'A, a name per drive.',
    affects: ['FR-CAP-15', 'FR-CAP-16', 'F-72', 'F-73'],
    answer: {
      date: '2026-10-19',
      text: 'C: both. A name for each drive now (#109), and saved routes to reuse built right after (#110).',
    },
  },
  {
    id: 'Q56',
    title: 'How a screen is refreshed',
    ask: 'Pull to refresh on every screen. A: and a small refresh button at the top right of each screen, for anyone who can’t drag. B: pull to refresh only.',
    why: 'WCAG 2.5.1 asks that anything done by dragging can also be done without it.',
    recommendation: 'A.',
    affects: ['NFR-UX-08', 'F-74'],
    answer: { date: '2026-10-19', text: 'A: pull to refresh, and a small button on each screen.' },
  },
  {
    id: 'Q57',
    title: 'How notifications reach the phone',
    ask: 'A: web push now, to the app on the Home Screen (iOS 16.4 or later), through Apple’s push service, with no new vendor or cost, allowed once in Settings › Notifications. B: wait for the native app’s push (Phase 3). C: email first, which needs a sender domain (#27).',
    why: 'The blueprint put push in the native app (FR-PLT-08); the Home Screen app can take it now.',
    recommendation: 'A.',
    affects: ['FR-PLT-12', 'F-75', 'FR-PLT-08', 'FR-PLT-06'],
    answer: { date: '2026-10-19', text: 'A: web push now (#112).' },
  },
  {
    id: 'Q58',
    title: 'What a notification shows on the lock screen',
    ask: 'A: what and where, never an amount, such as “Receipt from Delta filed” or “September report needs your approval”. B: with amounts. C: generic only, “Something needs you in ExpenseWise”.',
    why: 'A lock screen is seen by whoever is near the phone.',
    recommendation: 'A.',
    affects: ['FR-PLT-12', 'F-75'],
    answer: {
      date: '2026-10-19',
      text: 'A: what and where, never an amount.',
    },
  },
  {
    id: 'Q59',
    title: 'Was the refunded order brought into ExpenseWise?',
    ask: 'The refund receipt you photographed: was its original order brought in too, and paid how?',
    why: 'A refund counts only against a purchase that was claimed. If the order was never claimed here, the refund has nothing to take off.',
    affects: ['FR-EXP-21', 'F-76'],
    answer: {
      date: '2026-10-27',
      text: 'Yes, the original order was brought in. How it was paid wasn’t said.',
    },
  },
  {
    id: 'Q60',
    title: 'How refunds are handled',
    ask: 'Build refund handling as designed: recognise a refund, never Ready on its own; pair it with its purchase (same merchant and currency, no more than it cost, dated on or after it); never reduce a claim on its own, an unpaired one waiting in Needs you; follow who paid; net partial refunds down?',
    why: 'Confirming a refund was refused, and a refund read with confidence would take itself off a claim with no purchase behind it.',
    recommendation: 'Yes.',
    affects: ['FR-EXP-21', 'F-76', 'GAP-59', 'GAP-60'],
    answer: {
      date: '2026-10-27',
      text: 'Yes. “Some will 100% need to handle refunds.”',
    },
  },
  {
    id: 'Q61',
    title: 'A refund of a purchase claimed before ExpenseWise',
    ask: 'A: delete it; the claim it belongs to was settled elsewhere. B: let it count on its own, as money paid back, with a reason the approver sees. C: a finance admin records it against the old claim.',
    why: 'A refund of a purchase claimed outside ExpenseWise has nothing to pair with, so today it can only be deleted, and the money given back may be owed to the company.',
    recommendation: 'A until a refund like this happens, then B.',
    affects: ['FR-EXP-21', 'F-76'],
  },
  {
    id: 'Q62',
    title: 'When the native iPhone app comes',
    ask: 'Is the native iPhone app still planned for Phase 3 (ADR-0004), and when?',
    why: 'The native app gets springs, sheets, glass and haptics from iOS. If it is near, the web app builds its own only for the four things people do daily; if it is far off, the web app is the product and its main path deserves the full treatment.',
    affects: ['NFR-UX-05', 'NFR-UX-09', 'ADR-0004'],
    answer: {
      date: '2026-12-16',
      text: '“Not for a while.” The web app is the product for now, so the main path gets the gesture work in full (#121).',
    },
  },
  {
    id: 'Q63',
    title: 'The typeface',
    ask: 'Keep IBM Plex (ADR-0049) and adopt Apple’s letter spacing and line height for each size, or move to the system font, SF Pro?',
    why: 'Apple’s guidance prefers the system font, which changes its shapes with its size. IBM Plex is the brand, and keeps figures lined up the same on every phone.',
    recommendation: 'Keep IBM Plex, spaced for each size.',
    affects: ['NFR-UX-07', 'NFR-UX-11', 'ADR-0049'],
    answer: {
      date: '2026-12-16',
      text: '“Sure”: IBM Plex stays, with letter spacing and line height set for each size.',
    },
  },
  {
    id: 'Q64',
    title: 'How much glass',
    ask: 'Translucent glass on the tab bar and headers only, near solid and fully solid when the phone asks for reduced transparency or more contrast; or on sheets and cards too, with their contrast reviewed by hand?',
    why: 'Text over blurred, moving content can’t be proven to meet WCAG AA: axe only flags it for review. Today the contrast promise of NFR-UX-07 is a test.',
    recommendation: 'The bars only, and never behind money.',
    affects: ['NFR-UX-01', 'NFR-UX-07', 'NFR-UX-10'],
    answer: {
      date: '2026-12-16',
      text: '“Whatever is recommended”: the bars only, near solid, solid when the phone reduces transparency or increases contrast, and never behind money.',
    },
  },
  {
    id: 'Q65',
    title: 'What counts as success',
    ask: 'Judge the overhaul by the taps an expense takes on the main path, or by how polished it feels on your iPhone?',
    why: 'Springs make the app feel better without making an expense any faster, and the design counts success in touches per expense (DP1).',
    recommendation: 'Taps per expense.',
    affects: ['NFR-UX-09', 'NFR-UX-12'],
    answer: {
      date: '2026-12-16',
      text: '“Both maybe?” Both, with different jobs: the taps from capture to submit are the number the main path has to beat (NFR-UX-12), and polish is judged on criteria from Apple’s guidance (NFR-UX-09 to NFR-UX-11), signed off by your iPhone check after each release.',
    },
  },
  {
    id: 'Q66',
    title: 'Drives already logged at the old IRS rate',
    ask: 'A: price every drive not yet submitted again at 76 cents a mile, each with an entry in the audit trail, and leave submitted ones as they are. B: leave them all as they were logged. C: A, and submitted or approved ones too, once a correction can be made (#87).',
    why: 'A drive keeps the rate copied on when it was logged, so a later change never alters a claim (NFR-DAT-04). These copied a rate that was already out of date, 3.5 cents a mile short, and pricing them again changes money already recorded.',
    recommendation: 'A: the claim hasn’t been made yet, so it can still be right.',
    affects: ['FR-CAP-03', 'NFR-DAT-04', 'F-13'],
    answer: {
      date: '2026-12-22',
      text: 'C: every drive logged at the old rate is put right. Those not yet submitted are priced again at 76 cents (#125); submitted and approved ones follow once a correction can be made (#87).',
    },
  },
];

/** What changed in these records, newest first. */
export const CHANGE_LOG: readonly ChangeLogEntry[] = [
  {
    date: '2026-12-29',
    change:
      'The IRS mileage rate for 2027 (#76, PR #128): 76.5 cents a mile from January 1, half a cent more, announced on Dec 28 (IR-2026-155, Notice 2027-2). A drive in 2026 keeps 2026’s rate. The last day known is now December 31, 2027.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-12-24',
    change:
      'Two problems of CI’s, logged (PR #127). iPhone Safari froze in four of Dec 23’s runs, and measuring it didn’t find why: #131 says what was ruled out. The test browsers are downloaded on every run, which has taken up to 28 minutes (#132).',
    by: 'Claude',
  },
  {
    date: '2026-12-23',
    change:
      'Settings opens on a list, at your word of Dec 23 (#128, PR #126, FR-PLT-13, US-UX-15). It takes the place of eleven tabs over every settings screen. Four groups say whose each setting is, and each row how it stands, such as which model reads or an approver who can’t approve now. A person sees only what their role can open; a test holds that to what the API allows, for every role. Sign out moved from two of the screens to the end of the list. No setting itself changed.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-12-23',
    change:
      'CI no longer depends on a public registry’s download limit, at your word of Dec 23 (#129, PR #124). The gates that test against a real Postgres failed before any test ran when Amazon’s registry turned the download away, as Docker’s had. They now use our own copy in GitHub’s registry, refreshed monthly.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-12-23',
    change:
      'Signing in opens Home, at your word of Dec 23 (#130, PR #125). It opened AI providers, which members and approvers aren’t allowed to use, so a refusal was the first thing they met. An invite link still brings its person back to it. Signing in through the page itself has tests for the first time, a wrong password among them (US-ACC-01).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-12-23',
    change:
      'Phase 4, the last of the design overhaul, at your word of Dec 23 (#122, PR #123): every other screen uses the type scale the same way. Section headings had two looks and now have one. Names, amounts and what is read first are 16 px, with 14 px for what goes with them; the 12 px once used in about 170 places is kept for tab labels, dense tables and small print. Amounts are in the brand’s sans everywhere, no longer in the typeface kept for what a receipt prints. Every button is the shared one, 44 points tall. No field’s text is under 16 px, which made an iPhone zoom in on a tap in Settings and on a route’s stops. A check now holds every signed-in screen to this (US-UX-10, US-UX-12). Also, a sheet can no longer be left half open: CI’s iPhone Safari twice stopped drawing frames as the Capture sheet rose, once on a branch without this change, so a sheet now goes straight to its place if that happens (US-UX-08).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-12-23',
    change:
      'The main path rebuilt, at your “Go” of Dec 23 on the prototype (#120, #121, PR #118). From capture to a submitted claim, a receipt read well takes 5 taps, from 9, and one whose total was misread takes 7, from 12, and 5 keys, from 11 (R-TAPS-CLEAN, R-TAPS-CORRECTED). The receipt page asks “Is this right?” under the photo, with the total, date, category and merchant each opening a sheet to correct it; one Looks right covers them all and goes Home. Check and submit, on Home and on the report, shows the whole claim on a sheet and submits it with one more tap (US-UX-11). Your rule of Dec 22 is checked at both: nothing is confirmed or submitted before its amount, date and category are on screen. Different from the prototype: after filing, the notice offers Change, not Undo, since a confirmation is never erased. A report’s buttons no longer move as it loads (GAP-64, #124). GAP-63 is closed. Swiping rows in Needs you wasn’t in the prototype, so it is its own item (#127, US-UX-14).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-12-22',
    change:
      'An approved drive can be corrected, part C of your answer to Q66 (#87, PR #117, ADR-0056). What was approved never changes. Correct this drive, on its page, puts two entries on your open report: a reversal that cancels it to the cent, and a new version for you to change, so the report claims the difference (US-MILE-16). Drives approved at the old IRS rate are corrected on the hour without asking, and you still submit the result. That closes GAP-65. An approved expense from a receipt still can’t be corrected: GAP-34 is narrowed to it, and it is now #126.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-12-22',
    change:
      'Drives at the old IRS rate are put right, part A of your answer to Q66 (#125, PR #116). Every drive not yet submitted and dated from Jul 1 at 72.5 cents is priced again at 76 on the first hour after release, with its old rate and amount in the audit trail; a closed report it is on reopens (US-MILE-15). Drives at an organization’s own rate, and submitted or approved ones, are left as they are. The same step covers any IRS rate added late from now on. GAP-65 stays open for the approved ones (#87).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-12-22',
    change:
      'The IRS mileage rate, at your word of Dec 22 (#76, PR #115). The 2027 rate isn’t announced yet, so #76 stays open. Looking for it found that the IRS raised 2026’s rate to 76 cents a mile from Jul 1 and the app still paid 72.5: drives dated from then are now paid at 76 cents (R-MILEAGE-RATE). You chose to put every drive already logged right too (Q66, option C): those not yet submitted next (#125), submitted and approved ones once a correction can be made (#87, now P1). GAP-65 stays open until both are done.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-12-22',
    change:
      'The gate before the main path is rebuilt, at your word of Dec 22 (#120, PR #114). Two receipts are counted, not one: from capture to a submitted claim, one read with confidence takes 9 taps today, and one whose total was misread takes 12 taps and 11 keys (R-TAPS-CLEAN, R-TAPS-CORRECTED). A walk through the app itself counts them on every pull request. Your second word is a rule for the rebuild: the amount, date and category are always on screen before a receipt is confirmed or a claim submitted, even where that costs a tap (US-UX-11, US-UX-13). GAP-63 is what the rebuild has to close. Counting also found that Close the report moves as you go to tap it (GAP-64, #124). The prototype takes 5 and 7. Nothing in the app changed; #120 waits for you to try it.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-12-17',
    change:
      'Phase 2 of the design overhaul, at your word of Dec 17 (#119, PR #113). The tab bar and each screen’s header are glass the screen scrolls under, near solid, solid when the phone asks for less transparency or more contrast, and never behind an amount; a header now stays at the top (NFR-UX-10, US-UX-09). Every link and button shows a press the moment a finger lands and acts only when it lifts (US-UX-12). The Capture sheet springs up, follows a finger by its handle or title, can be caught mid-way and flicked away, and fades instead when the phone asks for less motion; Close, Escape and a tap outside still close it (NFR-UX-09, US-UX-08). Pull to refresh gives less the further it is pulled and eases back (US-UX-07). Fixed on the way: on a phone, tapping Add a stop (or anything below a stop) just after typing a place could miss, as the place list closed and moved it from under the finger; the list now waits for the tap to land. Screens moving forward and back is now #123, with no story yet. Next is #120: a prototype of the receipt review for you to try.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-12-16',
    change:
      'Phase 1 of the design overhaul, at your word of Dec 16 (#118, PR #112, ADR-0055). Type is one scale of five steps in IBM Plex, each with its own line height and letter spacing, and a screen’s title is 28 px (NFR-UX-11, US-UX-10). On an iPhone the app follows the phone’s own text size: 17 px as standard, so everything is about 6% larger there, and every screen is checked at iOS’s largest size (R-LARGEST-TEXT); the places that ran off the screen at that size now fit: the Expenses header, fields side by side, When and where, and a statement’s dates in Needs you; two dates side by side stack once the text is large enough that a date wouldn’t fit its half. Increase Contrast darkens secondary text and rules; the bars’ glass surface is ready, solid when the phone asks for less transparency or more contrast. The spring values are in code (R-SPRING). Next is #119: glass bars, a press that shows and a Capture sheet that follows the finger.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-12-16',
    change:
      'Phase 0 of the design overhaul, at your word of Dec 16 (#117, PR #108): every screen is now built from shared parts, so a change to how the app looks is made once. Nothing on screen changed: all 136 signed-in screen states were compared before and after, in light and dark, element for element. Each status now has a named tone rather than a colour of its own. Closes GAP-62. Next is #118, the type scale, surfaces and spring values.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-12-16',
    change:
      'Your question of Dec 16, what a design overhaul with Apple’s design guidance would take, and your answers: the native iPhone app is not for a while, so the web app is the product (Q62); IBM Plex stays, spaced for each size (Q63); glass on the bars only (Q64); and success is both fewer taps and polish (Q65). Recorded as NFR-UX-09 to NFR-UX-12, planned, with stories US-UX-08 to US-UX-12, the spring values (R-SPRING), and GAP-62: the screens share no parts. The work is five phases, #117 to #122, with a prototype on your iPhone (#120) before the main path is rebuilt (#121). Nothing is built yet.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-11-09',
    change:
      'Your report of Nov 9, GPT-5.6 Luna reading no receipts though its key tested fine (GAP-61, #116): the OpenAI account has no credit left. OpenAI now says so with a new code that was taken for “busy”, so each receipt was tried four times and then said OpenAI “didn’t answer”. Fixed in PR #99: a receipt OpenAI refuses for no credit says so at once, in OpenAI’s words, and isn’t retried (US-READ-15 AC4); the key test now says it checks the key, not its credit. Add credit with OpenAI, then read the receipts again.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-27',
    change:
      'Your report of Oct 27, a refund receipt that couldn’t be confirmed (“zero or more”), and your answers: the order was in ExpenseWise (Q59), and yes to the design (Q60). Built in PR #94 (FR-EXP-21, F-76, US-EXP-11, GAP-59, #114, ADR-0054, D-56). Looks right and Edit a field take a refund, an amount below zero. On its own it counts in no claim, on no trip or report and never Ready, held so by the database too, and waits in Needs you. Its page offers the purchases it fits, likeliest first: yours, in its currency, dated on or up to 180 days before it, with enough left (R-REFUND-DAYS). Pair puts it where the purchase is, so the two net down on one claim, or on your open report as money paid back once the purchase was claimed. Partial refunds net down; it is the company’s when its purchase is. A refund filed before today is taken out of its claim on release. Still to come: matching a card’s credit to its refund (GAP-60, #115). Asked: a refund of a purchase claimed before ExpenseWise (Q61).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-19',
    change:
      'Built in PR #92, your requirement of Oct 19 with your answers to Q57 and Q58: push notifications to ExpenseWise on your iPhone’s Home Screen (FR-PLT-12, F-75, US-INBOX-03, #112, ADR-0053, D-55). Allow them in Settings › Notifications and switch each kind. You hear of a receipt you emailed being filed, a receipt or email needing a look, a trip put on its report, a report closed on its day or still to submit (once a day from 9:00), a report to approve, one approved or come back, a card statement needing a look and a drive that couldn’t be measured: what and where, never an amount, several at once as one. Sent through Apple’s push service every five minutes, a test at once; nothing new to set. Telling owners when a key stops working is still to come (GAP-58, #113). Behind `notifications.push`: switch it on in Settings › Features.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-19',
    change:
      'Built in PR #91, your answer to Q55: saved routes. Save a drive’s route from its page under a name, its stops, picked places and round trip, and start a later drive from it with all of them filled in; rename or remove saved routes in Settings › Mileage (FR-CAP-16, F-73, US-MILE-14, #110).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-19',
    change:
      'Your three requirements of Oct 19 recorded, with your answers to Q55 to Q58. Built in PR #90: a drive by its route takes a name, which its expense is listed and exported by, and without one goes by its start and end, such as “Office → Eppley Airfield” (FR-CAP-15, F-72, US-MILE-13, #109); every screen refreshes by pulling down from the top or by its header’s button, since the Home Screen app has no reload (NFR-UX-08, F-74, US-UX-07, GAP-57, #111). Recorded as Planned: saved routes to reuse (FR-CAP-16, F-73, US-MILE-14, #110), and push notifications to the Home Screen app, what and where but never an amount (FR-PLT-12, F-75, US-INBOX-03, #112).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-19',
    change:
      'Your requirement of Oct 19, built in PR #89 at your word: a drive’s start, stops and end suggest places as they are typed (FR-CAP-14, F-71, US-MILE-12, #108, ADR-0052, D-54). Your saved places and the places your drives went to come first, then OpenRouteService’s landmarks, businesses and addresses on your organization’s key, each with its address. Your answers: a place picked is measured from its exact point (Q53), and suggestions rank near the drive’s stops, never your location (Q54). Each pick is sealed, so no stop is measured from a point made up. Closes GAP-56, the best match routed for a name. Behind `expenses.place-suggestions`: switch it on in Settings › Features.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-10',
    change:
      'Built in PR #85, at your word of Oct 10. Capture opens every way to bring something in, a receipt photo first, each while its feature is on (FR-CAP-12, F-69, US-CAP-10, #104). A statement needing a look says what to check and what It’s right does, opens its PDF and waits in Needs you; each charge names its statement; a receipt added from a charge offers to match it (US-CAP-07 AC14 to AC17, GAP-52 and GAP-53 closed, #105). The Receipts page no longer says Haiku and Sonnet read every receipt where your primary does. Your answer that a wrong line is reconciled, not approved, recorded as Planned (FR-CAP-13, F-70, US-CAP-11, GAP-55, #107).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-10',
    change:
      'Your report of Oct 10, an Uber receipt of $24.11 charged to your card as $21.11 and $3.00 (GAP-54): fixed in PR #84 (#106, ADR-0051, D-53). An expense can now be paid by several charges. By hand, any charge can join an expense another already pays for, and the choice shows what its charges come to. On their own, two charges of its merchant within three days that make up its amount exactly are matched together, when they are the only two that do (R-PAIR-LIKENESS); one charge of the whole amount still wins. The expense shows each charge and whether they make its total (US-CAP-07 AC12, AC13).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-10',
    change:
      'Your requirement and report of Oct 10, recorded as Planned: the Capture button opens every way to bring something in, a receipt photo first, then an upload, a drive, a statement and a list, each while its feature is on (FR-CAP-12, F-69, US-CAP-10, #104). From your screenshots: a statement that needs a look doesn’t say what to check or where to approve it, and isn’t in Needs you (GAP-52); and a charge doesn’t lead back to its statement, whose PDF can’t be opened (GAP-53); both #105.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-10',
    change:
      'Your rule of Oct 10, that every feature reads with the primary AI model you set (FR-INT-16): card statements were read by Claude Sonnet alone, so your Cardholder Activity PDF failed while the Anthropic account has no credit (GAP-49), and the statement said only to try again (GAP-50). Fixed in PR #83 (#103, ADR-0050, D-52): your primary reads a statement, then your back-ups; a provider that turns it down for good is asked once; when no model can read it, the statement names what each provider said. A test now fails if a workflow names a model itself. The same PDF, read, would have waited for a look, since Access Online prints its purchases net of credits; that adds up now too (GAP-51, US-CAP-07 AC11).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-09',
    change:
      'Your brand, built in PR #81 (#101): direction A, Carbon, by your choice of Oct 9, keeping the name since the app won’t be sold (ADR-0049, D-51). The mark is a receipt whose torn edge is a W, on carbon blue, at the top of every screen, on the home screen and on a shared link; IBM Plex is now actually served, so figures line up the same on every device; the colors lean to the carbon blue, each text color at 4.5:1 or more in both themes; the tab bar has icons. The guide is docs/brand.md (NFR-UX-07, F-68, US-UX-06; GAP-47 closed). Found doing it: a form field’s border is about 1.3:1, as it was before, where WCAG 2.2 AA asks 3:1, which axe doesn’t measure; NFR-UX-01 is Partial until #102 fixes it (GAP-48).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-09',
    change:
      'Your decision of Oct 9 (ADR-0048, D-50): the release now waits for CI to pass on the merged commit, so a commit whose gates fail on main is never released, rather than going live while CI was still checking it. A release lands 15 to 20 minutes after a merge, not 2. CI and CodeQL jobs now stop at a time limit rather than GitHub’s six hours, and a newer push to a pull request replaces its CodeQL scan still running (US-REL-02 AC2, AC9).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-09',
    change:
      'PR #78: the signed-in screen checks’ bench counts every date from the day it runs, rather than from fixed days in Sep to Nov 2026. From Sep 3, 2027 those days would have made its receipts more than a year older than their upload, so Ready receipts would have needed a look: rehearsed on a moved clock, the bench on main then stops at closing a report, an error that says nothing of dates, and every pull request’s checks with it. The bench now also stops, naming what drifted, if a receipt or trip isn’t where its script put it (US-UX-02 AC8, F-47).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-07',
    change:
      'Built #100 in PR #77, at your word of Oct 7, behind Delete a receipt (`receipts.delete`, off until you switch it on): a receipt’s page has Delete this receipt, which asks once, then deletes it with its readings, its expense and its file, for something filed that isn’t a receipt, such as your flight confirmation (FR-CAP-11). Only its own member deletes it, never once its expense is submitted; the audit trail keeps what it was, and a card charge it documented is a missing receipt again. F-67 and US-CAP-09 delivered; GAP-46 closed.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-07',
    change:
      'Your report of Oct 7: a flight confirmation you forwarded, with no amounts, was filed as a receipt and can’t be deleted, since only a duplicate can (GAP-46). A person will delete a receipt of their own filed by mistake, with its readings and expense, until its expense is submitted, the audit trail keeping what it was (FR-CAP-11, F-67, US-CAP-09, #100).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-07',
    change:
      'Built #98 in PR #70, at your word of Oct 7, by your answer to Q52: a charge on your corporate card matched to an expense makes it Paid by the company, whatever its type, so it stays on its report and is never claimed, unless you set who paid by hand (FR-INT-25); a charge is matched only to an expense with its receipt, so a charge without one stays flagged (FR-INT-26). F-66 and US-CAP-08 delivered; GAP-43 and GAP-44 closed; ADR-0047 accepted. Opened GAP-45 and #99: a claim submitted before its statement came keeps what it claimed, which knowing the card at the receipt would close.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-07',
    change:
      'Your answer to Q52: your corporate card is in your name and billed to your employer, and you use it so every charge has its receipt and expense, with any charge without one flagged. A charge matched to an expense will mark it paid by the company, so it stays on its report and is never claimed (FR-INT-25), and a charge whose expense has no receipt will be flagged like one with no expense (FR-INT-26, GAP-44). F-66 and US-CAP-08 planned; #98 is unblocked.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-07',
    change:
      'Built #97 in PR #68, at your word of Oct 7, behind Card statements (`expenses.card-statements`, off until you switch it on): your U.S. Bank statement comes in as a PDF, uploaded on the new Card page or forwarded with “statement” in the subject, or as a transaction list downloaded as CSV, and each transaction is kept once and matched to your expenses; a charge with no expense is a missing receipt in Needs you (FR-CAP-10, FR-INT-24). F-65 and US-CAP-07 delivered; GAP-42 closed; ADR-0046 accepted. AC7 now shows the card’s dollars on the expense rather than beside each conversion: Claude’s, yours to confirm. Opened GAP-43 and Q52: who pays your card’s bill decides whether a matched charge is still claimed (#98).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-07',
    change:
      'Your requirement of Oct 7, to connect your corporate card and match its transactions, and your answers to Q50 and Q51: the card is a U.S. Bank commercial card on Access Online, which Plaid and the other aggregators don’t reach (GAP-42). Its monthly statement, or a downloaded transaction list, will come in by upload or forwarding and each transaction be matched to an expense, a transaction with no receipt showing in Needs you (FR-CAP-10, FR-INT-24, F-65, #97). ADR-0007 is amended: statement import first, a live feed a later source.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-07',
    change:
      'Built #96 in PR #66, at your word of Oct 7, behind Several purchases on one receipt (`receipts.purchases`, off until you switch it on): a receipt holding several purchases, such as a ticket and a seat upgrade bought later on your personal card, reads each as its own group of lines with its own taxes, fees, date and card (FR-INT-23), the expense taking the first purchase’s date; with itemized lines on, a whole purchase can be left out of the claim with a reason, taking off it and its own taxes and fees (FR-EXP-20). F-64 and US-EXP-10 delivered; GAP-41 closed; ADR-0041 amended.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-06',
    change:
      'Your report of Oct 6, after the release of PR #64: two flight receipts each held the ticket and a seat upgrade bought later on your personal card, and the reading took the upgrade’s taxes and fees with the ticket (GAP-41). By your answer to Q49, a receipt holding several purchases will read as one expense with each purchase its own group of lines, with its own taxes, fees, date and card, and a whole purchase can be left out of the claim, as Personal (FR-INT-23, FR-EXP-20, F-64, #96).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-06',
    change:
      'PR #64, your requirement of Oct 6 for each trip’s full picture, built. #94 (GAP-40 closed): while Journeys and stays is on, an airline or rail ticket reads the day it departs and files to the trip it flies on, keeping the day it was charged as its date; a fare whose trip isn’t made yet waits for a report until it departs. #95: behind Paid by the company, Settings › Organization keeps the types your employer pays directly, each expense of one is marked paid by the company and can be switched by hand, the trip shows its cost split into claimed and paid by the company, and the report and its export list such expenses apart, below the claim and outside its total (Q46 to Q48, ADR-0045).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-06',
    change:
      'Your requirement of Oct 6, the full picture of each trip’s expenses: airfare your employer pays directly is tracked on the trip and kept off the claim, by a policy you change when your employer does (FR-EXP-17, FR-EXP-18, #95; your answers to Q46 to Q48). Answering how best to get airfare in, a fare was found to file to its trip by the day it was bought, not the day it flies (GAP-40, FR-EXP-19, #94). Making a trip from a forwarded itinerary stays in Phase 2.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-06',
    change:
      'PR #62. Bird’s email of Oct 5, that deliveries to the webhook were failing, looked into: the webhook was reachable and its secret right, but it started as slowly as the whole API, 2.4 seconds cold of the 5 Bird waits (GAP-39). At your word, it is now a function of its own that loads only the signature check and the hand-off (#93, GAP-39 closed), the server no longer loads error tracking while it has no DSN, and a signed event email-in doesn’t read is acknowledged whatever else it carries.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-05',
    change:
      'PR #61. Your folio report fixed for every organization (#92, GAP-38 closed): a credit, refund or reversal is read as its own negative line, so a hotel’s $68 credit and the two $34 parking charges it reverses both show and net out; each line is read every time it is printed, so each night’s taxes are all there; a folio’s total is the payment to the card after credits; and a reading whose lines don’t add up to its total is held for a look even when no subtotal is printed. A receipt read before needs Read again. By your answer to Q45, while the second factor is on, only the email a person first signed in with is let in on its own; any other waits to be let in from it (#91, GAP-37 closed), and switching the second factor on from an email it would refuse is refused.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-05',
    change:
      'Your report of Oct 5, after the release of PR #60: a Hilton folio’s $68 credit for two $34 parking charges, and its per-night taxes read as one night’s, so its lines didn’t add up to the tax it printed. Recorded as GAP-38 with #92, to fix with #91 in the next pull request.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-05',
    change:
      'Your answers of Oct 5 on PR #60. Q41: the second factor locks everything for someone with an authenticator: every request is refused until they enter the code, and linking a sign-in needs it (#85, unblocked). Q42: a report keeps finding its approver as built, and an owner chooses each member’s approver in Settings › People now (#86, unblocked). Both join PR #60.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-05',
    change:
      'PR #60, built behind its own switches, each off until you switch it on in Settings › Features. Single-step approval (#24, F-18, ADR-0043): a closed report is submitted to one approver, never while an expense differs from its receipt without a reason, and approved, or returned with a comment and each rejected expense and why, in Needs you; a one-person organization self-attests, and approving someone else’s spend needs the second factor. A submitted claim keeps its category and type names (#70, GAP-27 closed). The second factor (#8, F-11, ADR-0042): an authenticator app in Settings › Sign-ins, its code at sign-in, and before every admin action, with switching it on refused until your own session has passed it (GAP-03 closed). Emails from your address that filed nothing show in Needs you with why, for 30 days or until dismissed (#59). A report’s export adds From and to, and Stay (#83); Home shows the month’s business miles (#73, GAP-30 closed); a test proves no tools ever reach a model (#38, GAP-15 closed). At your answers to Q41 and Q42, also in PR #60: while the second factor is on, someone with an authenticator gets nothing from the API until they enter the code, and linking a sign-in always needs it (#85, ADR-0044, GAP-33 closed); an owner chooses each member’s approver in Settings › People (#86). Your answer to Q43, also in PR #60: once a person has an authenticator, their other emails are held until each adds its own (#88, GAP-35 closed). Your answer to Q44, also in PR #60: once a person has an authenticator, only an email they let in signs in, the others still forward receipts, and another email is let in from one that passed its code, a letting-in lapsing after 24 hours unless it adds its own authenticator (#90, GAP-36 closed). Your answer to Q45: only the email a person first signed in with is let in automatically, built in the next pull request (#91, GAP-37). New: GAP-34 with #87; #89.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-05',
    change:
      'Your decisions of Oct 5. Q40: the second factor (#8) is built in the same batch as approval (#24), behind its own switch. #72 is withdrawn: you don’t need a reminder to confirm the AI model, so NFR-AI-04 no longer asks for one and GAP-29 is closed. #39 is closed: your Gmail is not searched, so D-12 is decided and the eval set’s layers are public, synthetic and real captures (ADR-0012, NFR-AI-01). What those two leave missing is now GAP-32: the eval harness has never been run against a model, which waits on your approval of a run’s spend (#84).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-04',
    change:
      'PR #59, built behind its own switches, each off until you switch it on in Settings › Features. Route mileage (#20, F-14, ADR-0039): a drive by its start, stops and end, with saved places and a round trip, measured by car with OpenRouteService on your organization’s own key, kept in Settings › Mileage, and other miles claimed with a reason (Q31 to Q33). Your own rate a mile from a day, or the IRS rate again (#77, Q28), which route drives are paid at too. An expense without a category and type is listed in Needs you (#71, Q27). Journeys and stays (#79, F-54, ADR-0040): a ride, flight or rail ticket reads its from and to, and a hotel folio its check-in and check-out, with the nights worked out. Itemized lines under the total (#80), a line left out of the claim with its reason (#82), and an expense split into parts by category and type (#81) (F-55, ADR-0041, Q35 to Q38). Fixed on the way: a member can delete a receipt whose expense was converted to their currency, which the own-records rules had refused since PR #58; a possible duplicate’s date in Needs you reads Sep 29, 2026; a rail ticket suggests Ground transport.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-04',
    change:
      'Your requirements of Oct 4 for receipts, recorded as Planned with their stories: a transportation receipt reads where it went from and to, rides, flights and rail (FR-INT-20, Q39); a hotel folio reads its stay and the nights (FR-INT-21); a receipt’s itemized lines show under the total (FR-INT-22); an expense splits into parts by category and type, by line or by amount, staying one expense (FR-EXP-15, Q35, Q36); a line can be excluded from reimbursement with a reason and an optional note (FR-EXP-16, Q38); tax and service charges spread across lines in proportion (Q37). Features F-54 and F-55; backlog #79 to #82; stories US-READ-23, US-READ-24 and US-EXP-07 to US-EXP-09.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-04',
    change:
      'Your answers of Oct 4, asked one at a time. Q27: an expense without a category and type also appears in Needs you (#71). Q28: the IRS rate by default, and your own rate in Settings (#77). Q29: once approval exists, submitted and approved reports export (#24). Q30: owners and finance admins see everyone’s records and change only their own. Q34: all five AI models offered, the two larger Claude models off. For route-based mileage (#20), unblocked with your OpenRouteService account: the key lives in Settings (Q31), addresses are sent as typed (Q32), and you may change the measured miles with a reason (Q33).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-04',
    change:
      'PR #58, the backlog batch you asked for in one PR, each feature behind its own switch (your answer to Q5, ADR-0032). Every new feature is off until you switch it on in the new Settings › Features, for your organization, at once and audited; the server’s override setting still beats it. Built: organization details and its time zone deciding when report days end (#63, F-51); the duplicate time window and your role in Settings (#64, F-52); amounts converted to your reimbursement currency at the ECB reference rate for the purchase date (#62, F-49, ADR-0034); categories and types your organization defines, with rule-based suggestions and no model calls (#51, #18, F-43, F-15, ADR-0036); AI models switched on and off with one primary and ordered back-ups, Ready resting on one confident reading, which settles the tier as your choice (#52, #21, F-45, ADR-0033); the receipt line behind each field and a one-tap correction of a Ready receipt (#37, GAP-14 closed); capture-to-Ready time with its 95th percentile (#32, GAP-16 closed); manual mileage at the IRS rate on the day (#17, F-13, ADR-0038); CSV and PDF export of a closed report (#25, F-19); the audit trail with its hash chain checked on screen (#26, F-20); invites by link, roles and removal (#29, F-23); and, not switchable because it is security, each member sees and changes only their own records (#50, F-61, GAP-20 closed, ADR-0035). Dates read one way everywhere, Sep 30, 2026 (#55, NFR-UX-06). #4 withdrawn at your word; #22 done with the build version switched on in production; Phase 0 closed in the docs; route mileage researched (#20: OpenRouteService, free). Opened: GAP-27 (#70, a renamed category changes old claims), GAP-28 to GAP-31 with #71 to #74, #75 to read capture-to-Ready in production, #76 to add the 2027 IRS mileage rate before January, and Q27 to Q30 for your decision.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-04',
    change:
      'User stories and acceptance criteria for the entire build (#65; NFR-DEL-09 and F-53 Verified; GAP-24 closed). 108 stories with 588 Given/When/Then criteria cover all 97 requirements that are built or planned from your words, and every built feature. Each criterion says who decided it: you (101), the blueprint (206), or Claude (281, listed first on the page for you to confirm). 456 of the 538 built criteria are proved by a test; the other 82 are listed against #66. A register of 18 rules, such as 28 days and 30 minutes, is held to the code. A fifth page publishes them, and each requirement on the traceability page links its stories. Writing them found: photos emailed in keep their location (GAP-25, #68); error reports don’t redact OpenAI keys (#67); nineteen requirements that say more than the build does (GAP-26, #69), among them Q5, which earlier pull requests cited although you never answered it; and a misstatement in ADR-0029, corrected here: a trip joins its report 24 to 50 hours after its return day ends, about 31 hours in US Central time, not at most 26.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-04',
    change:
      'Your answers to Q24 to Q26. Q24: the organization’s owner sets the duplicate time window, for everyone, and both of your addresses must carry the owner role; #64 shows your role in Settings. Q25: an amount in another currency is converted at the purchase date’s reference rate; no statement override is planned. Q26: user stories with Given/When/Then acceptance criteria, in these records and on a fifth page, written for the entire build (#65). #62, #64 and #65 are no longer waiting on you.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-04',
    change:
      'Your answers and requests of Oct 4, after the release. Q23: a receipt in another currency is reimbursed in your preferred currency, as set in the app; Q25 asks where the converted figure comes from. The duplicate time window is to be set in Settings, 0 to 120 minutes, 30 by default (FR-INT-19, F-52, #64); Q24 asks who sets it. Your detailed requirements are recorded but scattered, with no acceptance criteria you can sign off (GAP-24, NFR-DEL-09, F-53, #65); Q26 proposes user stories with Given/When/Then criteria, each traced to a test.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-04',
    change:
      'Duplicates matched on time and place, exact or possible (#61; FR-INT-18 and F-48 Verified; GAP-23 closed; ADR-0031). Where both receipts say when and where, those decide, whatever the total: a similar merchant at the same place on the same day, at most 30 minutes apart, is one purchase. Exact when the minute and the total match too: Delete the copy takes one tap. Otherwise possible, as with the card slip and its tip: Replace the earlier one keeps the later receipt. Receipts that don’t both say when and where are still matched on the total, a day either way (Q18). Two purchases at the same café hours apart are no longer flagged. The 30 minutes is Claude’s reading of “the same time”, yours to change.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-04',
    change:
      'Time and place from the receipt (#53; FR-INT-17 and F-46 Verified; ADR-0030). Each reading now captures the time of purchase and the merchant’s address, with city, region and country picked out, each with its confidence; neither ever holds a receipt for a look. The expense carries them and shows them beside its receipt’s; you can edit them, and the time zone is worked out again from the place, offline, so no address leaves ExpenseWise, or you pick one. Receipts read before this have no time or place until read again. The eval set scores time, city and country. #61 can now match duplicates on time and place.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-04',
    change:
      'Expense reports (#23; FR-EXP-05, FR-EXP-12, FR-EXP-14, F-17 and F-50 Verified; ADR-0029). A trip goes on your open report 24 hours after you’re back, and an expense on no trip likewise after its date; with no report open, one opens. Close it when nothing needs you, within 28 days, or it closes itself, moving what still needs review to the next report; it warns in its last week. Reopen a closed report until it is submitted; anything that changes on it reopens it too. Move a trip to another report or a new one. A local expense asks why it was for business. Needs you shows a report overdue, closing soon or ready to close, and local expenses needing a reason; Home lists your reports. Totals stay per currency until #62.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-04',
    change:
      'More of your answers of Oct 4. Q18: keep matching on the total until #53, built now. Q19: an exact duplicate is deleted with one tap; a possible one can replace the earlier receipt. Q20: a trip still needing review moves to the next report on day 28, or by hand. Q21: an expense on no trip is local and needs a justification (FR-EXP-14, F-50). Q22: cards convert at purchase, so Q23 asks what a receipt in another currency is reimbursed at. Closing a report never submits it. Your reimbursement currency is set in Settings and starts as your organization’s; your organization’s details are editable there too (FR-PLT-11, F-51, #63). #23, #53 and #61 are under way.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-04',
    change:
      'Your answers of Oct 4. Duplicates: match on vendor, date, time and location, since a tip or an amended receipt changes the total, and tell a duplicate from a possible one that may need a merge or a replacement (FR-INT-18 and F-48 now Partial, GAP-23, #61). Time and place are read with #53, moved up to P1 for it. Reports: a report holds one or more trips, which join 24 hours after their return date and can move between reports; you’re told in the app (FR-EXP-05). A report closes within 28 days or closes itself, can’t close while expenses need review, warns before day 28, is submitted only once closed, and can be reopened until submitted (FR-EXP-12). Everything is converted to your reimbursement currency (FR-EXP-13, F-49, #62). Open questions: Q18 to Q22.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-04',
    change:
      'Possible duplicates are caught in review (#60, FR-INT-18 and F-48 Verified, ADR-0028). When a receipt is read it is compared with your other receipts: same currency and total, a day apart at most, a similar merchant. The later of a pair waits in Needs you as a possible duplicate and counts in no total. On either receipt’s page you keep both, delete one, or merge one into the one you keep, taking its missing fields and any you tick; the other is deleted with its file and expense, and the audit trail records what it was. A submitted or approved expense is never deleted. The app can no longer delete receipts, readings or expenses except through one database function. Receipts filed before this, such as the eight Uber forwards, are checked once on release.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'Your requirement: possible duplicates are caught in review, then merged, deleted or kept (FR-INT-18, F-48, #60, all Planned). Your answers: no reference copy is kept; a merge keeps the primary you choose, takes the other’s missing or chosen fields, and deletes it; #60 is built before #23. The same Uber receipt, forwarded eight times, was filed eight times: each forward differed slightly, so the file fingerprint didn’t match. Duplicates will be judged on what was read: same person, currency and total, within a day, a similar merchant.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'Fix: Bird’s webhook refused an event it should have ignored. Your webhook also sends events email-in doesn’t use, such as email.received, whose message id may be empty or an email’s Message-ID; the webhook checked those ids as if they were mailbox ids and answered 400. It now acknowledges every other event whatever its data, reads the signed body whatever content type it carries, and logs one line per delivery. Your forwarded email itself never raised the mailbox event the app reads, which points to Bird holding it back before the webhook.',
    by: 'Claude',
  },
  {
    date: '2026-10-03',
    change:
      'Your answer to Q17: A, sign-in addresses stay the only senders; your work address already is one. A correction to the entry below: your work address was also already on the Bird allowlist, so neither explains why Bird made no call for your first test. The next test is watched in the logs as it arrives.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'PR #45, at your direction (#58, moved first): an email with nothing attached, such as an Uber or airline receipt, is filed as its own text laid out as a PDF and read like an upload (ADR-0027). Readings now count fees that are neither tax nor tip, such as a booking fee, so a ride receipt can add up (FR-INT-04). A purchase summary is marked as one and always waits for review (Q10). Each email leaves one line in the logs with what came of it. FR-CAP-02 and F-16 are Verified. Your first test never reached the app: Bird made no call, most likely because your work address isn’t on its allowlist. Q17 asks whether addresses you don’t sign in with may send receipts in; #59 will show an email that came but filed nothing.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'PR #44, at your direction (#19): email or forward a receipt to the Bird mailbox and each PDF or photo attached is filed and read like an upload. Bird’s webhook is checked against its signature; the email is fetched as it arrived, and only a DKIM signature by the sender’s own domain proves who sent it. The address must be one you sign in with; mail from anyone else is dropped with nothing kept. Your answer to Q16: it is a mailbox, with its allowlist on (ADR-0026). FR-CAP-02 and F-16 are Partial until #58 reads the body itself and purchase summaries, which comes before #23.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'PR #43, at your direction (#28): Home is a dashboard beneath Needs you. It shows the trip under way, with its day and spend so far and Add a receipt, or the next within 14 days; this month’s spend, trips, expenses on no trip and how many are Ready; receipts being read; and the last three trips, each with whether all its expenses are Ready. Every figure opens the list behind it, and only your own records count. Your answers: Q14 A, so expenses on no trip are information only; Q15 B, so #23 moves up and brings reports to finish to Home. The order is #28, #19, #23. Your Bird setup is done; Q16 asks which kind of address it is.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'Your answers: Q13 A, so there is no staging environment (ADR-0025, #30) and a changed screen is checked on an iPhone in production after its release; #7’s limits stand; any model that is on can be made primary at any time (#52). Bird signs its webhooks to the Standard Webhooks scheme, which settles how email-in verifies them (#19). Your new requirement: Home becomes a dashboard beneath Needs you, with the current trip, recent trips, this month’s figures, expenses on no trip and, once reports exist, reports to finish (FR-INS-01, #28 now P1). Q14 and Q15 ask how two of its items behave.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'PR #41, at your direction (#9): Home is the Needs you inbox, with real items. Each receipt that needs a look or couldn’t be read is listed, newest first, with why and one action: Check it, Fill it in, or Open settings when a key is the problem. With nothing to do, it says so. F-10 is Verified; FR-EXP-02 is Partial until returned reports (#24) and missing receipts (with card transactions) join it.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'PR #40, at your direction (#7): a receipt is Ready only when its sums and date are plausible, as well as read with confidence and agreed. The subtotal, taxes and tip must make the total, a cent allowed per tax or tip line; prices that include VAT add up too. The date may be a day after the upload and no more than a year before it. A receipt that fails says why, such as “$45.50 + $4.43 tax doesn’t come to the $58.43 total.” GAP-04 is closed and FR-INT-04 Verified. Receipts read before today keep their status.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'You unticked Preview on `DATABASE_URL` and `SUPABASE_SECRET_KEY`, and Vercel now holds both for Production only, so #3 is done, GAP-02 closed and NFR-SEC-13 Implemented. Previews now show no data, so Q13 asks where you check a changed screen on your iPhone; I recommend building staging next (#30). Email-in moves from Postmark to Bird at your direction (ADR-0024, #19). Bird doesn’t report DMARC and its receiving guide doesn’t say how webhooks are signed, so we check the sender’s DKIM alignment ourselves and confirm the signing before building.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'PR #38, at your direction (#54): gate G5 checks every signed-in screen. A bench runs the real API on its own database, seeded through the real reading workflow, and 26 screens and states are opened in desktop Chromium and iPhone WebKit at 375 to 440 px, in light and dark, for layout and WCAG 2.2 AA. Put back, the date overlap and contrast failure you found both fail it. GAP-21 is closed and NFR-UX-01 Verified; NFR-UX-02 stays Partial because the engine isn’t iOS Safari (GAP-22, #57). Found on the way: the tab bar could hide a focused link, so focus now stops above it (WCAG 2.4.11).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'At your request the restore drill ran on production’s backup and passed: the dump 22 minutes old, all 50 tables (137 rows), migrations, schema, row-level security, isolation and all 6 receipt images, in 1 min 11 s. #10 is done; F-41 and NFR-REL-02 are Verified. The restore again gave Supabase’s Data API roles 60 tables and functions, which the release now takes back. NFR-REL-03 stays Partial until a whole recovery is timed (new #56).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'From your answers to Q11 and Q12: exactly one AI model is primary and reads every receipt, and any other model that is on is a back-up for when it can’t (FR-INT-16; #52 can start). With one reading per receipt, Ready rests on the primary’s confident reading rather than on two models agreeing, so the running comparison ends with #52 (FR-INT-02, FR-INT-08). Dates show as Sep 30, 2026 everywhere (new NFR-UX-06, #55).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'PR #36, from your iPhone screenshot: date fields no longer run over each other on iOS, in the five forms that put two side by side (Trips search, new and edited trips, Expenses search, and a receipt’s Edit a field). A sweep of every signed-in screen then fixed more: the tab bar is on every screen, as the design has it, not only Home; small links have 44-point touch areas; the “differs” note on a receipt meets AA contrast; and two text slips. Found on the way: CI checks only signed-out screens, which is how this reached you (GAP-21, #54), so NFR-UX-01 and NFR-UX-02 are Partial until it checks signed-in ones.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'PR #35: the monthly restore drill (F-41; NFR-REL-02 and NFR-REL-03 Partial until it passes on production’s backup, #10). Its first rehearsals found three things that would have broken a real recovery, all fixed: a restore needs Supabase’s auth and storage services, not the bare database image; the dump repeats a grant and empty tables that a new project’s postgres role may not restore, so a new step prepares the files (the runbook uses it too); and a restore quietly hands Supabase’s Data API roles every table and function again, so every release now takes those grants back (NFR-SEC-03).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'From your answers to Q7–Q10: categories and types are two trees, the category filtering the types (FR-EXP-11; #51 can start). Any AI model can be primary, and OpenAI is no longer a fallback (FR-INT-16; new Q11 on what the other models that are on do). Time and address go on the receipt and the expense, with a time zone from the address or set by you (FR-INT-17; #53 can start). A purchase summary always waits for review (FR-CAP-02).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'From your messages: a reading also captures the time of purchase and the merchant’s address, either of which may be blank (FR-INT-17, F-46, #53; Q9 on where they live). Email-in now takes any receipt or purchase summary, not only travel emails, and reads only mail from your own addresses (FR-CAP-02, #19; Q10 on whether each waits for review).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'From your message: owners and finance admins turn each AI model on or off for their organization (FR-INT-16, F-45, #52). New Q8: who switches, what happens with every model off, and whether the OpenAI fallback has a switch. The tier decision (#21) takes effect through it.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'From your message: the technical architecture and the data model are living pages, revised with every change and confirmed in every report (NFR-DEL-08). PR #32 builds both (F-44): read from the repository and from a snapshot of the migrated database that the integration tests keep current, with a written half the tests hold to completeness, and a "changed in this release" box on each.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'From your message: an organization defines its own expense categories and types, and every expense has a type (FR-EXP-11, F-43, #51). New Q7: what a type is beside a category. Category suggestions (#18) now wait on #51, since they suggest from what an organization defines.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'PR #30: trips, trip history and search (F-12, ADR-0023, D-25). Expenses file to the trip their date falls in, and a person can choose another trip or none. #16 is done, so #23 is open; FR-EXP-01, FR-EXP-04 and FR-INS-02 are Verified. Found on the way: any member can change any other member’s records (GAP-20, #50), to fix before the first invite. One change from what Claude first told you: on a day two trips share, the trip that ends first keeps it, because that day’s hotel bill belongs to it.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'From your answer to Q6 (1B, 2B): an expense may claim less than its receipt with a reason, never more (FR-EXP-10), and a report can’t be submitted while a difference has no reason (FR-GOV-13). Both join #24, now effort L. The difference already shows when an expense is edited (F-09).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'PR #28: every receipt has an expense from capture, linked as its proof, and the expense can be edited (F-09, ADR-0022, D-24). #6 is done; FR-EXP-08 and FR-EXP-09 are Verified; FR-EXP-01 is Partial until expenses file to trips (#16). An edited expense that differs from its receipt says so; enforcing that at review is #24 (Q6).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'From your message: the receipt stays linked to its expense as proof (FR-EXP-08), and an expense can be edited once it exists (FR-EXP-09), both with #6. At review, an expense that doesn’t match its receipt is rejected (FR-GOV-10), one rejected expense returns the whole report (FR-GOV-11), and rejected expenses are surfaced for remediation (FR-GOV-12), with #24 and #9. New Q6: what counts as matching.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'PR #26: Looks right and Edit a field (F-40, ADR-0021, D-23). A receipt that needs a look can now be made Ready, so #47 is done, GAP-17 closed and FR-INT-15 Verified. Corrections are kept beside what the model read, in a new append-only table under row-level security; FR-INT-11 stays Partial (source text, GAP-14).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'From your decision: braces’ new high advisory (GHSA-vfj7-8cjw-p6xm), which has no fix and reaches us only through lint tooling, is ignored by the audit, so G4 passes again. NFR-SEC-12 is Partial (GAP-19, #49), and a weekly Advisory watch fails once a fix exists.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'From your message: your copy of the backup passphrase decrypts the first backup, production has one receipt image as the backup counted, and GitHub’s failure email reached you (F-37, F-42). Your focus is #47, #16, then #10; #16 rises to P1 and needs #6 first. #4 drops to P3 and Medium severity, and #21, which waits on it, to P3.',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-03',
    change:
      'From your setup: the nightly backup ran for real (51 tables, 1 receipt image), so #2 is done and GAP-01 closed. The heartbeat and quota alerts are now their own feature, F-42, so NFR-REL-05 is Verified; the heartbeat is written first, so a Backblaze outage can’t stop it. F-37 and NFR-REL-01 stay Partial: no restore yet (#10), and the job’s key can delete after the 30-day lock (new GAP-18, #48).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-02',
    change:
      'PR #23: the nightly encrypted backup to Backblaze B2, with the heartbeat and quota alerts (F-37, #1 done). Rehearsed against a stand-in, including a full restore. NFR-REL-01 and NFR-REL-05 are Partial until its secrets are set and it runs (#2); GAP-01 now closes with #2. The restore drill is its own feature, F-41 (#10).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-02',
    change:
      'From your message: the fallback read a real receipt, so #46 is done and FR-INT-09 and F-08 are Verified. New FR-INT-14: tax and tip the receipt doesn’t print count as $0, built in this change. New FR-INT-15 and GAP-17: a receipt that needs a look must offer a next step (#47, P1).',
    by: 'Claude, at your direction',
  },
  {
    date: '2026-10-02',
    change:
      'PR #21 merged and released (0d52203): the records and both pages are live, published after the release. The backlog page is published for the first time.',
    by: 'Claude, after the release',
  },
  {
    date: '2026-10-02',
    change:
      'PR #20 merged: GPT-5.6 Luna reads a receipt when no Claude model can (F-08, ADR-0020). FR-INT-09 and F-08 are Partial until a real receipt shows OpenAI accepts the request (#46). Backlog #5 done.',
    by: 'Claude, after the merge',
  },
  {
    date: '2026-10-02',
    change:
      'First version: 8 objectives, 56 functional and 59 non-functional requirements, 39 features, 16 gaps found while tracing (GAP-01 to GAP-16) and five questions. The backlog moves from the conversation to its own page (39 open items, 6 done), republished after each successful release. The Definition of Done now includes these records.',
    by: 'Claude, from the repository at 840fcac, at your request',
  },
];
