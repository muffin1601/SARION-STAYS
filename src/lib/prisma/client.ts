import "server-only";

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

type PrismaGlobal = typeof globalThis & { __sarionPrisma?: PrismaClient };

function createPrismaClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!isPrismaConfigured()) {
    throw new Error("DATABASE_URL is not configured.");
  }

  const adapter = new PrismaPg({
    connectionString,
    max: Number(process.env.PRISMA_POOL_MAX) || 5,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 10_000,
    maxLifetimeSeconds: 300,
  });

  return new PrismaClient({ adapter });
}

const prismaGlobal = globalThis as PrismaGlobal;

export function getPrisma() {
  if (!prismaGlobal.__sarionPrisma) {
    prismaGlobal.__sarionPrisma = createPrismaClient();
  }
  return prismaGlobal.__sarionPrisma;
}

export function isPrismaConfigured() {
  const value=process.env.DATABASE_URL;
  if(!value)return false;
  try{const parsed=new URL(value);return(parsed.protocol==="postgresql:"||parsed.protocol==="postgres:")&&Boolean(parsed.hostname)}catch{return false}
}
