# Prisma migration baseline

No executable Prisma migration is committed yet. The canonical Module 1 first-deployment SQL remains:

`supabase/migrations/202610220001_module_1.sql`

Read-only verification on 2026-10-22 confirmed that the connected database has an empty `public` schema. The SQL is therefore pending deployment; it is not an already-applied baseline. It owns the intended tables as well as RLS policies, Storage policies, partial/expression indexes, functions, and triggers that Prisma Schema Language cannot fully represent.

After connecting to each existing environment:

1. Back up the database and confirm the SQL migration has been explicitly approved and applied.
2. Run `npx prisma db pull --print` and review differences without overwriting the curated schema.
3. Run `npx prisma migrate diff --from-url "$DIRECT_URL" --to-schema prisma/schema.prisma --script` and review the SQL. The expected differences are documented in `docs/DATABASE_AUDIT.md`; do not apply a destructive diff.
4. Create a baseline migration from the reviewed canonical SQL only if Prisma Migrate will own future structural changes.
5. Mark that baseline applied with `npx prisma migrate resolve --applied <baseline-name>` separately in development, staging, and production.

Never mark the baseline applied while the application schema is absent. Never run `prisma migrate reset` or `prisma db push` against a shared or production database.

The production preflight, approval gate, exact baseline steps, and current verification evidence are documented in `docs/PRODUCTION_PREFLIGHT_REPORT.md` and `docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md`.

Module 2 adds a separate, unapplied forward-only Supabase migration at `supabase/migrations/202610230001_module_2_calendar.sql`. It is not a Prisma baseline and must not be applied to production during local development.
