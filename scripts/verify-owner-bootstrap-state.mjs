import process from "node:process";
import { config as loadEnv } from "dotenv";
import pg from "pg";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ quiet: true });

const expectedRef = process.argv[2];
if (!/^[a-z0-9]{20}$/.test(expectedRef ?? "")) {
  console.error("Usage: node scripts/verify-owner-bootstrap-state.mjs <approved-project-ref>");
  process.exit(1);
}

function refFromUrl(value) {
  try {
    const url = new URL(value);
    return url.hostname.match(/^db\.([a-z0-9]+)\.supabase\.co$/)?.[1]
      ?? decodeURIComponent(url.username).match(/^postgres\.([a-z0-9]+)$/)?.[1]
      ?? null;
  } catch { return null; }
}

if (!process.env.DIRECT_URL || refFromUrl(process.env.DIRECT_URL) !== expectedRef) {
  console.error("Refusal: DIRECT_URL does not match the approved project ref.");
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.DIRECT_URL, connectionTimeoutMillis: 10_000 });
try {
  await client.connect();
  await client.query("begin read only");
  const [{ count: confirmedUsers }] = (await client.query(`
    select count(*)::int as count from auth.users
    where email_confirmed_at is not null and deleted_at is null
  `)).rows;
  const [{ count: profiles }] = (await client.query("select count(*)::int as count from public.profiles")).rows;
  const [{ count: organisations }] = (await client.query("select count(*)::int as count from public.organisations")).rows;
  const [{ count: settings }] = (await client.query("select count(*)::int as count from public.organisation_settings")).rows;
  const [{ count: memberships }] = (await client.query("select count(*)::int as count from public.memberships")).rows;
  const [{ count: activeOwners }] = (await client.query(`
    select count(*)::int as count from public.memberships
    where role = 'owner' and status = 'active'
  `)).rows;
  const [{ count: businessRecords }] = (await client.query(`
    select (
      (select count(*) from public.properties) + (select count(*) from public.units) +
      (select count(*) from public.channel_listings) + (select count(*) from public.calendar_events) +
      (select count(*) from public.availability_blocks) + (select count(*) from public.ical_feeds)
    )::int as count
  `)).rows;
  await client.query("rollback");
  console.log(JSON.stringify({
    mode: "read-only",
    target: expectedRef,
    confirmedAuthUsers: confirmedUsers,
    applicationState: { profiles, organisations, organisationSettings: settings, memberships, activeOwners, businessRecords },
    bootstrapEligible: confirmedUsers === 1 && organisations === 0 && settings === 0 && memberships === 0 && businessRecords === 0,
  }, null, 2));
} catch (error) {
  try { await client.query("rollback"); } catch {}
  console.error(`Owner bootstrap inspection failed: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
