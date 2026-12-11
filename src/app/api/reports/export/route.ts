import { NextResponse, type NextRequest } from "next/server";
import { getReportForUser } from "@/lib/database/repositories/reports";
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
    const report = await getReportForUser(parsed.data);
    const money = (minor: number) => (minor / 100).toFixed(2);
    const metricRow = (label: string, m: typeof report.overall) => [label, m.availableNights, m.soldNights, (m.occupancy * 100).toFixed(2), money(m.roomRevenueMinor), money(m.adrMinor), money(m.revparMinor), m.reservations, m.cancellations];
    const head = ["Segment", "Available nights", "Sold nights", "Occupancy %", `Revenue (${report.currency})`, "ADR", "RevPAR", "Reservations", "Cancellations"];
    const rows = [
      [`Sarion Stays report ${parsed.data.from} to ${toInclusive}`], [],
      head, metricRow("All", report.overall), [],
      ["By property"], head, ...report.byProperty.map((row) => metricRow(row.label, row.metrics)), [],
      ["By source"], head, ...report.bySource.map((row) => metricRow(row.label, row.metrics)), [],
      ["Collections by method", `Net (${report.currency})`], ...report.payments.byMethod.map((row) => [row.method, money(row.amountMinor)]),
    ];
    return new NextResponse(`\uFEFF${toCsv(rows)}`, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="sarion-report-${parsed.data.from}-${toInclusive}.csv"`, "cache-control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return NextResponse.json({ error: /permission|Authentication|denied/i.test(message) ? "Not permitted." : "Report could not be generated." }, { status: /permission|Authentication|denied/i.test(message) ? 403 : 500 });
  }
}
