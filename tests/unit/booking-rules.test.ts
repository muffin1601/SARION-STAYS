import { describe, expect, it } from "vitest";
import { blockClashes, formatTime, paymentStatus, staysClash, visitLength, type StayLike } from "@/lib/operations/stays";
import { reservationSchema } from "@/lib/validations/operations";

const times = { checkInTime: "14:00", checkOutTime: "11:00" };
const night = (checkIn: string, checkOut: string, arrivalTime?: string, departureTime?: string): StayLike => ({ stayType: "overnight", checkIn, checkOut, arrivalTime, departureTime });
const visit = (date: string, arrivalTime?: string, departureTime?: string): StayLike => ({ stayType: "day_use", checkIn: date, checkOut: date, arrivalTime, departureTime });

describe("overnight bookings", () => {
  it("clash when they share a night", () => {
    expect(staysClash(night("2026-12-02", "2026-12-04"), night("2026-12-03", "2026-12-05"), times)).toBe(true);
    expect(staysClash(night("2026-12-02", "2026-12-06"), night("2026-12-03", "2026-12-04"), times)).toBe(true);
  });
  it("allow a new arrival on the check-out day", () => {
    expect(staysClash(night("2026-12-02", "2026-12-04", "20:52", "10:18"), night("2026-12-04", "2026-12-05", "11:44"), times)).toBe(false);
  });
  it("ignore times between two overnight stays (nights decide, like the database)", () => {
    expect(staysClash(night("2026-12-02", "2026-12-04", undefined, "15:00"), night("2026-12-04", "2026-12-05", "12:00"), times)).toBe(false);
  });
});

describe("day-use visits", () => {
  it("can share a date with an overnight guest arriving later (9 Dec in the register)", () => {
    expect(staysClash(visit("2026-12-09", "11:54", "18:39"), night("2026-12-09", "2026-12-10", "22:12", "09:41"), times)).toBe(false);
  });
  it("can follow an overnight guest who has left (21 Nov in the register)", () => {
    expect(staysClash(visit("2026-11-21", "13:12", "15:38"), night("2026-11-17", "2026-11-21", "11:43", "09:51"), times)).toBe(false);
  });
  it("clash with a guest staying through the whole day", () => {
    expect(staysClash(visit("2026-12-03", "11:00", "15:00"), night("2026-12-02", "2026-12-04"), times)).toBe(true);
  });
  it("clash when the overnight guest is still there or already arrived", () => {
    expect(staysClash(visit("2026-12-04", "09:00", "12:00"), night("2026-12-02", "2026-12-04", undefined, "10:30"), times)).toBe(true);
    expect(staysClash(visit("2026-12-04", "13:00", "18:00"), night("2026-12-04", "2026-12-05", "16:00"), times)).toBe(true);
  });
  it("use the property's usual times when an overnight stay has none", () => {
    expect(staysClash(visit("2026-12-04", "12:00", "13:30"), night("2026-12-04", "2026-12-05"), times)).toBe(false);
    expect(staysClash(visit("2026-12-04", "12:00", "15:00"), night("2026-12-04", "2026-12-05"), times)).toBe(true);
    expect(staysClash(visit("2026-12-04", "10:00", "12:00"), night("2026-12-02", "2026-12-04"), times)).toBe(true);
  });
  it("clash with each other only when their hours overlap", () => {
    expect(staysClash(visit("2026-12-04", "10:00", "13:00"), visit("2026-12-04", "13:00", "16:00"), times)).toBe(false);
    expect(staysClash(visit("2026-12-04", "10:00", "14:00"), visit("2026-12-04", "13:00", "16:00"), times)).toBe(true);
    expect(staysClash(visit("2026-12-04", "10:00", "13:00"), visit("2026-12-05", "10:00", "13:00"), times)).toBe(false);
  });
  it("count a visit with unknown hours as the whole day", () => {
    expect(staysClash(visit("2026-12-04"), visit("2026-12-04", "20:00", "22:00"), times)).toBe(true);
  });
});

describe("blocked dates", () => {
  const block = { startsOn: "2026-12-10", endsOn: "2026-12-13" }; // 10, 11 and 12 December
  it("close their nights to overnight stays", () => {
    expect(blockClashes(night("2026-12-08", "2026-12-11"), block)).toBe(true);
    expect(blockClashes(night("2026-12-08", "2026-12-10"), block)).toBe(false);
    expect(blockClashes(night("2026-12-13", "2026-12-14"), block)).toBe(false);
  });
  it("close the whole date to day-use visits", () => {
    expect(blockClashes(visit("2026-12-10", "10:00", "12:00"), block)).toBe(true);
    expect(blockClashes(visit("2026-12-12", "10:00", "12:00"), block)).toBe(true);
    expect(blockClashes(visit("2026-12-13", "10:00", "12:00"), block)).toBe(false);
  });
});

describe("payment status", () => {
  it("is pending, partial or paid from the money received", () => {
    expect(paymentStatus(157500, 0)).toBe("pending");
    expect(paymentStatus(157500, 50000)).toBe("partial");
    expect(paymentStatus(157500, 157500)).toBe("paid");
    expect(paymentStatus(0, 0)).toBe("paid");
  });
});

describe("display helpers", () => {
  it("formats times and visit length", () => {
    expect(formatTime("00:32")).toBe("12:32 am");
    expect(formatTime("14:05")).toBe("2:05 pm");
    expect(visitLength("11:48", "14:28")).toBe("2 h 40 min");
    expect(visitLength("14:00", "13:00")).toBeNull();
  });
});

describe("booking form", () => {
  const base = { propertyId: "6f1c1f6e-6c55-4c1b-9d43-0b1e0f2b8a11", unitId: "0a7e5e2c-6a4b-4f0b-8d39-8a1b2c3d4e5f", guestName: "Test Guest", adults: 2, checkIn: "2026-12-20", checkOut: "2026-12-22", totalAmount: 3000 };
  it("records money received now, up to the total", () => {
    expect(reservationSchema.parse({ ...base, paidNow: "1000", paidMethod: "cash" })).toMatchObject({ paidNow: 1000, paidMethod: "cash" });
    expect(reservationSchema.parse({ ...base, paidNow: "" }).paidNow).toBe(0);
    expect(reservationSchema.safeParse({ ...base, paidNow: "3500" }).success).toBe(false);
  });
});
