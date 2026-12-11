import "server-only";
import { requireAccess } from "@/lib/auth/access";
import { getPrisma } from "@/lib/prisma/client";
import { writeAudit } from "./audit";

export const organisationSettingsSelect={businessName:true,contactEmail:true,contactPhone:true,timezone:true,currency:true,dateFormat:true,timeFormat:true}as const;
export async function getOrganisationSettingsForUser(){const context=await requireAccess({permission:"properties.read"});const row=await getPrisma().organisationSettings.findUnique({where:{organisationId:context.organisationId},select:organisationSettingsSelect});if(!row)return null;return{business_name:row.businessName,contact_email:row.contactEmail,contact_phone:row.contactPhone,timezone:row.timezone,currency:row.currency,date_format:row.dateFormat,time_format:row.timeFormat}}

type SettingsInput={businessName:string;contactEmail?:string;contactPhone?:string;timezone:string;currency:string;dateFormat:string;timeFormat:string};
export async function updateOrganisationSettingsForUser(value:SettingsInput){const context=await requireAccess({permission:"settings.write"});return getPrisma().$transaction(async(tx)=>{const before=await tx.organisationSettings.findUniqueOrThrow({where:{organisationId:context.organisationId},select:organisationSettingsSelect});await tx.organisationSettings.update({where:{organisationId:context.organisationId},data:{businessName:value.businessName,contactEmail:value.contactEmail||null,contactPhone:value.contactPhone||null,timezone:value.timezone,currency:value.currency,dateFormat:value.dateFormat,timeFormat:value.timeFormat}});await writeAudit(tx,{organisationId:context.organisationId,actorId:context.userId,action:"organisation_settings.updated",entityType:"organisation",entityId:context.organisationId,metadata:{before,after:value}});return{organisationId:context.organisationId}})}
