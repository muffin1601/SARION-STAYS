import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import process from "node:process";
import { config as loadEnv } from "dotenv";
import pg from "pg";

const envPath = process.argv[2] ?? ".env.staging.local";

if (!existsSync(envPath)) {
  console.error(`Missing ${envPath}. Create it from .env.example and use staging-only credentials.`);
  process.exit(1);
}

loadEnv({ path: envPath, override: true, quiet: true });

const required = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "DATABASE_URL",
  "DIRECT_URL",
  "SUPABASE_PROJECT_REF",
  "CONFIRMED_STAGING_PROJECT_REF",
];
const missing = required.filter((key) => !process.env[key]);

if (process.env.DEPLOYMENT_ENV !== "staging" || missing.length > 0) {
  console.error("Staging preflight failed: environment marker or required values are missing.");
  if (missing.length > 0) console.error(`Missing keys: ${missing.join(", ")}`);
  process.exit(1);
}

const expectedRef = process.env.SUPABASE_PROJECT_REF;
if (expectedRef !== process.env.CONFIRMED_STAGING_PROJECT_REF) {
  console.error("Staging preflight failed: project ref was not independently confirmed.");
  process.exit(1);
}

function projectRefFromApiUrl(value) {
  const host = new URL(value).hostname.toLowerCase();
  const match = host.match(/^([a-z0-9]+)\.supabase\.co$/);
  return match?.[1] ?? null;
}

function projectRefFromDatabaseUrl(value) {
  const parsed = new URL(value);
  const directMatch = parsed.hostname.toLowerCase().match(/^db\.([a-z0-9]+)\.supabase\.co$/);
  if (directMatch) return directMatch[1];
  const userMatch = decodeURIComponent(parsed.username).match(/^postgres\.([a-z0-9]+)$/);
  return userMatch?.[1] ?? null;
}

const refs = {
  api: projectRefFromApiUrl(process.env.NEXT_PUBLIC_SUPABASE_URL),
  pooled: projectRefFromDatabaseUrl(process.env.DATABASE_URL),
  direct: projectRefFromDatabaseUrl(process.env.DIRECT_URL),
};

if (Object.values(refs).some((ref) => ref !== expectedRef)) {
  console.error("Staging preflight failed: API, pooled DB, direct DB, and confirmed project refs do not match.");
  process.exit(1);
}

const fingerprint = createHash("sha256").update(expectedRef).digest("hex").slice(0, 12);
const client = new pg.Client({ connectionString: process.env.DIRECT_URL, connectionTimeoutMillis: 10_000 });

try {
  await client.connect();
  await client.query("begin read only");
  const result = await client.query(`
    select
      current_database() as database_name,
      count(*) filter (where schemaname = 'public')::int as public_tables,
      count(*) filter (where schemaname = 'auth')::int as auth_tables,
      count(*) filter (where schemaname = 'storage')::int as storage_tables
    from pg_catalog.pg_tables
    where schemaname in ('public', 'auth', 'storage')
  `);
  await client.query("rollback");
  const row = result.rows[0];
  console.log(JSON.stringify({
    verifiedEnvironment: "staging",
    projectRef: expectedRef,
    projectFingerprint: fingerprint,
    databaseName: row.database_name,
    publicTables: row.public_tables,
    authTables: row.auth_tables,
    storageTables: row.storage_tables,
    mode: "read-only",
  }, null, 2));
} catch (error) {
  try { await client.query("rollback"); } catch {}
  console.error(`Staging preflight connection failed: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
