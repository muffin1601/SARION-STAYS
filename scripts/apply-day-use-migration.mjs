import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import process from "node:process";
import { config as loadEnv } from "dotenv";
import pg from "pg";

// Applies the reviewed day-use migration to the approved production project.
//   node scripts/apply-day-use-migration.mjs           -> read-only preflight
//   node scripts/apply-day-use-migration.mjs --apply   -> preflight, apply once in a transaction, verify
loadEnv({ path: ".env.local", quiet: true });

const approvedRef = "njrnolikxsicpktfskao";
const file = "supabase/migrations/202612120001_day_use_stays.sql";
const checksum = process.env.DAY_USE_MIGRATION_SHA256;
const apply = process.argv[2] === "--apply";

function databaseProjectRef(value) {
  const parsed = new URL(value);
  return parsed.hostname.match(/^db\.([a-z0-9]+)\.supabase\.co$/i)?.[1]
    ?? decodeURIComponent(parsed.username).match(/^postgres\.([a-z0-9]+)$/i)?.[1]
    ?? null;
}

if (!process.env.DIRECT_URL || databaseProjectRef(process.env.DIRECT_URL) !== approvedRef) {
  console.error("Refusing: DIRECT_URL does not target the approved project.");
  process.exit(1);
}

const sql = await readFile(file, "utf8");
const actual = createHash("sha256").update(sql).digest("hex").toUpperCase();
console.log(`${file} sha256 ${actual}`);
if (apply && actual !== checksum?.toUpperCase()) {
  console.error("Refusing to apply: set DAY_USE_MIGRATION_SHA256 to the reviewed checksum printed above.");
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.DIRECT_URL, connectionTimeoutMillis: 10_000 });
const columns = async () => (await client.query("select column_name from information_schema.columns where table_schema='public' and table_name='reservations' and column_name in ('stay_type','arrival_time','departure_time') order by 1")).rows.map((row) => row.column_name);
try {
  await client.connect();
  const before = await columns();
  console.log(`Day-use columns present: ${before.join(", ") || "none"}`);
  if (before.length === 3) { console.log("Already applied. Nothing to do."); process.exit(0); }
  if (before.length) throw new Error("Partially applied state found; inspect manually.");
  if (!apply) { console.log("Preflight only. Re-run with --apply to apply."); process.exit(0); }
  await client.query("begin");
  await client.query(sql);
  await client.query("commit");
  const after = await columns();
  const constraint = (await client.query("select pg_get_constraintdef(oid) def from pg_constraint where conname='reservation_dates'")).rows[0]?.def;
  if (after.length !== 3 || !/day_use/.test(constraint ?? "")) throw new Error("Verification failed after apply.");
  console.log(`Applied ${file}. reservation_dates: ${constraint}`);
} catch (error) {
  await client.query("rollback").catch(() => undefined);
  console.error(`Migration failed: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
