import { NextResponse, type NextRequest } from "next/server";
import { listPaymentsForUser } from "@/lib/database/repositories/payments";
import { requireOwnerExport } from "@/lib/database/repositories/scope";
import { addDays } from "@/lib/operations/dates";
import { toCsv } from "@/lib/operations/reports";
import { reportFilterSchema } from "@/lib/validations/operations";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const search = request.nextUrl.searchParams;
  const toInclusive = search.get("to") ?? "";
  const parsed = reportFilterSchema.safeParse({ from: search.get("from"), to: /^\d{4}-\d{2}-\d{2}$/.test(toInclusive) ? addDays(toInclusive, 1) : toInclusive, propertyId: search.get("property") ?? "" });
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
  try {
    await requireOwnerExport("payments.read");
    const rows: Array<Array<string | number>> = [["Date", "Reservation", "Guest", "Property", "Type", "Status", "Method", "Reference", "Currency", "Amount"]];
    for (let page = 1; page <= 200; page += 1) {
      const result = await listPaymentsForUser({ from: parsed.data.from, to: parsed.data.to, propertyId: parsed.data.propertyId, page });
      for (const row of result.items) rows.push([row.paidOn, row.reservationReference, row.guest, row.property, row.kind, row.status, row.method, row.reference ?? "", row.currency, ((row.kind === "refund" ? -1 : 1) * row.amountMinor / 100).toFixed(2)]);
      if (page * result.pageSize >= result.total) break;
    }
    return new NextResponse(`\uFEFF${toCsv(rows)}`, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="sarion-payments-${parsed.data.from}-${toInclusive}.csv"`, "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const forbidden = /permission|Authentication|denied/i.test(message);
    return NextResponse.json({ error: forbidden ? "Not permitted." : "Export failed." }, { status: forbidden ? 403 : 500 });
  }
}
