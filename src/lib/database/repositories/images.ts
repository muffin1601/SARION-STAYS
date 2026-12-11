import "server-only";
import { requireAccess } from "@/lib/auth/access";
import { getPrisma } from "@/lib/prisma/client";
import { writeAudit } from "./audit";

export async function createPropertyImageForUser(input:{propertyId:string;storagePath:string;altText?:string;mimeType:string;byteSize:number;sortOrder:number;isPrimary:boolean}){const context=await requireAccess({permission:"properties.write",propertyId:input.propertyId});const expectedPrefix=`${context.organisationId}/${input.propertyId}/`;if(!input.storagePath.startsWith(expectedPrefix))throw new Error("Invalid storage path.");return getPrisma().$transaction(async(tx)=>{if(input.isPrimary)await tx.propertyImage.updateMany({where:{propertyId:input.propertyId,isPrimary:true},data:{isPrimary:false}});const image=await tx.propertyImage.create({data:{organisationId:context.organisationId,propertyId:input.propertyId,storagePath:input.storagePath,altText:input.altText||null,mimeType:input.mimeType,byteSize:input.byteSize,sortOrder:input.sortOrder,isPrimary:input.isPrimary}});await writeAudit(tx,{organisationId:context.organisationId,actorId:context.userId,action:"property_image.created",entityType:"property",entityId:input.propertyId,metadata:{imageId:image.id,storagePath:input.storagePath}});return{id:image.id,storage_path:image.storagePath,alt_text:image.altText,is_primary:image.isPrimary,sort_order:image.sortOrder}})}

export async function deletePropertyImageForUser(input:{imageId:string;propertyId:string}){const context=await requireAccess({permission:"properties.write",propertyId:input.propertyId});return getPrisma().$transaction(async(tx)=>{const image=await tx.propertyImage.findFirstOrThrow({where:{id:input.imageId,propertyId:input.propertyId,organisationId:context.organisationId},select:{storagePath:true}});await tx.propertyImage.delete({where:{id:input.imageId}});await writeAudit(tx,{organisationId:context.organisationId,actorId:context.userId,action:"property_image.deleted",entityType:"property",entityId:input.propertyId,metadata:{imageId:input.imageId,storagePath:image.storagePath}});return image})}

export async function setPrimaryPropertyImageForUser(input:{imageId:string;propertyId:string}){const context=await requireAccess({permission:"properties.write",propertyId:input.propertyId});return getPrisma().$transaction(async(tx)=>{await tx.propertyImage.findFirstOrThrow({where:{id:input.imageId,propertyId:input.propertyId,organisationId:context.organisationId},select:{id:true}});await tx.propertyImage.updateMany({where:{propertyId:input.propertyId,isPrimary:true},data:{isPrimary:false}});await tx.propertyImage.update({where:{id:input.imageId},data:{isPrimary:true}});await writeAudit(tx,{organisationId:context.organisationId,actorId:context.userId,action:"property_image.primary_changed",entityType:"property",entityId:input.propertyId,metadata:{imageId:input.imageId}});return{id:input.imageId}})}

export async function reorderPropertyImagesForUser(input: { propertyId: string; imageIds: string[] }) {
  const context = await requireAccess({ permission: "properties.write", propertyId: input.propertyId });
  return getPrisma().$transaction(async (tx) => {
    const existing = await tx.propertyImage.findMany({ where: { propertyId: input.propertyId, organisationId: context.organisationId }, select: { id: true } });
    const expected = existing.map((image) => image.id).sort();
    const supplied = [...new Set(input.imageIds)].sort();
    if (expected.length !== supplied.length || expected.some((id, index) => id !== supplied[index])) throw new Error("Image order is stale.");
    await Promise.all(input.imageIds.map((id, sortOrder) => tx.propertyImage.update({ where: { id }, data: { sortOrder } })));
    await writeAudit(tx, { organisationId: context.organisationId, actorId: context.userId, action: "property_images.reordered", entityType: "property", entityId: input.propertyId, metadata: { imageIds: input.imageIds } });
    return { propertyId: input.propertyId };
  });
}
