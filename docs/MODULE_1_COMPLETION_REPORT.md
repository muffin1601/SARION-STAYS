# Sarion Stays — Module 1 Completion Report

Audit date: 2026-10-24. Target: approved production project `njrnolikxsicpktfskao`.

## Verified

- Module 1 SQL migration was applied previously; the live catalog has the expected Module 1 tables, RLS, policies, triggers, private `property-images` bucket, and restricted `anon`/`authenticated` grants.
- The subsequently approved grant-hardening migration was applied once. `anon` has no application-table grants; authenticated access is limited to the required operations and RLS remains enabled on every application table.
- The application implements property/unit/channel-listing editing and archival, amenity selection, property staff assignments, pagination, image ordering, preferences, and audited tenant-scoped repositories.
- Static quality checks on this release passed: Prisma validation, TypeScript, ESLint, 30 unit tests, production build, and 28 Playwright E2E checks.

## Current production state

The approved initial-owner bootstrap completed in one transaction. Read-only verification confirms exactly one confirmed Auth user, one application profile, one `Sarion Stays` organisation, one default settings record, one active owner membership, and no business records. The bootstrap also recorded its audit event.

## Limits / deployment requirements

- Prisma Migrate has no baseline and reports this database as unmanaged. No `migrate resolve`, `db push`, or reset was run.
- Prisma `db pull --print` and `migrate diff` stop with `P4002` because the intentional `public.profiles → auth.users` foreign key crosses into Supabase's `auth` schema, which is not in Prisma's datasource schemas. This is a Prisma introspection limitation, not evidence of a missing live table. Do not casually add Supabase-managed `auth` models to the application schema.
- Live authenticated CRUD, cross-organisation, Storage, invitation, password-recovery, and rollback tests remain unverified because no approved isolated test records are available.
- Before application deployment: sign in with the existing owner, complete controlled live tests, decide the reviewed Prisma baseline strategy, and configure Supabase Auth redirect URLs/SMTP/password controls and operational monitoring.
