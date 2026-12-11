import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { getAccessiblePropertyIds, requireAccess } from "@/lib/auth/access";
import { getPrisma } from "@/lib/prisma/client";
import { writeAudit } from "./audit";

export async function getUserPreferencesForUser() {
  const context = await requireAccess({ permission: "properties.read" });
  const accessibleIds = await getAccessiblePropertyIds(context);
  const prisma = getPrisma();
  const [preference, properties] = await Promise.all([
    prisma.userPreference.findUnique({ where: { userId: context.userId } }),
    prisma.property.findMany({ where: { organisationId: context.organisationId, status: { not: "ARCHIVED" }, ...(accessibleIds ? { id: { in: accessibleIds } } : {}) }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const display = preference?.displayPreferences && typeof preference.displayPreferences === "object" && !Array.isArray(preference.displayPreferences) ? preference.displayPreferences as Record<string, unknown> : {};
  return { defaultPropertyId: preference?.defaultPropertyId ?? "", tablePageSize: preference?.tablePageSize ?? 24, density: display.density === "compact" ? "compact" as const : "comfortable" as const, properties };
}

export async function updateUserPreferencesForUser(value: { defaultPropertyId?: string; tablePageSize: number; density: "comfortable" | "compact" }) {
  const context = await requireAccess({ permission: "properties.read" });
  if (value.defaultPropertyId) {
    const propertyContext = await requireAccess({ permission: "properties.read", propertyId: value.defaultPropertyId });
    if (propertyContext.organisationId !== context.organisationId) throw new Error("Organisation access denied.");
  }
  return getPrisma().$transaction(async (tx) => {
    const before = await tx.userPreference.findUnique({ where: { userId: context.userId }, select: { defaultPropertyId: true, tablePageSize: true, displayPreferences: true } });
    const displayPreferences = { density: value.density } satisfies Prisma.InputJsonObject;
    await tx.userPreference.upsert({ where: { userId: context.userId }, create: { userId: context.userId, defaultPropertyId: value.defaultPropertyId || null, tablePageSize: value.tablePageSize, displayPreferences }, update: { defaultPropertyId: value.defaultPropertyId || null, tablePageSize: value.tablePageSize, displayPreferences } });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "user_preferences.updated", entityType: "profile", entityId: context.userId, metadata: { before, after: value } });
    return { userId: context.userId };
  });
}
