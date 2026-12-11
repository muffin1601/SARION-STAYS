# Module 2 — Unified Booking Calendar

## Deployment status

Module 2's reviewed forward-only migration, `supabase/migrations/202610230001_module_2_calendar.sql`, was applied previously to the approved production project after the Module 1 deployment and backup/PITR confirmation. The application tables, RLS, triggers, and least-privilege grant state were subsequently catalog-verified.

This document describes implementation behaviour. The current verified versus unverified production status is maintained in [MODULE_2_COMPLETION_REPORT.md](MODULE_2_COMPLETION_REPORT.md); do not interpret local implementation coverage as proof of authenticated live CRUD or external-provider syncing.

## Architecture

- `calendar_events` records internal and external availability/reservation events with stable feed UID identity. Dates are PostgreSQL `date` values and represent `[check-in, check-out)` intervals.
- `availability_blocks` records maintenance, owner stays, personal use, and closures. Cancelling a block reopens availability; records are retained for auditability.
- `ical_feeds` records a property/unit-scoped feed, manual sync state, error summary, and only a SHA-256 hash of any generated export token.
- `src/lib/calendar/availability.ts` contains the single reusable overlap rule: `existingStart < requestedEnd && existingEnd > requestedStart`.
- `src/lib/calendar/ical.ts` uses `ical.js` 2.2.1 for RFC 5545 parsing, including folded/escaped input. Exported feeds contain availability only—never guest information.
- `src/lib/calendar/safe-fetch.ts` accepts credential-free HTTPS URLs only, resolves DNS before every request/redirect, rejects loopback/private/link-local/multicast addresses, limits redirects to three, limits payloads to 1 MB and events to 2,000, and applies a 12-second request deadline.
- Sync is manually triggered. It is idempotent by `(ical_feed_id, external_uid)`, preserves previously imported records when a fetch/parse fails, records safe failure messages, and prevents concurrent syncs of the same feed.
- Export URLs use a 256-bit random token, store only its hash, and return `text/calendar` with private caching. Rotate/revoke tokens through the server action; the raw token is available only at creation time.

## Authorization and data integrity

Every repository operation authenticates via the existing Supabase session, derives organisation membership server-side, verifies property access/assignment, and uses audited Prisma transactions.

The migration adds composite property/unit/organisation foreign keys, scope-validation triggers for feeds and imported events, RLS on all Module 2 tables, explicit grants for `authenticated`, and no access for `anon`. Owners, administrators, and assigned property managers may manage calendar data; front-desk and housekeeping roles may read only. The migration adds a PostgreSQL exclusion constraint for overlapping **internal** unit events. External feed events are preserved separately so conflicts can be detected instead of silently discarded.

## iCal limitations

iCal providers differ in refresh frequency, cancellations, guest fields, recurrence, and `DTEND` conventions. This implementation supports parsed `VEVENT` records, stable UIDs, all-day/date values, updates, and explicit cancellations. It does not claim instant updates, payment data, two-way lifecycle control, or guaranteed external-channel conflict prevention. Recurrence expansion is intentionally not enabled until provider-specific semantics can be tested safely.

There is no reliable browser scheduler. Periodic sync needs a deployed server-side scheduler/worker that invokes the existing secure sync service with a trusted identity, obeys provider limits, and records failures. Until then, sync is manual.

## Local testing

Run the normal quality suite:

```bash
npm run prisma:validate
npm run prisma:generate
npm run lint
npm run typecheck
npm run test
npm run build
npm run test:e2e
```

The configured `.env.local` points at the production project. Do not apply the Module 2 migration there. To exercise persistent blocks, feeds, imports, and export routes, provide a separately approved local PostgreSQL/Supabase development database, set local-only URLs, apply the reviewed migration there, and use only synthetic identities and feed fixtures.

## Module 3 boundary

Module 2 deliberately does not create a full guest/reservation workflow. Module 3 should create internal confirmed reservation events transactionally through the shared availability service, preserving the database exclusion constraint and audit log. It must not bypass the calendar repository or directly write unvalidated date ranges.
