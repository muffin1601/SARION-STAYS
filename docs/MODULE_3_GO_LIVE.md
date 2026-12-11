# Sarion Stays — Module 3 go-live guide

Module 3 adds the day-to-day operations of the PMS: **Reservations, Guests, Enquiries, Payments, Reminders, Housekeeping, Reports and global search**. It also fixes three Module 1–2 defects (see the end of this guide).

The code is complete and verified locally (lint, typecheck, 55 unit tests, production build). The steps below are the ones that must happen in your Supabase project and hosting account. Nothing has been applied to the database.

## 1. Apply the database migration — DONE (2026-12-11)

Applied to project `njrnolikxsicpktfskao` with `node scripts/apply-module-3.mjs --apply` (checksum-pinned, preflight + post-verification). Verified: 26 public tables, RLS on all 6 new tables, 14 policies, no `anon` grants, double-booking exclusion constraint present, runtime role has access. The steps below are kept for reference.


The new screens show "Database update required" until this is done.

1. Take a backup, or note a restorable PITR point, in **Supabase → Database → Backups**.
2. Open **Supabase → SQL Editor**, paste the whole of `supabase/migrations/202612110001_module_3_operations.sql`, and run it once.
   - Alternatively: `supabase link --project-ref <ref>` then `supabase db push` after reviewing `supabase db push --dry-run`.
3. The script runs in one transaction. It only **creates** objects: 6 tables, 7 enums, indexes, scope triggers, RLS policies and grants. It contains no `drop`, `truncate` or deletes. If anything fails it rolls back completely.
4. Verify by opening **Table Editor**. These tables should now exist: `guests`, `reservations`, `enquiries`, `payments`, `reminders`, `housekeeping_tasks`.

## 2. Supabase Auth settings (required for staff invitations and password reset)

In **Supabase → Authentication → URL Configuration**:

- **Site URL**: your deployed address, for example `https://app.sarionstays.com`.
- **Redirect URLs**: add `https://<your-domain>/auth/confirm` and `http://localhost:3000/auth/confirm`.

Recommended (it makes links work in every browser): in **Authentication → Email Templates**, change the link in these templates:

| Template | Link to use |
| --- | --- |
| Invite user | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/reset-password` |
| Reset password | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password` |

**Custom SMTP (strongly recommended):** Supabase's built-in mailer sends only a few emails per hour and is meant for testing. Configure your own SMTP under **Authentication → SMTP Settings**, for example Resend, Postmark, Amazon SES or Google Workspace.

## 3. Environment variables on your host

You already have the Supabase and database variables. Add these:

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | Your deployed URL. Invitation and reset links point here. |
| `CRON_SECRET` | 32+ random characters, for example from `openssl rand -hex 32`. |

## 4. Automatic iCal refresh (recommended)

Imported Airbnb/Booking.com calendars refresh through `GET /api/cron/ical-sync`. The endpoint needs the header `Authorization: Bearer <CRON_SECRET>`.

- **Vercel:** `vercel.json` already schedules it daily (03:00 UTC), and Vercel sends the header automatically once `CRON_SECRET` is set. On a Pro plan you can change the schedule to every 30 minutes (`*/30 * * * *`).
- **Other hosts, or more often on Vercel Hobby:** use any scheduler, such as cron-job.org, GitHub Actions or Supabase `pg_cron` + `pg_net`, to call the URL with that header every 15–30 minutes.

Without a scheduler, the manual **Sync** button in Calendar still works.

## 5. First-run checklist

Do this once after deploying, ideally with one test property:

1. Sign in as the owner, then go to **Properties** and confirm each property has active **units**. Reservations are made per unit.
2. **Settings → Organisation:** confirm the timezone and currency. "Today", reminder times and report dates use them.
3. **Staff & Roles:** invite a test front-desk user. Open the email, set a password, and confirm they land in the app with the reduced menu.
4. Create a reservation, record a payment, check in, check out. Then confirm:
   - the dates appear in **Calendar**;
   - an arrival reminder appears in **Reminders**;
   - a turnover task appears in **Housekeeping**;
   - **Reports** shows the stay.
5. Try to double-book the same unit. It must be refused.
6. Cancel the test reservation. It stays in history for audit.

## How the modules work together

- **Reservations** are per unit. Availability is checked against other reservations, manual blocks and imported channel events. The database's exclusion constraint makes double-booking impossible even if two people save at the same moment. If a booking overlaps an imported OTA event, staff can tick "This is the imported channel booking" to record it without a false conflict.
- Each reservation automatically creates:
  - a calendar entry, which also appears in the iCal export to OTAs;
  - a turnover task on the departure date;
  - an arrival-prep reminder for the day before at 10:00;
  - a balance reminder, if a due date is set and money is owed.

  Cancelling or changing the reservation updates these. An early check-out releases the remaining nights.
- **Payments** are recorded on the reservation page as payments or refunds. Owners, administrators and property managers can void an entry; voided entries stay visible. Balances, the Outstanding tab and CSV export come from this ledger. **No card processing is included**; see the optional items below.
- **Enquiries** have a pipeline (new → contacted → quoted → converted / lost), a follow-up reminder, and **Convert to reservation**, which prefills the booking form.
- **Reports** show occupancy, ADR, RevPAR, revenue by property and by source, and collections by method. Revenue is spread across each stay's nights, so month-end stays are split correctly. Results can be exported as CSV.
- The **bell** in the top bar counts reminders that are due.

### Who can do what

| Role | Access |
| --- | --- |
| Owner / Administrator | Everything |
| Property manager | All operations on assigned properties, including voiding payments and reports. No staff or organisation settings. |
| Front desk | Reservations, guests, enquiries, recording payments and reminders on assigned properties. No voids, reports or task management. |
| Housekeeping | The housekeeping board for assigned properties: claim, start and complete tasks. Sees only reminders assigned to them. |

## Defects fixed in Modules 1–2

1. **iCal export URLs were unreachable.** The login redirect intercepted OTA requests. `/api/calendar/export/*` and `/api/cron/*` are now exempt; they authenticate with their own token or secret.
2. **Invited staff could never sign in.** Memberships stayed `invited`. A membership now activates the first time the invited person signs in through their invitation link. Suspended members are never reactivated.
3. **Password-reset and invitation links did not create a session.** The new `/auth/confirm` route and the reset page complete all three Supabase link formats.

## Not included (optional future work)

- Online card/UPI collection through a payment gateway such as Razorpay or Stripe. That needs your merchant account and keys.
- Automatic guest messages (email/WhatsApp confirmations and reminders). That needs an email or WhatsApp Business provider.
- Two-way channel-manager APIs. Channels are synchronised by iCal, which carries availability only.
- Invoice/GST PDF generation, and rate plans or seasonal pricing. Totals are entered per reservation.
