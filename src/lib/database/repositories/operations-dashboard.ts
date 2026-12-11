import "server-only";

import { roleHasPermission } from "@/lib/auth/access-policy";
import { getPrisma } from "@/lib/prisma/client";
import { dateOnly, todayInZone } from "@/lib/operations/dates";
import { balanceMinor } from "@/lib/operations/money";
import { getOrganisationTimezone, propertyFilter, requireScopedAccess } from "./scope";

/** Today's operational picture. Each figure is null when the role cannot see it. */
export async function getOperationsSummaryForUser() {
  const context = await requireScopedAccess("properties.read");
  const { timezone, currency } = await getOrganisationTimezone(context.organisationId);
  const today = dateOnly(todayInZone(timezone));
  const prisma = getPrisma();
  const scope = { organisationId: context.organisationId, ...propertyFilter(context) };
  const can = (permission: Parameters<typeof roleHasPermission>[1]) => roleHasPermission(context.role, permission);

  const [arrivals, departures, inHouse, openTasks, outstanding, openEnquiries, units] = await Promise.all([
    can("reservations.read") ? prisma.reservation.count({ where: { ...scope, checkIn: today, status: { in: ["CONFIRMED", "TENTATIVE"] } } }) : null,
    can("reservations.read") ? prisma.reservation.count({ where: { ...scope, checkOut: today, status: "CHECKED_IN" } }) : null,
    can("reservations.read") ? prisma.reservation.count({ where: { ...scope, status: "CHECKED_IN" } }) : null,
    can("housekeeping.read") ? prisma.housekeepingTask.count({ where: { ...scope, status: { in: ["PENDING", "IN_PROGRESS"] }, scheduledOn: { lte: today } } }) : null,
    can("payments.read") ? prisma.reservation.findMany({ where: { ...scope, status: { in: ["CONFIRMED", "CHECKED_IN", "CHECKED_OUT"] }, totalAmount: { gt: 0 }, checkIn: { lte: today } }, select: { totalAmount: true, payments: { select: { kind: true, status: true, amount: true } } }, take: 2000 }) : null,
    can("enquiries.read") ? prisma.enquiry.count({ where: { organisationId: context.organisationId, status: { in: ["NEW", "CONTACTED", "QUOTED"] }, ...(context.propertyIds ? { OR: [{ propertyId: null }, { propertyId: { in: context.propertyIds } }] } : {}) } }) : null,
    can("reservations.read") ? prisma.unit.count({ where: { ...scope, status: { not: "ARCHIVED" } } }) : null,
  ]);

  const outstandingMinor = outstanding ? outstanding.reduce((sum, row) => sum + Math.max(balanceMinor(row.totalAmount, row.payments), 0), 0) : null;
  return {
    currency,
    arrivals, departures, inHouse, openTasks, openEnquiries, outstandingMinor,
    occupancy: units && inHouse !== null ? inHouse / units : null,
  };
}

/** Host-focused figures: portal calendar health, closed dates and guest records. */
export async function getHostSummaryForUser() {
  const context = await requireScopedAccess("properties.read");
  const { timezone } = await getOrganisationTimezone(context.organisationId);
  const todayIso = todayInZone(timezone);
  const today = dateOnly(todayIso);
  const in30 = new Date(today.getTime() + 30 * 86_400_000);
  const prisma = getPrisma();
  const scope = { organisationId: context.organisationId, ...propertyFilter(context) };
  const [feeds, feedErrors, closedToday, closuresNext30, guests] = await Promise.all([
    prisma.icalFeed.count({ where: { ...scope, enabled: true } }),
    prisma.icalFeed.count({ where: { ...scope, enabled: true, syncStatus: "ERROR" } }),
    prisma.calendarEvent.count({ where: { ...scope, status: { in: ["CONFIRMED", "TENTATIVE"] }, startsOn: { lte: today }, endsOn: { gt: today } } })
      .then(async (events) => events + await prisma.availabilityBlock.count({ where: { ...scope, status: "ACTIVE", startsOn: { lte: today }, endsOn: { gt: today } } })),
    prisma.calendarEvent.count({ where: { ...scope, status: { in: ["CONFIRMED", "TENTATIVE"] }, startsOn: { lt: in30 }, endsOn: { gt: today } } })
      .then(async (events) => events + await prisma.availabilityBlock.count({ where: { ...scope, status: "ACTIVE", startsOn: { lt: in30 }, endsOn: { gt: today } } })),
    prisma.guest.count({ where: { organisationId: context.organisationId } }).catch(() => null),
  ]);
  return { feeds, feedErrors, closedToday, closuresNext30, guests };
}
