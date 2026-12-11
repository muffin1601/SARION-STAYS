import "server-only";
import { requireAccess } from "@/lib/auth/access";
import { getPrisma } from "@/lib/prisma/client";
import { writeAudit } from "./audit";
import type { z } from "zod";
import type { unitSchema } from "@/lib/validations/property";

type UnitInput = z.output<typeof unitSchema>;

const unitData = (value: UnitInput) => ({
  name: value.name,
  code: value.code.toUpperCase(),
  unitType: value.unitType,
  maxOccupancy: value.maxOccupancy,
  adultsCapacity: value.adultsCapacity,
  childrenCapacity: value.childrenCapacity,
  beds: value.beds,
  bathrooms: value.bathrooms,
  bedConfiguration: value.bedConfiguration || null,
  notes: value.notes || null,
});

export async function createUnitForUser(value: UnitInput) {
  const context = await requireAccess({ permission: "units.write", propertyId: value.propertyId });
  return getPrisma().$transaction(async (tx) => {
    const unit = await tx.unit.create({
      data: { organisationId: context.organisationId, propertyId: value.propertyId, ...unitData(value), status: "ACTIVE" },
      select: { id: true },
    });
    await writeAudit(tx,{organisationId:context.organisationId,actorId:context.userId,action:"unit.created",entityType:"unit",entityId:unit.id,metadata:{propertyId:value.propertyId}});
    return unit;
  });
}

export async function updateUnitForUser(unitId: string, value: UnitInput) {
  const context = await requireAccess({ permission: "units.write", propertyId: value.propertyId });
  return getPrisma().$transaction(async (tx) => {
    const before = await tx.unit.findFirstOrThrow({
      where: { id: unitId, propertyId: value.propertyId, organisationId: context.organisationId },
      select: { name: true, code: true, status: true },
    });
    await tx.unit.update({ where: { id: unitId }, data: unitData(value) });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "unit.updated", entityType: "unit", entityId: unitId, metadata: { before, propertyId: value.propertyId } });
    return { id: unitId };
  });
}

export async function archiveUnitForUser(unitId: string, propertyId: string) {
  const context = await requireAccess({ permission: "units.write", propertyId });
  return getPrisma().$transaction(async (tx) => {
    const before = await tx.unit.findFirstOrThrow({ where: { id: unitId, propertyId, organisationId: context.organisationId }, select: { status: true, archivedAt: true } });
    await tx.unit.update({ where: { id: unitId }, data: { status: "ARCHIVED", archivedAt: new Date() } });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "unit.archived", entityType: "unit", entityId: unitId, metadata: { before, propertyId } });
    return { id: unitId };
  });
}
