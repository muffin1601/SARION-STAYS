import "server-only";

import { randomInt } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import type { ReservationStatus } from "@/generated/prisma/enums";
import { getPrisma } from "@/lib/prisma/client";
import { addDays, dateOnly, optionalIsoDate, toIsoDate, todayInZone, zonedDateTimeToUtc } from "@/lib/operations/dates";
import { balanceMinor, minorToDecimalString, netCollectedMinor, toMinor } from "@/lib/operations/money";
import { generateReservationReference, isEditableReservation, isOverlapViolation, isUniqueViolation, nextReservationStatus, occupyingStatuses, type ReservationAction, type ReservationStatusValue } from "@/lib/operations/reservations";
import type { ReservationInput } from "@/lib/validations/operations";
import { writeAudit } from "./audit";
import { createGuestWithin, guestVisibility } from "./guests";
import { assertPropertyInScope, getOrganisationTimezone, listPropertyOptions, propertyFilter, requireScopedAccess, type ScopedContext } from "./scope";

const statusFromDb = (status: ReservationStatus) => status.toLowerCase() as ReservationStatusValue;
const overlapMessage = "Those dates overlap another reservation for this unit.";

type Db = Prisma.TransactionClient | ReturnType<typeof getPrisma>;

export async function getReservationFormOptionsForUser() {
  const context = await requireScopedAccess("reservations.write");
  return { properties: await listPropertyOptions(context) };
}

export type StayConflicts = {
  reservations: Array<{ id: string; reference: string; checkIn: string; checkOut: string }>;
  blocks: Array<{ id: string; reason: string; startsOn: string; endsOn: string }>;
  imported: Array<{ id: string; summary: string | null; startsOn: string; endsOn: string }>;
};

export async function findStayConflicts(db: Db, input: { organisationId: string; propertyId: string; unitId: string; checkIn: string; checkOut: string; excludeReservationId?: string }): Promise<StayConflicts> {
  const overlapsDates = { lt: dateOnly(input.checkOut) };
  const [reservations, blocks, imported] = await Promise.all([
    db.reservation.findMany({ where: { organisationId: input.organisationId, unitId: input.unitId, status: { in: [...occupyingStatuses] }, checkIn: overlapsDates, checkOut: { gt: dateOnly(input.checkIn) }, ...(input.excludeReservationId ? { id: { not: input.excludeReservationId } } : {}) }, select: { id: true, reference: true, checkIn: true, checkOut: true }, take: 10 }),
    db.availabilityBlock.findMany({ where: { organisationId: input.organisationId, propertyId: input.propertyId, status: "ACTIVE", OR: [{ unitId: input.unitId }, { unitId: null }], startsOn: overlapsDates, endsOn: { gt: dateOnly(input.checkIn) } }, select: { id: true, reason: true, startsOn: true, endsOn: true }, take: 10 }),
    db.calendarEvent.findMany({ where: { organisationId: input.organisationId, propertyId: input.propertyId, source: "EXTERNAL", status: { in: ["CONFIRMED", "TENTATIVE"] }, OR: [{ unitId: input.unitId }, { unitId: null }], startsOn: overlapsDates, endsOn: { gt: dateOnly(input.checkIn) } }, select: { id: true, summary: true, startsOn: true, endsOn: true }, take: 10 }),
  ]);
  return {
    reservations: reservations.map((row) => ({ id: row.id, reference: row.reference, checkIn: toIsoDate(row.checkIn), checkOut: toIsoDate(row.checkOut) })),
    blocks: blocks.map((row) => ({ id: row.id, reason: row.reason, startsOn: toIsoDate(row.startsOn), endsOn: toIsoDate(row.endsOn) })),
    imported: imported.map((row) => ({ id: row.id, summary: row.summary, startsOn: toIsoDate(row.startsOn), endsOn: toIsoDate(row.endsOn) })),
  };
}

function assertNoBlockingConflicts(conflicts: StayConflicts, allowImportedOverlap: boolean) {
  if (conflicts.reservations.length) throw new Error(`${overlapMessage} (${conflicts.reservations.map((row) => row.reference).join(", ")})`);
  if (conflicts.blocks.length) throw new Error(`The unit is blocked for part of this stay: ${conflicts.blocks[0].reason}.`);
  if (conflicts.imported.length && !allowImportedOverlap) throw new Error("These dates overlap availability imported from a channel calendar. If this reservation is that channel booking, tick “This is the imported channel booking” and save again.");
}

export async function checkReservationAvailabilityForUser(input: { propertyId: string; unitId: string; checkIn: string; checkOut: string; excludeReservationId?: string }) {
  const context = await requireScopedAccess("reservations.read");
  await assertPropertyInScope(context, input.propertyId, input.unitId);
  return findStayConflicts(getPrisma(), { organisationId: context.organisationId, ...input });
}

const viewFilters = (view: string, today: string): Prisma.ReservationWhereInput => {
  switch (view) {
    case "arrivals": return { checkIn: dateOnly(today), status: { in: ["CONFIRMED", "TENTATIVE"] } };
    case "departures": return { checkOut: dateOnly(today), status: "CHECKED_IN" };
    case "in_house": return { status: "CHECKED_IN" };
    case "upcoming": return { checkIn: { gte: dateOnly(today) }, status: { in: ["CONFIRMED", "TENTATIVE"] } };
    default: return {};
  }
};

export async function listReservationsForUser(input: { view?: string; search?: string; status?: string; propertyId?: string; page?: number }) {
  const context = await requireScopedAccess("reservations.read");
  const prisma = getPrisma();
  const { timezone } = await getOrganisationTimezone(context.organisationId);
  const today = todayInZone(timezone);
  const pageSize = 25;
  const page = Math.max(input.page ?? 1, 1);
  const term = input.search?.trim();
  const status = input.status && input.status !== "all" ? (input.status.toUpperCase() as ReservationStatus) : undefined;
  const where: Prisma.ReservationWhereInput = {
    organisationId: context.organisationId,
    ...propertyFilter(context),
    ...(input.propertyId ? { AND: [{ propertyId: input.propertyId }] } : {}),
    ...viewFilters(input.view ?? "upcoming", today),
    ...(status ? { status } : {}),
    ...(term ? { OR: [{ reference: { contains: term, mode: "insensitive" } }, { externalReference: { contains: term, mode: "insensitive" } }, { guest: { fullName: { contains: term, mode: "insensitive" } } }, { guest: { phone: { contains: term } } }, { guest: { email: { contains: term, mode: "insensitive" } } }] } : {}),
  };
  const orderBy: Prisma.ReservationOrderByWithRelationInput = input.view === "all" ? { checkIn: "desc" } : { checkIn: "asc" };
  const [rows, total] = await prisma.$transaction([
    prisma.reservation.findMany({ where, orderBy, skip: (page - 1) * pageSize, take: pageSize, select: { id: true, reference: true, status: true, source: true, checkIn: true, checkOut: true, adults: true, children: true, currency: true, totalAmount: true, guest: { select: { id: true, fullName: true, phone: true, isVip: true } }, property: { select: { name: true } }, unit: { select: { name: true } }, payments: { select: { kind: true, status: true, amount: true } } } }),
    prisma.reservation.count({ where }),
  ]);
  return {
    today, total, page, pageSize, properties: (await listPropertyOptions(context)).map((property) => ({ id: property.id, name: property.name })),
    items: rows.map((row) => ({ id: row.id, reference: row.reference, status: statusFromDb(row.status), source: row.source, checkIn: toIsoDate(row.checkIn), checkOut: toIsoDate(row.checkOut), guests: row.adults + row.children, currency: row.currency, totalMinor: toMinor(row.totalAmount), balanceMinor: balanceMinor(row.totalAmount, row.payments), guest: row.guest, property: row.property.name, unit: row.unit.name })),
  };
}

export async function getReservationForUser(id: string) {
  const context = await requireScopedAccess("reservations.read");
  const row = await getPrisma().reservation.findFirst({
    where: { id, organisationId: context.organisationId, ...propertyFilter(context) },
    include: {
      guest: true,
      property: { select: { id: true, name: true, timezone: true, defaultCheckIn: true, defaultCheckOut: true } },
      unit: { select: { id: true, name: true, code: true } },
      payments: { orderBy: [{ paidOn: "desc" }, { createdAt: "desc" }], include: { recordedBy: { select: { fullName: true, email: true } } } },
      reminders: { orderBy: { dueAt: "asc" }, select: { id: true, title: true, dueAt: true, status: true, category: true } },
      housekeepingTasks: { orderBy: { scheduledOn: "asc" }, select: { id: true, title: true, scheduledOn: true, status: true, taskType: true } },
      enquiries: { select: { id: true, name: true }, take: 1 },
      createdBy: { select: { fullName: true, email: true } },
    },
  });
  if (!row) return null;
  const status = statusFromDb(row.status);
  return {
    permissions: { canWrite: context.role !== "HOUSEKEEPING", canVoid: ["OWNER", "ADMINISTRATOR", "PROPERTY_MANAGER"].includes(context.role) },
    today: todayInZone(row.property.timezone),
    reservation: {
      id: row.id, reference: row.reference, status, source: row.source, externalReference: row.externalReference,
      checkIn: toIsoDate(row.checkIn), checkOut: toIsoDate(row.checkOut), adults: row.adults, children: row.children,
      currency: row.currency, totalMinor: toMinor(row.totalAmount), paidMinor: netCollectedMinor(row.payments), balanceMinor: balanceMinor(row.totalAmount, row.payments),
      paymentDueOn: optionalIsoDate(row.paymentDueOn), specialRequests: row.specialRequests, internalNotes: row.internalNotes,
      checkedInAt: row.checkedInAt?.toISOString() ?? null, checkedOutAt: row.checkedOutAt?.toISOString() ?? null, cancelledAt: row.cancelledAt?.toISOString() ?? null, cancellationReason: row.cancellationReason,
      createdAt: row.createdAt.toISOString(), createdBy: row.createdBy?.fullName || row.createdBy?.email || null, editable: isEditableReservation(status),
      property: { id: row.property.id, name: row.property.name, timezone: row.property.timezone, checkInTime: row.property.defaultCheckIn.toISOString().slice(11, 16), checkOutTime: row.property.defaultCheckOut.toISOString().slice(11, 16) },
      unit: row.unit,
      enquiry: row.enquiries[0] ?? null,
    },
    guest: { id: row.guest.id, fullName: row.guest.fullName, email: row.guest.email, phone: row.guest.phone, isVip: row.guest.isVip, idType: row.guest.idType, idNumber: row.guest.idNumber, notes: row.guest.notes },
    payments: row.payments.map((payment) => ({ id: payment.id, kind: payment.kind.toLowerCase(), status: payment.status.toLowerCase(), method: payment.method, amountMinor: toMinor(payment.amount), currency: payment.currency, paidOn: toIsoDate(payment.paidOn), reference: payment.reference, notes: payment.notes, voidReason: payment.voidReason, recordedBy: payment.recordedBy?.fullName || payment.recordedBy?.email || null })),
    reminders: row.reminders.map((reminder) => ({ id: reminder.id, title: reminder.title, dueAt: reminder.dueAt.toISOString(), status: reminder.status.toLowerCase(), category: reminder.category })),
    tasks: row.housekeepingTasks.map((task) => ({ id: task.id, title: task.title, scheduledOn: toIsoDate(task.scheduledOn), status: task.status.toLowerCase(), taskType: task.taskType })),
  };
}

export async function getReservationForEditForUser(id: string) {
  const context = await requireScopedAccess("reservations.write");
  const row = await getPrisma().reservation.findFirst({ where: { id, organisationId: context.organisationId, ...propertyFilter(context) }, include: { guest: { select: { id: true, fullName: true, email: true, phone: true, isVip: true } } } });
  if (!row) return null;
  return {
    properties: await listPropertyOptions(context),
    reservation: { id: row.id, reference: row.reference, status: statusFromDb(row.status), propertyId: row.propertyId, unitId: row.unitId, guest: row.guest, checkIn: toIsoDate(row.checkIn), checkOut: toIsoDate(row.checkOut), adults: row.adults, children: row.children, source: row.source, externalReference: row.externalReference ?? "", totalAmount: (toMinor(row.totalAmount) / 100).toFixed(2), paymentDueOn: optionalIsoDate(row.paymentDueOn) ?? "", specialRequests: row.specialRequests ?? "", internalNotes: row.internalNotes ?? "" },
  };
}

/** Creates or refreshes the reservation's automatic reminders and turnover task. */
async function syncAutomations(tx: Prisma.TransactionClient, context: ScopedContext, reservation: { id: string; reference: string; propertyId: string; unitId: string; checkIn: string; checkOut: string; paymentDueOn?: string | null; balanceMinor: number; timezone: string }) {
  const now = new Date();
  const preArrival = zonedDateTimeToUtc(addDays(reservation.checkIn, -1), "10:00", reservation.timezone);
  const preArrivalDue = preArrival > now ? preArrival : now;
  const reminderBase = { organisationId: context.organisationId, propertyId: reservation.propertyId, reservationId: reservation.id, createdById: context.userId };

  await tx.reminder.upsert({
    where: { reservationId_autoKey: { reservationId: reservation.id, autoKey: "pre_arrival" } },
    create: { ...reminderBase, autoKey: "pre_arrival", category: "arrival", title: `Prepare arrival for ${reservation.reference}`, notes: "Confirm arrival time, room readiness and any special requests.", dueAt: preArrivalDue },
    update: { dueAt: preArrivalDue },
  });

  const paymentKey = { reservationId_autoKey: { reservationId: reservation.id, autoKey: "balance_due" } };
  if (reservation.paymentDueOn && reservation.balanceMinor > 0) {
    const due = zonedDateTimeToUtc(reservation.paymentDueOn, "10:00", reservation.timezone);
    await tx.reminder.upsert({
      where: paymentKey,
      create: { ...reminderBase, autoKey: "balance_due", category: "payment", title: `Collect balance for ${reservation.reference}`, dueAt: due },
      update: { dueAt: due, status: "OPEN", completedAt: null, completedById: null },
    });
  } else {
    await tx.reminder.updateMany({ where: { reservationId: reservation.id, autoKey: "balance_due", status: "OPEN" }, data: { status: "DONE", completedAt: now, completedById: context.userId } });
  }

  await tx.housekeepingTask.upsert({
    where: { reservationId_autoKey: { reservationId: reservation.id, autoKey: "turnover" } },
    create: { organisationId: context.organisationId, propertyId: reservation.propertyId, unitId: reservation.unitId, reservationId: reservation.id, autoKey: "turnover", taskType: "turnover", title: `Turnover after ${reservation.reference}`, scheduledOn: dateOnly(reservation.checkOut), createdById: context.userId },
    update: { unitId: reservation.unitId, scheduledOn: dateOnly(reservation.checkOut) },
  });
}

async function resolveGuest(tx: Prisma.TransactionClient, context: ScopedContext, input: ReservationInput) {
  if (input.guestId) {
    const guest = await tx.guest.findFirst({ where: { AND: [{ id: input.guestId }, guestVisibility(context)] }, select: { id: true } });
    if (!guest) throw new Error("Guest not found.");
    return guest.id;
  }
  const created = await createGuestWithin(tx, context, { fullName: input.guestName!, email: input.guestEmail, phone: input.guestPhone, isVip: false, marketingOptIn: false });
  return created.id;
}

export async function createReservationForUser(input: ReservationInput) {
  const context = await requireScopedAccess("reservations.write");
  const property = await assertPropertyInScope(context, input.propertyId, input.unitId);
  const prisma = getPrisma();
  const conflicts = await findStayConflicts(prisma, { organisationId: context.organisationId, propertyId: input.propertyId, unitId: input.unitId, checkIn: input.checkIn, checkOut: input.checkOut });
  assertNoBlockingConflicts(conflicts, input.allowImportedOverlap);

  if (input.enquiryId) {
    const enquiry = await prisma.enquiry.findFirst({ where: { id: input.enquiryId, organisationId: context.organisationId }, select: { status: true } });
    if (!enquiry) throw new Error("Enquiry not found.");
    if (enquiry.status === "CONVERTED") throw new Error("This enquiry has already been converted to a reservation.");
  }

  const totalMinor = toMinor(input.totalAmount);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const reference = generateReservationReference(randomInt);
    try {
      return await prisma.$transaction(async (tx) => {
        const guestId = await resolveGuest(tx, context, input);
        const event = await tx.calendarEvent.create({ data: { organisationId: context.organisationId, propertyId: input.propertyId, unitId: input.unitId, source: "INTERNAL", status: input.status === "tentative" ? "TENTATIVE" : "CONFIRMED", summary: `Reservation ${reference}`, startsOn: dateOnly(input.checkIn), endsOn: dateOnly(input.checkOut) }, select: { id: true } });
        const reservation = await tx.reservation.create({
          data: {
            organisationId: context.organisationId, propertyId: input.propertyId, unitId: input.unitId, guestId, calendarEventId: event.id, reference,
            status: input.status === "tentative" ? "TENTATIVE" : "CONFIRMED", source: input.source, externalReference: input.externalReference ?? null,
            checkIn: dateOnly(input.checkIn), checkOut: dateOnly(input.checkOut), adults: input.adults, children: input.children,
            currency: property.currency, totalAmount: minorToDecimalString(totalMinor), paymentDueOn: input.paymentDueOn ? dateOnly(input.paymentDueOn) : null,
            specialRequests: input.specialRequests ?? null, internalNotes: input.internalNotes ?? null, createdById: context.userId, updatedById: context.userId,
          },
          select: { id: true },
        });
        await syncAutomations(tx, context, { id: reservation.id, reference, propertyId: input.propertyId, unitId: input.unitId, checkIn: input.checkIn, checkOut: input.checkOut, paymentDueOn: input.paymentDueOn, balanceMinor: totalMinor, timezone: property.timezone });
        if (input.enquiryId) {
          await tx.enquiry.update({ where: { id: input.enquiryId }, data: { status: "CONVERTED", reservationId: reservation.id, guestId } });
          await tx.reminder.updateMany({ where: { enquiryId: input.enquiryId, status: "OPEN" }, data: { status: "DONE", completedAt: new Date(), completedById: context.userId } });
        }
        await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "reservation.created", entityType: "reservation", entityId: reservation.id, metadata: { reference, propertyId: input.propertyId, unitId: input.unitId, checkIn: input.checkIn, checkOut: input.checkOut, source: input.source, importedOverlap: Boolean(conflicts.imported.length) } });
        return { id: reservation.id, reference };
      });
    } catch (error) {
      if (isOverlapViolation(error)) throw new Error(overlapMessage);
      if (isUniqueViolation(error, "reference") && attempt < 3) continue;
      throw error;
    }
  }
  throw new Error("A reservation reference could not be generated. Please try again.");
}

export async function updateReservationForUser(id: string, input: ReservationInput) {
  const context = await requireScopedAccess("reservations.write");
  const prisma = getPrisma();
  const existing = await prisma.reservation.findFirst({ where: { id, organisationId: context.organisationId, ...propertyFilter(context) }, include: { payments: { select: { kind: true, status: true, amount: true } }, property: { select: { timezone: true } } } });
  if (!existing) throw new Error("Reservation not found.");
  const status = statusFromDb(existing.status);
  if (!isEditableReservation(status)) throw new Error(`A ${status.replace("_", " ")} reservation can no longer be edited.`);
  if (input.propertyId !== existing.propertyId) throw new Error("Move a reservation to another property by cancelling it and creating a new one.");
  if (status === "checked_in" && input.checkIn !== toIsoDate(existing.checkIn)) throw new Error("The arrival date cannot change after check-in.");
  await assertPropertyInScope(context, input.propertyId, input.unitId);
  const conflicts = await findStayConflicts(prisma, { organisationId: context.organisationId, propertyId: input.propertyId, unitId: input.unitId, checkIn: input.checkIn, checkOut: input.checkOut, excludeReservationId: id });
  // Imported events already accepted at creation stay acceptable unless the unit or dates change.
  const unchangedStay = input.unitId === existing.unitId && input.checkIn === toIsoDate(existing.checkIn) && input.checkOut === toIsoDate(existing.checkOut);
  assertNoBlockingConflicts(conflicts, input.allowImportedOverlap || unchangedStay);
  const totalMinor = toMinor(input.totalAmount);
  const nextStatus = status === "checked_in" ? "CHECKED_IN" : input.status === "tentative" ? "TENTATIVE" : "CONFIRMED";
  try {
    return await prisma.$transaction(async (tx) => {
      const guestId = await resolveGuest(tx, context, input);
      if (existing.calendarEventId) {
        await tx.calendarEvent.update({ where: { id: existing.calendarEventId }, data: { unitId: input.unitId, startsOn: dateOnly(input.checkIn), endsOn: dateOnly(input.checkOut), status: nextStatus === "TENTATIVE" ? "TENTATIVE" : "CONFIRMED" } });
      }
      await tx.reservation.update({
        where: { id },
        data: { unitId: input.unitId, guestId, status: nextStatus, source: input.source, externalReference: input.externalReference ?? null, checkIn: dateOnly(input.checkIn), checkOut: dateOnly(input.checkOut), adults: input.adults, children: input.children, totalAmount: minorToDecimalString(totalMinor), paymentDueOn: input.paymentDueOn ? dateOnly(input.paymentDueOn) : null, specialRequests: input.specialRequests ?? null, internalNotes: input.internalNotes ?? null, updatedById: context.userId },
      });
      await syncAutomations(tx, context, { id, reference: existing.reference, propertyId: existing.propertyId, unitId: input.unitId, checkIn: input.checkIn, checkOut: input.checkOut, paymentDueOn: input.paymentDueOn, balanceMinor: totalMinor - netCollectedMinor(existing.payments), timezone: existing.property.timezone });
      await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "reservation.updated", entityType: "reservation", entityId: id, metadata: { checkIn: input.checkIn, checkOut: input.checkOut, unitId: input.unitId, totalAmount: minorToDecimalString(totalMinor) } });
      return { id };
    });
  } catch (error) {
    if (isOverlapViolation(error)) throw new Error(overlapMessage);
    throw error;
  }
}

export async function transitionReservationForUser(input: { id: string; action: ReservationAction; reason?: string }) {
  const context = await requireScopedAccess("reservations.write");
  const prisma = getPrisma();
  const existing = await prisma.reservation.findFirst({ where: { id: input.id, organisationId: context.organisationId, ...propertyFilter(context) }, include: { property: { select: { timezone: true } } } });
  if (!existing) throw new Error("Reservation not found.");
  const today = todayInZone(existing.property.timezone);
  const checkIn = toIsoDate(existing.checkIn);
  const checkOut = toIsoDate(existing.checkOut);
  const next = nextReservationStatus(statusFromDb(existing.status), input.action, { today, checkIn });
  if (input.action === "cancel" && !input.reason) throw new Error("Give a cancellation reason.");
  const now = new Date();

  return prisma.$transaction(async (tx) => {
    const data: Prisma.ReservationUpdateInput = { status: next.toUpperCase() as ReservationStatus, updatedBy: { connect: { id: context.userId } } };
    let eventUpdate: Prisma.CalendarEventUpdateInput | null = null;
    if (input.action === "confirm") eventUpdate = { status: "CONFIRMED" };
    if (input.action === "check_in") data.checkedInAt = now;
    if (input.action === "check_out") {
      data.checkedOutAt = now;
      // Early departure releases the remaining nights back to inventory.
      if (today < checkOut && today > checkIn) {
        data.checkOut = dateOnly(today);
        eventUpdate = { endsOn: dateOnly(today) };
      }
      await tx.housekeepingTask.updateMany({ where: { reservationId: input.id, autoKey: "turnover", status: "PENDING" }, data: { scheduledOn: dateOnly(today < checkOut ? today : checkOut) } });
    }
    if (input.action === "cancel" || input.action === "no_show") {
      data.cancelledAt = now;
      data.cancellationReason = input.reason ?? (input.action === "no_show" ? "Guest did not arrive" : null);
      eventUpdate = { status: "CANCELLED" };
      await tx.reminder.updateMany({ where: { reservationId: input.id, autoKey: { not: null }, status: "OPEN" }, data: { status: "DISMISSED", completedAt: now, completedById: context.userId } });
      await tx.housekeepingTask.updateMany({ where: { reservationId: input.id, autoKey: "turnover", status: "PENDING" }, data: { status: "CANCELLED" } });
    }
    if (input.action === "check_in") {
      await tx.reminder.updateMany({ where: { reservationId: input.id, autoKey: "pre_arrival", status: "OPEN" }, data: { status: "DONE", completedAt: now, completedById: context.userId } });
    }
    await tx.reservation.update({ where: { id: input.id }, data });
    if (eventUpdate && existing.calendarEventId) await tx.calendarEvent.update({ where: { id: existing.calendarEventId }, data: eventUpdate });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: `reservation.${input.action}`, entityType: "reservation", entityId: input.id, metadata: { from: existing.status.toLowerCase(), to: next, ...(input.reason ? { reason: input.reason } : {}) } });
    return { status: next };
  });
}
