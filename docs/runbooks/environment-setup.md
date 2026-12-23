# Runbook: connect Vercel, Supabase and GitHub

How the production environment is wired, and the steps to rebuild it after a restore or in a new project. See [ADR-0013](../adr/0013-supabase-platform.md) and [ADR-0014](../adr/0014-supabase-free-plan.md) for the decisions behind it.

## How the pieces connect

| Connection | Carries | Where it is set |
| --- | --- | --- |
| Browser and iOS app → Supabase Auth | Sign-in, using the publishable key | Vercel env: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |
| API (Vercel) → Supabase JWKS | Verifying access tokens; no secret needed | Derived from `NEXT_PUBLIC_SUPABASE_URL` |
| API (Vercel) → Postgres | Tenant data as `expensewise_app`, transaction pooler, verified TLS | Vercel env: `DATABASE_URL` |
| API (Vercel) → Supabase Storage | Signed upload and download URLs (Phase 1) | Vercel env: `SUPABASE_SECRET_KEY` |
| GitHub Actions → Postgres | Migrations as the schema owner, then role passwords | GitHub environment `production` secrets |
| GitHub Actions → Postgres, Storage and Backblaze B2 | The nightly encrypted backup and heartbeat (from increment 1) | GitHub environment `backup` secrets |
| Inngest → `/api/inngest` | Runs workflows, including the outbox relay every 5 minutes | Vercel env: `INNGEST_SIGNING_KEY`, `INNGEST_EVENT_KEY` (set by the integration) |
| Outbox relay (Vercel) → Postgres | Claims and marks outbox events as `expensewise_relay`, which can read nothing else | Vercel env: `RELAY_DATABASE_URL` |
| Browser and server → Sentry | Errors and traces, with bodies, cookies, query strings and credentials stripped | Vercel env: `NEXT_PUBLIC_SENTRY_DSN` |
| API (Vercel) → Anthropic, OpenAI | Checking each organization's AI provider keys, and extraction from increment 1. Keys are entered in the app and stored encrypted ([ADR-0015](../adr/0015-ai-provider-keys-in-app.md)) | Nothing to set: the encryption key derives from `SUPABASE_SECRET_KEY` |
| Server → PostHog (optional) | Feature flag decisions | Vercel env: `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST` |

The `postgres` role has BYPASSRLS. Its connection string lives only in GitHub secrets, never in Vercel.

## 1. Supabase project settings

1. **Integrations → Data API:** it may stay enabled. ExpenseWise never calls it, and migration 0002 leaves its roles no privileges on our tables. Don't create tables by hand in the dashboard's `public` schema; they may be exposed to it.
2. **Settings → JWT Keys:** confirm the current key is asymmetric (ES256 or RS256). New projects default to this.
3. **Settings → API Keys:** note the publishable key (`sb_publishable_…`) and the secret key (`sb_secret_…`).
4. **Connect** (top of the project page) **→ Connection string → Method: Session pooler:** copy the string for the `postgres` role. It looks like `postgresql://postgres.<project-ref>:[YOUR-PASSWORD]@aws-N-<region>.pooler.supabase.com:5432/postgres`; copy the host exactly. The `<region>` must match `regions` in `apps/web/vercel.json` (production is us-west-2 and `pdx1`); if it doesn't, update one or the other first.
   - Replace `[YOUR-PASSWORD]`, brackets included, with the database password chosen when the project was created. If it is lost, reset it under **Database → Settings → Reset database password**, then update every secret that already holds it: `DATABASE_MIGRATION_URL` in `production` (section 2) and `BACKUP_DATABASE_URL` in `backup` (section 5).
   - A password with `@ : / ? # %` must be percent-encoded in the URL. Resetting to a long letters-and-digits password avoids that.
   - Use the session pooler, not the direct connection: the direct host is IPv6-only and GitHub's runners are IPv4-only. Use port 5432, not 6543: migrations need a whole session.
   - Leave out `sslmode`; our code verifies TLS against Supabase's root CA.

## 2. GitHub: the production environment

Do this before the first merge to `main`. Every merge starts the **Release** workflow straight away ([ADR-0018](../adr/0018-release-migrates-then-promotes.md)), and if the `production` environment doesn't exist yet, GitHub creates it with no protection.

1. **Generate the two role passwords** and save both in your password manager:
   ```sh
   openssl rand -hex 32   # expensewise_app
   openssl rand -hex 32   # expensewise_relay
   ```
   Hex output is URL-safe, which matters because the app password goes into `DATABASE_URL` later. Any other generator is fine at 24+ letters and digits.
2. **Settings → Environments**. If an environment called `Production` already exists, open it rather than creating another: Vercel creates it when it first deploys, and GitHub matches environment names regardless of case, so the workflow's `production` is that environment, unprotected until you configure it. Otherwise choose **New environment** and name it `production`. Then:
   - **Required reviewers:** leave unticked. Asking for the merge is the release approval ([ADR-0019](../adr/0019-merge-is-the-release.md)), so each merge releases straight away.
   - **Deployment branches and tags:** change "No restriction" to **Selected branches and tags**, then add a branch rule `main`. A workflow on any other branch can then never reach these secrets.
3. **Environment secrets → Add environment secret**, four times. Use environment secrets, not repository secrets, so that only workflows on `main` can read them:
   - `DATABASE_MIGRATION_URL`: the full string from step 1.4, password filled in.
   - `EXPENSEWISE_APP_DB_PASSWORD`: the first password from step 2.1.
   - `EXPENSEWISE_RELAY_DB_PASSWORD`: the second.
   - `VERCEL_TOKEN`: from **Vercel → Account Settings → Tokens → Create**, scoped to the team that owns `expensewise`. The release uses it only to make a finished build live.
4. **Merge the pull request.** In **Actions**, the **Release** run starts at once. It applies migrations, makes sure the runtime roles can sign in, then makes that commit's Vercel build live and checks the production domain serves it. The log ends with `Release: released.` It stops with an error if either role could bypass row-level security, if the build failed, or if production doesn't switch.
5. **Later runs:** **Actions → Release → Run workflow** re-runs it by hand, after a restore for example. That button only exists once the workflow is on `main`.

## 3. Vercel project

1. **Settings → Build and Deployment:** set Root Directory to `apps/web` (keep "Include files outside the root directory" on), Framework Preset to Next.js, and Node.js Version to 22.x. Vercel picks up the pinned pnpm version from `package.json` by itself.
2. **Settings → Environment Variables**, for Production and Preview:
   - `NEXT_PUBLIC_SUPABASE_URL` = `https://<project-ref>.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = `sb_publishable_…`
   - `SUPABASE_SECRET_KEY` = `sb_secret_…` (mark it Sensitive)
   - `DATABASE_URL` = `postgresql://expensewise_app.<project-ref>:<app password>@<pooler host>:6543/postgres` (mark it Sensitive). This is the transaction pooler: the same host as step 1.4, but with the `expensewise_app.<project-ref>` user and port 6543. Add it only after step 2.4 has set the password.
   - No `SUPABASE_URL` or `POSTGRES_URL`. The API reads the project URL only from `NEXT_PUBLIC_SUPABASE_URL`, and the `postgres` role must never reach the runtime.
3. **Settings → Environments → Production:** turn off **Auto-assign Custom Production Domains**. Vercel still builds every push to `main`, but the build goes live only when the **Release** run promotes it, after migrations ([ADR-0018](../adr/0018-release-migrates-then-promotes.md)). To roll back, use **Instant Rollback** on an earlier production deployment as usual.
4. Redeploy. Changed variables only reach new deployments. Then check:
   - `GET /api/v1/health` returns 200.
   - `GET /api/v1/me` returns 401 without a token, not 503, which shows the API found the Supabase project.
   - `GET /api/v1/health/ready` returns 200 with every check `pass`: the database answers, the app is connected as `expensewise_app`, TLS is verified against Supabase's root certificate, and row-level security is enforced on every tenant table. Any failure answers 503 and names the check:

     | Check says | Fix |
     | --- | --- |
     | `DATABASE_URL is not set` | Add it (step 3.2) and redeploy |
     | `password rejected` | `DATABASE_URL` must use password 1 from step 2.1; if you just ran migrations, see the pooler note under "If the release run fails" |
     | `connected as postgres, which bypasses row-level security` | `DATABASE_URL` is the migration connection; use the `expensewise_app.<project-ref>` user on port 6543 |
     | `found 0 tenant tables … run migrations` | Run **Release** (step 2.5) |
     | `the connection is not TLS-verified` | `DATABASE_URL` must point at a `*.supabase.com` host |

Previews share the production Supabase project until a staging project exists (ADR-0013); no real data is stored before the Phase 1 dogfood month.

## 4. Supabase Auth (needed for sign-in in Phase 1)

Phase 1 signs in with email and password plus TOTP, and has no custom email domain ([D-15](../07-roadmap.md#phase-1-plan)).

1. **Authentication → Sign In / Providers:** keep Email enabled and turn off **Allow new users to sign up**. Nobody needs to self-register in Phase 1.
2. **Authentication → Users → Add user:** create the product owner's account with email and password, and tick **Auto Confirm User** so no confirmation email is needed. TOTP is enrolled in the app after the first sign-in.
3. **Authentication → URL Configuration:** set Site URL to `https://expensewise-theta.vercel.app`, and add `https://expensewise-*-mronan83s-projects.vercel.app/**` as a redirect URL so preview sign-ins work.

4. **Sign in and add your AI provider keys** ([ADR-0015](../adr/0015-ai-provider-keys-in-app.md)). Open the app, choose **Settings**, and sign in with the account from step 2. Your one-person organization is created on first sign-in, and Home opens. Choose **Settings** again, then:
   - Paste each key, Anthropic and, if you use it, OpenAI, and choose **Check and save**.
   - The key is checked with the provider before it is stored. It is stored encrypted, and only its last four characters are ever shown again.
   - **Test** re-checks a stored key; **Remove** deletes it.

   No environment variable is needed. Keys are encrypted with a key derived from `SUPABASE_SECRET_KEY`, unless `APP_ENCRYPTION_KEY` is set. Rotating that secret makes stored keys unreadable: **Test** says so, and you save them again.

5. **If you sign in with more than one email** ([ADR-0016](../adr/0016-several-sign-ins-per-person.md)), create each one as in step 2. Then sign in with the one that holds your keys, open **Settings → Sign-ins**, and under **Add another email you use** enter the other email and its password. Both now open the same receipts as the same person. Link in that direction: an email that already has its own receipts or keys can't be moved, and the screen says so.

Supabase's built-in email covers password resets and the owner's own notifications. It is rate-limited and delivers only to members of the Supabase team. Before a second person is invited, add a sender domain or create their account the same way as step 2.

### The second factor (TOTP)

Supabase's docs say TOTP multi-factor authentication "is enabled on all Supabase projects by default", so there is nothing to turn on in Supabase. Check it once: **Authentication → Multi-Factor** should show TOTP (authenticator app) as enabled, not disabled or verify-only. If it was turned off, adding an authenticator in the app fails with Supabase's own message.

To switch it on for your organization ([ADR-0042](../adr/0042-second-factor.md)):

1. **Settings → Sign-ins → Authenticator apps:** name it and choose **Add an authenticator app**. Scan the QR code with your authenticator app, or type the key into it, and enter the 6-digit code it shows. Anywhere else you were signed in is signed out.
2. **Add a second one** the same way, on another phone or in a password manager that keeps codes, so losing one phone doesn't lock you out.
3. **Settings → Features → Second factor → On.** It is refused unless this session has passed your code, so you can't lock yourself out; and, if you sign in with several emails, unless you are signed in with the one you first signed in with, or one you let in.

From then on, everyone who adds an authenticator is asked for its code when they sign in, and every owner's and finance admin's change to settings, people and keys needs it. Someone without one is told to add one in Settings → Sign-ins first. A session of someone with an authenticator that hasn't passed the code gets nothing from the API but who they are and the organization's switches, whether it comes from the app or straight from a token ([ADR-0044](../adr/0044-second-factor-everywhere.md)); linking another email needs the code from anyone with an authenticator, even while the switch is off. Someone who signs in with several emails signs in only with the ones they let in ([#90](../adr/0044-second-factor-everywhere.md#a-persons-emails-let-in-90-q44)): the one they first signed in with, the email that made their organization or accepted their invite, is let in once it passes its code ([#91](../adr/0044-second-factor-everywhere.md#which-email-is-let-in-first-91-q45)), asked first to add its own authenticator if only another of theirs has one; another gets nothing but the same two answers, even with a code of its own, the app saying it isn't let in, though receipts emailed from it are still filed. To let another in, they sign in with the email that has the code, open **Settings → Sign-ins** and choose **Let in** beside it; within 24 hours they sign in with that email, add an authenticator app to it in Settings → Sign-ins and enter its code, and from then on it signs in with its own code. **Withdraw** there refuses it again. Each change is in the audit trail.

The API reads who has an authenticator from Supabase Auth's own record, through the database function `sign_in_has_authenticator`, which the release creates as the schema owner. Once you have added your first authenticator, check it in the **SQL Editor** with your user UID from **Authentication → Users**:

```sql
select sign_in_has_authenticator('<your user UID>'), person_has_authenticator('<your user UID>'),
       sign_in_let_in('<your user UID>'), person_let_in('<your user UID>');
```

The first two answer `true`. The second, created the same way, says whether any email the person signs in with has one. Once the second factor is on and you have opened the app past your code, the last two answer `yes` and `with_authenticator`: your email is let in, the first. If the release ever stops at migration 0048 with `permission denied` for `auth.mfa_factors`, the schema owner can't read Supabase Auth's factors, and nothing was changed; the migration checks this so that it is found there and not on every request.

#### If someone loses their authenticator

1. **They have another one:** they sign in with it, remove the lost one in **Settings → Sign-ins**, and add the new phone.
2. **They have no other:** remove theirs in Supabase. **Authentication → Users**, open the person, and choose **Remove MFA factors** where the dashboard offers it. Otherwise copy their user UID there and run this in the **SQL Editor**:
   ```sql
   delete from auth.mfa_factors where user_id = '<their user UID>' and factor_type = 'totp';
   ```
   They then sign in with their password alone and add a new authenticator. The same works for the owner: the Supabase dashboard is reached with your Supabase account, which the app's second factor doesn't touch. The API reads Supabase's record as each request arrives, so nothing of ours needs clearing: their next request is let through.

   If they sign in with several emails, each is its own user in **Authentication → Users**. Find them all from any one of their user UIDs, with which they first signed in with and which are let in:
   ```sql
   select theirs.email, theirs.user_id, sign_in_has_authenticator(theirs.user_id) as has_one,
          theirs.user_id = m.user_id as first, sign_in_let_in(theirs.user_id) as let_in
     from member_sign_ins this
     join member_sign_ins theirs on theirs.org_id = this.org_id and theirs.member_id = this.member_id
     join members m on m.org_id = theirs.org_id and m.id = theirs.member_id
    where this.user_id = '<their user UID>';
   ```
   No row with `first` true means the email they first signed in with was unlinked: see step 3.
   Remove the lost authenticator from each one whose `has_one` is `true` and that kept it on the lost phone. Once no email they let in has one, all of their emails open on their passwords again, until the one let in adds a new authenticator and passes its code; then the others are refused again until let in. An email let in left with none while another let in still has one is asked to add its own before anything else, which it can do with its password alone.
3. **The email they let in, or the one they first signed in with, can't be used at all** (its password lost, its account deleted, or unlinked), or **an email of theirs was let in first by someone else** (possible only before [#91](../adr/0044-second-factor-everywhere.md#which-email-is-let-in-first-91-q45)): the person sees *This email isn't let in* on every email they still use. Only the email a person first signed in with is let in on its own, so if that one is gone, none of theirs is until you name another. Remove the authenticator of any email that shouldn't be let in, as in step 2, and have the person change that email's password, or remove it in Settings → Sign-ins once they are in. If the email they first signed in with is the one they can't use, make the one they still use the first, from its user UID:
   ```sql
   update members m set user_id = s.user_id, email = s.email
     from member_sign_ins s
    where s.user_id = '<UID of the email they still use>' and m.org_id = s.org_id and m.id = s.member_id;
   ```
   Then reset who is let in for them in the **SQL Editor**, from any one of their user UIDs:
   ```sql
   delete from let_in_sign_ins
    where sign_in_id in (
      select theirs.id from member_sign_ins this
        join member_sign_ins theirs on theirs.org_id = this.org_id and theirs.member_id = this.member_id
       where this.user_id = '<their user UID>');
   ```
   Both run as the schema owner, outside the app, which can't change either itself, so the audit trail doesn't record them: note them where you keep incidents. None of their emails is let in now; the one they first signed in with is let in once it passes its code, so have them sign in with it, add an authenticator if it has none, and enter its code before anything else; then they let their other emails in from Settings → Sign-ins there.
4. **Nobody can pass the code** (Supabase Auth failing, or the dashboard out of reach): set `FLAG_OVERRIDES` = `security.second-factor=off` for Production in Vercel and redeploy (add it after a comma if the variable already holds other flags). Sign-in stops asking for the code and admin changes stop needing it, for every organization, and every email a person signs in with opens again, let in or not; authenticators, and who is let in, stay as they were, and Settings → Features shows the switch as set on the server. It is also the quickest way back in for someone who lost the phone of the only email they let in, while you remove that authenticator as in step 2. Remove it from `FLAG_OVERRIDES` and redeploy to turn the second factor back on.

## 5. Off-site backups (Backblaze B2)

The Free plan keeps no backups, so a nightly workflow keeps our own ([ADR-0014](../adr/0014-supabase-free-plan.md)): **Nightly backup** (`.github/workflows/backup.yml`, running `scripts/backup/backup.sh`) at 02:17 California time. It needs the secrets below and nothing else; it works out the Backblaze and Supabase S3 addresses itself.

1. **Create a Backblaze B2 account** at <https://www.backblaze.com/sign-up/cloud-storage> and choose the **US West** region. The region can't be changed later. The first 10 GB are free and no card is needed, but B2 verifies a phone number by text message.
2. **Buckets → Create a Bucket:**
   - **Bucket Unique Name:** `expensewise-backups-` plus a few random letters. Names are global across Backblaze.
   - **Files in Bucket are:** Private.
   - **Default Encryption:** Enable.
   - **Object Lock:** Enable. Then, on the bucket's card, open the Object Lock setting and set a default retention of 30 days. The web console offers only compliance mode: for 30 days nobody, you included, can delete a backup. That is the point, and it can't be turned off later.
3. **Lifecycle Settings** on the bucket's card: choose **Use custom lifecycle rules** and add two:
   - file name prefix `db/daily/`: days from uploading to hiding 30, days from hiding to deleting 1;
   - file name prefix `db/monthly/`: days from uploading to hiding 365, days from hiding to deleting 1.

   Leave everything else, including `receipts/`, with no rule; receipt images are kept.
4. **Application Keys → Add a New Application Key:**
   - **Name:** `expensewise-backup`.
   - **Allow access to Bucket(s):** only the bucket from step 2.
   - **Type of Access:** Read and Write.
   - Leave the file name prefix and duration empty.

   Copy the `keyID` and `applicationKey` straight away; the key is shown only once.
5. **Generate the backup passphrase** with `openssl rand -hex 32` and save it in your password manager. Without it the backups can't be decrypted, and nobody can recover it.
6. **Supabase → Storage → Configuration → S3:** turn on **S3 protocol connection** if it is off, then under **Access keys** create a key described as `expensewise-backup`, and copy the access key ID and secret. The nightly job reads receipt images through it. These keys can read and write every bucket and bypass row-level security, so they go only in the `backup` environment.
7. **GitHub → Settings → Environments → New environment** named `backup`:
   - **Required reviewers:** leave unticked. A nightly job can't wait for an approval.
   - **Deployment branches and tags:** **Selected branches and tags**, branch rule `main`.
   - **Environment secrets:**

     | Secret | Value |
     | --- | --- |
     | `BACKUP_DATABASE_URL` | The same session-pooler string as `DATABASE_MIGRATION_URL`. GitHub never shows a saved secret again, so build it afresh from step 1.4 and your password manager |
     | `SUPABASE_S3_ACCESS_KEY_ID` | From step 6 |
     | `SUPABASE_S3_SECRET_ACCESS_KEY` | From step 6 |
     | `B2_KEY_ID` | `keyID` from step 4 |
     | `B2_APPLICATION_KEY` | `applicationKey` from step 4 |
     | `B2_BUCKET` | The bucket name from step 2 |
     | `BACKUP_PASSPHRASE` | From step 5 |

8. **Run it once now: Actions → Nightly backup → Run workflow** (branch `main`). It takes a minute or two. A green run ends with `Done in … s`, after lines for the heartbeat, the dump, the daily and monthly copies, the check that the uploaded copy decrypts, the receipt images and the two Free plan limits. A red run names what is wrong, such as a missing secret or a key Backblaze refused, and never prints a secret. After that it runs every night, and GitHub emails you when a run fails.
9. **Check your copy of the passphrase, once.** The nightly check and the restore drill decrypt with the secret, so neither can tell whether the passphrase in your password manager matches it; a stray space pasted into either would surface only during a real restore. Download that first `db/daily/…` file from the bucket (**Browse Files**) and decrypt it as in step 1 of "Restoring from the off-site backup" below, pasting the passphrase from your password manager. If it decrypts, your copy is good. If not, set `BACKUP_PASSPHRASE` again from the password manager and repeat step 8.

### The monthly restore drill

**Restore drill** (`.github/workflows/restore-drill.yml`, running `scripts/backup/restore-drill.sh`) runs on the 2nd of each month and on demand: **Actions → Restore drill → Run workflow**, on `main`. It uses the `backup` environment's bucket key and passphrase, and nothing that reaches production. In about five minutes it:

1. downloads the newest daily dump, decrypts it and checks each file against the SHA-256 the backup recorded;
2. starts a throwaway Supabase stack on the runner (Postgres, auth and storage) and restores into it exactly as below;
3. checks the row counts against the dump, the migrations against the repository's files, then brings the data forward as the Release run would and compares the schema with `packages/db/schema.json`;
4. signs in as `expensewise_app` and checks that each organization sees only its own rows, and nothing shows without one;
5. checks a sample of up to 100 receipt images against their receipts' SHA-256;
6. fails if the newest dump is more than 24 hours old (the recovery point) or the whole drill took more than 4 hours (the recovery time).

GitHub emails you when it fails. The log names the check and the tables involved, never any data. If the restore names an auth or storage column, production runs newer Supabase services than the pinned CLI: raise the CLI version in `restore-drill.yml` and `backup.yml` together.

### Restoring from the off-site backup

By hand, on any machine with the AWS CLI, `gpg`, `psql` and a checkout of the repository:

1. Download the dump you want from the bucket, such as `db/daily/2026-10-02.tar.gz.gpg`, and decrypt it with the passphrase from your password manager: `gpg --decrypt --output db.tar.gz <file>`, then `tar -xzf db.tar.gz`. It holds `roles.sql`, `schema.sql`, `data.sql` and `manifest.json`, which records the row count of every table and each file's SHA-256.
2. Prepare it: `scripts/backup/prepare-restore.sh <that directory>`. It writes `roles.restore.sql` and `data.restore.sql`, leaving out the grants Supabase makes to its own roles in every new project and the data blocks of empty tables. The new project's `postgres` role may do neither, and the restore stops at the first refusal.
3. Restore into a **new Supabase project**, not a bare Postgres or Supabase database image: the project's auth and storage services create the tables production's users and files belong in. As its `postgres` role, using the session-pooler address:
   ```sh
   psql --single-transaction --variable ON_ERROR_STOP=1 \
     --file roles.restore.sql --file schema.sql \
     --command 'SET session_replication_role = replica' --file data.restore.sql \
     --dbname "<session-pooler URL>"
   ```
4. Check the row counts against `manifest.json`. `auth.schema_migrations` and `storage.migrations` will differ: the dump leaves them out, and the new project writes its own.
5. Copy the images back: each `receipts/<path>.gpg` in the bucket decrypts to the object `<path>` in the `receipts` storage bucket. Its SHA-256 must equal the `sha256` column of the receipt whose `storage_key` is `<path>`.
6. Follow "After a restore or in a new project" below **before** pointing Vercel at the new project.

## 6. Workflows, error tracking and feature flags

All three run on free plans with no card. The app works without them: workflows answer 503, errors stay in the Vercel logs, and every flag is off.

1. **Inngest (required to read receipts).** In Vercel: **Integrations → Browse Marketplace → Inngest → Install**, and pick the `expensewise` project. It creates the Inngest account, sets `INNGEST_EVENT_KEY` and `INNGEST_SIGNING_KEY`, and syncs `/api/inngest` after each deployment. Until it is installed, receipts upload and wait, and the receipts page says reading isn't connected. The free plan allows 50,000 executions a month: a receipt uses about 4, and the relay's 5-minute sweep about 8,600.
   - Deployment protection blocks the per-deployment URLs Inngest would otherwise call. `INNGEST_SERVE_ORIGIN` = `https://expensewise-theta.vercel.app` (Production, plain, already set) points it at the production domain instead. If Inngest still shows a sync error, open the app in the Inngest dashboard and choose **Resync** with `https://expensewise-theta.vercel.app/api/inngest`.
2. **The relay's database URL (recommended, not required).** Receipts reach Inngest straight after they are filed ([ADR-0017](../adr/0017-read-receipts-with-two-models.md)). The relay is the safety net for an event that send missed, and it runs only when this is set. **Vercel → Settings → Environment Variables**, Production only, marked Sensitive:
   - `RELAY_DATABASE_URL` = `postgresql://expensewise_relay.<project-ref>:<relay password>@<pooler host>:6543/postgres`
   - It is the same host and port as `DATABASE_URL` (step 3.2), with the `expensewise_relay` user and the second password from step 2.1.
3. **Sentry (required before real use on Oct 15).** Sign up at <https://sentry.io/signup/> on the free Developer plan. Create a **Next.js** project, then copy its DSN into `NEXT_PUBLIC_SENTRY_DSN` for Production and Preview. Source maps are optional: they need `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT`.
4. **PostHog (optional for now).** `FLAG_OVERRIDES` is enough while you are the only user, though each change needs a redeploy. To flip flags without a redeploy:
   - sign up at <https://us.posthog.com/signup>;
   - copy the project token (`phc_…`) into `NEXT_PUBLIC_POSTHOG_KEY`, and set `NEXT_PUBLIC_POSTHOG_HOST` to `https://us.i.posthog.com`;
   - create each flag under **Feature flags** with the exact key from `packages/flags/src/registry.ts`.
5. **Redeploy, then check:**
   - `GET /api/inngest` no longer answers 503.
   - Inngest's dashboard lists the app `expensewise` with the function **Outbox relay**, and a run every 5 minutes.
   - Sentry receives events once the DSN is set and an error occurs.

### Closing Phase 0: a flagged change through every gate

The `shell.build-version` flag shows the deployed commit next to "Phase 0 preview" on the home page. It merged dark (off).

1. **Turn it on in production:**
   - with PostHog, enable the flag for everyone;
   - without PostHog, set `FLAG_OVERRIDES` = `shell.build-version=on` for Production and redeploy.
2. **Open the production home page.** The header reads "Phase 0 preview · <commit>". The change went from branch to production, off, through G1–G5, and was released by the flag alone.
3. **Turn it off again**, either in PostHog or by deleting `FLAG_OVERRIDES` and redeploying.

## After a restore or in a new project

Custom role passwords are not in backups or dumps. Re-run **Release** (step 2.5): it re-applies any missing migrations and sets each role's password from the GitHub secrets when the role can't already sign in with it. It also takes back everything Supabase's Data API roles hold: a restore gives them every table and function again, because the new project's default privileges grant them each one as the dump recreates it. Until the Release has run, anyone with the new project's publishable key could reach the data through the Data API, so run it before you share that key or point Vercel at the project.

## If the release run fails

Read the failed step's log. It shows where the job connected (user, host, port, database), never the password.

| Log says | Cause | Fix |
| --- | --- | --- |
| `DATABASE_MIGRATION_URL:` with nothing after it | The secret is missing, misnamed, or saved under **Environment variables** instead of **Environment secrets** | Add it as an environment secret on `production`, with the exact name |
| `password rejected` in `/api/v1/health/ready`, or `password authentication failed` (28P01), right after a password reset | Supabase's pooler caches credentials apart from the database and can keep rejecting the new password ([Supabase guide](https://supabase.com/docs/guides/troubleshooting/supavisor-error-password-authentication-failed-after-password-rotation)). The job retries for about 90 seconds, and it only sets a password when the role can't already sign in, so a routine migration run never causes this. | **Database → Settings → Connection pooling:** change the pool size by one and save, change it back and save, then run again |
| `password authentication failed` with no recent reset | The password in the secret isn't the database's. Supabase can't show it, only reset it. | Reset it (section 1.4), update the secret, wait a few minutes, run again |
| `still contains Supabase's [YOUR-PASSWORD] placeholder` | The template was pasted without filling in the password | Replace `[YOUR-PASSWORD]`, brackets included, with the password |
| `Vercel answered 403` in the release's last step | `VERCEL_TOKEN` is missing, expired, or not scoped to the team that owns `expensewise` | Create a new token (section 2.3) and replace the secret, then **Re-run jobs** |
| `Production still serves <old> instead of <new>` | Auto-assign is still on and another build went live, or the promotion is still settling | Check **Vercel → Deployments**; promote the build for this commit there, or re-run the release |
| `Vercel has no production build of <commit>` | Vercel skipped the build because the commit doesn't change the app (docs only) | Nothing: production keeps the last release, which has the same app |

Brackets or spaces left around a pasted password are removed automatically, and the log says so.

## If Bird says webhook deliveries are failing

Bird emails the owner the first time an endpoint is marked degraded, once a day at most. It keeps retrying each delivery 8 times over about 27.5 hours, a delivery that succeeds sets the endpoint back to active, and after about five days of failures it is paused. A repeated delivery files nothing twice.

1. **Look at Bird first.** Vercel keeps the app's logs for an hour, so by the time the email arrives they are gone. In Bird, open **Webhooks → the endpoint → attempts**: each attempt shows its status code and how long it took.
2. **Read the attempts:**

| Attempts show | Cause | Fix |
| --- | --- | --- |
| A timeout, or 5 seconds or more | A slow cold start. The webhook is a function of its own for this (#93). | Check that `apps/web/app/api/v1/inbound/bird/route.ts` still imports only the handler and the hand-off |
| 401 `bad_signature` | The signing secret in Bird and `BIRD_WEBHOOK_SECRET` in Vercel differ, for example after a rotation | Copy Bird's secret into `BIRD_WEBHOOK_SECRET` (Production, Sensitive) and redeploy; Bird signs with both for 24 hours after a rotation |
| 401 `stale` | The clock is more than 5 minutes off | Nothing to fix here; Bird stamps each attempt afresh |
| 400 | An event the webhook couldn't read | Note the event type and tell Claude |
| 503 `hand_off_failed` | Inngest didn't take the event | Check Inngest's status; Bird's retries bring the email in once it's back |
| 503 `email_in_not_configured` | `BIRD_WEBHOOK_SECRET` or `INNGEST_EVENT_KEY` is missing in Production | Set it and redeploy |

3. **Paused?** Re-enable the endpoint in Bird, then use **Replay** for the failed deliveries: up to 20 a day, one attempt each.
