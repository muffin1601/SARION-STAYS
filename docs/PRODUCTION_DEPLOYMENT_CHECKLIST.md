# Module 1 production deployment checklist

## Approval gate

Before any write, a production project owner must confirm all of the following:

- Target project ref: `njrnolikxsicpktfskao`.
- Migration: `supabase/migrations/202610220001_module_1.sql`.
- Approved SHA-256: `A965773CE70EEB17449BA464CD295BCDE207D0EE45B37CC11136AC8F75AE07E8`.
- Backup/PITR status, restore owner, and recorded pre-deployment timestamp.
- Auth Site URL, redirect allow-list, SMTP/delivery configuration, password policy, CAPTCHA/rate limits, and monitoring owner have been reviewed for production.
- No production test records will be created in this change. Any future production test-data plan requires separate approval.

## Execution plan

1. Record the dashboard backup/PITR evidence and deployment start time. Keep a project owner available for recovery.
2. Re-run `npm run production:preflight -- njrnolikxsicpktfskao`. It must report endpoint matching and zero `public` tables.
3. Authenticate and link the Supabase CLI interactively: `supabase login`, then `supabase link --project-ref njrnolikxsicpktfskao`. Never place the database password or access token in shell history, source code, or logs.
4. Run `supabase migration list` and `supabase db push --dry-run`. Confirm the only pending application artifact is `202610220001_module_1.sql` with the approved checksum.
5. Apply once with `supabase db push`. Do not use the SQL Editor for this release because the CLI workflow records migration history. Do not use `prisma db push`, `prisma migrate dev`, or any reset command.
6. Stop immediately if the command reports an error. The migration transaction rolls back its statements on SQL failure. Do not manually run fragments to "finish" it.
7. Run the post-deployment checks below. Do not create owner, invitation, property, or test data without a separate approved bootstrap/test plan.

## Expected changes

- 17 new `public` application tables and four enums.
- 27 indexes, including tenant, reverse-FK, ordered-image, search, and partial uniqueness indexes.
- All application table RLS enabled with 33 application policies; four `storage.objects` policies; explicit grants and function execution controls.
- 13 triggers, including profile creation after Auth-user creation, update timestamps, and tenant-integrity checks.
- Private `property-images` Storage bucket: 10 MiB maximum and JPEG/PNG/WebP allow-list.
- Five seeded booking platforms.
- No change to Auth table definitions, existing Auth users, Storage objects, or managed schemas.

## Post-deployment validation

Run only read-only checks initially:

```bash
npm run production:preflight -- njrnolikxsicpktfskao
npm run prisma:validate
npm run prisma:generate
npx prisma db pull --print
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script
npm run prisma:status
```

Expected results: 17 public tables, RLS/policy/trigger/bucket inventory matching the preflight report, successful Prisma generation, and an expected SQL-only diff for objects Prisma cannot model. Review every generated diff; never apply it to production.

Run `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`, and `npm run test:e2e` from the release revision. These do not need production records.

## Failure and recovery

- **Before commit:** the migration is transaction-wrapped. Capture the error and stop; the database should remain unchanged by the failed migration.
- **After commit with a verification issue:** stop application rollout and use a reviewed forward-only corrective migration. Do not drop tables, reset the database, or run an unreviewed down migration.
- **Critical platform recovery:** the designated Supabase owner decides whether to restore the documented pre-deployment backup/PITR point. A restore can affect all project resources; it is not an automated application action.

## Prisma baseline after deployment

Only after the deployed catalog exactly matches the approved migration:

1. Create `prisma/migrations/202610220001_module_1_baseline/migration.sql` as an exact, checksum-reviewed copy of the canonical Supabase migration.
2. Review the baseline without applying it.
3. Run `npx prisma migrate resolve --applied 202610220001_module_1_baseline` once against this deployed production database.
4. Run `npm run prisma:status` and retain the output as evidence.

Never baseline an empty database; never use Prisma Migrate to recreate these tables. The Supabase SQL remains canonical for RLS, Storage, grants, functions, triggers, checks, partial/expression indexes, and seeds.
