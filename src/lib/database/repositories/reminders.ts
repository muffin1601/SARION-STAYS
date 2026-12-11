import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma/client";
import { addDays, todayInZone, zonedDateTimeToUtc } from "@/lib/operations/dates";
import type { ReminderInput } from "@/lib/validations/operations";
import { writeAudit } from "./audit";
import { assertAssignableUser, assertPropertyInScope, getOrganisationTimezone, listAssignableStaff, listPropertyOptions, requireScopedAccess, type ScopedContext } from "./scope";

function reminderVisibility(context: ScopedContext): Prisma.ReminderWhereInput {
  const base = { organisationId: context.organisationId };
  if (context.role === "HOUSEKEEPING") return { ...base, assignedToId: context.userId };
  if (!context.propertyIds) return base;
  return { ...base, OR: [{ assignedToId: context.userId }, { propertyId: null }, { propertyId: { in: context.propertyIds } }] };
}

export async function listRemindersForUser(input: { tab?: string; mine?: boolean }) {
  const context = await requireScopedAccess("reminders.read");
  const { timezone } = await getOrganisationTimezone(context.organisationId);
  const today = todayInZone(timezone);
  const startOfToday = zonedDateTimeToUtc(today, "00:00", timezone);
  const startOfTomorrow = zonedDateTimeToUtc(addDays(today, 1), "00:00", timezone);
  const now = new Date();
  const tab = input.tab ?? "due";
  const tabFilter: Prisma.ReminderWhereInput =
    tab === "done" ? { status: { in: ["DONE", "DISMISSED"] } }
      : tab === "upcoming" ? { status: "OPEN", dueAt: { gte: startOfTomorrow } }
        : tab === "today" ? { status: "OPEN", dueAt: { gte: startOfToday, lt: startOfTomorrow } }
          : { status: "OPEN", dueAt: { lt: startOfTomorrow } };
  const where: Prisma.ReminderWhereInput = { AND: [reminderVisibility(context), tabFilter, ...(input.mine ? [{ assignedToId: context.userId }] : [])] };
  const prisma = getPrisma();
  const [rows, overdue, dueToday, upcoming] = await prisma.$transaction([
    prisma.reminder.findMany({ where, orderBy: tab === "done" ? { completedAt: "desc" } : { dueAt: "asc" }, take: 200, select: { id: true, title: true, notes: true, category: true, dueAt: true, status: true, completedAt: true, assignedToId: true, assignedTo: { select: { fullName: true, email: true } }, property: { select: { name: true } }, reservation: { select: { id: true, reference: true } }, enquiry: { select: { id: true, name: true } } } }),
    prisma.reminder.count({ where: { AND: [reminderVisibility(context), { status: "OPEN", dueAt: { lt: now } }] } }),
    prisma.reminder.count({ where: { AND: [reminderVisibility(context), { status: "OPEN", dueAt: { gte: startOfToday, lt: startOfTomorrow } }] } }),
    prisma.reminder.count({ where: { AND: [reminderVisibility(context), { status: "OPEN", dueAt: { gte: startOfTomorrow } }] } }),
  ]);
  return {
    timezone,
    canWrite: context.role !== "HOUSEKEEPING",
    userId: context.userId,
    counts: { overdue, dueToday, upcoming },
    items: rows.map((row) => ({ id: row.id, title: row.title, notes: row.notes, category: row.category, dueAt: row.dueAt.toISOString(), overdue: row.status === "OPEN" && row.dueAt < now, status: row.status.toLowerCase(), completedAt: row.completedAt?.toISOString() ?? null, assignedToId: row.assignedToId, assignedTo: row.assignedTo?.fullName || row.assignedTo?.email || null, property: row.property?.name ?? null, reservation: row.reservation, enquiry: row.enquiry })),
  };
}

export async function getReminderFormOptionsForUser() {
  const context = await requireScopedAccess("reminders.write");
  const [properties, staff, settings] = await Promise.all([listPropertyOptions(context), listAssignableStaff(context.organisationId), getOrganisationTimezone(context.organisationId)]);
  return { properties: properties.map((property) => ({ id: property.id, name: property.name })), staff, today: todayInZone(settings.timezone) };
}

export async function createReminderForUser(input: ReminderInput) {
  const context = await requireScopedAccess("reminders.write");
  if (input.propertyId) await assertPropertyInScope(context, input.propertyId);
  await assertAssignableUser(context.organisationId, input.assignedToId);
  let propertyId = input.propertyId ?? null;
  if (input.reservationId) {
    const reservation = await getPrisma().reservation.findFirst({ where: { id: input.reservationId, organisationId: context.organisationId, ...(context.propertyIds ? { propertyId: { in: context.propertyIds } } : {}) }, select: { propertyId: true } });
    if (!reservation) throw new Error("Reservation not found.");
    propertyId = reservation.propertyId;
  }
  const { timezone } = await getOrganisationTimezone(context.organisationId);
  return getPrisma().$transaction(async (tx) => {
    const reminder = await tx.reminder.create({ data: { organisationId: context.organisationId, propertyId, reservationId: input.reservationId ?? null, title: input.title, notes: input.notes ?? null, category: input.category, dueAt: zonedDateTimeToUtc(input.dueOn, input.dueTime, timezone), assignedToId: input.assignedToId ?? null, createdById: context.userId }, select: { id: true } });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "reminder.created", entityType: "reminder", entityId: reminder.id });
    return reminder;
  });
}

export async function setReminderStatusForUser(id: string, status: "open" | "done" | "dismissed") {
  const context = await requireScopedAccess("reminders.read");
  const prisma = getPrisma();
  const reminder = await prisma.reminder.findFirst({ where: { AND: [{ id }, reminderVisibility(context)] }, select: { id: true, assignedToId: true } });
  if (!reminder) throw new Error("Reminder not found.");
  const canWrite = context.role !== "HOUSEKEEPING";
  if (!canWrite && reminder.assignedToId !== context.userId) throw new Error("You can only update reminders assigned to you.");
  return prisma.$transaction(async (tx) => {
    await tx.reminder.update({ where: { id }, data: status === "open" ? { status: "OPEN", completedAt: null, completedById: null } : { status: status === "done" ? "DONE" : "DISMISSED", completedAt: new Date(), completedById: context.userId } });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: `reminder.${status}`, entityType: "reminder", entityId: id });
    return { id };
  });
}

/** Header bell: open reminders due now or earlier. Returns 0 when unavailable. */
export async function countDueRemindersForUser() {
  try {
    const context = await requireScopedAccess("reminders.read");
    return await getPrisma().reminder.count({ where: { AND: [reminderVisibility(context), { status: "OPEN", dueAt: { lte: new Date() } }] } });
  } catch {
    return 0;
  }
}
