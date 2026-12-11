import { createHash } from "node:crypto";
import process from "node:process";
import { config as loadEnv } from "dotenv";
import pg from "pg";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ quiet: true });

const expectedRef = process.argv[2];
if (!expectedRef || !/^[a-z0-9]{20}$/.test(expectedRef)) {
  console.error("Usage: node scripts/production-preflight.mjs <approved-project-ref>");
  process.exit(1);
}

const required = ["NEXT_PUBLIC_SUPABASE_URL", "DATABASE_URL", "DIRECT_URL"];
const missing = required.filter((key) => !process.env[key]);
if (missing.length > 0) {
  console.error(`Production preflight failed. Missing keys: ${missing.join(", ")}`);
  process.exit(1);
}

function projectRefFromApiUrl(value) {
  try {
    return new URL(value).hostname.toLowerCase().match(/^([a-z0-9]+)\.supabase\.co$/)?.[1] ?? null;
  } catch { return null; }
}

function projectRefFromDatabaseUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.hostname.toLowerCase().match(/^db\.([a-z0-9]+)\.supabase\.co$/)?.[1]
      ?? decodeURIComponent(parsed.username).match(/^postgres\.([a-z0-9]+)$/)?.[1]
      ?? null;
  } catch { return null; }
}

const endpointRefs = {
  api: projectRefFromApiUrl(process.env.NEXT_PUBLIC_SUPABASE_URL),
  pooled: projectRefFromDatabaseUrl(process.env.DATABASE_URL),
  direct: projectRefFromDatabaseUrl(process.env.DIRECT_URL),
};
if (Object.values(endpointRefs).some((ref) => ref !== expectedRef)) {
  console.error("Production preflight failed: API, pooled DB, direct DB, and approved project refs do not match.");
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.DIRECT_URL, connectionTimeoutMillis: 10_000 });
const query = (text, values = []) => client.query(text, values).then(({ rows }) => rows);

try {
  await client.connect();
  await client.query("begin read only");

  const [database] = await query(`
    select current_database() as name,
           current_setting('server_version') as server_version,
           current_setting('TimeZone') as timezone,
           pg_is_in_recovery() as is_replica
  `);
  const schemas = await query(`
    select schemaname as schema, count(*)::int as tables
    from pg_catalog.pg_tables
    where schemaname in ('public','auth','storage','realtime','vault','supabase_migrations')
    group by schemaname order by schemaname
  `);
  const publicTables = await query(`select tablename as name from pg_catalog.pg_tables where schemaname='public' order by tablename`);
  const publicRls = await query(`
    select c.relname as table_name, c.relrowsecurity as rls_enabled
    from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind in ('r','p') order by c.relname
  `);
  const policies = await query(`
    select schemaname as schema, tablename as table_name, policyname as policy_name, cmd
    from pg_catalog.pg_policies
    where schemaname='public' or (schemaname='storage' and tablename='objects')
    order by schemaname, tablename, policyname
  `);
  const triggers = await query(`
    select n.nspname as schema, c.relname as table_name, t.tgname as trigger_name
    from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid=t.tgrelid
    join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where not t.tgisinternal and (n.nspname='public' or (n.nspname='auth' and c.relname='users'))
    order by n.nspname,c.relname,t.tgname
  `);
  const extensions = await query(`select extname as name, extversion as version from pg_catalog.pg_extension where extname in ('pgcrypto','uuid-ossp') order by extname`);
  const [authSummary] = await query(`
    select count(*)::int as users,
           count(*) filter (where email_confirmed_at is not null)::int as email_confirmed,
           count(*) filter (where deleted_at is not null)::int as deleted
    from auth.users
  `);
  const buckets = await query(`
    select id, name, public, file_size_limit,
           coalesce(array_length(allowed_mime_types,1),0)::int as allowed_mime_type_count
    from storage.buckets order by id
  `);
  const storageObjects = await query(`select bucket_id, count(*)::int as objects from storage.objects group by bucket_id order by bucket_id`);
  const migrationRelations = await query(`
    select to_regclass('supabase_migrations.schema_migrations')::text as supabase,
           to_regclass('public._prisma_migrations')::text as prisma
  `);
  let supabaseMigrationCount = null;
  let prismaMigrationCount = null;
  if (migrationRelations[0].supabase) {
    const rows = await query(`select count(*)::int as count from supabase_migrations.schema_migrations`);
    supabaseMigrationCount = rows[0].count;
  }
  if (migrationRelations[0].prisma) {
    const rows = await query(`select count(*)::int as count from public._prisma_migrations`);
    prismaMigrationCount = rows[0].count;
  }
  const grants = await query(`
    select grantee, privilege_type, count(*)::int as grants
    from information_schema.role_table_grants
    where table_schema='public' and grantee in ('anon','authenticated')
    group by grantee,privilege_type order by grantee,privilege_type
  `);

  await client.query("rollback");
  console.log(JSON.stringify({
    mode: "read-only",
    target: {
      projectRef: expectedRef,
      fingerprint: createHash("sha256").update(expectedRef).digest("hex").slice(0, 12),
      endpointsMatch: true,
    },
    database,
    schemas,
    publicTables,
    publicRls,
    policies,
    triggers,
    extensions,
    authSummary,
    buckets,
    storageObjects,
    migrationHistory: {
      supabaseRelationExists: Boolean(migrationRelations[0].supabase),
      supabaseMigrationCount,
      prismaRelationExists: Boolean(migrationRelations[0].prisma),
      prismaMigrationCount,
    },
    applicationRoleGrants: grants,
  }, null, 2));
} catch (error) {
  try { await client.query("rollback"); } catch {}
  console.error(`Production preflight failed: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
