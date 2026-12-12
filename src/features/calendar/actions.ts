"use server";

import { revalidatePath } from "next/cache";
import { availabilityBlockSchema, icalFeedSchema } from "@/lib/validations/calendar";
import { cancelAvailabilityBlockForUser, createAvailabilityBlockForUser, updateAvailabilityBlockForUser, createIcalFeedForUser, retireIcalFeedForUser, rotateExportTokenForUser, setIcalFeedEnabledForUser, syncIcalFeedForUser } from "@/lib/database/repositories/calendar";

type Result={ok:boolean;id?:string;token?:string;error?:string};
const fail=(error:unknown):Result=>({ok:false,error:error instanceof Error&&!/prisma|invalid `|P\d{4}|violates|constraint|ECONN|timeout/i.test(error.message)?error.message:"The calendar action could not be completed. Please try again."});
export async function createAvailabilityBlock(input:unknown):Promise<Result>{const parsed=availabilityBlockSchema.safeParse(input);if(!parsed.success)return{ok:false,error:parsed.error.issues[0]?.message||"Check the block details."};try{const block=await createAvailabilityBlockForUser(parsed.data);refreshCalendar();return{ok:true,id:block.id};}catch(error){return fail(error);}}
const refreshCalendar=()=>{for(const path of["/calendar","/dashboard","/reservations/new"])revalidatePath(path);};
export async function updateAvailabilityBlock(id:string,input:unknown):Promise<Result>{const parsed=availabilityBlockSchema.safeParse(input);if(!parsed.success)return{ok:false,error:parsed.error.issues[0]?.message||"Check the block details."};try{await updateAvailabilityBlockForUser(id,parsed.data);refreshCalendar();return{ok:true,id};}catch(error){return fail(error);}}
export async function reopenAvailabilityBlock(id:string):Promise<Result>{try{await cancelAvailabilityBlockForUser(id);refreshCalendar();return{ok:true};}catch(error){return fail(error);}}
export async function createIcalFeed(input:unknown):Promise<Result>{const parsed=icalFeedSchema.safeParse(input);if(!parsed.success)return{ok:false,error:parsed.error.issues[0]?.message||"Check the feed details."};try{const feed=await createIcalFeedForUser(parsed.data);revalidatePath("/calendar");return{ok:true,id:feed.id};}catch(error){return fail(error);}}
export async function syncIcalFeed(id:string):Promise<Result>{try{const result=await syncIcalFeedForUser(id);revalidatePath("/calendar");return{ok:true,id:String(result.events)};}catch(error){return fail(error);}}
export async function setIcalFeedEnabled(id:string,enabled:boolean):Promise<Result>{try{await setIcalFeedEnabledForUser(id,enabled);revalidatePath("/calendar");return{ok:true};}catch(error){return fail(error);}}
export async function retireIcalFeed(id:string):Promise<Result>{try{await retireIcalFeedForUser(id);revalidatePath("/calendar");return{ok:true};}catch(error){return fail(error);}}
export async function rotateIcalExportToken(id:string):Promise<Result>{try{const token=await rotateExportTokenForUser(id);return{ok:true,token};}catch(error){return fail(error);}}
