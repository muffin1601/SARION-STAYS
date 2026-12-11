import { isSupabaseConfigured } from "@/lib/env";
import { isPrismaConfigured } from "@/lib/prisma/client";
import { getPropertyForUser, listPropertiesForUser } from "@/lib/database/repositories/properties";
import type { Property } from "@/types/database";

export async function getProperties(search = "", status = "all", page=1) {
  if (!isSupabaseConfigured()||!isPrismaConfigured()) return { items: [] as Property[], total: 0, page: 1, pageSize: 24 };
  const result=await listPropertiesForUser({search,status,page});
  return { ...result, items: result.items as Property[] };
}

export async function getProperty(id: string) {
  if (!isSupabaseConfigured()||!isPrismaConfigured()) return null;
  return getPropertyForUser(id);
}
