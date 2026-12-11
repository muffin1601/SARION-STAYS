import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import process from "node:process";
import { config as loadEnv } from "dotenv";
import pg from "pg";

loadEnv({ path: ".env.local", quiet: true });

const approvedRef = "njrnolikxsicpktfskao";
const expected = new Map([
  ["supabase/migrations/202610220001_module_1.sql", "A965773CE70EEB17449BA464CD295BCDE207D0EE45B37CC11136AC8F75AE07E8"],
  ["supabase/migrations/202610230001_module_2_calendar.sql", "6686CD0BD2357F7DA14AE21C8D45AEB44C5B05EE3EF44B7899F7D55CA7ABB9E8"],
]);
const securityHardening = ["supabase/migrations/202610240001_harden_application_grants.sql", "FB328A9536AD60C375C116083F8BF3BE65EEF326C12D708BC16057F90A30D3FF"];

const securityOnly = process.argv[2] === "--apply-approved-security-hardening";
if (process.argv[2] !== "--apply-approved-production" && !securityOnly) {
  console.error("Refusing to write. Pass --apply-approved-production after explicit approval.");
  process.exit(1);
}

function databaseProjectRef(value) {
  const parsed = new URL(value);
  return parsed.hostname.match(/^db\.([a-z0-9]+)\.supabase\.co$/i)?.[1]
    ?? decodeURIComponent(parsed.username).match(/^postgres\.([a-z0-9]+)$/i)?.[1]
    ?? null;
}

if (!process.env.DIRECT_URL || databaseProjectRef(process.env.DIRECT_URL) !== approvedRef) {
  console.error("Refusing to write: direct database URL does not match the approved production project.");
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.DIRECT_URL, connectionTimeoutMillis: 10_000 });
try {
  await client.connect();
  const [{ rows: tables }] = await Promise.all([client.query("select count(*)::int as count from pg_catalog.pg_tables where schemaname='public'")]);
  if (!securityOnly && tables[0].count !== 0) throw new Error("Refusing to apply first-deployment migrations: public schema is no longer empty.");
  if (securityOnly && tables[0].count !== 20) throw new Error("Refusing to apply security hardening: expected 20 deployed application tables.");
  for (const [file, checksum] of (securityOnly ? [securityHardening] : expected)) {
    const sql = await readFile(file, "utf8");
    if (createHash("sha256").update(sql).digest("hex").toUpperCase() !== checksum) throw new Error(`Refusing to apply ${file}: checksum mismatch.`);
    await client.query(sql);
    console.log(`Applied ${file}`);
  }
} catch (error) {
  console.error(`Migration apply failed: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
