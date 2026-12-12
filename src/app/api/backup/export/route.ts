import { NextResponse } from "next/server";
import { exportWorkbookForUser } from "@/lib/database/repositories/backup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Full Excel backup: bookings, guests, payments, blocked dates and portal closures. */
export async function GET() {
  try {
    const workbook = await exportWorkbookForUser();
    const stamp = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    return new NextResponse(new Uint8Array(workbook), {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="sarion-stays-backup-${stamp}.xlsx"`,
        "cache-control": "no-store, private",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const forbidden = /permission|Authentication|denied|sign in/i.test(message);
    return NextResponse.json({ error: forbidden ? "Not permitted." : "Export failed." }, { status: forbidden ? 403 : 500 });
  }
}
