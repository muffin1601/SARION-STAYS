"use server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { getPublicEnv, isSupabaseConfigured } from "@/lib/env";
import { isPrismaConfigured } from "@/lib/prisma/client";
import { requireAccess } from "@/lib/auth/access";
import { addInvitedMembershipForUser } from "@/lib/database/repositories/staff";
import type { MembershipRole } from "@/generated/prisma/enums";

export type InviteState={error?:string;success?:string};
const roles:Record<string,MembershipRole>={administrator:"ADMINISTRATOR",property_manager:"PROPERTY_MANAGER",front_desk:"FRONT_DESK",housekeeping:"HOUSEKEEPING"};
export async function inviteStaff(_:InviteState,form:FormData):Promise<InviteState>{if(!isSupabaseConfigured()||!isPrismaConfigured())return{error:"Connect Supabase and Prisma before inviting staff."};try{await requireAccess({permission:"staff.manage"})}catch{return{error:"You do not have permission to invite staff."}}const env=getPublicEnv();const serviceKey=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!env||!serviceKey)return{error:"Server-side invite credentials are not configured."};const email=String(form.get("email")||"").trim();const role=roles[String(form.get("role")||"front_desk")];if(!role)return{error:"Invalid staff role."};const admin=createAdminClient(env.NEXT_PUBLIC_SUPABASE_URL,serviceKey,{auth:{autoRefreshToken:false,persistSession:false}});const{data,error}=await admin.auth.admin.inviteUserByEmail(email,{data:{invited_role:role.toLowerCase()},redirectTo:`${process.env.NEXT_PUBLIC_APP_URL||"http://localhost:3000"}/auth/confirm?next=/reset-password`});if(error||!data.user)return{error:"Invitation could not be sent."};try{await addInvitedMembershipForUser({invitedUserId:data.user.id,role});return{success:"Invitation sent securely."}}catch{await admin.auth.admin.deleteUser(data.user.id);return{error:"The membership could not be saved; the pending Auth user was cleaned up."}}}
