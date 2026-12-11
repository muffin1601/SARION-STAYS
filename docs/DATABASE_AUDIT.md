# Module 1 database audit

Audit date: 2026-10-22. Sources: the configured Supabase PostgreSQL database, `prisma/schema.prisma`, and `supabase/migrations/202610220001_module_1.sql`.

## Verified live state

- `DATABASE_URL` and `DIRECT_URL` are syntactically valid and Prisma connects successfully.
- The checked-in Prisma schema was safeguarded before introspection. The source and temporary backup both had SHA-256 `177DD489E18741CBCB1CECF10F71EB031E53EF7140990869FF0B5AE52580A0F0`.
- `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma` reported every Module 1 enum and table as absent from the database.
- `prisma db pull --print` returned `P4001`: the configured `public` schema is empty. The command printed only and did not overwrite the curated schema.
- Direct read-only catalog queries confirmed zero `public` tables, zero application policies, and none of the expected Module 1 relations.
- Existing Supabase-managed state remains present: 27 `auth` tables, 8 `storage` tables, 3 `realtime` tables, and 1 `vault` table. Their existing grants and triggers were inspected but not changed.
- The only live `public` function is the Supabase-managed `rls_auto_enable()`. There are no Storage buckets yet.

The target is therefore a fresh application database, not an existing deployed Module 1 schema. No baseline was created or marked applied. Doing so would falsely tell Prisma that absent tables already exist.

## Canonical application schema

The pending Supabase SQL defines 17 application tables, four enums, ordinary and composite foreign keys, check constraints, RLS, Storage integration, triggers, functions, partial indexes, and a functional search index. The curated Prisma schema maps all 17 tables and four enums.

Prisma represents tables, scalar types, primary keys, ordinary unique/index definitions, defaults, and application relationships. The canonical SQL additionally owns the following objects that Prisma Schema Language cannot fully represent:

- the `profiles.id -> auth.users.id` cross-schema foreign key;
- all check constraints for lengths, coordinates, capacities, MIME types, byte sizes, time formats, inventory, and preference page size;
- the `properties_search_idx` expression GIN index;
- partial unique indexes for primary images, active external listings, and global/system amenity slugs;
- RLS enablement and policies;
- `set_updated_at`, `handle_new_user`, permission/access, and primary-image functions and triggers;
- the private Storage bucket and Storage object policies;
- seeded booking-platform rows;
- Supabase-managed grants, Auth objects, Storage objects, and Realtime objects.

## Differences found and resolved locally

- The composite `channel_listings(unit_id, property_id) -> units(id, property_id)` relationship was missing from Prisma. It is now modeled.
- Tenant consistency was not enforced for duplicated organisation keys. The pending canonical SQL now adds composite constraints for property assignments, units, property images, unit images, and channel listings, plus membership consistency for staff assignments.
- Global amenities could duplicate a slug because PostgreSQL unique constraints permit multiple `NULL` organisation IDs. The pending SQL now adds a partial unique index for system amenities.
- Optional inviter and property-manager foreign-key delete behavior differed from Prisma defaults. The SQL now explicitly uses `ON DELETE SET NULL`.
- Several permissive `FOR ALL` RLS policies allowed assigned read-only roles to delete or mutate amenity, image, or channel rows. Read and manage policies are now separated, and writes require the corresponding permission.
- Storage policies now require both organisation permission and property assignment, including explicit `WITH CHECK` validation on updates.
- The Module 1.2 review additionally added missing FK indexes; manager-membership, amenity-scope, and inventory/property integrity checks; owner-role escalation protection; fixed search paths for security-sensitive functions; safe Storage path parsing; default-property access validation; and explicit least-privilege grants.
- Authenticated clients cannot insert audit logs, and cannot hard-delete properties, units, or channel listings. Those operations remain server-controlled or archive-only.

These are changes to version-controlled, unapplied SQL only. Nothing was applied to Supabase.

## Baseline decision

Baseline registration is blocked by the verified empty `public` schema. The safe sequence is:

1. Review and approve the canonical Supabase SQL as the first Module 1 deployment.
2. Back up the target and apply the SQL through a controlled Supabase migration workflow.
3. Re-run `prisma db pull --print`, catalog checks, and the schema diff.
4. Run isolated CRUD, rollback, RLS, and cross-tenant integration tests.
5. Only when the deployed objects match the reviewed baseline, create the Prisma baseline directory and run `prisma migrate resolve --applied <baseline-name>`.

Do not use `prisma db push`, `prisma migrate dev`, `prisma migrate reset`, or `prisma migrate resolve` against the current live database.

The environment could not be proven to be staging. See `docs/MODULE_1_2_STAGING_READINESS.md` for the mandatory target-identification gate and the exact deployment/test plan.
