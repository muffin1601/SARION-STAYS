import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { maskIdNumber } from "@/lib/operations/identity";
import { computeMetrics, type ReportStay } from "@/lib/operations/reports";
import { reservationSchema } from "@/lib/validations/operations";

const base = { propertyId: "6f1c1f6e-6c55-4c1b-9d43-0b1e0f2b8a11", unitId: "0a7e5e2c-6a4b-4f0b-8d39-8a1b2c3d4e5f", guestName: "Test Guest", adults: 2, totalAmount: 1575 };

describe("maskIdNumber", () => {
  it("keeps only the last four characters of an Aadhaar number", () => expect(maskIdNumber("3882 8598 3185")).toBe("XXXX XXXX 3185"));
  it("masks other documents too", () => {
    expect(maskIdNumber("PAN No. - ABCDE1234F")).toBe("XXXX234F");
    expect(maskIdNumber("S1234567")).toBe("XXXX4567");
  });
  it("leaves masked, short and empty values alone", () => {
    expect(maskIdNumber("XXXX XXXX 3185")).toBe("XXXX XXXX 3185");
    expect(maskIdNumber("XXXX4567")).toBe("XXXX4567");
    expect(maskIdNumber("12")).toBe("12");
    expect(maskIdNumber("  ")).toBeNull();
    expect(maskIdNumber(undefined)).toBeNull();
  });
});

describe("day-use reservations", () => {
  it("ends a day-use stay on its check-in date whatever check-out is sent", () => {
    const parsed = reservationSchema.parse({ ...base, stayType: "day_use", checkIn: "2026-12-09", checkOut: "", arrivalTime: "11:54", departureTime: "18:39" });
    expect(parsed.checkOut).toBe("2026-12-09");
  });
  it("rejects a day-use stay that departs before it arrives", () => {
    expect(reservationSchema.safeParse({ ...base, stayType: "day_use", checkIn: "2026-12-09", arrivalTime: "18:00", departureTime: "11:00" }).success).toBe(false);
  });
  it("still requires overnight stays to end after they start", () => {
    expect(reservationSchema.safeParse({ ...base, checkIn: "2026-12-09", checkOut: "2026-12-09" }).success).toBe(false);
    expect(reservationSchema.parse({ ...base, checkIn: "2026-12-09", checkOut: "2026-12-10" }).stayType).toBe("overnight");
  });
  it("counts day-use revenue on its day without selling a night", () => {
    const stays: ReportStay[] = [
      { propertyId: "p", unitId: "u", source: "direct", status: "CHECKED_OUT", checkIn: "2026-12-09", checkOut: "2026-12-09", totalMinor: 157500 },
      { propertyId: "p", unitId: "u", source: "direct", status: "CHECKED_OUT", checkIn: "2026-12-09", checkOut: "2026-12-10", totalMinor: 140000 },
      { propertyId: "p", unitId: "u", source: "direct", status: "CHECKED_OUT", checkIn: "2026-11-30", checkOut: "2026-11-30", totalMinor: 99900 },
    ];
    const metrics = computeMetrics(stays, 1, "2026-12-01", "2027-01-01");
    expect(metrics.reservations).toBe(2);
    expect(metrics.soldNights).toBe(1);
    expect(metrics.roomRevenueMinor).toBe(297500);
  });
  it("lets the database accept same-day day-use stays only", () => {
    const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/202612120001_day_use_stays.sql"), "utf8");
    expect(sql).toContain("(stay_type = 'day_use' and check_out = check_in)");
    expect(sql).toContain("(stay_type = 'overnight' and check_out > check_in)");
  });
});
