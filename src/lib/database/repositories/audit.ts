import type { Prisma } from "@/generated/prisma/client";

export async function writeAudit(
  transaction: Prisma.TransactionClient,
  input: {
    organisationId: string;
    /** null for system jobs such as scheduled calendar sync. */
    actorId: string | null;
    action: string;
    entityType: string;
    entityId?: string;
    metadata?: Prisma.InputJsonValue;
  },
) {
  await transaction.auditLog.create({
    data: {
      organisationId: input.organisationId,
      actorId: input.actorId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      metadata: input.metadata ?? {},
    },
  });
}
