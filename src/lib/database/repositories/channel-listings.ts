import "server-only";
import { requireAccess } from "@/lib/auth/access";
import { getPrisma } from "@/lib/prisma/client";
import { writeAudit } from "./audit";
import type { z } from "zod";
import type { channelListingSchema } from "@/lib/validations/property";
import type { Prisma } from "@/generated/prisma/client";

type ChannelInput = z.output<typeof channelListingSchema>;

async function validateChannelReferences(transaction: Prisma.TransactionClient, organisationId: string, value: ChannelInput) {
  await transaction.bookingPlatform.findFirstOrThrow({ where: { id: value.platformId, isActive: true }, select: { id: true } });
  if (value.unitId) await transaction.unit.findFirstOrThrow({ where: { id: value.unitId, propertyId: value.propertyId, organisationId, status: { not: "ARCHIVED" } }, select: { id: true } });
}

const listingData = (value: ChannelInput) => ({
  unitId: value.unitId || null,
  platformId: value.platformId,
  externalListingId: value.externalListingId,
  externalListingName: value.externalListingName,
  listingUrl: value.listingUrl || null,
  icalImportUrl: value.icalImportUrl || null,
  mappingNotes: value.mappingNotes || null,
});

export async function listBookingPlatformsForUser() {
  await requireAccess({ permission: "properties.read" });
  return getPrisma().bookingPlatform.findMany({ where:{isActive:true},orderBy:{sortOrder:"asc"},select:{id:true,name:true} });
}

export async function createChannelListingForUser(value: ChannelInput) {
  const context = await requireAccess({ permission: "channels.write", propertyId:value.propertyId });
  const prisma = getPrisma();
  return prisma.$transaction(async(tx)=>{
    await validateChannelReferences(tx, context.organisationId, value);
    const listing=await tx.channelListing.create({data:{organisationId:context.organisationId,propertyId:value.propertyId,...listingData(value),status:"ACTIVE",integrationMethod:"manual",integrationStatus:"NOT_CONNECTED"},select:{id:true}});
    if(value.unitId)await tx.channelListingInventory.create({data:{channelListingId:listing.id,unitId:value.unitId,inventoryCount:1}});
    await writeAudit(tx,{organisationId:context.organisationId,actorId:context.userId,action:"channel_listing.created",entityType:"channel_listing",entityId:listing.id,metadata:{propertyId:value.propertyId,unitId:value.unitId||null,platformId:value.platformId}});
    return listing;
  });
}

export async function updateChannelListingForUser(listingId: string, value: ChannelInput) {
  const context = await requireAccess({ permission: "channels.write", propertyId: value.propertyId });
  return getPrisma().$transaction(async (tx) => {
    const before = await tx.channelListing.findFirstOrThrow({ where: { id: listingId, propertyId: value.propertyId, organisationId: context.organisationId }, select: { unitId: true, platformId: true, externalListingId: true, status: true } });
    await validateChannelReferences(tx, context.organisationId, value);
    await tx.channelListing.update({ where: { id: listingId }, data: listingData(value) });
    await tx.channelListingInventory.deleteMany({ where: { channelListingId: listingId } });
    if (value.unitId) await tx.channelListingInventory.create({ data: { channelListingId: listingId, unitId: value.unitId, inventoryCount: 1 } });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "channel_listing.updated", entityType: "channel_listing", entityId: listingId, metadata: { before, propertyId: value.propertyId } });
    return { id: listingId };
  });
}

export async function archiveChannelListingForUser(listingId: string, propertyId: string) {
  const context = await requireAccess({ permission: "channels.write", propertyId });
  return getPrisma().$transaction(async (tx) => {
    const before = await tx.channelListing.findFirstOrThrow({ where: { id: listingId, propertyId, organisationId: context.organisationId }, select: { status: true, integrationStatus: true } });
    await tx.channelListing.update({ where: { id: listingId }, data: { status: "ARCHIVED", integrationStatus: "DISABLED" } });
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "channel_listing.archived", entityType: "channel_listing", entityId: listingId, metadata: { before, propertyId } });
    return { id: listingId };
  });
}
