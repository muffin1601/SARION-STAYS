import { isPrismaConfigured } from "@/lib/prisma/client";
import { isSupabaseConfigured } from "@/lib/env";
import { getCalendarForUser } from "@/lib/database/repositories/calendar";

export async function getCalendarData(filters:{startsOn:string;endsOn:string;propertyId?:string;unitId?:string}) {
  if(!isPrismaConfigured()||!isSupabaseConfigured()) return { ready:false, reason:"Connect Supabase and a safe local database to load calendar records.", properties:[],events:[],blocks:[],feeds:[],dayUses:[] };
  try{return {ready:true,...await getCalendarForUser(filters)};}catch(error){const message=error instanceof Error?error.message:"Calendar is unavailable.";if(/does not exist|P2021|Authentication|required|permission/i.test(message))return{ready:false,reason:"Calendar storage is not available in this local environment yet.",properties:[],events:[],blocks:[],feeds:[],dayUses:[]};throw error;}
}
