import "server-only";

import { roleHasPermission } from "@/lib/auth/access-policy";
import { getPrisma } from "@/lib/prisma/client";
import { addDays, dateOnly, toIsoDate, todayInZone } from "@/lib/operations/dates";
import { netCollectedMinor, toMinor } from "@/lib/operations/money";
import { paymentStatus } from "@/lib/operations/stays";
import { getOrganisationTimezone, propertyFilter, requireScopedAccess } from "./scope";

/**
 * The dashboard for a one-apartment host: who arrives, leaves, stays and visits today, who still owes money,
 * what is coming up and which of the next two weeks are free. Every figure comes from the same records the
 * bookings, payments and calendar pages show.
 */
const ACTIVE = ["TENTATIVE", "CONFIRMED", "CHECKED_IN"] as const;
const STRIP_DAYS = 14;
const time = (value: Date | null) => (value ? value.toISOString().slice(11, 16) : null);

export type HomeStay = { id: string; guest: string; phone: string | null; stayType: string; status: string; checkIn: string; checkOut: string; arrivalTime: string | null; departureTime: string | null; guests: number; totalMinor: number; balanceMinor: number; paymentStatus: "paid" | "partial" | "pending" };
export type StripDay = { date: string; state: "free" | "booked" | "portal" | "blocked"; label: string | null; visits: number };

export async function getApartmentHomeForUser() {
  const context = await requireScopedAccess("properties.read");
  const can = (permission: Parameters<typeof roleHasPermission>[1]) => roleHasPermission(context.role, permission);
  const { timezone } = await getOrganisationTimezone(context.organisationId);
  const today = todayInZone(timezone);
  const day = dateOnly(today);
  const stripEnd = addDays(today, STRIP_DAYS);
  const prisma = getPrisma();
  const scope = { organisationId: context.organisationId, ...propertyFilter(context) };
  const canSeeBookings = can("reservations.read");

  const [property, stays, events, blocks, feeds, owed, upcomingCount, housekeeping] = await Promise.all([
    prisma.property.findFirst({ where: { organisationId: context.organisationId, status: { not: "ARCHIVED" }, ...(context.propertyIds ? { id: { in: context.propertyIds } } : {}) }, select: { id: true, name: true, currency: true, defaultCheckIn: true, defaultCheckOut: true }, orderBy: { createdAt: "asc" } }),
    // Everything touching today, plus arrivals in the next 30 days.
    canSeeBookings ? prisma.reservation.findMany({
      where: { ...scope, status: { in: [...ACTIVE, "CHECKED_OUT"] }, checkOut: { gte: day }, checkIn: { lte: dateOnly(addDays(today, 30)) } },
      orderBy: [{ checkIn: "asc" }, { arrivalTime: "asc" }], take: 200,
      select: { id: true, status: true, stayType: true, checkIn: true, checkOut: true, arrivalTime: true, departureTime: true, adults: true, children: true, totalAmount: true, guest: { select: { fullName: true, phone: true } }, payments: { select: { kind: true, status: true, amount: true } } },
    }) : Promise.resolve([]),
    prisma.calendarEvent.findMany({ where: { ...scope, status: { in: ["CONFIRMED", "TENTATIVE"] }, startsOn: { lt: dateOnly(stripEnd) }, endsOn: { gt: day } }, select: { source: true, startsOn: true, endsOn: true, icalFeed: { select: { providerName: true } }, reservation: { select: { guest: { select: { fullName: true } } } } }, take: 200 }),
    prisma.availabilityBlock.findMany({ where: { ...scope, status: "ACTIVE", startsOn: { lt: dateOnly(stripEnd) }, endsOn: { gt: day } }, select: { reason: true, startsOn: true, endsOn: true }, take: 100 }),
    prisma.icalFeed.findMany({ where: { ...scope, enabled: true }, select: { providerName: true, syncStatus: true }, take: 20 }),
    can("payments.read") ? prisma.reservation.findMany({
      where: { ...scope, status: { in: [...ACTIVE, "CHECKED_OUT"] }, totalAmount: { gt: 0 } }, orderBy: { checkIn: "asc" }, take: 2000,
      select: { id: true, status: true, stayType: true, checkIn: true, checkOut: true, arrivalTime: true, departureTime: true, adults: true, children: true, totalAmount: true, guest: { select: { fullName: true, phone: true } }, payments: { select: { kind: true, status: true, amount: true } } },
    }) : Promise.resolve(null),
    canSeeBookings ? prisma.reservation.count({ where: { ...scope, status: { in: [...ACTIVE] }, checkOut: { gte: day } } }) : Promise.resolve(0),
    can("housekeeping.read") ? prisma.housekeepingTask.count({ where: { ...scope, status: { in: ["PENDING", "IN_PROGRESS"] }, scheduledOn: { lte: day } } }) : Promise.resolve(0),
  ]);

  type Row = (typeof stays)[number];
  const shape = (row: Row): HomeStay => {
    const totalMinor = toMinor(row.totalAmount);
    const paidMinor = netCollectedMinor(row.payments);
    return { id: row.id, guest: row.guest.fullName, phone: row.guest.phone, stayType: row.stayType, status: row.status.toLowerCase(), checkIn: toIsoDate(row.checkIn), checkOut: toIsoDate(row.checkOut), arrivalTime: time(row.arrivalTime), departureTime: time(row.departureTime), guests: row.adults + row.children, totalMinor, balanceMinor: totalMinor - paidMinor, paymentStatus: paymentStatus(totalMinor, paidMinor) };
  };
  const all = stays.map(shape);
  const overnight = all.filter((stay) => stay.stayType !== "day_use");
  const live = (stay: HomeStay) => stay.status !== "checked_out";
  const arrivals = overnight.filter((stay) => stay.checkIn === today && live(stay));
  const departures = overnight.filter((stay) => stay.checkOut === today);
  const staying = overnight.filter((stay) => stay.checkIn < today && stay.checkOut > today && live(stay));
  const dayUse = all.filter((stay) => stay.stayType === "day_use" && stay.checkIn === today);
  const upcoming = all.filter((stay) => stay.checkIn > today && live(stay)).slice(0, 6);

  const owing = owed ? owed.map((row) => shape(row as Row)).filter((stay) => stay.balanceMinor > 0) : null;

  // The next 14 nights, each with what holds it. A block outranks a booking outranks a portal closure.
  const strip: StripDay[] = [];
  for (let date = today; date < stripEnd; date = addDays(date, 1)) {
    const block = blocks.find((row) => toIsoDate(row.startsOn) <= date && date < toIsoDate(row.endsOn));
    const own = events.find((row) => row.source === "INTERNAL" && toIsoDate(row.startsOn) <= date && date < toIsoDate(row.endsOn));
    const portal = events.find((row) => row.source === "EXTERNAL" && toIsoDate(row.startsOn) <= date && date < toIsoDate(row.endsOn));
    const visits = all.filter((stay) => stay.stayType === "day_use" && stay.checkIn === date).length;
    strip.push(block ? { date, state: "blocked", label: block.reason, visits }
      : own ? { date, state: "booked", label: own.reservation?.guest.fullName ?? "Booked", visits }
        : portal ? { date, state: "portal", label: portal.icalFeed?.providerName ?? "Portal", visits }
          : { date, state: "free", label: null, visits });
  }

  return {
    today,
    property: property ? { id: property.id, name: property.name, currency: property.currency, checkIn: time(property.defaultCheckIn) ?? "14:00", checkOut: time(property.defaultCheckOut) ?? "11:00" } : null,
    arrivals, departures, staying, dayUse, upcoming,
    activeBookings: upcomingCount,
    owing: owing ? { totalMinor: owing.reduce((sum, stay) => sum + stay.balanceMinor, 0), count: owing.length, top: owing.sort((left, right) => right.balanceMinor - left.balanceMinor).slice(0, 5) } : null,
    strip,
    openTasks: housekeeping,
    feeds: { count: feeds.length, failing: feeds.filter((feed) => feed.syncStatus === "ERROR").map((feed) => feed.providerName) },
  };
}

export type HomeData = Awaited<ReturnType<typeof getApartmentHomeForUser>>;
