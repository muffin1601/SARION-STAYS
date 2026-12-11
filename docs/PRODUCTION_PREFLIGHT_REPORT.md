# Module 1 production preflight report

Audit date: 2026-10-23. Mode: read-only. No production mutation was performed.

## Target verification

The approved-for-review production project reference is `njrnolikxsicpktfskao` (fingerprint `453f42061e3f`). The configured public API URL, pooled Prisma URL, and direct Prisma URL all resolve to that same ref. The direct connection succeeded against PostgreSQL 17.11, database `postgres`, UTC timezone, and reported `pg_is_in_recovery() = false`.

Environment values were inspected only for presence, URL structure, endpoint/ref consistency, and connection role behaviour. No secret values are included in this report.

## Read-only database inventory

| Area | Verified state |
| --- | --- |
| `public` schema | 0 tables; no RLS tables, policies, functions, or non-internal triggers |
| Supabase Auth | 27 managed tables; 0 Auth users (0 confirmed, 0 deleted) |
| Supabase Storage | 8 managed tables; 0 buckets and 0 objects |
| Realtime / Vault | 3 / 1 managed tables, respectively |
| `supabase_migrations.schema_migrations` | Absent |
| `public._prisma_migrations` | Absent |
| Application grants to `anon` / `authenticated` | None in `public` because no application tables exist |
| Extensions | `pgcrypto` 1.3 and `uuid-ossp` 1.1 present |

There are no existing Module 1 application records or business tables to overwrite. This does **not** mean the project is otherwise empty: managed Auth, Storage, Realtime, Vault, roles, extensions, and platform configuration remain production infrastructure and must be preserved.

## Schema and migration review

Reviewed artifact: `supabase/migrations/202610220001_module_1.sql`.

- Expected application tables: 17.
- Expected enum types: 4.
- Static inventory: 27 explicit indexes, 37 RLS policies including four Storage-object policies, and 13 triggers.
- Migration SHA-256: `A965773CE70EEB17449BA464CD295BCDE207D0EE45B37CC11136AC8F75AE07E8`.
- Destructive-operation scan found no `DROP`, `TRUNCATE`, reset, direct Auth DML, `BYPASSRLS`, RLS disabling, or broad `GRANT ALL`.
- The migration creates an Auth trigger but does not alter `auth.users`; it creates one private Storage bucket but does not alter Storage table definitions.
- Security-definer functions use an empty search path and schema-qualified application objects. Public execution is revoked; only required authenticated function access is granted.
- Tenant integrity is enforced with composite keys/FKs, RLS policies, and write-time triggers for manager membership, amenities, inventory, and preferences.
- `anon` has no application-table grants. Authenticated roles receive explicit minimum table/function privileges. Properties, units, and channel listings are archive-only for authenticated clients; hard delete is not granted.

`prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` was executed read-only. It reports all four enums and 17 Prisma models as absent, which matches the empty `public` schema. `prisma db pull --print` returned expected `P4001` because the database has no application tables. No introspection output was written to the curated schema.

Prisma now maps the representable ordinary indexes added during migration review. Partial/expression indexes, check constraints, cross-schema Auth FK, RLS, grants, Storage policies, functions, triggers, bucket configuration, and seed data remain canonical SQL responsibilities.

## Backup and recovery finding

Backup/PITR status, retention, restore region, and restore ownership cannot be read from PostgreSQL catalog views or an unauthenticated Supabase CLI. `supabase projects list` correctly refused without a Supabase access token. These must be verified in the Supabase Dashboard by a project owner before approval.

Required evidence: an available backup/PITR restore point (or documented plan limitation), the project owner responsible for restore, and a recorded pre-deployment timestamp. Do not assume plan-level backup behaviour.

## Current verification status

| Check | Result |
| --- | --- |
| Production target endpoint match | Pass |
| Read-only database/Auth/Storage inventory | Pass |
| Production business-data collision check | Pass: no application objects or records |
| Migration destructive-SQL review | Pass |
| Prisma schema validation and generation | Pass: Prisma 7.10.1 |
| ESLint / TypeScript | Pass |
| Unit tests | Pass: 24/24 |
| Production build | Pass: Next.js 16.4.2 |
| Browser E2E | Pass: 21/21 across configured viewports |
| Production migration status | Pass: no Prisma baseline/history exists |
| Backup/PITR dashboard evidence | Blocked: project-owner confirmation required |
| Production SQL deployment | Not run; explicit approval required |
| Live CRUD, RLS, transaction, Auth-email, and Storage tests | Not run; creating production test data needs separate approval |

## Deployment decision

The migration is ready for a controlled production deployment plan, but it is **not approved or applied**. Approval must name project `njrnolikxsicpktfskao`, the exact migration file, and confirm backup/PITR evidence.

See `docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md` for the exact execution, validation, and forward-recovery procedure.

## 2026-10-24 deployment update

The reviewed Module 1 and Module 2 migrations were applied to production project `njrnolikxsicpktfskao` after approval and backup/PITR confirmation. Post-deployment catalog checks confirmed all 20 expected application tables, enabled RLS, the private `property-images` bucket, 37 policies including Storage policies, and the expected trigger inventory.

The same catalog check found Supabase default `authenticated` table privileges remained broader than the migration's intended explicit grants. RLS still constrained row access, but least-privilege was not complete. After separate approval, `supabase/migrations/202610240001_harden_application_grants.sql` was applied once on 2026-10-24 with verified SHA-256 `FB328A9536AD60C375C116083F8BF3BE65EEF326C12D708BC16057F90A30D3FF`.

Post-apply verification confirmed: 20 application tables, RLS enabled on all 20, no `anon` table grants, and authenticated grants limited to the intended operations. In particular, properties, units, channel listings, calendar events, availability blocks, and iCal feeds have no direct `DELETE` grant; audit logs remain `SELECT`-only for authenticated clients.
