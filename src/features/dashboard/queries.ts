import { isSupabaseConfigured } from "@/lib/env";
import { isPrismaConfigured } from "@/lib/prisma/client";
import { getDashboardForUser } from "@/lib/database/repositories/dashboard";
import { Prisma } from "@/generated/prisma/client";
import type { DashboardStats, Property } from "@/types/database";

const zero: DashboardStats = { totalProperties:0, activeProperties:0, totalUnits:0, activeUnits:0, staffMembers:0 };
export async function getDashboardData(): Promise<{ stats: DashboardStats; recent: Property[]; configured: boolean; schemaReady: boolean }> {
  if (!isSupabaseConfigured() || !isPrismaConfigured()) return { stats:zero, recent:[], configured:false, schemaReady:false };
  try { const data=await getDashboardForUser(); return {configured:true,schemaReady:true,stats:data.stats,recent:data.recent as Property[]}; }
  catch(error) { if(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2021") return {stats:zero,recent:[],configured:true,schemaReady:false}; throw error; }
}
