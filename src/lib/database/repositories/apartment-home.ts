import "server-only";

import { roleHasPermission } from "@/lib/auth/access-policy";
import { getPrisma } from "@/lib/prisma/client";
import { addDays, addMonths, dateOnly, nightsBetween, startOfMonth, toIsoDate, todayInZone } from "@/lib/operations/dates";
import { balanceMinor, netCollectedMinor } from "@/lib/operations/money";
import { reservationSources } from "@/lib/operations/reservations";
import { getOrganisationTimezone, propertyFilter, requireScopedAccess } from "./scope";

/**
 * The home screen for a one-apartment host: what is happening at the apartment
 * today, what is coming up, and this month's nights and money. Every figure
 * comes from the same records the calendar, bookings and earnings pages show.
 */
export type StayKind = "booking" | "portal" | "blocked";
export type Stay = { id: string; kind: StayKind; title: string; detail: string; startsOn: string; endsOn: string; nights: number; href: string; phone?: string | null };

const UPCOMING_DAYS = 60;
const ACTIVE = ["TENTATIVE", "CONFIRMED", "CHECKED_IN"] as const;

export async function getApartmentHomeForUser() {
  const context = await requireScopedAccess("properties.read");
  const can = (permission: Parameters<typeof roleHasPermission>[1]) => roleHasPermission(context.role, permission);
  const { timezone } = await getOrganisationTimezone(context.organisationId);
  const today = todayInZone(timezone);
  const monthStart = startOfMonth(today);
  const monthEnd = addMonths(monthStart, 1);
  const horizon = addDays(today, UPCOMING_DAYS);
  const windowStart = monthStart < today ? monthStart : today;
  const windowEnd = monthEnd > horizon ? monthEnd : horizon;
  const prisma = getPrisma();
  const scope = { organisationId: context.organisationId, ...propertyFilter(context) };
  const overlaps = { startsOn: { lt: dateOnly(windowEnd) }, endsOn: { gt: dateOnly(windowStart) } };

  const [property, reservations, events, blocks, feeds, payments, owed, guests] = await Promise.all([
    prisma.property.findFirst({
      where: { organisationId: context.organisationId, status: { not: "ARCHIVED" }, ...(context.propertyIds ? { id: { in: context.propertyIds } } : {}) },
      select: { id: true, name: true, city: true, currency: true, defaultCheckIn: true, defaultCheckOut: true },
      orderBy: { createdAt: "asc" },
    }),
    can("reservations.read") ? prisma.reservation.findMany({
      where: { ...scope, status: { in: [...ACTIVE] }, checkOut: { gte: dateOnly(today) }, checkIn: { lt: dateOnly(horizon) } },
      select: { id: true, reference: true, status: true, source: true, checkIn: true, checkOut: true, adults: true, children: true, guest: { select: { fullName: true, phone: true } } },
      orderBy: { checkIn: "asc" }, take: 100,
    }) : Promise.resolve([]),
    prisma.calendarEvent.findMany({
      where: { ...scope, ...overlaps, status: { in: ["CONFIRMED", "TENTATIVE"] } },
      select: { id: true, source: true, summary: true, startsOn: true, endsOn: true, icalFeed: { select: { providerName: true } } },
      orderBy: { startsOn: "asc" }, take: 500,
    }),
    prisma.availabilityBlock.findMany({
      where: { ...scope, ...overlaps, status: "ACTIVE" },
      select: { id: true, reason: true, startsOn: true, endsOn: true },
      orderBy: { startsOn: "asc" }, take: 500,
    }),
    prisma.icalFeed.findMany({ where: { ...scope, enabled: true }, select: { providerName: true, syncStatus: true, lastSuccessfulAt: true }, take: 50 }),
    can("payments.read") ? prisma.payment.findMany({
      where: { ...scope, paidOn: { gte: dateOnly(monthStart), lt: dateOnly(monthEnd) } },
      select: { kind: true, status: true, amount: true }, take: 2000,
    }) : Promise.resolve(null),
    can("payments.read") ? prisma.reservation.findMany({
      where: { ...scope, status: { in: ["CONFIRMED", "CHECKED_IN", "CHECKED_OUT"] }, totalAmount: { gt: 0 } },
      select: { totalAmount: true, payments: { select: { kind: true, status: true, amount: true } } }, take: 2000,
    }) : Promise.resolve(null),
    prisma.guest.count({ where: { organisationId: context.organisationId } }).catch(() => null),
  ]);

  const iso = (value: Date) => toIsoDate(value);
  const bookings: Stay[] = reservations.map((row) => {
    const guestCount = row.adults + row.children;
    return {
      id: row.id, kind: "booking", title: row.guest.fullName, phone: row.guest.phone,
      detail: `${reservationSources[row.source] ?? row.source} · ${guestCount} guest${guestCount === 1 ? "" : "s"}${row.status === "TENTATIVE" ? " · on hold" : ""}`,
      startsOn: iso(row.checkIn), endsOn: iso(row.checkOut), nights: nightsBetween(iso(row.checkIn), iso(row.checkOut)), href: `/reservations/${row.id}`,
    };
  });
  // A portal booking that has also been recorded as a booking here is shown once, as the booking.
  const coveredByBooking = (startsOn: string, endsOn: string) => bookings.some((booking) => booking.startsOn < endsOn && startsOn < booking.endsOn);
  const portal: Stay[] = events
    .filter((event) => event.source === "EXTERNAL")
    .map((event) => ({ event, startsOn: iso(event.startsOn), endsOn: iso(event.endsOn) }))
    .filter(({ startsOn, endsOn }) => endsOn > today && startsOn < horizon && !coveredByBooking(startsOn, endsOn))
    .map(({ event, startsOn, endsOn }) => {
      const provider = event.icalFeed?.providerName ?? "a portal";
      return { id: event.id, kind: "portal" as const, title: `Booked on ${provider}`, detail: event.summary && !/^(reserved|not available|blocked)$/i.test(event.summary.trim()) ? event.summary : "Guest details are on the portal", startsOn, endsOn, nights: nightsBetween(startsOn, endsOn), href: "/calendar" };
    });
  const closed: Stay[] = blocks
    .map((block) => ({ block, startsOn: iso(block.startsOn), endsOn: iso(block.endsOn) }))
    .filter(({ startsOn, endsOn }) => endsOn > today && startsOn < horizon)
    .map(({ block, startsOn, endsOn }) => ({ id: block.id, kind: "blocked" as const, title: "Blocked by you", detail: block.reason, startsOn, endsOn, nights: nightsBetween(startsOn, endsOn), href: "/calendar" }));

  const timeline = [...bookings.filter((stay) => stay.endsOn > today), ...portal, ...closed].sort((a, b) => a.startsOn.localeCompare(b.startsOn) || a.kind.localeCompare(b.kind));
  const current = timeline.find((stay) => stay.startsOn <= today && today < stay.endsOn) ?? null;
  const next = timeline.find((stay) => stay.startsOn > today && stay.kind !== "blocked") ?? null;
  const leavingToday = bookings.find((stay) => stay.endsOn === today) ?? null;
  const arrivingToday = timeline.find((stay) => stay.startsOn === today && stay.kind !== "blocked") ?? null;

  // This month, night by night. Bookings and portal stays both count as booked; overlaps count once.
  const booked = new Set<string>();
  const blocked = new Set<string>();
  const mark = (target: Set<string>, startsOn: string, endsOn: string) => {
    for (let day = startsOn < monthStart ? monthStart : startsOn; day < endsOn && day < monthEnd; day = addDays(day, 1)) target.add(day);
  };
  for (const event of events) mark(booked, iso(event.startsOn), iso(event.endsOn));
  for (const block of blocks) mark(blocked, iso(block.startsOn), iso(block.endsOn));
  for (const day of booked) blocked.delete(day);
  const daysInMonth = nightsBetween(monthStart, monthEnd);
  const openNights = daysInMonth - blocked.size;

  return {
    today,
    property: property ? { id: property.id, name: property.name, city: property.city, currency: property.currency, checkIn: property.defaultCheckIn.toISOString().slice(11, 16), checkOut: property.defaultCheckOut.toISOString().slice(11, 16) } : null,
    current, next, leavingToday, arrivingToday,
    upcoming: timeline.filter((stay) => stay.startsOn > today || stay === current).slice(0, 6),
    month: {
      label: new Intl.DateTimeFormat("en-IN", { month: "long", timeZone: "UTC" }).format(dateOnly(monthStart)),
      bookedNights: booked.size, blockedNights: blocked.size, daysInMonth,
      occupancy: openNights > 0 ? booked.size / openNights : 0,
      collectedMinor: payments ? netCollectedMinor(payments) : null,
    },
    owedMinor: owed ? owed.reduce((sum, row) => sum + Math.max(balanceMinor(row.totalAmount, row.payments), 0), 0) : null,
    feeds: { count: feeds.length, failing: feeds.filter((feed) => feed.syncStatus === "ERROR").map((feed) => feed.providerName) },
    guests,
  };
}
