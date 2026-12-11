import "server-only";
import type { MembershipRole } from "@/generated/prisma/enums";
import { requireAccess } from "@/lib/auth/access";
import { getPrisma } from "@/lib/prisma/client";
import { writeAudit } from "./audit";

export async function listStaffForUser(){const context=await requireAccess({permission:"staff.manage"});const rows=await getPrisma().membership.findMany({where:{organisationId:context.organisationId},orderBy:{createdAt:"asc"},take:200,select:{id:true,role:true,status:true,user:{select:{fullName:true,email:true}}}});return rows.map(row=>({id:row.id,role:row.role.toLowerCase(),status:row.status.toLowerCase(),profiles:{full_name:row.user.fullName,email:row.user.email}}))}

export async function addInvitedMembershipForUser(input:{invitedUserId:string;role:MembershipRole}){const context=await requireAccess({permission:"staff.manage"});return getPrisma().$transaction(async(tx)=>{const membership=await tx.membership.create({data:{organisationId:context.organisationId,userId:input.invitedUserId,role:input.role,status:"INVITED",invitedById:context.userId},select:{id:true}});await writeAudit(tx,{organisationId:context.organisationId,actorId:context.userId,action:"staff.invited",entityType:"profile",entityId:input.invitedUserId,metadata:{role:input.role.toLowerCase()}});return membership})}
