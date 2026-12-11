import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { roleHasPermission } from "@/lib/auth/access-policy";
import { addDays, nightsBetween, overlapNights, todayInZone, zonedDateTimeToUtc } from "@/lib/operations/dates";
import { balanceMinor, netCollectedMinor, toMinor } from "@/lib/operations/money";
import { computeMetrics, toCsv } from "@/lib/operations/reports";
import { allowedReservationActions, generateReservationReference, isOverlapViolation, nextReservationStatus } from "@/lib/operations/reservations";
import { enquirySchema, paymentSchema, reservationSchema } from "@/lib/validations/operations";

describe("role policy for operations", () => {
  it("lets front desk run reservations and payments but not void, report or manage staff", () => {
    for (const permission of ["reservations.write", "guests.write", "payments.write", "enquiries.write", "reminders.write"] as const) expect(roleHasPermission("FRONT_DESK", permission)).toBe(true);
    for (const permission of ["payments.void", "reports.read", "staff.manage", "housekeeping.write", "properties.write"] as const) expect(roleHasPermission("FRONT_DESK", permission)).toBe(false);
  });
  it("limits housekeeping to task updates and read-only context", () => {
    expect(roleHasPermission("HOUSEKEEPING", "housekeeping.update")).toBe(true);
    for (const permission of ["reservations.read", "guests.read", "payments.read", "housekeeping.write", "reports.read"] as const) expect(roleHasPermission("HOUSEKEEPING", permission)).toBe(false);
  });
  it("gives property managers full operations on their properties without settings", () => {
    for (const permission of ["reservations.write", "payments.void", "housekeeping.write", "reports.read"] as const) expect(roleHasPermission("PROPERTY_MANAGER", permission)).toBe(true);
    expect(roleHasPermission("PROPERTY_MANAGER", "settings.write")).toBe(false);
  });
});

describe("reservation lifecycle", () => {
  const context = { today: "2026-12-10", checkIn: "2026-12-10" };
  it("follows confirm → check in → check out", () => {
    expect(nextReservationStatus("tentative", "confirm", context)).toBe("confirmed");
    expect(nextReservationStatus("confirmed", "check_in", context)).toBe("checked_in");
    expect(nextReservationStatus("checked_in", "check_out", context)).toBe("checked_out");
  });
  it("rejects invalid or premature transitions", () => {
    expect(() => nextReservationStatus("checked_out", "cancel", context)).toThrow();
    expect(() => nextReservationStatus("checked_in", "cancel", context)).toThrow();
    expect(() => nextReservationStatus("confirmed", "check_in", { today: "2026-12-09", checkIn: "2026-12-10" })).toThrow(/arrival/);
    expect(() => nextReservationStatus("confirmed", "no_show", { today: "2026-12-09", checkIn: "2026-12-10" })).toThrow();
  });
  it("offers no actions on closed reservations", () => {
    expect(allowedReservationActions("cancelled")).toEqual([]);
    expect(allowedReservationActions("checked_out")).toEqual([]);
  });
  it("generates readable references from an injected RNG", () => {
    expect(generateReservationReference(() => 0)).toBe("SS-AAAAAA");
    expect(generateReservationReference((max) => max - 1)).toMatch(/^SS-[A-Z2-9]{6}$/);
  });
  it("recognises exclusion-constraint errors from the driver", () => {
    expect(isOverlapViolation({ message: "x", cause: { originalCode: "23P01" } })).toBe(true);
    expect(isOverlapViolation(new Error('conflicting key value violates exclusion constraint "reservations_unit_no_overlap"'))).toBe(true);
    expect(isOverlapViolation(new Error("Unique constraint failed"))).toBe(false);
  });
});

describe("money", () => {
  it("uses integer minor units", () => {
    expect(toMinor("1999.99")).toBe(199999);
    expect(toMinor(0.1 + 0.2)).toBe(30);
  });
  it("ignores voided entries and subtracts refunds", () => {
    const ledger = [{ kind: "PAYMENT", status: "RECORDED", amount: "1000.00" }, { kind: "PAYMENT", status: "VOID", amount: "500.00" }, { kind: "REFUND", status: "RECORDED", amount: "200.00" }] as const;
    expect(netCollectedMinor([...ledger])).toBe(80000);
    expect(balanceMinor("1500.00", [...ledger])).toBe(70000);
  });
});

describe("dates", () => {
  it("counts checkout-exclusive nights and period overlap", () => {
    expect(nightsBetween("2026-12-30", "2027-01-02")).toBe(3);
    expect(overlapNights("2026-12-30", "2027-01-02", "2027-01-01", "2027-02-01")).toBe(1);
    expect(overlapNights("2026-11-01", "2026-11-05", "2026-12-01", "2027-01-01")).toBe(0);
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
  });
  it("converts property wall-clock time to UTC", () => {
    expect(zonedDateTimeToUtc("2026-12-10", "10:00", "Asia/Kolkata").toISOString()).toBe("2026-12-10T04:30:00.000Z");
    expect(zonedDateTimeToUtc("2026-07-01", "10:00", "Europe/London").toISOString()).toBe("2026-07-01T09:00:00.000Z");
    expect(todayInZone("Asia/Kolkata", new Date("2026-12-10T20:00:00Z"))).toBe("2026-12-11");
  });
});

describe("report metrics", () => {
  it("accrues revenue per night and computes occupancy, ADR and RevPAR", () => {
    const stays = [
      { propertyId: "p", unitId: "u1", source: "direct", status: "CHECKED_OUT", checkIn: "2026-11-29", checkOut: "2026-12-03", totalMinor: 400_000 },
      { propertyId: "p", unitId: "u2", source: "airbnb", status: "CONFIRMED", checkIn: "2026-12-10", checkOut: "2026-12-12", totalMinor: 300_000 },
      { propertyId: "p", unitId: "u2", source: "airbnb", status: "CANCELLED", checkIn: "2026-12-20", checkOut: "2026-12-22", totalMinor: 999_999 },
    ];
    const metrics = computeMetrics(stays, 2, "2026-12-01", "2027-01-01");
    expect(metrics.soldNights).toBe(4);
    expect(metrics.availableNights).toBe(62);
    expect(metrics.roomRevenueMinor).toBe(500_000);
    expect(metrics.adrMinor).toBe(125_000);
    expect(metrics.revparMinor).toBe(Math.round(500_000 / 62));
    expect(metrics.cancellations).toBe(1);
  });
  it("escapes CSV and neutralises formula injection", () => {
    expect(toCsv([["=HYPERLINK(\"x\")", 'a,"b"', 5]])).toBe('"\'=HYPERLINK(""x"")","a,""b""",5');
  });
});

describe("operation validation", () => {
  const base = { propertyId: "11111111-1111-4111-8111-111111111111", unitId: "22222222-2222-4222-8222-222222222222", checkIn: "2026-12-10", checkOut: "2026-12-12", adults: "2", totalAmount: "5000" };
  it("requires a guest and a positive stay", () => {
    expect(reservationSchema.safeParse(base).success).toBe(false);
    expect(reservationSchema.safeParse({ ...base, guestName: "Asha Rao" }).success).toBe(true);
    expect(reservationSchema.safeParse({ ...base, guestName: "Asha Rao", checkOut: "2026-12-10" }).success).toBe(false);
  });
  it("rejects zero payments and over-precise amounts", () => {
    const payment = { reservationId: base.propertyId, method: "upi", paidOn: "2026-12-10" };
    expect(paymentSchema.safeParse({ ...payment, amount: "0" }).success).toBe(false);
    expect(paymentSchema.safeParse({ ...payment, amount: "10.005" }).success).toBe(false);
    expect(paymentSchema.safeParse({ ...payment, amount: "10.50" }).success).toBe(true);
  });
  it("requires a way to contact an enquirer", () => {
    expect(enquirySchema.safeParse({ name: "Ravi" }).success).toBe(false);
    expect(enquirySchema.safeParse({ name: "Ravi", phone: "+91 98765 43210" }).success).toBe(true);
  });
});

describe("Module 3 migration", () => {
  const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/202612110001_module_3_operations.sql"), "utf8");
  const schema = readFileSync(resolve(process.cwd(), "prisma/schema.prisma"), "utf8");
  it("maps every new table in Prisma", () => {
    for (const table of ["guests", "reservations", "enquiries", "payments", "reminders", "housekeeping_tasks"]) {
      expect(sql).toContain(`create table public.${table}`);
      expect(schema).toContain(`@@map("${table}")`);
      expect(sql).toContain(`alter table public.${table} enable row level security`);
    }
  });
  it("prevents double booking in the database and keeps anon out", () => {
    expect(sql).toContain("reservations_unit_no_overlap exclude using gist");
    expect(sql).toMatch(/revoke all on table public\.guests.*from anon, authenticated/);
    expect(sql).not.toMatch(/\b(drop|truncate)\b/i);
    expect(sql).not.toMatch(/^grant[^;]*\bdelete\b/im);
  });
  it("validates cross-tenant references with scope triggers", () => {
    for (const trigger of ["reservation_scope", "enquiry_scope", "payment_scope", "reminder_scope", "housekeeping_scope"]) expect(sql).toContain(`create trigger ${trigger}`);
  });
});
