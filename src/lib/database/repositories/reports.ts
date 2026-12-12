import "server-only";

import { getPrisma } from "@/lib/prisma/client";
import { dateOnly, toIsoDate } from "@/lib/operations/dates";
import { toMinor } from "@/lib/operations/money";
import { computeMetrics, groupMetrics, type ReportStay } from "@/lib/operations/reports";
import { reservationSources } from "@/lib/operations/reservations";
import { getOrganisationTimezone, listPropertyOptions, propertyFilter, requireScopedAccess } from "./scope";

export async function getReportForUser(input: { from: string; to: string; propertyId?: string }) {
  const context = await requireScopedAccess("reports.read");
  const prisma = getPrisma();
  const scope = { organisationId: context.organisationId, ...propertyFilter(context), ...(input.propertyId ? { AND: [{ propertyId: input.propertyId }] } : {}) };
  const [properties, reservations, payments, settings] = await Promise.all([
    listPropertyOptions(context),
    prisma.reservation.findMany({ where: { ...scope, checkIn: { lt: dateOnly(input.to) }, OR: [{ checkOut: { gt: dateOnly(input.from) } }, { checkIn: { gte: dateOnly(input.from) } }] }, select: { propertyId: true, unitId: true, source: true, status: true, checkIn: true, checkOut: true, totalAmount: true, currency: true }, take: 20_000 }),
    prisma.payment.groupBy({ by: ["method", "kind", "currency"], where: { ...scope, status: "RECORDED", paidOn: { gte: dateOnly(input.from), lt: dateOnly(input.to) } }, orderBy: { method: "asc" }, _sum: { amount: true } }),
    getOrganisationTimezone(context.organisationId),
  ]);
  const inScope = properties.filter((property) => !input.propertyId || property.id === input.propertyId);
  const unitCounts = Object.fromEntries(inScope.map((property) => [property.id, property.units.length]));
  const totalUnits = Object.values(unitCounts).reduce((sum, count) => sum + count, 0);
  const currencies = [...new Set(reservations.map((row) => row.currency))];
  const stays: ReportStay[] = reservations.map((row) => ({ propertyId: row.propertyId, unitId: row.unitId, source: row.source, status: row.status, checkIn: toIsoDate(row.checkIn), checkOut: toIsoDate(row.checkOut), totalMinor: toMinor(row.totalAmount) }));
  const names = Object.fromEntries(inScope.map((property) => [property.id, property.name]));

  const paymentByMethod = new Map<string, number>();
  let collectedMinor = 0;
  let refundedMinor = 0;
  for (const row of payments) {
    const sum = toMinor(row._sum?.amount ?? 0);
    if (row.kind === "REFUND") { refundedMinor += sum; paymentByMethod.set(row.method, (paymentByMethod.get(row.method) ?? 0) - sum); }
    else { collectedMinor += sum; paymentByMethod.set(row.method, (paymentByMethod.get(row.method) ?? 0) + sum); }
  }

  return {
    currency: currencies.length === 1 ? currencies[0] : settings.currency,
    mixedCurrencies: currencies.length > 1,
    properties: properties.map((property) => ({ id: property.id, name: property.name })),
    totalUnits,
    overall: computeMetrics(stays, totalUnits, input.from, input.to),
    byProperty: groupMetrics(stays, "propertyId", unitCounts, input.from, input.to).map((row) => ({ ...row, label: names[row.group] ?? "Archived property" })),
    bySource: groupMetrics(stays, "source", null, input.from, input.to).filter((row) => row.metrics.reservations || row.metrics.cancellations).map((row) => ({ ...row, label: reservationSources[row.group] ?? row.group })),
    payments: { collectedMinor, refundedMinor, netMinor: collectedMinor - refundedMinor, byMethod: [...paymentByMethod.entries()].map(([method, amountMinor]) => ({ method, amountMinor })).sort((left, right) => right.amountMinor - left.amountMinor) },
  };
}
