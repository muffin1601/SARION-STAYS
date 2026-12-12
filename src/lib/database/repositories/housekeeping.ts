import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import type { HousekeepingStatus, TaskPriority } from "@/generated/prisma/enums";
import { getPrisma } from "@/lib/prisma/client";
import { dateOnly, toIsoDate, todayInZone } from "@/lib/operations/dates";
import type { HousekeepingTaskInput } from "@/lib/validations/operations";
import { writeAudit } from "./audit";
import { assertAssignableUser, assertPropertyInScope, getOrganisationTimezone, listAssignableStaff, listPropertyOptions, propertyFilter, requireScopedAccess } from "./scope";

const priorityRank: Record<TaskPriority, number> = { URGENT: 0, HIGH: 1, NORMAL: 2, LOW: 3 };

export type HousekeepingView = "today" | "upcoming" | "pending" | "completed";

/**
 * Today: everything for today plus anything still open from earlier days. Upcoming: open tasks after today.
 * Pending: every open task. Completed: the most recent finished tasks.
 */
export async function listHousekeepingForUser(input: { view?: string }) {
  const context = await requireScopedAccess("housekeeping.read");
  const { timezone } = await getOrganisationTimezone(context.organisationId);
  const today = todayInZone(timezone);
  const view: HousekeepingView = input.view === "upcoming" || input.view === "pending" || input.view === "completed" ? input.view : "today";
  const open = { status: { in: ["PENDING", "IN_PROGRESS"] as HousekeepingStatus[] } };
  const day = dateOnly(today);
  const filters: Record<HousekeepingView, Prisma.HousekeepingTaskWhereInput> = {
    today: { OR: [{ scheduledOn: day, status: { not: "CANCELLED" } }, { scheduledOn: { lt: day }, ...open }] },
    upcoming: { scheduledOn: { gt: day }, ...open },
    pending: open,
    completed: { status: "COMPLETED" },
  };
  const where: Prisma.HousekeepingTaskWhereInput = { organisationId: context.organisationId, ...propertyFilter(context), ...filters[view] };
  const prisma = getPrisma();
  const canManage = context.role !== "HOUSEKEEPING" && context.role !== "FRONT_DESK";
  const [rows, properties, staff, counts] = await Promise.all([
    prisma.housekeepingTask.findMany({ where, orderBy: view === "completed" ? [{ completedAt: "desc" }] : [{ scheduledOn: "asc" }, { createdAt: "asc" }], take: view === "completed" ? 100 : 300, select: { id: true, title: true, taskType: true, priority: true, status: true, scheduledOn: true, notes: true, completionNotes: true, assignedToId: true, completedAt: true, assignedTo: { select: { fullName: true, email: true } }, property: { select: { id: true, name: true } }, unit: { select: { name: true, code: true } }, reservation: { select: { id: true, reference: true, guest: { select: { fullName: true } } } } } }),
    listPropertyOptions(context),
    canManage ? listAssignableStaff(context.organisationId, ["HOUSEKEEPING", "PROPERTY_MANAGER", "FRONT_DESK", "ADMINISTRATOR", "OWNER"]) : Promise.resolve([]),
    Promise.all((Object.keys(filters) as HousekeepingView[]).filter((key) => key !== "completed").map(async (key) => [key, await prisma.housekeepingTask.count({ where: { organisationId: context.organisationId, ...propertyFilter(context), ...filters[key] } })] as const)),
  ]);
  const items = rows
    .map((row) => ({ id: row.id, title: row.title, taskType: row.taskType, priority: row.priority.toLowerCase(), status: row.status.toLowerCase(), scheduledOn: toIsoDate(row.scheduledOn), overdue: toIsoDate(row.scheduledOn) < today && (row.status === "PENDING" || row.status === "IN_PROGRESS"), notes: row.notes, completionNotes: row.completionNotes, completedAt: row.completedAt?.toISOString() ?? null, assignedToId: row.assignedToId, assignedTo: row.assignedTo?.fullName || row.assignedTo?.email || null, property: row.property, unit: row.unit ? row.unit.name : null, reservation: row.reservation ? { id: row.reservation.id, reference: row.reservation.reference, guest: row.reservation.guest.fullName } : null, canUpdate: canManage || row.assignedToId === null || row.assignedToId === context.userId, rank: priorityRank[row.priority] }));
  if (view !== "completed") items.sort((left, right) => left.scheduledOn.localeCompare(right.scheduledOn) || left.rank - right.rank);
  return { today, view, canManage, userId: context.userId, items, counts: Object.fromEntries(counts) as Record<"today" | "upcoming" | "pending", number>, properties: properties.map((property) => ({ id: property.id, name: property.name, units: property.units })), staff };
}

export async function createHousekeepingTaskForUser(input: HousekeepingTaskInput) {
  const context = await requireScopedAccess("housekeeping.write");
  await assertPropertyInScope(context, input.propertyId, input.unitId);
  await assertAssignableUser(context.organisationId, input.assignedToId);
  return getPrisma().$transaction(async (tx) => {
    const task = await tx.housekeepingTask.create({ data: { organisationId: context.organisationId, propertyId: input.propertyId, unitId: input.unitId ?? null, taskType: input.taskType, title: input.title, priority: input.priority.toUpperCase() as TaskPriority, scheduledOn: dateOnly(input.scheduledOn), assignedToId: input.assignedToId ?? null, notes: input.notes ?? null, createdById: context.userId }, select: { id: true } });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "housekeeping.created", entityType: "housekeeping_task", entityId: task.id, metadata: { propertyId: input.propertyId, taskType: input.taskType } });
    return task;
  });
}

export async function updateHousekeepingStatusForUser(input: { id: string; status: "pending" | "in_progress" | "completed" | "cancelled"; completionNotes?: string }) {
  const context = await requireScopedAccess("housekeeping.update");
  const prisma = getPrisma();
  const task = await prisma.housekeepingTask.findFirst({ where: { id: input.id, organisationId: context.organisationId, ...propertyFilter(context) }, select: { id: true, assignedToId: true, status: true } });
  if (!task) throw new Error("Task not found.");
  const canManage = context.role !== "HOUSEKEEPING" && context.role !== "FRONT_DESK";
  if (!canManage && task.assignedToId && task.assignedToId !== context.userId) throw new Error("This task is assigned to someone else.");
  if (!canManage && input.status === "cancelled") throw new Error("Only a manager can cancel a task.");
  const now = new Date();
  const data: Prisma.HousekeepingTaskUpdateInput = { status: input.status.toUpperCase() as HousekeepingStatus };
  if (input.status === "in_progress") {
    data.startedAt = now;
    // Housekeepers claim unassigned tasks by starting them.
    if (!task.assignedToId) data.assignedTo = { connect: { id: context.userId } };
  }
  if (input.status === "completed") { data.completedAt = now; data.completedBy = { connect: { id: context.userId } }; data.completionNotes = input.completionNotes ?? null; }
  if (input.status === "pending") { data.startedAt = null; data.completedAt = null; data.completedBy = { disconnect: true }; }
  return prisma.$transaction(async (tx) => {
    await tx.housekeepingTask.update({ where: { id: input.id }, data });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: `housekeeping.${input.status}`, entityType: "housekeeping_task", entityId: input.id, metadata: { from: task.status.toLowerCase() } });
    return { id: input.id };
  });
}

export async function assignHousekeepingTaskForUser(input: { id: string; assignedToId?: string }) {
  const context = await requireScopedAccess("housekeeping.write");
  const task = await getPrisma().housekeepingTask.findFirst({ where: { id: input.id, organisationId: context.organisationId, ...propertyFilter(context) }, select: { id: true } });
  if (!task) throw new Error("Task not found.");
  await assertAssignableUser(context.organisationId, input.assignedToId);
  return getPrisma().$transaction(async (tx) => {
    await tx.housekeepingTask.update({ where: { id: input.id }, data: { assignedToId: input.assignedToId ?? null } });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "housekeeping.assigned", entityType: "housekeeping_task", entityId: input.id, metadata: { assignedTo: input.assignedToId ?? null } });
    return { id: input.id };
  });
}
