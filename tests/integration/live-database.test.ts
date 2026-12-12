// @vitest-environment node
/**
 * Checks against the configured database. Skipped unless LIVE_DB_TESTS=1.
 * Everything runs inside transactions that are always rolled back: nothing is ever saved.
 *   LIVE_DB_TESTS=1 npx vitest run tests/integration
 */
import { config as loadEnv } from "dotenv";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { phoneKey } from "@/lib/operations/csv";
import { staysClash } from "@/lib/operations/stays";

loadEnv({ path: ".env.local", quiet: true });
const enabled = process.env.LIVE_DB_TESTS === "1" && Boolean(process.env.DIRECT_URL);
const iso = (value: Date) => value.toISOString().slice(0, 10);
const hhmm = (value: string | null) => (value ? value.slice(0, 5) : null);

describe.skipIf(!enabled)("live database (read-only and rolled back)", () => {
  const client = new pg.Client({ connectionString: process.env.DIRECT_URL, connectionTimeoutMillis: 10_000 });
  beforeAll(async () => { await client.connect(); });
  afterAll(async () => { await client.end(); });

  const readOnly = async <T,>(fn: () => Promise<T>) => {
    await client.query("begin read only");
    try { return await fn(); } finally { await client.query("rollback"); }
  };

  it("stores no full identity numbers", async () => {
    const rows = await readOnly(async () => (await client.query("select count(*)::int n from guests where id_number is not null and id_number !~ '^X'")).rows);
    expect(rows[0].n).toBe(0);
  });

  it("has no booking paid more than its total", async () => {
    const rows = await readOnly(async () => (await client.query(`
      select r.reference, r.total_amount::numeric total, coalesce(sum(case when p.kind='payment' then p.amount else -p.amount end) filter (where p.status='recorded'),0) paid
      from reservations r left join payments p on p.reservation_id=r.id group by r.id having coalesce(sum(case when p.kind='payment' then p.amount else -p.amount end) filter (where p.status='recorded'),0) > r.total_amount`)).rows);
    expect(rows).toEqual([]);
  });

  it("has no two guests sharing a phone number", async () => {
    const rows = await readOnly(async () => (await client.query("select id, phone from guests where phone is not null")).rows as { id: string; phone: string }[]);
    const seen = new Map<string, number>();
    for (const row of rows) { const key = phoneKey(row.phone); if (key) seen.set(key, (seen.get(key) ?? 0) + 1); }
    expect([...seen.values()].filter((count) => count > 1)).toEqual([]);
  });

  it("has no clashing stays under the booking rules (history stays valid)", async () => {
    const [stays, property] = await readOnly(async () => [
      (await client.query("select reference, unit_id, stay_type, check_in, check_out, arrival_time::text, departure_time::text from reservations where status in ('tentative','confirmed','checked_in','checked_out') order by check_in")).rows,
      (await client.query("select default_check_in::text cin, default_check_out::text cout from properties limit 1")).rows[0],
    ] as const);
    const times = { checkInTime: hhmm(property.cin) ?? "14:00", checkOutTime: hhmm(property.cout) ?? "11:00" };
    const shaped = stays.map((row) => ({ reference: row.reference, unit: row.unit_id, stayType: row.stay_type, checkIn: iso(row.check_in), checkOut: iso(row.check_out), arrivalTime: hhmm(row.arrival_time), departureTime: hhmm(row.departure_time) }));
    const clashes: string[] = [];
    shaped.forEach((left, index) => shaped.slice(index + 1).forEach((right) => { if (left.unit === right.unit && staysClash(left, right, times)) clashes.push(`${left.reference} × ${right.reference}`); }));
    expect(clashes).toEqual([]);
  });

  describe("database rules (rolled back)", () => {
    let ids: { organisation: string; property: string; unit: string; guest: string };
    beforeAll(async () => {
      const row = (await client.query("select u.organisation_id, u.property_id, u.id unit_id, (select id from guests where organisation_id=u.organisation_id limit 1) guest_id from units u where u.status <> 'archived' limit 1")).rows[0];
      ids = { organisation: row.organisation_id, property: row.property_id, unit: row.unit_id, guest: row.guest_id };
    });
    const insert = (ref: string, stayType: string, checkIn: string, checkOut: string) => client.query(
      "insert into reservations (organisation_id, property_id, unit_id, guest_id, reference, status, stay_type, check_in, check_out, total_amount) values ($1,$2,$3,$4,$5,'confirmed',$6,$7,$8,0)",
      [ids.organisation, ids.property, ids.unit, ids.guest, ref, stayType, checkIn, checkOut]);
    const attempt = async (fn: () => Promise<unknown>) => {
      await client.query("savepoint attempt");
      try { await fn(); await client.query("release savepoint attempt"); return "ok"; } catch (error) { await client.query("rollback to savepoint attempt"); return (error as { code?: string }).code ?? "error"; }
    };

    it("rejects overlapping overnight bookings but allows a same-day day-use visit", async () => {
      await client.query("begin");
      try {
        expect(await attempt(() => insert("TT-OVER1", "overnight", "2030-01-10", "2030-01-13"))).toBe("ok");
        expect(await attempt(() => insert("TT-OVER2", "overnight", "2030-01-12", "2030-01-14"))).toBe("23P01");
        expect(await attempt(() => insert("TT-NEXT", "overnight", "2030-01-13", "2030-01-15"))).toBe("ok");
        expect(await attempt(() => insert("TT-DAY", "day_use", "2030-01-13", "2030-01-13"))).toBe("ok");
        expect(await attempt(() => insert("TT-BADDAY", "day_use", "2030-01-16", "2030-01-17"))).toBe("23514");
        expect(await attempt(() => insert("TT-BADNIGHT", "overnight", "2030-01-20", "2030-01-20"))).toBe("23514");
      } finally {
        await client.query("rollback");
      }
    });
  });
});
