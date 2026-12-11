import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma/client";
import { dateOnly, toIsoDate, todayInZone } from "@/lib/operations/dates";
import { balanceMinor, minorToDecimalString, toMinor } from "@/lib/operations/money";
import type { PaymentInput } from "@/lib/validations/operations";
import { writeAudit } from "./audit";
import { getOrganisationTimezone, listPropertyOptions, propertyFilter, requireScopedAccess } from "./scope";

async function refreshBalanceReminder(tx: Prisma.TransactionClient, reservationId: string, userId: string) {
  const reservation = await tx.reservation.findUnique({ where: { id: reservationId }, select: { totalAmount: true, payments: { select: { kind: true, status: true, amount: true } } } });
  if (!reservation) return;
  const balance = balanceMinor(reservation.totalAmount, reservation.payments);
  if (balance <= 0) {
    await tx.reminder.updateMany({ where: { reservationId, autoKey: "balance_due", status: "OPEN" }, data: { status: "DONE", completedAt: new Date(), completedById: userId } });
  } else {
    await tx.reminder.updateMany({ where: { reservationId, autoKey: "balance_due", status: "DONE" }, data: { status: "OPEN", completedAt: null, completedById: null } });
  }
}

export async function recordPaymentForUser(input: PaymentInput) {
  const context = await requireScopedAccess("payments.write");
  const prisma = getPrisma();
  const reservation = await prisma.reservation.findFirst({ where: { id: input.reservationId, organisationId: context.organisationId, ...propertyFilter(context) }, select: { id: true, propertyId: true, currency: true, status: true, reference: true, totalAmount: true, payments: { select: { kind: true, status: true, amount: true } } } });
  if (!reservation) throw new Error("Reservation not found.");
  const amountMinor = toMinor(input.amount);
  if (input.kind === "refund") {
    const collected = toMinor(reservation.totalAmount) - balanceMinor(reservation.totalAmount, reservation.payments);
    if (amountMinor > collected) throw new Error("A refund cannot exceed the amount collected for this reservation.");
  }
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.create({
      data: { organisationId: context.organisationId, propertyId: reservation.propertyId, reservationId: reservation.id, kind: input.kind === "refund" ? "REFUND" : "PAYMENT", method: input.method, amount: minorToDecimalString(amountMinor), currency: reservation.currency, paidOn: dateOnly(input.paidOn), reference: input.reference ?? null, notes: input.notes ?? null, recordedById: context.userId },
      select: { id: true },
    });
    await refreshBalanceReminder(tx, reservation.id, context.userId);
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: input.kind === "refund" ? "payment.refunded" : "payment.recorded", entityType: "payment", entityId: payment.id, metadata: { reservationId: reservation.id, reference: reservation.reference, amount: minorToDecimalString(amountMinor), method: input.method } });
    return payment;
  });
}

export async function voidPaymentForUser(input: { id: string; reason: string }) {
  const context = await requireScopedAccess("payments.void");
  const prisma = getPrisma();
  const payment = await prisma.payment.findFirst({ where: { id: input.id, organisationId: context.organisationId, ...propertyFilter(context) }, select: { id: true, status: true, reservationId: true, amount: true } });
  if (!payment) throw new Error("Payment not found.");
  if (payment.status === "VOID") throw new Error("This payment is already void.");
  return prisma.$transaction(async (tx) => {
    await tx.payment.update({ where: { id: input.id }, data: { status: "VOID", voidedAt: new Date(), voidReason: input.reason } });
    await refreshBalanceReminder(tx, payment.reservationId, context.userId);
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "payment.voided", entityType: "payment", entityId: input.id, metadata: { reservationId: payment.reservationId, amount: payment.amount.toString(), reason: input.reason } });
    return { id: input.id };
  });
}

export async function listPaymentsForUser(input: { from: string; to: string; propertyId?: string; method?: string; page?: number }) {
  const context = await requireScopedAccess("payments.read");
  const prisma = getPrisma();
  const pageSize = 50;
  const page = Math.max(input.page ?? 1, 1);
  const where: Prisma.PaymentWhereInput = {
    organisationId: context.organisationId,
    ...propertyFilter(context),
    ...(input.propertyId ? { AND: [{ propertyId: input.propertyId }] } : {}),
    ...(input.method && input.method !== "all" ? { method: input.method } : {}),
    paidOn: { gte: dateOnly(input.from), lt: dateOnly(input.to) },
  };
  const [rows, total, totals] = await prisma.$transaction([
    prisma.payment.findMany({ where, orderBy: [{ paidOn: "desc" }, { createdAt: "desc" }], skip: (page - 1) * pageSize, take: pageSize, select: { id: true, kind: true, status: true, method: true, amount: true, currency: true, paidOn: true, reference: true, reservation: { select: { id: true, reference: true, guest: { select: { fullName: true } } } }, property: { select: { name: true } } } }),
    prisma.payment.count({ where }),
    prisma.payment.groupBy({ by: ["kind", "currency"], where: { ...where, status: "RECORDED" }, orderBy: { kind: "asc" }, _sum: { amount: true } }),
  ]);
  const summary = new Map<string, { collectedMinor: number; refundedMinor: number }>();
  for (const row of totals) {
    const current = summary.get(row.currency) ?? { collectedMinor: 0, refundedMinor: 0 };
    const sum = toMinor(row._sum?.amount ?? 0);
    if (row.kind === "REFUND") current.refundedMinor += sum; else current.collectedMinor += sum;
    summary.set(row.currency, current);
  }
  const { timezone } = await getOrganisationTimezone(context.organisationId);
  return {
    total, page, pageSize, today: todayInZone(timezone), properties: (await listPropertyOptions(context)).map((property) => ({ id: property.id, name: property.name })),
    totals: [...summary.entries()].map(([currency, value]) => ({ currency, ...value, netMinor: value.collectedMinor - value.refundedMinor })),
    items: rows.map((row) => ({ id: row.id, kind: row.kind.toLowerCase(), status: row.status.toLowerCase(), method: row.method, amountMinor: toMinor(row.amount), currency: row.currency, paidOn: toIsoDate(row.paidOn), reference: row.reference, reservationId: row.reservation.id, reservationReference: row.reservation.reference, guest: row.reservation.guest.fullName, property: row.property.name })),
  };
}

/** Reservations still owing money, oldest arrival first. */
export async function listOutstandingForUser(input: { propertyId?: string }) {
  const context = await requireScopedAccess("payments.read");
  const { timezone } = await getOrganisationTimezone(context.organisationId);
  const rows = await getPrisma().reservation.findMany({
    where: { organisationId: context.organisationId, ...propertyFilter(context), ...(input.propertyId ? { AND: [{ propertyId: input.propertyId }] } : {}), status: { in: ["TENTATIVE", "CONFIRMED", "CHECKED_IN", "CHECKED_OUT"] }, totalAmount: { gt: 0 } },
    orderBy: { checkIn: "asc" },
    take: 500,
    select: { id: true, reference: true, status: true, checkIn: true, checkOut: true, currency: true, totalAmount: true, paymentDueOn: true, guest: { select: { fullName: true, phone: true } }, property: { select: { name: true } }, payments: { select: { kind: true, status: true, amount: true } } },
  });
  const today = todayInZone(timezone);
  return rows
    .map((row) => ({ id: row.id, reference: row.reference, status: row.status.toLowerCase(), checkIn: toIsoDate(row.checkIn), checkOut: toIsoDate(row.checkOut), currency: row.currency, totalMinor: toMinor(row.totalAmount), balanceMinor: balanceMinor(row.totalAmount, row.payments), paymentDueOn: row.paymentDueOn ? toIsoDate(row.paymentDueOn) : null, guest: row.guest.fullName, phone: row.guest.phone, property: row.property.name }))
    .filter((row) => row.balanceMinor > 0)
    .map((row) => ({ ...row, overdue: Boolean((row.paymentDueOn && row.paymentDueOn < today) || row.checkOut <= today) }));
}
