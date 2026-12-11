import { NextResponse } from "next/server";
import { exportGuestsForUser } from "@/lib/database/repositories/guests";
import { toCsv } from "@/lib/operations/reports";

export const runtime = "nodejs";

export async function GET() {
  try {
    const rows = await exportGuestsForUser();
    const date = new Date().toISOString().slice(0, 10);
    return new NextResponse(`\uFEFF${toCsv(rows)}`, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="sarion-guests-${date}.csv"`, "cache-control": "no-store" } });
  } catch (error) {
    const forbidden = /permission|Authentication|denied/i.test(error instanceof Error ? error.message : "");
    return NextResponse.json({ error: forbidden ? "Not permitted." : "Export failed." }, { status: forbidden ? 403 : 500 });
  }
}
