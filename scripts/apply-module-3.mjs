import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import process from "node:process";
import { config as loadEnv } from "dotenv";
import pg from "pg";

// Applies the reviewed Module 3 migration to the approved production project.
//   node scripts/apply-module-3.mjs              -> read-only preflight
//   node scripts/apply-module-3.mjs --apply      -> preflight, apply once, verify
loadEnv({ path: ".env.local", quiet: true });

const approvedRef = "njrnolikxsicpktfskao";
const file = "supabase/migrations/202612110001_module_3_operations.sql";
const checksum = "94AB4EED905FDD935A1267C96F2288BFA5E7A934A19FDAD1BBB429C927D031E3";
const newTables = ["guests", "reservations", "enquiries", "payments", "reminders", "housekeeping_tasks"];
const requiredFunctions = ["set_updated_at", "can_access_property", "member_role", "is_org_member"];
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
if (actual !== checksum) {
  console.error(`Refusing: ${file} checksum ${actual} does not match the reviewed version.`);
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.DIRECT_URL, connectionTimeoutMillis: 10_000 });
const inventory = async () => {
  const tables = (await client.query("select tablename from pg_catalog.pg_tables where schemaname='public' order by 1")).rows.map((row) => row.tablename);
  const functions = (await client.query("select proname from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='public'")).rows.map((row) => row.proname);
  return { tables, functions };
};

try {
  await client.connect();
  const before = await inventory();
  const present = newTables.filter((table) => before.tables.includes(table));
  const missingFunctions = requiredFunctions.filter((name) => !before.functions.includes(name));
  const preflight = { project: approvedRef, publicTables: before.tables.length, module3TablesPresent: present, missingFunctions, checksum: "ok" };
  console.log(JSON.stringify({ preflight }, null, 2));
  if (before.tables.length !== 20) throw new Error(`Expected the 20 Module 1–2 tables, found ${before.tables.length}.`);
  if (present.length) throw new Error(`Module 3 tables already exist: ${present.join(", ")}.`);
  if (missingFunctions.length) throw new Error(`Required helper functions missing: ${missingFunctions.join(", ")}.`);
  if (!apply) {
    console.log("Preflight passed. Read-only: nothing was written.");
  } else {
    // The migration file wraps itself in begin/commit; any error rolls the whole file back.
    await client.query(sql);
    const after = await inventory();
    const rls = (await client.query("select relname from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relrowsecurity and relname = any($1)", [newTables])).rows.map((row) => row.relname);
    const policies = (await client.query("select count(*)::int as count from pg_catalog.pg_policies where schemaname='public' and tablename = any($1)", [newTables])).rows[0].count;
    const anonGrants = (await client.query("select count(*)::int as count from information_schema.role_table_grants where grantee='anon' and table_schema='public' and table_name = any($1)", [newTables])).rows[0].count;
    const exclusion = (await client.query("select count(*)::int as count from pg_catalog.pg_constraint where conname='reservations_unit_no_overlap' and contype='x'")).rows[0].count;
    const verification = { publicTables: after.tables.length, created: newTables.filter((table) => after.tables.includes(table)), rlsEnabled: rls.length, policies, anonGrants, doubleBookingConstraint: exclusion === 1 };
    console.log(JSON.stringify({ applied: file, verification }, null, 2));
    if (verification.created.length !== newTables.length || rls.length !== newTables.length || anonGrants !== 0 || exclusion !== 1) throw new Error("Post-apply verification failed; investigate before using the application.");
    console.log("Module 3 applied and verified.");
  }
} catch (error) {
  console.error(`Stopped: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
