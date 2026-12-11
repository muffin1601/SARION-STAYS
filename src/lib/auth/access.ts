import "server-only";

import { getViewer } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma/client";
import type { MembershipRole } from "@/generated/prisma/enums";
import { roleHasPermission, type Permission } from "./access-policy";

export type AccessContext = {
  userId: string;
  organisationId: string;
  role: MembershipRole;
};

const organisationWide = new Set<MembershipRole>(["OWNER", "ADMINISTRATOR"]);

export async function requireAccess(options: {
  permission: Permission;
  organisationId?: string;
  propertyId?: string;
}): Promise<AccessContext> {
  const viewer = await getViewer();
  if (!viewer) throw new Error("Authentication required.");

  const prisma = getPrisma();
  const property = options.propertyId
    ? await prisma.property.findUnique({
        where: { id: options.propertyId },
        select: { organisationId: true },
      })
    : null;
  if (options.propertyId && !property) throw new Error("Property not found.");

  const trustedOrganisationId = property?.organisationId ?? options.organisationId;
  const findMembership = () => prisma.membership.findFirst({
    where: {
      userId: viewer.id,
      status: "ACTIVE",
      ...(trustedOrganisationId ? { organisationId: trustedOrganisationId } : {}),
    },
    orderBy: { createdAt: "asc" },
    select: { organisationId: true, role: true },
  });
  let membership = await findMembership();
  if (!membership && (await activatePendingMembership(viewer.id))) membership = await findMembership();

  if (!membership || !roleHasPermission(membership.role, options.permission)) {
    throw new Error("You do not have permission to perform this action.");
  }
  if (options.organisationId && membership.organisationId !== options.organisationId) {
    throw new Error("Organisation access denied.");
  }

  if (options.propertyId && !organisationWide.has(membership.role)) {
    const assignment = await prisma.propertyAssignment.findUnique({
      where: { propertyId_userId: { propertyId: options.propertyId, userId: viewer.id } },
      select: { id: true },
    });
    if (!assignment) throw new Error("Property access denied.");
  }

  return { userId: viewer.id, organisationId: membership.organisationId, role: membership.role };
}

/**
 * Staff join by invitation: their membership starts INVITED. Signing in proves
 * they accepted the invite (Supabase only issues a session through the invite
 * link), so the first authenticated request activates it. Suspended
 * memberships are never reactivated here.
 */
async function activatePendingMembership(userId: string) {
  const prisma = getPrisma();
  const pending = await prisma.membership.findMany({ where: { userId, status: "INVITED" }, select: { id: true, organisationId: true, role: true }, take: 5 });
  if (!pending.length) return false;
  for (const membership of pending) {
    await prisma.$transaction(async (tx) => {
      const updated = await tx.membership.updateMany({ where: { id: membership.id, status: "INVITED" }, data: { status: "ACTIVE" } });
      if (updated.count) {
        await tx.auditLog.create({ data: { organisationId: membership.organisationId, actorId: userId, action: "staff.joined", entityType: "membership", entityId: membership.id, metadata: { role: membership.role.toLowerCase() } } });
      }
    });
  }
  return true;
}

/** Resolves the caller's context without throwing; null when not signed in or not permitted. */
export async function getOptionalAccess(permission: Permission) {
  try {
    return await requireAccess({ permission });
  } catch {
    return null;
  }
}

export async function getAccessiblePropertyIds(context: AccessContext) {
  if (organisationWide.has(context.role)) return undefined;
  const prisma = getPrisma();
  const assignments = await prisma.propertyAssignment.findMany({
    where: { organisationId: context.organisationId, userId: context.userId },
    select: { propertyId: true },
    take: 500,
  });
  return assignments.map((item) => item.propertyId);
}
