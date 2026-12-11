import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { requireAccess } from "@/lib/auth/access";
import { getPrisma } from "@/lib/prisma/client";
import { writeAudit } from "./audit";

async function validateAmenities(transaction: Prisma.TransactionClient, organisationId: string, amenityIds: string[]) {
  const count = await transaction.amenity.count({ where: { id: { in: amenityIds }, OR: [{ organisationId }, { organisationId: null }] } });
  if (count !== amenityIds.length) throw new Error("One or more amenities are unavailable.");
}

export async function setPropertyAmenitiesForUser(propertyId: string, amenityIds: string[]) {
  const context = await requireAccess({ permission: "properties.write", propertyId });
  return getPrisma().$transaction(async (tx) => {
    await validateAmenities(tx, context.organisationId, amenityIds);
    await tx.propertyAmenity.deleteMany({ where: { propertyId } });
    if (amenityIds.length) await tx.propertyAmenity.createMany({ data: amenityIds.map((amenityId) => ({ propertyId, amenityId })) });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "property.amenities_updated", entityType: "property", entityId: propertyId, metadata: { amenityIds } });
    return { propertyId };
  });
}

export async function setUnitAmenitiesForUser(propertyId: string, unitId: string, amenityIds: string[]) {
  const context = await requireAccess({ permission: "units.write", propertyId });
  return getPrisma().$transaction(async (tx) => {
    await tx.unit.findFirstOrThrow({ where: { id: unitId, propertyId, organisationId: context.organisationId }, select: { id: true } });
    await validateAmenities(tx, context.organisationId, amenityIds);
    await tx.unitAmenity.deleteMany({ where: { unitId } });
    if (amenityIds.length) await tx.unitAmenity.createMany({ data: amenityIds.map((amenityId) => ({ unitId, amenityId })) });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "unit.amenities_updated", entityType: "unit", entityId: unitId, metadata: { propertyId, amenityIds } });
    return { unitId };
  });
}

export async function setPropertyAssignmentsForUser(propertyId: string, userIds: string[]) {
  const context = await requireAccess({ permission: "staff.manage", propertyId });
  return getPrisma().$transaction(async (tx) => {
    const eligible = await tx.membership.findMany({ where: { organisationId: context.organisationId, userId: { in: userIds }, status: "ACTIVE" }, select: { userId: true } });
    if (eligible.length !== userIds.length) throw new Error("One or more staff members are unavailable.");
    await tx.propertyAssignment.deleteMany({ where: { propertyId, organisationId: context.organisationId } });
    if (userIds.length) await tx.propertyAssignment.createMany({ data: userIds.map((userId) => ({ organisationId: context.organisationId, propertyId, userId })) });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "property.staff_assignments_updated", entityType: "property", entityId: propertyId, metadata: { userIds } });
    return { propertyId };
  });
}
