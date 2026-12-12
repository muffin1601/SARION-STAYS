import "server-only";

import { getPrisma } from "@/lib/prisma/client";
import { addDays, addMonths, dateOnly, startOfMonth, toIsoDate, todayInZone } from "@/lib/operations/dates";
import { getOrganisationTimezone, propertyFilter, requireScopedAccess } from "./scope";

/**
 * Read-only availability analytics for the dashboard, derived from the same
 * records the calendar shows: confirmed/tentative calendar events (portal
 * imports and internal stays) and active manual blocks. Nothing is estimated:
 * every figure is a count of closed unit-nights against the current active units.
 */
export type ClosedKind = "portal" | "direct" | "blocked";
export type MonthInsight = { key: string; label: string; year: number; portal: number; direct: number; blocked: number; available: number; occupancy: number; current: boolean; future: boolean };

const DAY_MS = 86_400_000;
const monthLabel = new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "UTC" });
const daysIn = (from: string, to: string) => Math.max(Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS), 0);

export async function getInsightsForUser() {
  const context = await requireScopedAccess("calendar.read");
  const { timezone } = await getOrganisationTimezone(context.organisationId);
  const today = todayInZone(timezone);
  const thisMonth = startOfMonth(today);
  const windowStart = addMonths(thisMonth, -5);
  const windowEnd = addMonths(thisMonth, 7);
  const prisma = getPrisma();
  const scope = { organisationId: context.organisationId, ...propertyFilter(context) };
  const overlaps = { startsOn: { lt: dateOnly(windowEnd) }, endsOn: { gt: dateOnly(windowStart) } };

  const [units, properties, events, blocks, feeds] = await Promise.all([
    prisma.unit.findMany({ where: { ...scope, status: { not: "ARCHIVED" }, property: { status: { not: "ARCHIVED" } } }, select: { id: true, name: true, propertyId: true }, take: 2000 }),
    prisma.property.findMany({ where: { organisationId: context.organisationId, status: { not: "ARCHIVED" }, ...(context.propertyIds ? { id: { in: context.propertyIds } } : {}) }, select: { id: true, name: true }, orderBy: { name: "asc" }, take: 500 }),
    prisma.calendarEvent.findMany({ where: { ...scope, ...overlaps, status: { in: ["CONFIRMED", "TENTATIVE"] } }, select: { id: true, propertyId: true, unitId: true, source: true, summary: true, startsOn: true, endsOn: true, icalFeed: { select: { providerName: true } } }, orderBy: { startsOn: "asc" }, take: 5000 }),
    prisma.availabilityBlock.findMany({ where: { ...scope, ...overlaps, status: "ACTIVE" }, select: { id: true, propertyId: true, unitId: true, category: true, reason: true, startsOn: true, endsOn: true }, orderBy: { startsOn: "asc" }, take: 5000 }),
    prisma.icalFeed.findMany({ where: { ...scope, enabled: true }, select: { syncStatus: true, lastSuccessfulAt: true }, take: 500 }),
  ]);

  const unitsByProperty = new Map<string, string[]>();
  for (const unit of units) unitsByProperty.set(unit.propertyId, [...(unitsByProperty.get(unit.propertyId) ?? []), unit.id]);
  const unitName = new Map(units.map((unit) => [unit.id, unit.name]));
  const propertyName = new Map(properties.map((property) => [property.id, property.name]));
  const unitProperty = new Map(units.map((unit) => [unit.id, unit.propertyId]));

  // One entry per closed unit-night. Bookings win over blocks when both cover the same night.
  type Night = { kind: ClosedKind; channel: string };
  const nights = new Map<string, Night>();
  const mark = (propertyId: string, unitId: string | null, startsOn: Date, endsOn: Date, night: Night) => {
    const targets = unitId ? (unitProperty.has(unitId) ? [unitId] : []) : unitsByProperty.get(propertyId) ?? [];
    const from = Math.max(startsOn.getTime(), dateOnly(windowStart).getTime());
    const to = Math.min(endsOn.getTime(), dateOnly(windowEnd).getTime());
    for (let time = from; time < to; time += DAY_MS) {
      const day = toIsoDate(new Date(time));
      for (const target of targets) {
        const key = `${target}|${day}`;
        if (night.kind === "blocked" && nights.has(key)) continue;
        nights.set(key, night);
      }
    }
  };
  for (const event of events) mark(event.propertyId, event.unitId, event.startsOn, event.endsOn, event.source === "EXTERNAL" ? { kind: "portal", channel: event.icalFeed?.providerName?.trim() || "Portal" } : { kind: "direct", channel: "Direct" });
  for (const block of blocks) mark(block.propertyId, block.unitId, block.startsOn, block.endsOn, { kind: "blocked", channel: "Blocked by you" });

  const totalUnits = units.length;
  const closedBetween = (from: string, to: string, propertyId?: string) => {
    let count = 0;
    for (const [key] of nights) {
      const [unit, day] = key.split("|");
      if (day >= from && day < to && (!propertyId || unitProperty.get(unit) === propertyId)) count += 1;
    }
    return count;
  };
  const rate = (closed: number, available: number) => (available ? closed / available : 0);

  const months: MonthInsight[] = Array.from({ length: 12 }, (_, index) => {
    const start = addMonths(windowStart, index);
    const end = addMonths(start, 1);
    let portal = 0, direct = 0, blocked = 0;
    for (const [key, night] of nights) {
      const day = key.slice(key.indexOf("|") + 1);
      if (day < start || day >= end) continue;
      if (night.kind === "portal") portal += 1; else if (night.kind === "direct") direct += 1; else blocked += 1;
    }
    const available = totalUnits * daysIn(start, end);
    return { key: start.slice(0, 7), label: monthLabel.format(dateOnly(start)), year: Number(start.slice(0, 4)), portal, direct, blocked, available, occupancy: rate(portal + direct + blocked, available), current: start === thisMonth, future: start > thisMonth };
  });

  const next30End = addDays(today, 30);
  const last30Start = addDays(today, -30);
  const next30 = { closed: closedBetween(today, next30End), available: totalUnits * 30 };
  const last30 = { closed: closedBetween(last30Start, today), available: totalUnits * 30 };

  const byProperty = properties.map((property) => {
    const count = unitsByProperty.get(property.id)?.length ?? 0;
    const closed = closedBetween(today, next30End, property.id);
    return { id: property.id, name: property.name, units: count, closed, available: count * 30, occupancy: rate(closed, count * 30) };
  }).sort((left, right) => right.occupancy - left.occupancy || left.name.localeCompare(right.name));

  // Closed nights per source across the whole window, for the channel mix.
  const channelTotals = new Map<string, { kind: ClosedKind; nights: number }>();
  for (const [, night] of nights) {
    const entry = channelTotals.get(night.channel) ?? { kind: night.kind, nights: 0 };
    entry.nights += 1;
    channelTotals.set(night.channel, entry);
  }
  const channels = [...channelTotals.entries()].map(([name, value]) => ({ name, ...value })).sort((left, right) => right.nights - left.nights);

  // Unit-level availability for the next 14 nights.
  const daily = Array.from({ length: 14 }, (_, index) => {
    const day = addDays(today, index);
    let closed = 0;
    for (const unit of units) if (nights.has(`${unit.id}|${day}`)) closed += 1;
    return { day, closed, open: totalUnits - closed };
  });

  const horizon = addDays(today, 21);
  const upcoming = [
    ...events.filter((event) => toIsoDate(event.startsOn) >= today && toIsoDate(event.startsOn) < horizon).map((event) => ({ id: event.id, kind: (event.source === "EXTERNAL" ? "portal" : "direct") as ClosedKind, title: event.summary?.trim() || (event.source === "EXTERNAL" ? "Portal booking" : "Stay"), channel: event.source === "EXTERNAL" ? event.icalFeed?.providerName?.trim() || "Portal" : "Direct", propertyId: event.propertyId, unitId: event.unitId, startsOn: toIsoDate(event.startsOn), endsOn: toIsoDate(event.endsOn) })),
    ...blocks.filter((block) => toIsoDate(block.startsOn) >= today && toIsoDate(block.startsOn) < horizon).map((block) => ({ id: block.id, kind: "blocked" as ClosedKind, title: block.reason, channel: block.category.replaceAll("_", " "), propertyId: block.propertyId, unitId: block.unitId, startsOn: toIsoDate(block.startsOn), endsOn: toIsoDate(block.endsOn) })),
  ].sort((left, right) => left.startsOn.localeCompare(right.startsOn)).slice(0, 6).map((item) => ({ ...item, property: propertyName.get(item.propertyId) ?? "Property", unit: item.unitId ? unitName.get(item.unitId) ?? null : null, nights: daysIn(item.startsOn, item.endsOn) }));

  const lastSync = feeds.reduce<Date | null>((latest, feed) => (feed.lastSuccessfulAt && (!latest || feed.lastSuccessfulAt > latest) ? feed.lastSuccessfulAt : latest), null);

  return {
    today,
    totalUnits,
    months,
    next30: { ...next30, occupancy: rate(next30.closed, next30.available) },
    last30: { ...last30, occupancy: rate(last30.closed, last30.available) },
    byProperty,
    channels,
    daily,
    upcoming,
    feeds: { enabled: feeds.length, errors: feeds.filter((feed) => feed.syncStatus === "ERROR").length, lastSuccessfulAt: lastSync?.toISOString() ?? null },
  };
}

export type Insights = Awaited<ReturnType<typeof getInsightsForUser>>;
