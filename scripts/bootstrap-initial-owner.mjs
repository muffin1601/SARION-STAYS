import process from "node:process";
import { config as loadEnv } from "dotenv";
import pg from "pg";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ quiet: true });

const [expectedRef, command] = process.argv.slice(2);
if (!/^[a-z0-9]{20}$/.test(expectedRef ?? "") || command !== "--bootstrap-approved-owner") {
  console.error("Usage: node scripts/bootstrap-initial-owner.mjs <approved-project-ref> --bootstrap-approved-owner");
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
  await client.query("begin");
  const users = (await client.query(`
    select id, email, nullif(trim(raw_user_meta_data->>'full_name'), '') as full_name
    from auth.users where email_confirmed_at is not null and deleted_at is null order by created_at
  `)).rows;
  if (users.length !== 1) throw new Error("Refusal: expected exactly one confirmed, non-deleted Auth user.");
  const [user] = users;
  const state = (await client.query(`
    select
      (select count(*) from public.organisations)::int as organisations,
      (select count(*) from public.organisation_settings)::int as settings,
      (select count(*) from public.memberships)::int as memberships,
      ((select count(*) from public.properties) + (select count(*) from public.units) +
       (select count(*) from public.channel_listings) + (select count(*) from public.calendar_events) +
       (select count(*) from public.availability_blocks) + (select count(*) from public.ical_feeds))::int as business_records
  `)).rows[0];
  const existing = (await client.query(`
    select m.role::text as role, m.status::text as status, o.name, o.slug
    from public.memberships m join public.organisations o on o.id=m.organisation_id
    where m.user_id=$1
  `, [user.id])).rows;
  if (existing.length === 1 && existing[0].role === "owner" && existing[0].status === "active" && existing[0].slug === "sarion-stays") {
    await client.query("commit");
    console.log(JSON.stringify({ result: "already-bootstrapped", target: expectedRef }, null, 2));
    process.exit(0);
  }
  if (state.organisations !== 0 || state.settings !== 0 || state.memberships !== 0 || state.business_records !== 0 || existing.length !== 0) {
    throw new Error("Refusal: application data already exists and does not match the approved initial-owner state.");
  }
  await client.query(`
    insert into public.profiles(id, email, full_name)
    values ($1, $2, $3)
    on conflict (id) do nothing
  `, [user.id, user.email, user.full_name]);
  const organisation = (await client.query(`
    insert into public.organisations(name, slug) values ('Sarion Stays', 'sarion-stays') returning id
  `)).rows[0];
  await client.query("insert into public.organisation_settings(organisation_id) values ($1)", [organisation.id]);
  await client.query(`
    insert into public.memberships(organisation_id, user_id, role, status)
    values ($1, $2, 'owner', 'active')
  `, [organisation.id, user.id]);
  await client.query(`
    insert into public.audit_logs(organisation_id, actor_id, action, entity_type, entity_id, metadata)
    values ($1, $2, 'organisation.bootstrap_owner', 'organisation', $1, '{"bootstrap":"initial_owner"}'::jsonb)
  `, [organisation.id, user.id]);
  await client.query("commit");
  console.log(JSON.stringify({ result: "bootstrapped", target: expectedRef }, null, 2));
} catch (error) {
  try { await client.query("rollback"); } catch {}
  console.error(`Initial owner bootstrap failed: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
