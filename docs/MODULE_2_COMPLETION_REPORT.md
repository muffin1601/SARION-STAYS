# Sarion Stays — Module 2 Completion Report

Audit date: 2026-10-27. Scope: unified calendar and iCal integration only.

## Completed implementation

- `ical_feeds`, `calendar_events`, and `availability_blocks` are deployed with tenant-scope foreign keys, RLS, validation triggers, indexes, date constraints, and the internal unit-event overlap exclusion constraint.
- Authorised owners, administrators, and assigned property managers can add a private iCal subscription URL for a property or an individual unit from **Calendar → Add iCal feed**. Subscription URLs are not returned to the client after saving.
- Feeds can be manually synced, disabled, re-enabled, or retired. Retiring a feed revokes its export token and marks its imported availability cancelled without deleting audit history.
- A successful sync parses the provider calendar, upserts by `(ical_feed_id, external_uid)`, updates changed events, and cancels previously imported active events missing from a successfully fetched upstream calendar. A failed fetch or parse leaves the last known imported data intact.
- Sync is guarded by a five-minute per-feed cooldown and a database-backed `RUNNING` lock. It records attempt/success/error state without persisting full provider URLs or raw low-level fetch errors.
- Feed URLs require credential-free HTTPS, resolve before every request and redirect, reject loopback/private/link-local/multicast destinations, limit redirects to three, enforce a 12-second request deadline, and reject payloads above 1 MiB or 2,000 events.
- iCalendar parsing supports all-day/date values, UTC/timestamp values, checkout-exclusive intervals, escaped/folded content, explicit cancellations, duplicate UID normalization, malformed payload rejection, and safe availability-only export.
- Export tokens are random 256-bit values; only SHA-256 hashes are stored. The raw private route path is shown only when an authorised user creates/rotates a token. Disabled or retired feeds cannot serve an export response.

## Using iCal feeds

1. Sign in as an owner, administrator, or property manager assigned to the property.
2. Open **Calendar**, select **Add iCal feed**, choose the property and optional unit, enter a recognisable provider name and its HTTPS subscription URL, then save.
3. Select **Sync** to import current availability. Imported events are availability signals, not confirmed reservations or guest records.
4. Use **Disable** to pause a feed and revoke its export token. Use **Retire** to stop its use in the application while retaining the audit trail and cancelling its imported availability.
5. Use **Export** only if an outbound availability URL is needed. Copy the one-time private path immediately and prepend the deployed application origin. Rotating the token invalidates the prior URL.

## Scheduler and operations

There is no browser scheduler and no background scheduler was configured or deployed in this task. Manual sync is the supported production-safe path.

To automate refreshes, deploy a trusted server-side worker/cron that authenticates as an authorised application actor, invokes the existing sync operation for each enabled feed no more often than the five-minute cooldown, respects provider terms/rate limits, records failures, and alerts an operations owner. Do not expose feed URLs or export tokens in scheduler logs.

For failures, inspect the feed status in Calendar. The UI records a safe message such as an unreachable provider, blocked URL, redirect limit, or unsupported payload. Correct the provider configuration and retry after the cooldown. Failed syncs do not clear the last known availability.

## Verification evidence

| Check | Result |
| --- | --- |
| Prisma schema validation | Pass |
| ESLint | Pass |
| TypeScript | Pass |
| Unit tests | Pass: 35 tests |
| Production build | Pass: Next.js 16.4.2 optimized build |
| Parser tests | Pass: folded/escaped fields, date-only boundaries, cancellation, UTC timestamp normalization, duplicate UIDs, malformed and oversized payloads |
| URL guard tests | Pass: HTTPS/credential/loopback rejection, private/link-local/multicast range detection, redirect revalidation, and oversized-response rejection |
| Live external-provider sync | Not performed; no provider URL or test records were authorised for this task |
| Live tenant/RLS, export-token, and rollback tests | Not performed; require approved isolated test identities/records |
| Background refresh | Not configured or claimed |

## Remaining limitations

- iCal availability is not a booking confirmation and contains no dependable guest, payment, or reservation lifecycle data.
- Recurrence expansion is intentionally not enabled pending provider-specific verification.
- A provider can take time to publish changes; automatic refresh requires the separately configured worker described above.
- No production migration, Supabase policy/grant change, database reset, external OTA write, or application deployment was performed for this completion work.
