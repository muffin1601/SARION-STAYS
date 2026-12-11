# Prisma architecture and operations

## Responsibilities

Prisma owns trusted server-side relational queries, transactions, pagination, and audit writes. Supabase Auth remains the identity provider. Supabase Storage remains the object store and continues to enforce its storage RLS policies. The Supabase SDK is retained for authentication, password recovery, invitations, signed storage URLs, uploads, and object deletion.

The generated client lives at `src/generated/prisma` and is regenerated during installation and production builds. `src/lib/prisma/client.ts` uses the Prisma 7 PostgreSQL adapter with a singleton client and a bounded `pg` pool.

## Connections

`DATABASE_URL` is the pooled runtime PostgreSQL URL. `DIRECT_URL` is the direct/session URL used only by Prisma CLI introspection and migration tooling. Both are server-only. Obtain them from Supabase Dashboard → Project Settings → Database → Connection string; use the transaction/session pooler recommended for the deployment network for runtime and the direct/session connection for tooling.

## Schema workflow

1. Update `prisma/schema.prisma` and any required RLS/check/trigger SQL together.
2. Run `npm run prisma:validate` and `npm run prisma:generate`.
3. Produce a reviewed SQL diff in development. Never use `db push` for this project.
4. Inspect for dropped tables, columns, policies, functions, triggers, grants, and indexes.
5. For the current single-production-project operating model, complete the production preflight, backup/PITR evidence, explicit approval, and read-only post-deploy validation in `docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md`. Cross-tenant tests require separately approved, isolated test records and cleanup.
6. Apply the canonical Supabase migration with the linked Supabase CLI workflow. Use `prisma migrate deploy` only for future Prisma-owned migrations after the reviewed baseline has been registered.

Prisma maps representable tables, relations, defaults, and ordinary indexes. Canonical Supabase SQL owns partial/expression indexes, checks, cross-schema Auth integration, RLS, grants, Storage policies, bucket configuration, functions, triggers, and seed data. A Prisma diff may therefore identify intentional SQL-only objects; it is a review artifact and must not be applied blindly.

## Transactions

Property creation, property updates/archive, unit creation, channel mappings, settings changes, staff memberships, image metadata, and their audit records use Prisma transactions. Auth invitations and Storage objects are external side effects, so their workflows use compensating cleanup when the database step fails.

## Future model example

A future payment amount should use `Decimal @db.Decimal(12, 2)`, an explicit `currency String @db.Char(3)`, immutable audit events, and a transaction for every balance-changing operation. A future reservation should store timezone-aware arrival/departure timestamps, retain the property's timezone, and use database locking or exclusion constraints to prevent overlapping availability; application-only availability checks are insufficient.

Example only—do not add this model until its module is designed:

```prisma
model PaymentCollection {
  id           String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  amount       Decimal  @db.Decimal(12, 2)
  currency     String   @db.Char(3)
  collectedAt  DateTime @db.Timestamptz(6)
  createdAt    DateTime @default(now()) @db.Timestamptz(6)

  @@map("payment_collections")
}
```
