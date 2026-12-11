import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { syncDueFeedsAsSystem } from "@/lib/database/repositories/calendar";
import { isPrismaConfigured } from "@/lib/prisma/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Scheduled iCal refresh. Call with `Authorization: Bearer $CRON_SECRET` (Vercel Cron sends this automatically). */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return NextResponse.json({ error: "CRON_SECRET is not configured." }, { status: 503 });
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!timingSafeEqual(digest(supplied), digest(secret))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isPrismaConfigured()) return NextResponse.json({ error: "Database is not configured." }, { status: 503 });
  const result = await syncDueFeedsAsSystem();
  return NextResponse.json({ attempted: result.attempted, succeeded: result.succeeded }, { headers: { "cache-control": "no-store" } });
}
