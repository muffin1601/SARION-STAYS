import "server-only";

import { getAccessiblePropertyIds, requireAccess, type AccessContext } from "@/lib/auth/access";
import type { Permission } from "@/lib/auth/access-policy";
import { getPrisma } from "@/lib/prisma/client";

export type ScopedContext = AccessContext & { propertyIds?: string[]; organisationWide: boolean };

/** Organisation-level access plus the property ids a scoped role may see (undefined = all). */
export async function requireScopedAccess(permission: Permission): Promise<ScopedContext> {
  const context = await requireAccess({ permission });
  const propertyIds = await getAccessiblePropertyIds(context);
  return { ...context, propertyIds, organisationWide: propertyIds === undefined };
}

export const propertyFilter = (context: ScopedContext) => (context.propertyIds ? { propertyId: { in: context.propertyIds } } : {});

export async function getOrganisationTimezone(organisationId: string) {
  const settings = await getPrisma().organisationSettings.findUnique({ where: { organisationId }, select: { timezone: true, currency: true } });
  return { timezone: settings?.timezone ?? "Asia/Kolkata", currency: settings?.currency ?? "INR" };
}

/** Active members a reminder or task can be assigned to. */
export async function listAssignableStaff(organisationId: string, roles?: Array<"OWNER" | "ADMINISTRATOR" | "PROPERTY_MANAGER" | "FRONT_DESK" | "HOUSEKEEPING">) {
  const rows = await getPrisma().membership.findMany({
    where: { organisationId, status: "ACTIVE", ...(roles ? { role: { in: roles } } : {}) },
    orderBy: { createdAt: "asc" },
    take: 200,
    select: { userId: true, role: true, user: { select: { fullName: true, email: true } } },
  });
  return rows.map((row) => ({ id: row.userId, role: row.role.toLowerCase(), name: row.user.fullName || row.user.email || "Team member" }));
}

export async function assertAssignableUser(organisationId: string, userId?: string) {
  if (!userId) return;
  const membership = await getPrisma().membership.findFirst({ where: { organisationId, userId, status: "ACTIVE" }, select: { id: true } });
  if (!membership) throw new Error("The selected team member is not an active member of this organisation.");
}

/** Properties (with active units) visible to the caller, for form pickers. */
export async function listPropertyOptions(context: ScopedContext) {
  return getPrisma().property.findMany({
    where: { organisationId: context.organisationId, status: { not: "ARCHIVED" }, ...(context.propertyIds ? { id: { in: context.propertyIds } } : {}) },
    orderBy: { name: "asc" },
    take: 500,
    select: { id: true, name: true, code: true, currency: true, timezone: true, units: { where: { status: { not: "ARCHIVED" } }, orderBy: { name: "asc" }, select: { id: true, name: true, code: true, maxOccupancy: true } } },
  });
}

export async function assertPropertyInScope(context: ScopedContext, propertyId: string, unitId?: string | null) {
  if (context.propertyIds && !context.propertyIds.includes(propertyId)) throw new Error("Property access denied.");
  const property = await getPrisma().property.findFirst({ where: { id: propertyId, organisationId: context.organisationId }, select: { id: true, timezone: true, currency: true } });
  if (!property) throw new Error("Property not found.");
  if (unitId) {
    const unit = await getPrisma().unit.findFirst({ where: { id: unitId, propertyId, organisationId: context.organisationId }, select: { id: true } });
    if (!unit) throw new Error("Unit does not belong to this property.");
  }
  return property;
}

/** Full data exports carry every guest's details, so only the owner may download them. */
export async function requireOwnerExport(permission: Permission) {
  const context = await requireScopedAccess(permission);
  if (context.role !== "OWNER") throw new Error("Only the owner can download exports: permission denied.");
  return context;
}
