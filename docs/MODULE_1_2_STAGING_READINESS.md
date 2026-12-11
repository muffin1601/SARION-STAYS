# Module 1.2 staging readiness report

Audit date: 2026-10-22

> Historical record: Module 1.3 explicitly replaced the staging requirement with an approval-gated direct-production workflow. Do not use this document to deploy. See `docs/PRODUCTION_PREFLIGHT_REPORT.md` and `docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md`.

## Decision

**Deployment is blocked at the staging-identification gate.** No remote schema, migration history, Auth user, Storage object, or application record was changed.

The configured API URL identifies Supabase project ref `njrnolikxsicpktfskao`. The pooled and direct database URLs resolve to the same project. However, the local configuration has no authoritative environment label, the repository is not linked to a Supabase project, and the Supabase CLI is not authenticated. An empty `public` schema is not evidence that the project is staging. The target must therefore be treated as environment-unknown, not as staging.

Read-only checks previously confirmed that this target has zero `public` tables while Supabase-managed `auth`, `storage`, `realtime`, and `vault` objects exist. Those objects were not modified.

## Work completed safely

- Reviewed `supabase/migrations/202610220001_module_1.sql`, `prisma/schema.prisma`, Prisma 7 configuration, environment-key presence, repository data access, and prior automated results.
- Added a fail-closed staging target preflight at `scripts/verify-staging-target.mjs`. It requires an explicit staging marker, two independently entered matching project refs, matching API/pooled/direct endpoints, and performs only a read-only catalog transaction.
- Added the `npm run staging:preflight` command and documented non-secret staging markers in `.env.example`.
- Hardened the pending, unapplied SQL migration. No executable Prisma baseline was created and no migration was marked applied.

## SQL migration security review

### Destructive and managed-object review

The migration contains no `DROP`, `TRUNCATE`, database reset, direct Auth-table mutation, RLS disabling, `BYPASSRLS`, role creation, ownership change, or broad `GRANT ALL`. It creates one trigger on `auth.users`, four policies on `storage.objects`, and one private Storage bucket, but it does not alter Supabase Auth/Storage table definitions. The whole migration is transaction-wrapped.

The migration must be applied only to a target where all Module 1 application objects are absent. Most `CREATE` statements are intentionally not idempotent. A collision should fail and roll back rather than silently adopt an unknown object. The bucket insert alone uses `ON CONFLICT DO NOTHING`; preflight must confirm an existing `property-images` bucket is either absent or already private with the same size and MIME restrictions.

### Changes made during this review

- Added the same-organisation manager FK: `properties(organisation_id, manager_id) -> memberships(organisation_id, user_id)`.
- Added missing FK/query indexes for membership inviters, property managers, tenant IDs, reverse amenity lookups, ordered images, platform/unit listing lookups, preferences, and audit actors.
- Added write-time scope triggers preventing cross-organisation property amenities, unit amenities, channel inventory units, and inaccessible default-property preferences.
- Set all security-sensitive function search paths to empty and schema-qualified their application relations.
- Prevented administrators from creating, updating, or deleting owner memberships; only an owner can manage owner rows.
- Restricted organisation amenity-catalog mutation to owners and administrators.
- Required a selected default property preference to be accessible to that user.
- Replaced exception-prone Storage path UUID casts with a parser that rejects malformed paths safely.
- Added explicit grants for `authenticated`, removed all application-table access from `anon`, revoked public-schema creation and default public function execution. Hard deletes of properties, units, and channel listings are not granted.
- Kept audit-log insertion server-only so authenticated clients cannot forge audit events.

### Remaining design requirements

- Initial organisation/owner bootstrap and invitations must use a trusted server process. They cannot be safely bootstrapped by an unprivileged client.
- PostgreSQL RLS protects Supabase Data API access. Prisma uses its configured database role and the application repositories must continue to authenticate and scope every operation; RLS is not a substitute for those repository checks when using a privileged connection.
- Email delivery, password recovery redirects, CAPTCHA/rate limits, and SMTP reputation are Supabase project settings and cannot be established from SQL alone.
- A successful transaction does not make Storage upload plus database metadata atomic. The application cleanup path must be exercised in staging.

## Exact staging setup procedure

1. In the Supabase dashboard, create or select a dedicated project named clearly as staging (for example `sarion-stays-staging`) in the intended organisation and region. It must not share production data or credentials.
2. Record the project name, project ref, organisation, region, owner, backup/PITR status, and cost controls in the deployment ticket. Capture a pre-deployment backup or confirm a restorable PITR point.
3. Configure Auth Site URL and allowed redirect URLs to staging URLs only. Configure staging SMTP or an approved mail-capture inbox before invitation/recovery tests. Review password policy, leaked-password protection, MFA policy, CAPTCHA, and rate limits.
4. Create `.env.staging.local` from `.env.example` (the file is gitignored). Use only that project's API keys and database URLs. Set:

   ```dotenv
   DEPLOYMENT_ENV=staging
   SUPABASE_PROJECT_REF=<dashboard project ref>
   CONFIRMED_STAGING_PROJECT_REF=<same ref independently copied from the approved ticket>
   ```

5. Use the staging transaction-pooler URL for `DATABASE_URL` and the staging direct/session URL for `DIRECT_URL`. Percent-encode special characters in the database password. Never paste secrets into tickets, documentation, command arguments, or chat.
6. Run `npm run staging:preflight`. Save its non-secret JSON result in the deployment evidence. It must show the approved ref and `mode: read-only`.
7. Upgrade/login to the Supabase CLI, then link interactively: `supabase login` and `supabase link --project-ref <STAGING_REF>`. Do not put the database password on the command line.
8. Run `supabase migration list`, a read-only catalog inventory, and `supabase db push --dry-run`. Confirm there are no unexpected existing application objects and review the exact pending file.
9. Obtain explicit approval that names the staging project, project ref, region, backup/PITR point, and migration filename. Approval for an unnamed database is insufficient.
10. Only after that approval, apply `supabase/migrations/202610220001_module_1.sql` using the linked staging migration workflow. Do not use `prisma db push`, `prisma migrate reset`, or a production connection.

## Approved deployment and verification sequence

After the staging gate is satisfied, execute these phases in order:

1. **Preflight:** repeat the project-ref guard; capture table, policy, function, trigger, grant, and bucket inventories; confirm the application is quiescent.
2. **Dry run:** review Supabase's pending migration plan and the migration SHA-256. Compare it with the approved artifact.
3. **Apply once:** apply the single reviewed SQL migration. Any SQL failure should roll back the transaction; stop and investigate rather than editing the live schema manually.
4. **Schema verification:** verify 17 application tables, four enums, all FKs/checks/indexes/defaults, 13 update/Auth/integrity triggers, RLS on every application table, all application policies, explicit grants, five booking-platform seed rows, the private bucket, MIME/10 MiB limits, and four Storage policies.
5. **Prisma compatibility:** run `prisma validate`, generate the client, print-only introspection, and a from-database/to-schema diff. Review expected Prisma-unrepresentable objects; apply no generated destructive SQL.
6. **Functional verification:** create uniquely prefixed test identities and records for two organisations through supported Auth/admin and application APIs. Exercise property, unit, amenity, listing/inventory, assignment, image ordering/primary selection, archive, pagination, and preference paths.
7. **Security verification:** test unauthenticated denials; every role's positive and negative cases; owner-role escalation denial; assigned/unassigned property access; cross-organisation reads/writes; malformed Storage paths; MIME/size/path restrictions; signed URL expiry; invitation and recovery delivery/redirects.
8. **Rollback verification:** in an explicit database transaction, create a uniquely tagged hierarchy, force an error, roll back, and prove every tagged row is absent. Do not confuse this with a migration rollback.
9. **Cleanup:** delete Storage test objects first, then application records in dependency order, and finally remove test users through the Auth Admin API. Preserve the designated staging owner and staging configuration. Query for the unique test prefix to prove cleanup.
10. **Baseline:** only after the deployed schema and approved SQL match, create `prisma/migrations/202610220001_module_1_baseline/migration.sql` as an exact reviewed copy of the canonical SQL, review its checksum, and run `npx prisma migrate resolve --applied 202610220001_module_1_baseline` against staging. Then verify `npx prisma migrate status`. Never resolve it on a database where the objects are absent.

## Live-test matrix

| Area | Status | Evidence required before passing |
| --- | --- | --- |
| Staging identity | **Blocked** | Dashboard/ticket identity and matching preflight refs |
| SQL deployment | **Not run** | Approved migration output and post-deploy catalog inventory |
| Tables/FKs/indexes/defaults | **Not run live** | Catalog comparison against reviewed SQL |
| RLS and cross-organisation denial | **Not run live** | Authenticated requests for both organisations and negative assertions |
| Prisma CRUD and rollback | **Not run live** | Tagged records, forced rollback, cleanup proof |
| Auth invite/recovery | **Not run live** | Staging SMTP delivery and redirect evidence |
| Storage upload/policies/signed URLs | **Not run live** | Valid and invalid upload cases plus expiry check |
| Prisma baseline | **Not created** | Exact deployed-schema match followed by reviewed resolve |
| Production deployment | **Not approved** | Separate production change approval and backup plan |

## Local verification results

The final reviewed migration SHA-256 is `A965773CE70EEB17449BA464CD295BCDE207D0EE45B37CC11136AC8F75AE07E8`. Static inventory found 27 explicit indexes, 37 RLS policies (including Storage), and 13 triggers. The destructive-operation scan found no prohibited statement. SQL execution validation remains pending because no local PostgreSQL/Docker runtime is installed and the remote target is not approved staging.

| Check | Result |
| --- | --- |
| Prisma schema validation | Pass |
| ESLint | Pass |
| TypeScript (`tsc --noEmit`) | Pass |
| Unit tests | Pass: 23/23 |
| Production build | Pass: Next.js 16.4.2 / Prisma 7.10.1 |
| Browser E2E | Pass: 21/21 across configured viewports |
| Staging target preflight | Expected fail-closed: `.env.staging.local` absent |
| Prisma migration status (read-only) | Connected; database is not managed by Prisma Migrate and no local executable migration exists |
| Migration SQL execution | Not run; staging approval gate is unsatisfied |

## Production-readiness checklist

- Complete every staging matrix row with captured evidence and zero unresolved high/critical findings.
- Pin/review dependency versions currently declared as `latest` before producing a release lockfile.
- Confirm production Auth URLs, SMTP, rate limits, CAPTCHA, password/MFA policy, backups/PITR, monitoring, log retention, and incident ownership.
- Re-run the environment fingerprint against production and obtain a separate approval naming its project ref. Never reuse the staging approval.
- Take a production backup, run a dry run, compare migration checksum, schedule the change window, and define stop/restore criteria.
- Apply the reviewed migration once, verify objects and smoke tests, then establish the production baseline only after an exact match.

## Required unblock

Provide the confirmed dedicated staging project ref (and region/project name) after completing the setup above. Then explicitly approve applying `202610220001_module_1.sql` to that named staging project. The currently configured ref `njrnolikxsicpktfskao` will not be used for writes unless it is independently proven to be that staging project and explicitly approved.
