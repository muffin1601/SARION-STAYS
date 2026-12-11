import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import type { EnquiryStatus } from "@/generated/prisma/enums";
import { getPrisma } from "@/lib/prisma/client";
import { dateOnly, optionalIsoDate, zonedDateTimeToUtc } from "@/lib/operations/dates";
import { minorToDecimalString, toMinor } from "@/lib/operations/money";
import type { EnquiryInput } from "@/lib/validations/operations";
import { writeAudit } from "./audit";
import { assertAssignableUser, assertPropertyInScope, getOrganisationTimezone, listAssignableStaff, listPropertyOptions, requireScopedAccess, type ScopedContext } from "./scope";

/** Scoped roles see unassigned-property enquiries, their properties' enquiries, and enquiries assigned to them. */
function enquiryVisibility(context: ScopedContext): Prisma.EnquiryWhereInput {
  const base = { organisationId: context.organisationId };
  if (!context.propertyIds) return base;
  return { ...base, OR: [{ propertyId: null }, { propertyId: { in: context.propertyIds } }, { assignedToId: context.userId }] };
}

const enquiryData = (input: EnquiryInput) => ({
  name: input.name,
  email: input.email?.toLowerCase() ?? null,
  phone: input.phone ?? null,
  propertyId: input.propertyId ?? null,
  unitId: input.unitId ?? null,
  source: input.source,
  checkIn: input.checkIn ? dateOnly(input.checkIn) : null,
  checkOut: input.checkOut ? dateOnly(input.checkOut) : null,
  adults: input.adults,
  children: input.children,
  budget: input.budget === undefined ? null : minorToDecimalString(toMinor(input.budget)),
  message: input.message ?? null,
  notes: input.notes ?? null,
  assignedToId: input.assignedToId ?? null,
  followUpOn: input.followUpOn ? dateOnly(input.followUpOn) : null,
  lostReason: input.status === "lost" ? input.lostReason ?? null : null,
});

async function syncFollowUpReminder(tx: Prisma.TransactionClient, context: ScopedContext, enquiry: { id: string; name: string; propertyId?: string; followUpOn?: string; assignedToId?: string; status: string }) {
  const key = { enquiryId_autoKey: { enquiryId: enquiry.id, autoKey: "follow_up" } };
  if (enquiry.followUpOn && !["converted", "lost"].includes(enquiry.status)) {
    const { timezone } = await getOrganisationTimezone(context.organisationId);
    const dueAt = zonedDateTimeToUtc(enquiry.followUpOn, "10:00", timezone);
    await tx.reminder.upsert({
      where: key,
      create: { organisationId: context.organisationId, propertyId: enquiry.propertyId ?? null, enquiryId: enquiry.id, autoKey: "follow_up", category: "follow_up", title: `Follow up with ${enquiry.name}`, dueAt, assignedToId: enquiry.assignedToId ?? null, createdById: context.userId },
      update: { dueAt, propertyId: enquiry.propertyId ?? null, assignedToId: enquiry.assignedToId ?? null, title: `Follow up with ${enquiry.name}`, status: "OPEN", completedAt: null, completedById: null },
    });
  } else {
    await tx.reminder.updateMany({ where: { enquiryId: enquiry.id, autoKey: "follow_up", status: "OPEN" }, data: { status: "DISMISSED", completedAt: new Date(), completedById: context.userId } });
  }
}

export async function getEnquiryFormOptionsForUser() {
  const context = await requireScopedAccess("enquiries.write");
  const [properties, staff] = await Promise.all([listPropertyOptions(context), listAssignableStaff(context.organisationId, ["OWNER", "ADMINISTRATOR", "PROPERTY_MANAGER", "FRONT_DESK"])]);
  return { properties, staff };
}

export async function listEnquiriesForUser(input: { status?: string; search?: string; page?: number }) {
  const context = await requireScopedAccess("enquiries.read");
  const prisma = getPrisma();
  const pageSize = 25;
  const page = Math.max(input.page ?? 1, 1);
  const term = input.search?.trim();
  const status = input.status === "open" || !input.status ? { in: ["NEW", "CONTACTED", "QUOTED"] as EnquiryStatus[] } : input.status === "all" ? undefined : (input.status.toUpperCase() as EnquiryStatus);
  const where: Prisma.EnquiryWhereInput = {
    AND: [
      enquiryVisibility(context),
      ...(status ? [{ status }] : []),
      ...(term ? [{ OR: [{ name: { contains: term, mode: "insensitive" as const } }, { email: { contains: term, mode: "insensitive" as const } }, { phone: { contains: term } }] }] : []),
    ],
  };
  const [rows, total, counts] = await prisma.$transaction([
    prisma.enquiry.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize, select: { id: true, name: true, email: true, phone: true, source: true, status: true, checkIn: true, checkOut: true, adults: true, children: true, followUpOn: true, createdAt: true, property: { select: { name: true } }, assignedTo: { select: { fullName: true, email: true } } } }),
    prisma.enquiry.count({ where }),
    prisma.enquiry.groupBy({ by: ["status"], where: enquiryVisibility(context), orderBy: { status: "asc" }, _count: { _all: true } }),
  ]);
  return {
    total, page, pageSize,
    counts: Object.fromEntries(counts.map((row) => [row.status.toLowerCase(), (row._count as { _all: number })._all])),
    items: rows.map((row) => ({ id: row.id, name: row.name, contact: row.phone || row.email || "", source: row.source, status: row.status.toLowerCase(), checkIn: optionalIsoDate(row.checkIn), checkOut: optionalIsoDate(row.checkOut), guests: row.adults + row.children, followUpOn: optionalIsoDate(row.followUpOn), createdAt: row.createdAt.toISOString(), property: row.property?.name ?? null, assignedTo: row.assignedTo?.fullName || row.assignedTo?.email || null })),
  };
}

export async function getEnquiryForUser(id: string) {
  const context = await requireScopedAccess("enquiries.read");
  const row = await getPrisma().enquiry.findFirst({ where: { AND: [{ id }, enquiryVisibility(context)] }, include: { reservation: { select: { id: true, reference: true } }, guest: { select: { id: true, fullName: true } }, property: { select: { name: true } }, createdBy: { select: { fullName: true, email: true } } } });
  if (!row) return null;
  return {
    canWrite: context.role !== "HOUSEKEEPING",
    enquiry: {
      id: row.id, name: row.name, email: row.email ?? "", phone: row.phone ?? "", propertyId: row.propertyId ?? "", unitId: row.unitId ?? "", source: row.source, status: row.status.toLowerCase(),
      checkIn: optionalIsoDate(row.checkIn) ?? "", checkOut: optionalIsoDate(row.checkOut) ?? "", adults: row.adults, children: row.children,
      budget: row.budget === null ? "" : (toMinor(row.budget) / 100).toFixed(2), message: row.message ?? "", notes: row.notes ?? "", assignedToId: row.assignedToId ?? "",
      followUpOn: optionalIsoDate(row.followUpOn) ?? "", lostReason: row.lostReason ?? "", createdAt: row.createdAt.toISOString(), createdBy: row.createdBy?.fullName || row.createdBy?.email || null,
      reservation: row.reservation, guest: row.guest, propertyName: row.property?.name ?? null,
    },
  };
}

async function validateEnquiryScope(context: ScopedContext, input: EnquiryInput) {
  if (input.propertyId) await assertPropertyInScope(context, input.propertyId, input.unitId);
  else if (input.unitId) throw new Error("Choose the property for the selected unit.");
  await assertAssignableUser(context.organisationId, input.assignedToId);
}

export async function createEnquiryForUser(input: EnquiryInput) {
  const context = await requireScopedAccess("enquiries.write");
  await validateEnquiryScope(context, input);
  return getPrisma().$transaction(async (tx) => {
    const enquiry = await tx.enquiry.create({ data: { organisationId: context.organisationId, createdById: context.userId, status: input.status.toUpperCase() as EnquiryStatus, ...enquiryData(input) }, select: { id: true } });
    await syncFollowUpReminder(tx, context, { id: enquiry.id, name: input.name, propertyId: input.propertyId, followUpOn: input.followUpOn, assignedToId: input.assignedToId, status: input.status });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "enquiry.created", entityType: "enquiry", entityId: enquiry.id, metadata: { source: input.source } });
    return enquiry;
  });
}

export async function updateEnquiryForUser(id: string, input: EnquiryInput) {
  const context = await requireScopedAccess("enquiries.write");
  const prisma = getPrisma();
  const existing = await prisma.enquiry.findFirst({ where: { AND: [{ id }, enquiryVisibility(context)] }, select: { status: true } });
  if (!existing) throw new Error("Enquiry not found.");
  if (existing.status === "CONVERTED") throw new Error("A converted enquiry is read-only; update the reservation instead.");
  await validateEnquiryScope(context, input);
  if (input.status === "lost" && !input.lostReason) throw new Error("Give a reason the enquiry was lost.");
  return prisma.$transaction(async (tx) => {
    await tx.enquiry.update({ where: { id }, data: { status: input.status.toUpperCase() as EnquiryStatus, ...enquiryData(input) } });
    await syncFollowUpReminder(tx, context, { id, name: input.name, propertyId: input.propertyId, followUpOn: input.followUpOn, assignedToId: input.assignedToId, status: input.status });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "enquiry.updated", entityType: "enquiry", entityId: id, metadata: { status: input.status } });
    return { id };
  });
}

/** Values to prefill a reservation from an enquiry. */
export async function getEnquiryPrefillForUser(id: string) {
  const context = await requireScopedAccess("enquiries.read");
  const row = await getPrisma().enquiry.findFirst({ where: { AND: [{ id }, enquiryVisibility(context)] }, select: { id: true, status: true, name: true, email: true, phone: true, propertyId: true, unitId: true, checkIn: true, checkOut: true, adults: true, children: true, budget: true, source: true, message: true, guest: { select: { id: true, fullName: true, email: true, phone: true, isVip: true } } } });
  if (!row || row.status === "CONVERTED") return null;
  return { enquiryId: row.id, guestName: row.name, guestEmail: row.email ?? "", guestPhone: row.phone ?? "", guest: row.guest, propertyId: row.propertyId ?? "", unitId: row.unitId ?? "", checkIn: optionalIsoDate(row.checkIn) ?? "", checkOut: optionalIsoDate(row.checkOut) ?? "", adults: row.adults, children: row.children, totalAmount: row.budget === null ? "" : (toMinor(row.budget) / 100).toFixed(2), source: ["whatsapp", "phone", "website", "walk_in"].includes(row.source) ? row.source : "direct", specialRequests: row.message ?? "" };
}
