import { randomInt } from "node:crypto";
import { readFile } from "node:fs/promises";
import process from "node:process";
import { config as loadEnv } from "dotenv";
import pg from "pg";

// One-off import of the hand-kept guest register (normalised to JSON beforehand; ID numbers already masked).
//   node scripts/import-guest-register.mjs <register.json>          -> dry run: inserts everything, then rolls back
//   node scripts/import-guest-register.mjs <register.json> --apply  -> same, but commits
// Everything happens in one transaction, so either the whole register is imported or nothing is.
loadEnv({ path: ".env.local", quiet: true });

const approvedRef = "njrnolikxsicpktfskao";
const [path, flag] = process.argv.slice(2);
const apply = flag === "--apply";
const marker = "Imported from guest register";
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const reference = () => `SS-${Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join("")}`;
const ist = (date, time = "00:00") => `${date}T${time}:00+05:30`;

function databaseProjectRef(value) {
  const parsed = new URL(value);
  return parsed.hostname.match(/^db\.([a-z0-9]+)\.supabase\.co$/i)?.[1]
    ?? decodeURIComponent(parsed.username).match(/^postgres\.([a-z0-9]+)$/i)?.[1]
    ?? null;
}

if (!path) { console.error("Usage: node scripts/import-guest-register.mjs <register.json> [--apply]"); process.exit(1); }
if (!process.env.DIRECT_URL || databaseProjectRef(process.env.DIRECT_URL) !== approvedRef) {
  console.error("Refusing: DIRECT_URL does not target the approved project.");
  process.exit(1);
}

const register = JSON.parse(await readFile(path, "utf8"));
for (const guest of register.guests) {
  if (guest.idNumber && !/^X/.test(guest.idNumber)) throw new Error(`Refusing: unmasked ID number for register row ${guest.row}.`);
}

const client = new pg.Client({ connectionString: process.env.DIRECT_URL, connectionTimeoutMillis: 10_000 });
const one = async (sql, params) => (await client.query(sql, params)).rows[0];
try {
  await client.connect();
  await client.query("begin");
  const cols = await one("select count(*)::int n from information_schema.columns where table_schema='public' and table_name='reservations' and column_name in ('stay_type','arrival_time','departure_time')");
  if (cols.n !== 3) {
    if (apply) throw new Error("Apply the day-use migration first (scripts/apply-day-use-migration.mjs).");
    // Dry run before the migration: apply it inside this same transaction, which is rolled back below.
    await client.query(await readFile("supabase/migrations/202612120001_day_use_stays.sql", "utf8"));
    console.log("Day-use migration not applied yet: applied temporarily for this dry run.");
  }
  const done = await one("select count(*)::int n from public.reservations where internal_notes like $1", [`${marker}%`]);
  if (done.n) throw new Error(`The register was already imported (${done.n} stays found). Nothing done.`);

  const orgs = (await client.query("select id from public.organisations")).rows;
  if (orgs.length !== 1) throw new Error(`Expected one organisation, found ${orgs.length}.`);
  const organisationId = orgs[0].id;
  const units = (await client.query("select u.id unit_id, u.property_id, p.currency from public.units u join public.properties p on p.id=u.property_id where u.organisation_id=$1 and u.status <> 'archived'", [organisationId])).rows;
  if (units.length !== 1) throw new Error(`Expected one active unit, found ${units.length}.`);
  const { unit_id: unitId, property_id: propertyId, currency } = units[0];
  const owner = await one("select user_id from public.memberships where organisation_id=$1 and role='owner' and status='active' order by created_at limit 1", [organisationId]);
  if (!owner) throw new Error("No active owner found.");
  const actor = owner.user_id;

  const guestIds = new Map();
  for (const guest of register.guests) {
    const row = await one(
      `insert into public.guests (organisation_id, full_name, phone, country, address, id_type, id_number, notes, created_by, created_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,coalesce($10::timestamptz, now())) returning id`,
      [organisationId, guest.fullName, guest.phone, guest.country, guest.address, guest.idType, guest.idNumber, guest.notes, actor, guest.createdOn ? ist(guest.createdOn) : null],
    );
    guestIds.set(guest.key, row.id);
  }

  const totals = { stays: 0, dayUse: 0, payments: 0, amount: 0, events: 0, tasks: 0 };
  for (const stay of register.stays) {
    const ref = reference();
    const status = stay.status.toUpperCase();
    let eventId = null;
    if (stay.stayType === "overnight") {
      eventId = (await one(
        `insert into public.calendar_events (organisation_id, property_id, unit_id, source, status, summary, starts_on, ends_on)
         values ($1,$2,$3,'internal','confirmed',$4,$5,$6) returning id`,
        [organisationId, propertyId, unitId, `Reservation ${ref}`, stay.checkIn, stay.checkOut],
      )).id;
      totals.events += 1;
    }
    const checkedInAt = ["CHECKED_IN", "CHECKED_OUT"].includes(status) ? ist(stay.checkIn, stay.arrivalTime ?? "14:00") : null;
    const checkedOutAt = status === "CHECKED_OUT" ? ist(stay.checkOut, stay.departureTime ?? "11:00") : null;
    const created = stay.createdOn && stay.createdOn <= stay.checkIn ? ist(stay.createdOn) : ist(stay.checkIn);
    const reservation = await one(
      `insert into public.reservations (organisation_id, property_id, unit_id, guest_id, calendar_event_id, reference, status, source, check_in, check_out,
         stay_type, arrival_time, departure_time, adults, children, currency, total_amount, internal_notes, checked_in_at, checked_out_at, created_by, updated_by, created_at)
       values ($1,$2,$3,$4,$5,$6,lower($7)::public.reservation_status,$8,$9,$10,$11,$12,$13,$14,0,$15,$16,$17,$18,$19,$20,$20,$21) returning id`,
      [organisationId, propertyId, unitId, guestIds.get(stay.guestKey), eventId, ref, status, stay.source, stay.checkIn, stay.checkOut,
        stay.stayType, stay.arrivalTime, stay.departureTime, stay.adults, currency, stay.total, stay.internalNotes, checkedInAt, checkedOutAt, actor, created],
    );
    for (const payment of stay.payments) {
      await client.query(
        `insert into public.payments (organisation_id, property_id, reservation_id, kind, status, method, amount, currency, paid_on, notes, recorded_by)
         values ($1,$2,$3,'payment','recorded',$4,$5,$6,$7,$8,$9)`,
        [organisationId, propertyId, reservation.id, payment.method, payment.amount, currency, payment.paidOn, payment.notes || null, actor],
      );
      totals.payments += 1;
      totals.amount += payment.amount;
    }
    // Stays still to come get the cleaning task the app would have created; past stays need none.
    if (status !== "CHECKED_OUT") {
      await client.query(
        `insert into public.housekeeping_tasks (organisation_id, property_id, unit_id, reservation_id, auto_key, task_type, title, scheduled_on, created_by)
         values ($1,$2,$3,$4,'turnover','turnover',$5,$6,$7)`,
        [organisationId, propertyId, unitId, reservation.id, `Turnover after ${ref}`, stay.checkOut, actor],
      );
      totals.tasks += 1;
    }
    totals.stays += 1;
    if (stay.stayType === "day_use") totals.dayUse += 1;
  }

  await client.query(
    "insert into public.audit_logs (organisation_id, actor_id, action, entity_type, metadata) values ($1,$2,'guest_register.imported','organisation',$3)",
    [organisationId, actor, JSON.stringify({ guests: register.guests.length, ...totals })],
  );
  console.log(`Guests ${register.guests.length} · stays ${totals.stays} (${totals.dayUse} day-use) · calendar events ${totals.events} · payments ${totals.payments} = ₹${totals.amount.toLocaleString("en-IN")} · cleaning tasks ${totals.tasks}`);
  await client.query(apply ? "commit" : "rollback");
  console.log(apply ? "Committed." : "Dry run: everything above was checked by the database and rolled back. Re-run with --apply to save.");
} catch (error) {
  await client.query("rollback").catch(() => undefined);
  console.error(`Import failed, nothing was saved: ${error instanceof Error ? error.message : "unknown error"}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
